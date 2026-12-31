import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';

const dir = new URL('../_locales/', import.meta.url);
const load = (l) => JSON.parse(readFileSync(new URL(l + '/messages.json', dir)));
const slots = (s) => (s.match(/\$\d/g) || []).sort().join();
const en = load('en');

test('모든 언어에 같은 문구와 같은 빈칸($1)이 있다', () => {
  for (const l of readdirSync(dir)) {
    const m = load(l);
    assert.deepEqual(Object.keys(m).sort(), Object.keys(en).sort(), l);
    for (const k in en) {
      assert.ok(m[k].message.trim(), l + ' ' + k);
      assert.equal(slots(m[k].message), slots(en[k].message), l + ' ' + k);
    }
    assert.ok(m.appDesc.message.length <= 132, l + ': 크롬의 설명 길이 제한');
  }
});
