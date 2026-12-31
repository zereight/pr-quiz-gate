import { AppError, chat, listModels } from './ai.js';
import { buildMessages, parseQuiz, prepareDiff, sha256 } from './quiz.js';
import { getSettings } from './settings.js';
import { restoreSites } from './sites.js';

const local = chrome.storage.local;
const session = chrome.storage.session;
// API 키가 든 저장소를 웹페이지 쪽 스크립트가 읽지 못하게 한다.
local.setAccessLevel?.({ accessLevel: 'TRUSTED_CONTEXTS' });

const t = (key, ...args) => chrome.i18n.getMessage(key, args.map(String));
const read = async (area, key, fallback) => (await area.get(key))[key] ?? fallback;

async function get(url, accept) {
  const res = await fetch(url, { credentials: 'include', headers: { Accept: accept }, cache: 'no-store' });
  if (!res.ok) throw new AppError('errDiffHttp', res.status);
  return res;
}

const prUrl = (pr) => pr.origin + '/' + pr.repo + { github: '/pull/', gitlab: '/-/merge_requests/', bitbucket: '/pull-requests/' }[pr.platform] + pr.number;

const bitbucketApi = (pr) => pr.origin + '/!api/2.0/repositories/' + pr.repo + '/pullrequests/' + pr.number;

async function fetchDiff(pr) {
  const url = {
    github: () => prUrl(pr) + '.diff',
    gitlab: () => prUrl(pr) + '.diff',
    bitbucket: () => bitbucketApi(pr) + '/diff',
  }[pr.platform]();
  const res = await get(url, 'text/plain, */*');
  const text = await res.text();
  if (!/^diff --git /m.test(text)) throw new AppError('errDiffPage');
  return text;
}

async function inspect(pr, budget) {
  const diff = await fetchDiff(pr);
  const hash = await sha256(diff);
  return { hash, prepared: prepareDiff(diff, budget) };
}

async function status(pr) {
  const { hash, prepared } = await inspect(pr);
  if (!prepared.paths.length) return { passed: true, note: [t('noteNothing'), notQuizzed(prepared)].filter(Boolean).join(' ') };
  const pass = await read(local, 'pass:' + pr.key, null);
  const { provider, baseUrl, model } = await getSettings();
  return {
    passed: pass?.hash === hash,
    stale: Boolean(pass && pass.hash !== hash),
    consented: await read(local, 'consent:' + pr.repoKey, null) === baseUrl,
    configured: Boolean(baseUrl && model),
    relay: ['custom', 'magpie'].includes(provider),
    baseUrl, model,
  };
}

const notQuizzed = ({ skipped }) => skipped.length && t('notQuizzed', skipped.length, skipped.slice(0, 5).join(', ') + (skipped.length > 5 ? ', …' : ''));

const readHistory = () => read(local, 'history', []);

// 정답은 빼고, 전에 고른 답과 이 PR에서 틀린 적이 있는지를 함께 준다.
const publicQuiz = async (pr, quiz) => {
  const draft = await read(local, 'draft:' + pr.key, null);
  return {
    id: quiz.id,
    answers: draft?.id === quiz.id ? draft.answers : [],
    missed: (await readHistory()).some((a) => a.key === pr.key),
    questions: quiz.questions.map(({ question, options }) => ({ question, options })),
    cut: quiz.cut, files: quiz.files, notQuizzed: notQuizzed(quiz) || '',
  };
};

// 만드는 중에 창을 닫았다 열거나 두 탭에서 열어도 퀴즈는 하나만 만든다.
const making = new Map();
function makeQuiz(pr, fresh) {
  if (!making.has(pr.key)) making.set(pr.key, buildQuiz(pr, fresh).finally(() => making.delete(pr.key)));
  return making.get(pr.key);
}

async function buildQuiz(pr, fresh) {
  const settings = await getSettings();
  if (await read(local, 'consent:' + pr.repoKey, null) !== settings.baseUrl) throw new AppError('errConsent');
  const { hash, prepared } = await inspect(pr, settings.provider === 'ollama' ? 24_000 : undefined);
  // 제출하거나 새 문제를 고르기 전에는, 창을 닫거나 크롬을 껐다 켜도 같은 문제를 준다.
  const open = await read(local, 'quiz:' + pr.key, null);
  if (!fresh && open?.hash === hash) return publicQuiz(pr, open);

  let { title, description } = pr;
  if (pr.platform === 'bitbucket') {
    ({ title, description } = await (await get(bitbucketApi(pr), 'application/json')).json());
  }
  const avoid = [...await read(session, 'asked:' + pr.key, []), ...(open?.questions || []).map((q) => q.question)].slice(-20);
  const messages = buildMessages({ title, description, diff: prepared.text, count: settings.count, language: settings.language, avoid });
  // 한 요청이 5분을 넘으면 크롬이 서비스 워커를 끝내므로, 두 번의 시도를 합쳐 4분으로 제한한다.
  const signal = AbortSignal.timeout(240_000);
  const attempt = async () => parseQuiz(await chat(settings, messages, signal), prepared.text, settings.count);
  const keepAlive = setInterval(() => chrome.runtime.getPlatformInfo(), 20_000);
  try {
    const questions = await attempt().catch((e) => {
      if (!['errNoJson', 'errFew'].includes(e.key)) throw e;
      return attempt(); // 형식이 틀린 답만 한 번 더 받는다.
    });
    const quiz = { id: crypto.randomUUID(), hash, questions, cut: prepared.cut, skipped: prepared.skipped, files: prepared.paths.length };
    await local.set({ ['quiz:' + pr.key]: quiz });
    return publicQuiz(pr, quiz);
  } finally {
    clearInterval(keepAlive);
  }
}

