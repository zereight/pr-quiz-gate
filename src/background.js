import { AppError, chat, listModels } from './ai.js';
import { buildMessages, parseQuiz, prepareDiff, sha256 } from './quiz.js';
import { getSettings } from './settings.js';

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

const bitbucketApi = (pr) => pr.origin + '/!api/2.0/repositories/' + pr.repo + '/pullrequests/' + pr.number;

async function fetchDiff(pr) {
  const url = {
    github: () => pr.origin + '/' + pr.repo + '/pull/' + pr.number + '.diff',
    gitlab: () => pr.origin + '/' + pr.repo + '/-/merge_requests/' + pr.number + '.diff',
    bitbucket: () => bitbucketApi(pr) + '/diff',
  }[pr.platform]();
  const res = await get(url, 'text/plain, */*');
  const text = await res.text();
  if (!/^diff --git /m.test(text)) throw new AppError('errDiffPage');
  return text;
}

async function inspect(pr) {
  const diff = await fetchDiff(pr);
  const hash = await sha256(diff);
  return { hash, prepared: prepareDiff(diff) };
}

async function status(pr) {
  const { hash, prepared } = await inspect(pr);
  if (!prepared.paths.length) return { passed: true, note: t('noteNothing') };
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

const publicQuiz = (quiz) => ({
  questions: quiz.questions.map(({ question, options }) => ({ question, options })),
  cut: quiz.cut, skipped: quiz.skipped, files: quiz.files,
});

async function makeQuiz(pr) {
  const settings = await getSettings();
  if (await read(local, 'consent:' + pr.repoKey, null) !== settings.baseUrl) throw new AppError('errConsent');
  const { hash, prepared } = await inspect(pr);
  // 창을 닫았다 열어도 같은 문제를 준다.
  const open = await read(session, 'quiz:' + pr.key, null);
  if (open?.hash === hash) return publicQuiz(open);

  let { title, description } = pr;
  if (pr.platform === 'bitbucket') {
    ({ title, description } = await (await get(bitbucketApi(pr), 'application/json')).json());
  }
  const avoid = await read(session, 'asked:' + pr.key, []);
  const messages = buildMessages({ title, description, diff: prepared.text, count: settings.count, language: settings.language, avoid });
  const attempt = async () => parseQuiz(await chat(settings, messages), prepared.text, settings.count);
  const keepAlive = setInterval(() => chrome.runtime.getPlatformInfo(), 20_000);
  try {
    const questions = await attempt().catch((e) => {
      if (!['errNoJson', 'errFew'].includes(e.key)) throw e;
      return attempt(); // 형식이 틀린 답만 한 번 더 받는다.
    });
    const quiz = { hash, questions, cut: prepared.cut, skipped: prepared.skipped, files: prepared.paths.length };
    await session.set({ ['quiz:' + pr.key]: quiz });
    return publicQuiz(quiz);
  } finally {
    clearInterval(keepAlive);
  }
}

async function grade(pr, answers) {
  const quiz = await read(session, 'quiz:' + pr.key, null);
  if (!quiz) throw new AppError('errExpired');
  const results = quiz.questions.map((q, i) => ({
    correct: answers[i] === q.answer, answer: q.answer, explanation: q.explanation, file: q.file, evidence: q.evidence,
  }));
  const passed = results.every((r) => r.correct);
  await session.remove('quiz:' + pr.key);
  if (passed) {
    await local.set({ ['pass:' + pr.key]: { hash: quiz.hash, at: Date.now() } });
  } else {
    const asked = await read(session, 'asked:' + pr.key, []);
    await session.set({ ['asked:' + pr.key]: [...asked, ...quiz.questions.map((q) => q.question)].slice(-20) });
  }
  return { passed, results };
}

function explain(e) {
  if (e.key) return t(e.key, ...e.args);
  if (e.name === 'TimeoutError') return t('errTimeout');
  return /failed to fetch|fetch failed/i.test(e.message) ? t('errNetwork') : e.message;
}

const HANDLERS = {
  status: (m) => status(m.pr),
  consent: async (m) => {
    await local.set({ ['consent:' + m.pr.repoKey]: (await getSettings()).baseUrl });
    return {};
  },
  quiz: (m) => makeQuiz(m.pr),
  grade: (m) => grade(m.pr, m.answers),
  models: (m) => listModels(m.settings),
  test: async (m) => { await chat(m.settings, [{ role: 'user', content: 'Reply with OK.' }]); return {}; },
  options: () => chrome.runtime.openOptionsPage(),
};

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  const handler = HANDLERS[message?.type];
  // 설정 화면 전용 요청은 웹페이지에 붙은 스크립트에서 받지 않는다.
  if (!handler || (['models', 'test'].includes(message.type) && sender.origin !== location.origin)) return false;
  handler(message).then(
    (data) => reply({ ok: true, data }),
    (e) => reply({ ok: false, error: explain(e) }),
  );
  return true;
});

chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === 'install') chrome.runtime.openOptionsPage();
});
chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage());
