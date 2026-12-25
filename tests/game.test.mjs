// ゲームの計算のテスト（node --test tests/）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FUNDS_PER_POP, GOALS, GROW_TICKS, MAP_SIZE, TICK_MS, advance, blockReason, canClick, gameReducer, goalHint, makeDefaultGame } from '../src/game.js';

// 全部開拓済み・標高 0・何も置いていない地図から始める（eraIndex: 0 = 第一紀）
function blank(eraIndex = 3, funds = 1e6) {
  const g = makeDefaultGame();
  for (const row of g.map) for (const c of row) Object.assign(c, { elevation: 0, terrain: 'grass', facility: null, discovered: true, waterLevel: 0 });
  return { ...g, eraIndex, population: 0, funds, goalIndex: GOALS.length };
}
const put = (g, x, y, facility, elevation = 0, extra = {}) => Object.assign(g.map[y][x], { facility, elevation, ...extra });
const run = (g, n) => { for (let i = 0; i < n; i++) g = gameReducer(g, { type: 'tick' }); return g; };
const click = (g, tool, x, y) => gameReducer(gameReducer(g, { type: 'selectTool', tool }), { type: 'click', x, y });

test('費用は 1 回だけ引かれる', () => {
  const g = blank();
  assert.equal(click(g, 'channel', 1, 1).funds, g.funds - 10);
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
  assert.equal(click(g, 'lower', 5, 5).funds, g.funds); // 標高 0 は下げられない（お金も減らない）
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
    assert.equal(far.funds, g.funds);
    const near = click(g, 'explore', 6, 6);
    assert.equal(near.funds, g.funds - 200);
    assert.ok([5, 6, 7].every(x => [5, 6, 7].every(y => near.map[y][x].discovered)));
  } finally {
    Math.random = rnd;
  }
});

test('まだ使えない時代の道具は選べない', () => {
  const g = blank(0);
  assert.equal(gameReducer(g, { type: 'selectTool', tool: 'aqueduct' }).activeTool, g.activeTool);
});

test('別のタブで遅れた分は、まとめて流すと 1 回ずつ流したのと同じになる', () => {
  const setup = () => { const g = blank(1, 0); put(g, 1, 1, 'source', 4); put(g, 2, 1, 'city', 0); return g; };
  const one = run(setup(), 200);
  const many = gameReducer(setup(), { type: 'ticks', n: 200 });
  assert.equal(many.population, one.population);
  assert.equal(many.map[1][2].big, one.map[1][2].big);
  const capped = gameReducer(setup(), { type: 'ticks', n: 1e9 });
  assert.ok(Number.isFinite(capped.population));
});

test('長い時間をまとめて進めると、直近の増え方の平均で人口が増える', () => {
  const g = blank(0, 0);
  put(g, 1, 1, 'source', 4);
  put(g, 2, 1, 'city', 0);
  const perTick = (run(g, 500).population - run(g, 400).population) / 100;
  const long = advance(g, 10000);
  assert.ok(Math.abs(long.population - (run(g, 400).population + perTick * 9600)) < 1e-6);
});

test('川は水路なしで隣の低い都市へ水を流す', () => {
  let g = blank(0, 0);
  Object.assign(g.map[5][5], { terrain: 'river', elevation: 2 });
  put(g, 6, 5, 'city', 1);
  put(g, 4, 5, 'city', 3); // 川より高い都市には流れない
  g = run(g, 10);
  assert.ok(g.population > 0);
  assert.equal(g.map[5][4].fed, false);
});

test('ポンプは低い湖から水をくみ上げる', () => {
  let g = blank(2, 0);
  Object.assign(g.map[5][5], { terrain: 'lake', elevation: 0 });
  put(g, 6, 5, 'pump', 2);
  put(g, 7, 5, 'city', 2);
  g = run(g, 20);
  assert.ok(g.population > 0);
});

test('水の上には置けず、森は撤去で切り開くまで置けない', () => {
  let g = blank();
  Object.assign(g.map[3][3], { terrain: 'lake' });
  Object.assign(g.map[4][4], { terrain: 'forest' });
  g = gameReducer(g, { type: 'selectTool', tool: 'channel' });
  assert.equal(canClick(g, 3, 3), false);
  assert.equal(blockReason(g, 3, 3), '水の上には置けません');
  assert.equal(blockReason(g, 4, 4), '森は撤去で切り開けます');
  g = click(g, 'remove', 4, 4);
  assert.equal(g.map[4][4].terrain, 'grass');
  assert.equal(click(g, 'channel', 4, 4).map[4][4].facility, 'channel');
});

test('森の隣の都市は人口の増え方が 1.5 倍', () => {
  const setup = forest => {
    const g = blank(0, 0);
    put(g, 1, 1, 'source', 4);
    put(g, 2, 1, 'city', 0);
    if (forest) g.map[2][2].terrain = 'forest';
    return run(g, 20);
  };
  assert.ok(Math.abs(setup(true).population - 1.5 * setup(false).population) < 1e-9);
});