async function grade(pr, id, answers) {
  const quiz = await read(local, 'quiz:' + pr.key, null);
  if (!quiz || quiz.id !== id) throw new AppError('errExpired');
  const results = quiz.questions.map((q, i) => ({
    correct: answers[i] === q.answer, answer: q.answer, explanation: q.explanation, file: q.file, evidence: q.evidence,
  }));
  const passed = results.every((r) => r.correct);
  if (passed) {
    await local.set({ ['pass:' + pr.key]: { hash: quiz.hash, at: Date.now() } });
  } else {
    const asked = await read(session, 'asked:' + pr.key, []);
    await session.set({ ['asked:' + pr.key]: [...asked, ...quiz.questions.map((q) => q.question)].slice(-20) });
    const wrong = quiz.questions.map((q, i) => ({ ...q, mine: answers[i] })).filter((q) => q.mine !== q.answer);
    const attempt = { key: pr.key, url: prUrl(pr), at: Date.now(), right: results.length - wrong.length, total: results.length, wrong };
    await local.set({ history: [...await readHistory(), attempt].slice(-100) });
  }
  await local.remove('quiz:' + pr.key);
  await local.remove('draft:' + pr.key);
  return { passed, results };
}

function explain(e) {
  if (e.key) return t(e.key, ...e.args);
  if (e.name === 'TimeoutError') return t('errTimeout');
  return /failed to fetch|fetch failed/i.test(e.message) ? t('errNetwork') : e.message;
}

// 페이지를 가리지 않게 크롬 사이드 패널에 연다. open()은 누른 직후에만 되므로 그 앞에서 아무것도 기다리지 않는다.
async function openPanel({ pr, action }, tabId) {
  const path = 'src/panel.html?tab=' + tabId;
  const saved = session.set({ ['gate:' + tabId]: { pr, action, at: Date.now() } });
  const opened = (async () => {
    chrome.sidePanel.setOptions({ tabId, path, enabled: true });
    await chrome.sidePanel.open({ tabId });
  })();
  opened.catch(() => {}); // 아래에서 처리한다.
  await saved;
  try {
    await opened;
  } catch {
    // 사이드 패널이 없는 브라우저에서는 작은 창으로 연다.
    const url = chrome.runtime.getURL(path);
    if (!(await chrome.runtime.getContexts({ documentUrls: [url] })).length) await chrome.windows.create({ url, type: 'popup', width: 440, height: 800 });
  }
  return {};
}

const HANDLERS = {
  gate: (m, sender) => openPanel(m, sender.tab.id),
  status: (m) => status(m.pr),
  consent: async (m) => {
    // 화면에 보여준 주소에만 동의한 것이다. 그사이 설정이 바뀌었으면 퀴즈 만들기에서 거절된다.
    await local.set({ ['consent:' + m.pr.repoKey]: m.baseUrl });
    return {};
  },
  quiz: (m) => makeQuiz(m.pr, m.fresh),
  draft: async (m) => {
    await local.set({ ['draft:' + m.pr.key]: { id: m.id, answers: m.answers } });
    return {};
  },
  history: async (m) => {
    await chrome.tabs.create({ url: chrome.runtime.getURL('src/history.html') + '#' + encodeURIComponent(m.pr.key) });
    return {};
  },
  grade: (m) => grade(m.pr, m.id, m.answers),
  models: (m) => listModels(m.settings),
  test: async (m) => {
    const text = await chat(m.settings, [{ role: 'user', content: 'Reply with OK.' }], AbortSignal.timeout(60_000));
    if (!text.trim()) throw new AppError('errEmpty');
    return {};
  },
  options: () => chrome.runtime.openOptionsPage(),
};

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  const handler = HANDLERS[message?.type];
  // 웹페이지에 붙은 스크립트는 자기 사이트의 PR로 퀴즈를 여는 것만 할 수 있다. 나머지는 확장 화면에서만 받는다.
  if (!handler || sender.origin !== (message.type === 'gate' ? message.pr.origin : location.origin)) return false;
  handler(message, sender).then(
    (data) => reply({ ok: true, data }),
    (e) => reply({ ok: false, error: explain(e) }),
  );
  return true;
});

chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === 'install') chrome.runtime.openOptionsPage();
  else restoreSites();
});
chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage());
