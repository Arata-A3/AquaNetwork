// 画面に出る文と変更の記録の決まりのテスト
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = f => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const SOURCES = ['index.html', 'src/App.jsx', 'src/game.js', 'src/save.js', 'src/icons.jsx', 'src/components/GridMap.jsx', 'public/manifest.webmanifest', 'public/version.json'];
// コメントを除いた、画面に出うる文字列
const strings = src => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/ .*$/gm, '');

test('絵文字を使わない', () => {
  for (const f of SOURCES) assert.deepEqual(read(f).match(/\p{Extended_Pictographic}/gu) ?? [], [], f);
});

test('画面の文に全角の括弧を使わない', () => {
  for (const f of SOURCES) assert.deepEqual(strings(read(f)).match(/.*（.*/g) ?? [], [], f);
});

test('変更の記録は短く、追加・変更・修正で終える', () => {
  const v = JSON.parse(read('public/version.json'));
  assert.equal(v.version, v.history[0].version);
  for (const h of v.history) {
    for (const c of h.changes) {
      const text = typeof c === 'string' ? c : c.text;
      assert.ok(text.length <= 30, text);
      if (typeof c === 'string') assert.match(text, /(追加|変更|修正)$/, text);
    }
  }
});
