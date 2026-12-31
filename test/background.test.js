import assert from 'node:assert/strict';
import { test } from 'node:test';
import { send } from './chrome-shim.js';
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
  await send({ type: 'consent', pr });

  let z = await quiz();
  assert.deepEqual(Object.keys(z.questions[0]), ['question', 'options'], '정답은 페이지로 보내지 않는다');
  await quiz();
  assert.equal(modelCalls, 1, '다시 열면 같은 문제를 준다');

  assert.equal((await send({ type: 'grade', pr, answers: pick(z, 2) })).data.passed, false);
  assert.equal((await send({ type: 'status', pr })).data.passed, false);

  z = await quiz();
  assert.equal(modelCalls, 2, '틀리면 새 문제를 만든다');
  assert.equal((await send({ type: 'grade', pr, answers: pick(z) })).data.passed, true);
  assert.equal((await send({ type: 'status', pr })).data.passed, true);

  line = 'const a = 2;';
  const s = (await send({ type: 'status', pr })).data;
  assert.equal(s.passed, false);
  assert.equal(s.stale, true);

  empty = true;
  assert.equal((await send({ type: 'status', pr })).ok, false, '빈 응답을 통과로 보지 않는다');
});
