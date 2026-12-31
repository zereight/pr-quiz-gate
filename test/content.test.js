import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';

const src = (f) => readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');

function page() {
  const { window } = new JSDOM('<form onsubmit="return false"><input type="radio" name="e" value="comment"><input type="radio" name="e" value="approve" checked><button type="button">Submit review</button></form>',
    { url: 'https://github.com/o/r/pull/1', runScripts: 'outside-only' });
  const sent = [];
  let listener;
  window.chrome = { i18n: { getMessage: (k) => k }, runtime: { sendMessage: async (m) => { sent.push(m); return { ok: true }; }, onMessage: { addListener: (f) => { listener = f; } } } };
  window.eval(src('detect.js'));
  window.eval(src('content.js'));
  const button = window.document.querySelector('button');
  let clicks = 0;
  button.addEventListener('click', () => { clicks++; });
  const proceed = (extra) => { let ok; listener({ type: 'proceed', key: 'github.com/o/r#1', action: 'approve', ...extra }, {}, (v) => { ok = v; }); return ok; };
  return { window, sent, button, proceed, clicks: () => clicks };
}

test('누르면 막고 패널을 열며, 통과하면 원래 버튼을 한 번만 누른다', () => {
  const p = page();
  p.button.click();
  assert.equal(p.clicks(), 0);
  assert.deepEqual(p.sent.map((m) => [m.type, m.action, m.pr.number]), [['gate', 'approve', '1']]);
  assert.equal(p.proceed(), true);
  assert.equal(p.proceed(), false);
  assert.equal(p.clicks(), 1);
});

test('푸는 동안 버튼이나 페이지가 바뀌었으면 누르지 않는다', () => {
  for (const change of [
    (p) => { p.window.document.querySelector('[value=comment]').checked = true; },
    (p) => { p.button.textContent = 'Something else'; },
    (p) => p.button.remove(),
    (p) => p.window.history.pushState({}, '', '/o/r/pull/2'),
  ]) {
    const p = page();
    p.button.click();
    change(p);
    assert.equal(p.proceed(), false);
    assert.equal(p.clicks(), 0);
  }
});
