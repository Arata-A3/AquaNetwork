// ゲームの計算のテスト（node --test tests/）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GROW_TICKS, gameReducer, makeDefaultGame } from '../src/game.js';

// 全部開拓済み・標高 0・何も置いていない地図から始める（eraIndex: 0 = 第一紀）
function blank(eraIndex = 3, population = 1e6) {
  const g = makeDefaultGame();
  for (const row of g.map) for (const c of row) Object.assign(c, { elevation: 0, facility: null, discovered: true, waterLevel: 0 });
  return { ...g, eraIndex, population };
}
const put = (g, x, y, facility, elevation = 0, extra = {}) => Object.assign(g.map[y][x], { facility, elevation, ...extra });
const run = (g, n) => { for (let i = 0; i < n; i++) g = gameReducer(g, { type: 'tick' }); return g; };
const click = (g, tool, x, y) => gameReducer(gameReducer(g, { type: 'selectTool', tool }), { type: 'click', x, y });

test('費用は 1 回だけ引かれる', () => {
  const g = blank();
  assert.equal(click(g, 'channel', 1, 1).population, g.population - 10);
});

test('水道橋なら谷をまたいで高台の都市へ届く（水路では届かない）', () => {
  const build = tool => {
    let g = blank(1);
    put(g, 1, 5, 'source', 4);
    put(g, 6, 5, 'city', 3);
    // 2..5 は標高 0 の谷
    for (let x = 2; x <= 5; x++) g = click(g, tool, x, 5);
    return run({ ...g, population: 0 }, 30);
  };
  assert.equal(build('channel').population, 0);
  assert.ok(build('aqueduct').population > 0);
  assert.equal(build('aqueduct').map[5][2].deck, 4);
});

test('貯水池は水を 30 までためられる', () => {
  const g = blank(1);
  put(g, 1, 1, 'source', 4);
  const r = run(click(g, 'reservoir', 2, 1), 200);
  assert.ok(r.map[1][2].waterLevel > 10);
  assert.ok(r.map[1][2].waterLevel <= 30);
});

test('第二紀からは、水が届き続けた都市が大都市に育ち、増え方が 2 倍になる', () => {
  const setup = era => { const g = blank(era, 0); put(g, 1, 1, 'source', 4); put(g, 2, 1, 'city', 0); return g; };
  const grown = run(setup(0), GROW_TICKS + 5);
  assert.equal(grown.map[1][2].big, false); // 第一紀では育たない
  const g2 = run(setup(0), GROW_TICKS + 5);
  const before = g2.population;
  assert.ok(run(g2, 10).population - before > 0);
  const big = run(setup(1), GROW_TICKS + 5);
  assert.equal(big.map[1][2].big, true);
  const a = run(grown, 10), b = run(big, 10);
  assert.ok(Math.abs((b.population - big.population) - 2 * (a.population - grown.population)) < 1e-9);
});

test('盛り土・掘削で標高が変わり、掘削で岩山を削れる', () => {
  let g = blank();
  g = click(g, 'raise', 3, 3);
  assert.equal(g.map[3][3].elevation, 1);
  g = click(g, 'lower', 3, 3);
  assert.equal(g.map[3][3].elevation, 0);
  put(g, 4, 4, 'rock', 4);
  g = click(g, 'lower', 4, 4);
  assert.equal(g.map[4][4].facility, null);
  assert.equal(g.map[4][4].elevation, 3);
  assert.equal(click(g, 'lower', 5, 5).population, g.population); // 標高 0 は下げられない（お金も減らない）
});

test('降雨装置は水路がなくても周りの都市へ水を届ける', () => {
  let g = blank(3, 0);
  put(g, 10, 10, 'rain');
  put(g, 12, 12, 'city', 2); // 2 マス先（5×5 の内側）
  put(g, 13, 13, 'city', 2); // 3 マス先（外側）
  g = run(g, 20);
  assert.ok(g.population > 0);
  assert.equal(g.map[13][13].waterLevel, 0);
});

test('一斉開拓は 3×3 をまとめて開き、開拓地に接していないとできない', () => {
  const rnd = Math.random;
  Math.random = () => 0.99; // 岩山にしない
  try {
    let g = blank();
    for (const row of g.map) for (const c of row) c.discovered = c.x < 5;
    const far = click(g, 'explore', 15, 15);
    assert.equal(far.population, g.population);
    const near = click(g, 'explore', 6, 6);
    assert.equal(near.population, g.population - 200);
    assert.ok([5, 6, 7].every(x => [5, 6, 7].every(y => near.map[y][x].discovered)));
  } finally {
    Math.random = rnd;
  }
});

test('まだ使えない時代の道具は選べない', () => {
  const g = blank(0);
  assert.equal(gameReducer(g, { type: 'selectTool', tool: 'aqueduct' }).activeTool, g.activeTool);
});

test('別のタブで遅れた分は、まとめて流すと 1 回ずつ流したのと同じになる（上限は 1 時間分）', () => {
  const setup = () => { const g = blank(1, 0); put(g, 1, 1, 'source', 4); put(g, 2, 1, 'city', 0); return g; };
  const one = run(setup(), 200);
  const many = gameReducer(setup(), { type: 'ticks', n: 200 });
  assert.equal(many.population, one.population);
  assert.equal(many.map[1][2].big, one.map[1][2].big);
  const capped = gameReducer(setup(), { type: 'ticks', n: 1e9 });
  assert.ok(Number.isFinite(capped.population));
});
