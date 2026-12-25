// セーブの読み込みのテスト（localStorage は置き換える）
import { test } from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = {
  getItem: k => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: k => store.delete(k),
};
const { loadGame, saveGame, SAVE_KEY } = await import('../src/save.js');
const { makeDefaultGame } = await import('../src/game.js');

test('保存して読み込むと同じ状態に戻る', () => {
  const g = makeDefaultGame();
  g.population = 1234.5;
  g.map[3][4].terrain = 'grass';
  g.map[3][4].facility = 'aqueduct';
  g.map[3][4].deck = 3;
  saveGame(g);
  const { game, corrupted } = loadGame();
  assert.equal(corrupted, false);
  assert.equal(game.population, 1234.5);
  assert.equal(game.map[3][4].facility, 'aqueduct');
});

test('古い形（v0.4 まで）のセーブも読める', () => {
  const old = makeDefaultGame();
  const map = old.map.map(r => r.map(({ x, y, elevation, waterLevel, facility, discovered }) => ({ x, y, elevation, waterLevel, facility, discovered })));
  map[2][2].facility = 'city';
  store.set(SAVE_KEY, JSON.stringify({ saveVersion: 1, population: 500, eraIndex: 1, activeTool: 'city', map }));
  const { game } = loadGame();
  assert.equal(game.population, 500);
  assert.equal(game.map[2][2].big, false);
  assert.equal(game.map[2][2].growth, 0);
});

test('壊れたセーブは退避して最初から', () => {
  store.set(SAVE_KEY, '{broken');
  const { game, corrupted } = loadGame();
  assert.equal(corrupted, true);
  assert.equal(game.population, 150);
  assert.equal(store.get(SAVE_KEY + '_corrupted'), '{broken');
});

test('地形・目標・離れていた時間が戻る', () => {
  const g = makeDefaultGame();
  g.map[1][1].terrain = 'forest';
  g.goalIndex = 4;
  saveGame(g);
  const later = Date.now() + 5 * 60 * 1000;
  const { game, awayMs } = loadGame(later);
  assert.equal(game.map[1][1].terrain, 'forest');
  assert.equal(game.goalIndex, 4);
  assert.ok(awayMs >= 5 * 60 * 1000 - 1000);
});

test('川・湖のマスの施設は読み込むときに外す', () => {
  const g = makeDefaultGame();
  Object.assign(g.map[2][2], { terrain: 'lake', facility: 'city' });
  saveGame(g);
  assert.equal(loadGame().game.map[2][2].facility, null);
});
