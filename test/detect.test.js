// 실제 사이트의 버튼 구조를 본떠 승인·머지만 잡는지 본다(GitHub 배포 코드와 GitLab 소스에서 2026-12-31 확인).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import '../src/detect.js';

const { gatedButton, gatedShortcut } = globalThis.PRQuizDetect;
const dom = (html) => new JSDOM('<body>' + html).window.document;
const hint = '<span data-component="trailingVisual"><kbd><span>command</span><span>⌘</span><span>enter</span></kbd></span>';
const review = (checked) => '<div role="dialog"><textarea></textarea>' + ['comment', 'approve', 'request_changes'].map((v) =>
  '<label><input type="radio" name="reviewEvent" value="' + v + '"' + (v === checked ? ' checked' : '') + '>' + v + '</label>').join('') +
  '<button id="b"><span data-component="buttonContent"><span data-component="text"><div>Submit <span>review</span></div></span>' + hint + '</span></button></div>';
const click = (platform, html) => gatedButton(dom(html).getElementById('b'), platform)?.action ?? null;
const enter = (platform, html) => gatedShortcut(dom(html).querySelector('textarea'), platform)?.action ?? null;

test('GitHub 새 리뷰 창: 승인일 때만 클릭과 단축키를 막는다', () => {
  assert.equal(click('github', review('approve')), 'approve');
  assert.equal(enter('github', review('approve')), 'approve');
  for (const v of ['comment', 'request_changes']) {
    assert.equal(click('github', review(v)), null);
    assert.equal(enter('github', review(v)), null);
  }
  assert.equal(click('github', '<button id="b"><span>Submit review</span><span>Review</span></button>'), null, '창을 여는 버튼');
});

test('제출 버튼이 선택지와 다른 묶음에 있어도 코멘트는 막지 않는다', () => {
  const split = (v) => review(v).replace('<button', '<form><button').replace('</button>', '</button></form>');
  assert.equal(click('github', split('comment')), null);
  assert.equal(click('github', split('approve')), 'approve');
});

test('GitHub 머지 버튼', () => {
  const yes = ['Merge pull request', 'Squash and merge', 'Rebase and merge', 'Confirm merge', 'Confirm squash and merge', 'Merge stack', 'Squash and merge stack', 'Enqueue stack', 'Enqueue pull request',
    'Confirm enqueue stack', 'Queue and force solo merge', 'Bypass rules and merge', 'Bypass rules and merge (squash)', 'Confirm bypass rules and merge', 'Enable auto-merge', 'Enable auto-merge (squash)', 'Confirm auto-merge', 'Merge when ready', 'Add to merge queue'];
  const no = ['Close pull request', 'Comment', 'Disable auto-merge', 'Remove from queue', 'Update branch', 'Select merge method', 'Update with merge commit', 'Cancel', 'Merge conflicts', 'Approve workflows to run', 'Ready for review'];
  for (const s of yes) assert.equal(click('github', '<button id="b">' + s + '</button>'), 'merge', s);
  for (const s of no) assert.equal(click('github', '<button id="b">' + s + '</button>'), null, s);
});

test('GitHub 단축키: 머지 설명 칸은 막고 일반 댓글은 막지 않는다', () => {
  const confirm = '<div><input><textarea></textarea><button>Cancel</button><button>Confirm merge</button></div>';
  assert.equal(enter('github', '<div>' + confirm + '</div><div><textarea></textarea><button>Comment</button></div>'), 'merge');
  assert.equal(enter('github', '<div><textarea></textarea><button>Comment</button></div>' + confirm), null);
  assert.equal(enter('github', '<div><textarea></textarea><button>Comment</button></div><button>Merge pull request</button>'), null);
});

test('GitLab', () => {
  const b = (id, text, cls = '') => '<button id="b" data-testid="' + id + '" class="' + cls + '">' + text + '</button>';
  assert.equal(click('gitlab', b('approve-button', '승인하기', 'btn-confirm')), 'approve');
  assert.equal(click('gitlab', b('approve-button', 'Genehmigung widerrufen', 'btn-default')), null);
  assert.equal(click('gitlab', b('merge-button', 'Zusammenführen')), 'merge');
  assert.equal(click('gitlab', '<li data-testid="mt-merge-now-restart-button"><button id="b">Merge now and restart train</button></li>'), 'merge');
  assert.equal(click('gitlab', b('process-merge-train', 'x')), 'merge');
  const form = (cmd, id = 'comment-button') => '<form><button data-testid="preview-toggle"' + (id === 'preview' ? ' id="b"' : '') + '>Preview</button><textarea>' + cmd + '</textarea>' + (id === 'preview' ? '' : b(id, 'Comment')) + '</form>';
  assert.equal(click('gitlab', form('LGTM\n/approve')), 'approve');
  assert.equal(click('gitlab', form('/submit_review approve')), 'approve');
  assert.equal(click('gitlab', form('/merge', 'start-review-button')), 'merge');
  assert.equal(click('gitlab', form('please /approve this')), null);
  assert.equal(click('gitlab', form('/unapprove')), null);
  assert.equal(click('gitlab', form('/approve', 'preview')), null, '미리보기는 막지 않는다');
  const hit = gatedShortcut(dom(form('/approve')).querySelector('textarea'), 'gitlab');
  assert.equal(hit.button.dataset.testid, 'comment-button');
});

test('Bitbucket', () => {
  for (const [s, want] of [['Approve', 'approve'], ['Merge', 'merge'], ['Add to merge queue', 'merge'], ['Unapprove', null], ['Request changes', null], ['Finish review', null]]) {
    assert.equal(click('bitbucket', '<button id="b">' + s + '</button>'), want, s);
  }
});
