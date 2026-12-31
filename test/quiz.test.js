import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chat } from '../src/ai.js';
import { maskSecrets, parseQuiz, prepareDiff } from '../src/quiz.js';
import '../src/detect.js';

const file = (path, body) => 'diff --git a/' + path + ' b/' + path + '\n--- a/' + path + '\n+++ b/' + path + '\n@@ -1 +1 @@\n' + body + '\n';
const q = (over = {}) => ({ question: 'Q', options: ['a', 'b', 'c', 'd'], answer: 1, explanation: 'E', file: 'x.js', evidence: 'const a = 1;', ...over });

test('세 사이트의 PR 주소를 알아본다', () => {
  const { parsePr } = globalThis.PRQuizDetect;
  assert.equal(parsePr('https://github.com/o/r/pull/12/files#x').key, 'github.com/o/r#12');
  assert.equal(parsePr('https://gitlab.com/g/sub/r/-/merge_requests/3/diffs').key, 'gitlab.com/g/sub/r#3');
  assert.equal(parsePr('https://bitbucket.org/w/r/pull-requests/7/diff').key, 'bitbucket.org/w/r#7');
  assert.equal(parsePr('https://github.com/o/r/pulls'), null);
});

test('잠금 파일은 빼고, 큰 파일만 자르고, 자른 개수를 알린다', () => {
  const d = prepareDiff(file('package-lock.json', '+x') + file('a.js', '+small') + file('b.js', '+' + 'y'.repeat(5000)), 1000);
  assert.deepEqual(d.paths, ['a.js', 'b.js']);
  assert.deepEqual(d.skipped, ['package-lock.json']);
  assert.equal(d.cut, 1);
  assert.match(d.text, /\+small/);
  assert.ok(d.text.length <= 1001);
});

test('vendor와 dist의 변경도 퀴즈 대상이다', () => {
  assert.deepEqual(prepareDiff(file('vendor/a.js', '+x') + file('dist/b.js', '+y')).paths, ['vendor/a.js', 'dist/b.js']);
});

test('토큰과 개인 키를 가린다', () => {
  const t = maskSecrets('a=ghp_' + 'a'.repeat(36) + ' b=glpat-' + 'b'.repeat(20) + '\n-----BEGIN RSA PRIVATE KEY-----\n+abc\n-----END RSA PRIVATE KEY-----');
  assert.doesNotMatch(t, /ghp_|glpat|abc/);
});

test('근거가 diff에 없는 문제는 버리고, 섞은 뒤에도 정답이 맞다', () => {
  const diff = file('x.js', '+const a = 1;');
  const raw = '설명 ' + JSON.stringify({ questions: [q({ evidence: 'const zzz = 9;' }), q({ question: 'keep' })] });
  const [only] = parseQuiz(raw, diff, 1);
  assert.equal(only.question, 'keep');
  assert.equal(only.options[only.answer], 'b');
  assert.throws(() => parseQuiz(raw, diff, 2), { key: 'errFew', args: [1, 2] });
});

test('END 없는 개인 키 표시가 뒤 파일을 지우지 않는다', () => {
  const marker = "'-----BEGIN " + "PRIVATE KEY-----'";
  const d = prepareDiff(file('a.js', '+if (k.includes(' + marker + ')) x();') + file('b.js', '+keepMe();'));
  assert.match(d.text, /keepMe/);
});

test('흔한 비밀 값을 가리고 일반 주소는 둔다', () => {
  const t = maskSecrets(['ASIA' + 'A'.repeat(16), 'sk_live_' + 'a'.repeat(24), 'npm_' + 'a'.repeat(36), 'aws_secret_access_key = ' + 'k'.repeat(40), 'postgres://me:hunter22@db/x', 'http://localhost:3000/a@b'].join('\n'));
  assert.doesNotMatch(t, /ASIA|sk_live|npm_a|kkkk|hunter22/);
  assert.match(t, /http:\/\/localhost:3000\/a@b/);
});

test('실행되는 생성 파일은 묻고, 바이너리와 가짜 경로는 숨기지 않는다', () => {
  const d = prepareDiff(file('.github/workflows/deploy.generated.yml', '+run: x') + 'diff --git a/x.jar b/x.jar\nindex 1..2\nBinary files a/x.jar and b/x.jar differ\n' + file('r.js', '+++ b/x.lock') + file('s.js', '+a\rdiff --git a/y.lock b/y.lock'));
  assert.deepEqual(d.paths, ['.github/workflows/deploy.generated.yml', 'r.js', 's.js']);
  assert.deepEqual(d.skipped, ['x.jar']);
});

test('답 앞에 생각을 적어도 문제를 읽는다', () => {
  assert.equal(parseQuiz('<think>use {x}</think>' + JSON.stringify({ questions: [q()] }), file('x.js', '+const a = 1;'), 1).length, 1);
});

test('답 속의 [DONE] 글자를 끝으로 보지 않는다', async () => {
  const real = globalThis.fetch;
  globalThis.fetch = async () => new Response(['a', ' [DONE] ', 'b'].map((content) => 'data: ' + JSON.stringify({ choices: [{ delta: { content } }] })).join('\n\n') + '\n\ndata:\n\ndata: [DONE]\n');
  assert.equal(await chat({ baseUrl: 'https://x', model: 'm' }, []), 'a [DONE] b');
  globalThis.fetch = real;
});
