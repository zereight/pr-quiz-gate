import assert from 'node:assert/strict';
import { test } from 'node:test';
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
  assert.equal(d.skipped, 1);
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
