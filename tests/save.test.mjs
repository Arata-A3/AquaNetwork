// セーブの読み込みのテスト（localStorage は置き換える）
import { test } from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = {
  getItem: k => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: k => store.delete(k),
};
const { clearSave, exportCode, importCode, loadGame, saveGame, SAVE_KEY } = await import('../src/save.js');
const { GOALS, LANDS, goalsOf, makeDefaultGame } = await import('../src/game.js');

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
  store.delete(SAVE_KEY + '_backup'); // 予備も無いとき
  store.set(SAVE_KEY, '{broken');
  const { game, corrupted } = loadGame();
  assert.equal(corrupted, true);
  assert.equal(game.funds, 150);
  assert.equal(store.get(SAVE_KEY + '_corrupted'), '{broken');
});

test('地形・目標が戻る', () => {
  const g = makeDefaultGame();
  g.map[1][1].terrain = 'forest';
  g.goalIndex = 4;
  saveGame(g);
  const { game } = loadGame();
  assert.equal(game.map[1][1].terrain, 'forest');
  assert.equal(game.goalIndex, 4);
});

test('川・湖のマスの施設は読み込むときに外す', () => {
  const g = makeDefaultGame();
  Object.assign(g.map[2][2], { terrain: 'lake', facility: 'city' });
  saveGame(g);
  assert.equal(loadGame().game.map[2][2].facility, null);
});

test('資金の無い前の版のセーブは、人口と同じ数を資金として引き継ぐ', () => {
  const old = makeDefaultGame();
  store.set(SAVE_KEY, JSON.stringify({ saveVersion: 3, population: 777, eraIndex: 0, activeTool: 'city', map: old.map, goalIndex: 2 }));
  const { game } = loadGame();
  assert.equal(game.population, 777);
  assert.equal(game.funds, 777);
});

test('主が壊れていたら予備から戻し、壊れた分は残す', () => {
  store.clear();
  const g = makeDefaultGame();
  g.funds = 4321;
  saveGame(g);
  store.set(SAVE_KEY, '{broken');
  const r = loadGame();
  assert.equal(r.restored, true);
  assert.equal(r.game.funds, 4321);
  assert.equal(store.get(SAVE_KEY + '_corrupted'), '{broken');
  assert.ok(JSON.parse(store.get(SAVE_KEY)).funds === 4321);
});

test('主も予備も無いときは初期状態（副を探す印が付く）', () => {
  store.clear();
  const r = loadGame();
  assert.equal(r.fresh, true);
  assert.equal(r.restored, false);
});

test('前の版のセーブは、更新前の記録として残す', () => {
  store.clear();
  store.set(SAVE_KEY, JSON.stringify({ saveVersion: 4, appVersion: '0.9', population: 1, funds: 1, eraIndex: 0, map: makeDefaultGame().map }));
  loadGame();
  assert.ok(store.get(SAVE_KEY + '_before_update'));
});

test('セーブコードで書き出して読み込むと同じ状態に戻る', () => {
  const g = makeDefaultGame();
  g.population = 2500;
  g.funds = 99;
  g.goalIndex = 5;
  const code = exportCode(g);
  assert.ok(code.startsWith('AQUANET1:'));
  const back = importCode(`  ${code}
`);
  assert.equal(back.population, 2500);
  assert.equal(back.funds, 99);
  assert.equal(back.goalIndex, 5);
  assert.throws(() => importCode('AQUANET1:xxxx'));
  assert.throws(() => importCode('hello'));
});

