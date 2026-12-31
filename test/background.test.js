import assert from 'node:assert/strict';
import { test } from 'node:test';
import { install, send } from './chrome-shim.js';
import '../src/background.js';

const pr = { platform: 'github', origin: 'https://github.com', repo: 'o/r', number: '1', repoKey: 'github.com/o/r', key: 'github.com/o/r#1', title: 'T' };
let empty = false;
let line = 'const a = 1;';
let modelCalls = 0;
globalThis.fetch = async (url) => {
  if (url.endsWith('.diff')) return empty ? new Response('') : new Response('diff --git a/x.js b/x.js\n--- a/x.js\n+++ b/x.js\n@@ -1 +1 @@\n+' + line + '\n');
  modelCalls++;
  const questions = [1, 2, 3].map((n) => ({ question: 'Q' + n, options: ['right', 'b', 'c', 'd'], answer: 0, explanation: 'E', file: 'x.js', evidence: line }));
  const text = JSON.stringify({ questions });
  return new Response([text.slice(0, 40), text.slice(40)].map((content) => 'data: ' + JSON.stringify({ choices: [{ delta: { content } }] }) + '\n\n').join('') + 'data: [DONE]\n');
};
const quiz = async () => (await send({ type: 'quiz', pr })).data;
const pick = (z, wrong) => z.questions.map((q, i) => q.options.indexOf(i === wrong ? 'b' : 'right'));

test('동의 → 오답은 막힘 → 전부 정답은 통과 → 새 커밋이면 다시 막힘', async () => {
  assert.equal((await send({ type: 'status', pr })).data.configured, false, '처음에는 AI가 정해져 있지 않다');
  const settings = { provider: 'openai', baseUrl: 'https://api.openai.com/v1', model: 'm', apiKey: 'k' };
  await chrome.storage.local.set({ settings });
  assert.equal(await send({ type: 'test', settings }, 'https://github.com'), undefined, '웹페이지 쪽 요청은 받지 않는다');
  assert.match((await send({ type: 'quiz', pr })).error, /not agreed/);
  assert.equal(modelCalls, 0);
  await send({ type: 'consent', pr, baseUrl: 'https://old.example/v1' });
  assert.match((await send({ type: 'quiz', pr })).error, /not agreed/, '보여준 주소와 설정이 다르면 보내지 않는다');
  await send({ type: 'consent', pr, baseUrl: settings.baseUrl });
  assert.equal(await send({ type: 'grade', pr }, pr.origin), undefined, '웹페이지 쪽에서는 퀴즈를 여는 것만 된다');
  assert.equal(await send({ type: 'gate', pr, action: 'merge' }, 'https://evil.example'), undefined, '다른 사이트의 PR은 열지 않는다');

  let z = await quiz();
  assert.deepEqual(Object.keys(z.questions[0]), ['question', 'options'], '정답은 페이지로 보내지 않는다');
  await quiz();
  assert.equal(modelCalls, 1, '다시 열면 같은 문제를 준다');

  assert.equal((await send({ type: 'grade', pr, id: z.id, answers: pick(z, 2) })).data.passed, false);
  assert.equal((await send({ type: 'status', pr })).data.passed, false);
  const [attempt] = chrome.storage.local.data.history;
  assert.deepEqual([attempt.key, attempt.url, attempt.right, attempt.total], [pr.key, 'https://github.com/o/r/pull/1', 2, 3]);
  assert.deepEqual(attempt.wrong.map((q) => [q.question, q.options[q.mine], q.options[q.answer]]), [['Q3', 'b', 'right']], '틀린 문제만 남긴다');
  await send({ type: 'history', pr });
  assert.equal(chrome.tabs.opened.at(-1), 'chrome-extension://test/src/history.html#' + encodeURIComponent(pr.key));

  z = await quiz();
  assert.equal(z.missed, true);
  assert.deepEqual(z.answers, [], '새 문제에 옛 답을 채우지 않는다');
  assert.equal(modelCalls, 2, '틀리면 새 문제를 만든다');
  assert.equal((await send({ type: 'grade', pr, id: z.id, answers: pick(z) })).data.passed, true);
  assert.equal((await send({ type: 'status', pr })).data.passed, true);

  line = 'const a = 2;';
  const s = (await send({ type: 'status', pr })).data;
  assert.equal(s.passed, false);
  assert.equal(s.stale, true);

  empty = true;
  assert.equal((await send({ type: 'status', pr })).ok, false, '빈 응답을 통과로 보지 않는다');
});

test('만드는 중에 다시 열어도 퀴즈는 하나이고, 지난 퀴즈로는 채점하지 않는다', async () => {
  empty = false;
  line = 'const a = 3;';
  const before = modelCalls;
  const [a, b] = await Promise.all([quiz(), quiz()]);
  assert.equal(modelCalls, before + 1);
  assert.equal(a.id, b.id);
  assert.equal((await send({ type: 'grade', pr, id: 'old', answers: pick(a) })).ok, false);
  assert.equal((await send({ type: 'grade', pr, id: a.id, answers: pick(b) })).data.passed, true);
});

test('제출 전에는 크롬을 껐다 켜도 같은 문제와 고른 답을 주고, 새 문제를 고르면 바꾼다', async () => {
  line = 'const a = 4;';
  const a = await quiz();
  await send({ type: 'draft', pr, id: a.id, answers: [1, null, 2] });
  for (const k in chrome.storage.session.data) delete chrome.storage.session.data[k]; // 크롬 재시작
  const before = modelCalls;
  const b = await quiz();
  assert.equal(modelCalls, before);
  assert.equal(b.id, a.id);
  assert.deepEqual(b.answers, [1, null, 2]);
  const c = (await send({ type: 'quiz', pr, fresh: true })).data;
  assert.equal(modelCalls, before + 1);
  assert.notEqual(c.id, a.id);
  assert.deepEqual(c.answers, []);
  assert.equal((await quiz()).id, c.id);
  line = 'const a = 5;';
  assert.notEqual((await quiz()).id, c.id, '변경 내용이 바뀌면 새 문제를 만든다');
});

test('누르면 그 탭의 사이드 패널을 열고, 못 열면 작은 창으로 연다', async () => {
  assert.equal((await send({ type: 'gate', pr, action: 'merge' })).ok, true);
  assert.deepEqual(chrome.sidePanel.opened, [1]);
  assert.equal(chrome.storage.session.data['gate:1'].action, 'merge');
  assert.deepEqual(chrome.windows.opened, []);
  chrome.sidePanel.broken = true;
  assert.equal((await send({ type: 'gate', pr, action: 'merge' })).ok, true);
  assert.deepEqual(chrome.windows.opened, ['chrome-extension://test/src/panel.html?tab=1']);
});

test('업데이트로 등록이 지워져도 회사용 사이트를 되살린다', async () => {
  const { addSite } = await import('../src/sites.js');
  await addSite('https://git.example.com');
  chrome.scripting.scripts = [];
  install('update');
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(chrome.scripting.scripts.map((s) => s.matches[0]), ['https://git.example.com/*']);
});