test('移動を選んでいるときは、押しても置かない', () => {
  const g = gameReducer(blank(), { type: 'selectTool', tool: 'move' });
  assert.equal(canClick(g, 2, 2), false);
});

test('目標を達成すると報酬がもらえ、次の目標へ進む', () => {
  let g = { ...blank(0, 0), goalIndex: 1 }; // 都市に水を届ける
  put(g, 1, 1, 'source', 4);
  put(g, 2, 1, 'city', 0);
  g = run(g, 2); // 1 回目で水が届き、2 回目で達成（次の目標は 1 回に 1 つずつ）
  assert.equal(g.goalIndex, 2);
  assert.equal(g.goalDone.reward, GOALS[1].reward);
  assert.ok(g.funds >= GOALS[1].reward);
});

test('新しい地図には川と湖と森があり、最初の開拓地に水源と川がある', () => {
  for (let i = 0; i < 30; i++) {
    const g = makeDefaultGame();
    const cells = g.map.flat();
    assert.ok(cells.some(c => c.terrain === 'lake'));
    assert.ok(cells.some(c => c.terrain === 'forest'));
    assert.ok(cells.some(c => c.terrain === 'river' && c.discovered));
    assert.equal(g.map[10][10].facility, 'source');
    assert.equal(cells.length, MAP_SIZE * MAP_SIZE);
    // 川は湖へ向かって上らない
    for (const c of cells.filter(c => c.terrain === 'river' || c.terrain === 'lake')) {
      assert.equal(c.facility, null);
    }
  }
});

// 目標の手がかり: 光るマスに道具を置くと、目標に近づく
const goalAt = label => GOALS.findIndex(gl => gl.label === label);
const has = (h, x, y) => h.cells.some(c => c.x === x && c.y === y);

test('最初の目標は水源の隣の低いマスに水路を光らせる', () => {
  const g = { ...blank(0), goalIndex: 0 };
  put(g, 5, 5, 'source', 2, { waterLevel: 10 });
  put(g, 6, 5, null, 3); // 高い所には流れない
  const h = goalHint(g);
  assert.equal(h.tool, 'channel');
  assert.ok(has(h, 4, 5) && has(h, 5, 4));
  assert.ok(!has(h, 6, 5));
  assert.ok(!has(h, 8, 8));
});

test('水道橋の目標は、隣の高い水を受けられる谷のマスを光らせる', () => {
  let g = { ...blank(1), goalIndex: goalAt('水道橋で谷の向こうへ水を渡す') };
  put(g, 1, 5, 'source', 3, { waterLevel: 10 });
  const h = goalHint(g);
  assert.equal(h.tool, 'aqueduct');
  assert.ok(has(h, 2, 5));
  g = run(click(g, 'aqueduct', 2, 5), 5);
  assert.equal(g.goalIndex, goalAt('水道橋で谷の向こうへ水を渡す') + 1);
});

test('大都市の目標は、水の来ていない都市へ伸ばせるマスを光らせる', () => {
  const g = { ...blank(1), goalIndex: goalAt('大都市を育てる') };
  put(g, 1, 1, 'source', 0, { waterLevel: 10 });
  put(g, 3, 1, 'city', 0, { fed: false });
  const h = goalHint(g);
  assert.equal(h.tool, 'channel');
  assert.deepEqual(h.cells, [{ x: 2, y: 1 }]);
});

test('時代の目標には光るマスがない', () => {
  const g = { ...blank(0), goalIndex: goalAt('第二紀に進む') };
  assert.deepEqual(goalHint(g), { tool: null, cells: [] });
});

test('移動を選んでいるときは、霧を押しても開拓しない', () => {
  let g = gameReducer(blank(), { type: 'selectTool', tool: 'move' });
  g.map[5][5].discovered = false;
  assert.equal(canClick(g, 5, 5), false);
  assert.equal(blockReason(g, 5, 5), '');
});

test('建てると資金が減り、人口は減らない', () => {
  const g = { ...blank(0, 100), population: 500 };
  const r = click(g, 'city', 3, 3);
  assert.equal(r.funds, 50);
  assert.equal(r.population, 500);
  assert.equal(blockReason({ ...g, funds: 10, activeTool: 'city' }, 4, 4), '資金が足りません');
});

test('資金は人口に応じて入る', () => {
  const g = { ...blank(0, 0), population: 1000 };
  const r = run(g, 10);
  assert.ok(Math.abs(r.funds - 1000 * FUNDS_PER_POP * (TICK_MS / 1000) * 10) < 1e-9);
});

test('長い時間をまとめて進めても、資金は 1 回ずつ流したのに近い', () => {
  const g = blank(0, 0);
  put(g, 1, 1, 'source', 4);
  put(g, 2, 1, 'city', 0);
  const exact = run(g, 3000);
  const fast = advance(g, 3000);
  assert.ok(Math.abs(fast.funds - exact.funds) / exact.funds < 0.01);
});

test('時代の目標には時代の印がある', () => {
  assert.ok(GOALS.filter(gl => gl.label.endsWith('紀に進む')).every(gl => gl.era));
});