test('強化・研究・知恵を保存し、前の版の目標の番号を直す', () => {
  const g = makeDefaultGame();
  g.map[10][11] = { ...g.map[10][11], terrain: 'grass', facility: 'city', level: 3 };
  g.research.trade = 2;
  g.legacy = 7;
  g.runs = 1;
  const back = importCode(exportCode(g));
  assert.equal(back.map[10][11].level, 3);
  assert.equal(back.research.trade, 2);
  assert.equal(back.legacy, 7);
  assert.equal(back.runs, 1);
  const old = JSON.stringify({ saveVersion: 4, population: 1, funds: 1, eraIndex: 2, goalIndex: 10, map: makeDefaultGame().map });
  assert.equal(importCode(old).goalIndex, 13); // 足した 2 つと、草原の目標 1 つ分
  const early = JSON.stringify({ saveVersion: 4, population: 1, funds: 1, eraIndex: 0, goalIndex: 3, map: makeDefaultGame().map });
  assert.equal(importCode(early).goalIndex, 3);
});

test('土地の目標が無かった版のセーブは、同じ目標を指す番号に直す', () => {
  for (const land of LANDS.map(l => l.id)) {
    for (const base of [0, 5, 12, 20, GOALS.length]) {
      const raw = JSON.stringify({ saveVersion: 5, population: 1, funds: 1, eraIndex: 0, goalIndex: base, land, map: makeDefaultGame().map });
      const g = importCode(raw);
      if (base < GOALS.length) assert.equal(goalsOf(land)[g.goalIndex], GOALS[base], `${land} ${base}`);
      else assert.equal(g.goalIndex, goalsOf(land).length);
    }
  }
  // 新しい版のセーブはそのまま
  const g = makeDefaultGame(Math.random, 'desert');
  g.goalIndex = 6;
  assert.equal(importCode(exportCode(g)).goalIndex, 6);
});

test('土地の種類を保存し、無い・知らない値は草原にする', () => {
  const g = makeDefaultGame(Math.random, 'marsh');
  assert.equal(importCode(exportCode(g)).land, 'marsh');
  const map = makeDefaultGame().map;
  assert.equal(importCode(JSON.stringify({ saveVersion: 5, population: 1, funds: 1, map })).land, 'meadow');
  assert.equal(importCode(JSON.stringify({ saveVersion: 5, population: 1, funds: 1, map, land: 'moon' })).land, 'meadow');
});

test('やり直しで主・予備・壊れた分を全部消す', async () => {
  saveGame(makeDefaultGame());
  store.set(SAVE_KEY + '_corrupted', 'x');
  await clearSave();
  assert.equal([...store.keys()].filter(k => k.startsWith(SAVE_KEY)).length, 0);
});

test('続いている出来事と次の出来事までの回数を保存し、おかしな値は直す', () => {
  const g = makeDefaultGame();
  g.event = { id: 'drought', left: 50 };
  g.eventIn = 321;
  g.seed = 12345;
  const back = importCode(exportCode(g));
  assert.deepEqual(back.event, { id: 'drought', left: 50 });
  assert.equal(back.eventIn, 321);
  assert.equal(back.seed, 12345);
  const bad = JSON.stringify({ saveVersion: 6, population: 1, funds: 1, map: makeDefaultGame().map, event: { id: 'trader', left: 5 }, eventIn: -3 });
  const b = importCode(bad);
  assert.equal(b.event, null);
  assert.equal(b.eventIn, 1);
});

test('人口と資金の移り変わりを保存し、おかしな点は捨てる', () => {
  const g = makeDefaultGame();
  g.history = { every: 40, since: 3, t: 1000, pts: [[0, 0], [5, 10], [20, 30]] };
  assert.deepEqual(importCode(exportCode(g)).history, g.history);
  const bad = JSON.stringify({ saveVersion: 6, population: 7, funds: 8, map: makeDefaultGame().map, history: { every: 20, pts: [[1, 'x'], [-1, 2], [3, 4]] } });
  assert.deepEqual(importCode(bad).history.pts, [[3, 4]]);
  // 記録の無い前の版のセーブは今の値から始める
  const old = JSON.stringify({ saveVersion: 6, population: 7, funds: 8, map: makeDefaultGame().map });
  assert.deepEqual(importCode(old).history, { every: 20, since: 0, t: 0, pts: [[7, 8]] });
});
