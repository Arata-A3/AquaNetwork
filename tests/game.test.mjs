// ゲームの計算のテスト（node --test tests/）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  FUNDS_PER_GAIN, GOALS as BASE_GOALS, goalsOf, cityGain as gainOfCity, GROW_TICKS, MAP_SIZE, MAX_CITY_LEVEL, RESEARCH, TICK_MS, advance, blockReason, canClick, gameReducer, goalHint,
  EVENTS, HISTORY_MAX, LANDS, historySeries, recordHistory, timeText, landChoices, legacyGain, makeDefaultGame, stepEvent, tick, researchCost, toolCost, TOOLS, upgradeCost,
} from '../src/game.js';

// 草原の目標の並び（土地の目標が入っている）
const GOALS = goalsOf('meadow');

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

test('一斉開拓が使えないときは、理由を言い分ける', () => {
  let g = blank();
  for (const row of g.map) for (const c of row) c.discovered = c.x < 5;
  g = { ...g, activeTool: 'explore' };
  assert.equal(blockReason(g, 2, 2), '霧のマスの上で使えます');
  assert.equal(blockReason(g, 15, 15), '開拓した土地の隣で使えます');
});

test('強化の値段は、渡した書き方で示す', () => {
  const g = { ...blank(3, 0), activeTool: 'upgrade' };
  put(g, 3, 3, 'city', 0, { level: 30 });
  assert.equal(blockReason(g, 3, 3, n => `[${n}]`), `強化に資金 [${upgradeCost(g, 30)}] が要ります`);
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

test('資金は増えた人口に応じて入り、人口が多いだけでは入らない', () => {
  assert.equal(run({ ...blank(0, 0), population: 1000 }, 10).funds, 0);
  const g = blank(0, 0);
  put(g, 1, 1, 'source', 4);
  put(g, 2, 1, 'city', 0);
  const r = run(g, 10);
  assert.ok(r.population > 0);
  assert.ok(Math.abs(r.funds - r.population * FUNDS_PER_GAIN) < 1e-9);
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

// 水源の隣の都市が 10 回で増やす人口
const cityGain = (g, extra = {}) => {
  put(g, 1, 1, 'source', 4);
  put(g, 2, 1, 'city', 0, extra);
  const a = run(g, 5);
  return run(a, 10).population - a.population;
};

test('強化した都市は 1 段ごとに増え方が 1.5 倍、値段は 3 倍になる', () => {
  const base = cityGain(blank(0, 0));
  assert.ok(Math.abs(cityGain(blank(0, 0), { level: 2 }) - base * 2.25) < 1e-9);
  let g = blank(1, 1e6);
  put(g, 2, 2, 'city', 0);
  g = click(g, 'upgrade', 2, 2);
  assert.equal(g.map[2][2].level, 1);
  assert.equal(g.funds, 1e6 - upgradeCost(g, 0));
  assert.equal(upgradeCost(g, 1), upgradeCost(g, 0) * 3);
  // 都市でないマス・最大の都市は強化できない
  assert.equal(click(g, 'upgrade', 3, 3).funds, g.funds);
  put(g, 4, 4, 'city', 0, { level: MAX_CITY_LEVEL });
  assert.equal(click(g, 'upgrade', 4, 4).map[4][4].level, MAX_CITY_LEVEL);
  // 第一紀では使えない
  assert.equal(click(blank(0), 'upgrade', 2, 2).activeTool, 'channel');
});

test('研究は第二紀から、資金を払って段階を上げる', () => {
  const r = RESEARCH.find(t => t.id === 'cheap');
  assert.equal(gameReducer(blank(0), { type: 'research', id: 'cheap' }).research.cheap, 0);
  const g = gameReducer(blank(1, 1e6), { type: 'research', id: 'cheap' });
  assert.equal(g.research.cheap, 1);
  assert.equal(g.funds, 1e6 - researchCost(r, 0));
  // 建設の工夫で費用が 10% 下がる
  assert.equal(click(g, 'source', 5, 5).funds, g.funds - 90);
  // 資金が足りなければ進まない
  assert.equal(gameReducer(blank(1, 0), { type: 'research', id: 'cheap' }).research.cheap, 0);
});

test('交易で資金が多く入り、湧き水で水源の水が増える', () => {
  const g = blank(1, 0);
  put(g, 1, 1, 'source', 4);
  put(g, 2, 1, 'city', 0);
  const plain = run(g, 10).funds;
  const traded = run({ ...g, research: { ...g.research, trade: 2 } }, 10).funds;
  assert.ok(plain > 0);
  assert.ok(Math.abs(traded - plain * 1.5) < 1e-9);
  const w = blank(1, 0);
  put(w, 1, 1, 'source', 0, { waterLevel: 0 });
  assert.equal(run(w, 1).map[1][1].waterLevel, 3);
  assert.equal(run({ ...w, research: { ...w.research, spring: 2 } }, 1).map[1][1].waterLevel, 5);
});

test('淡水化プラントは高さに関係なく水を送る', () => {
  const g = blank(4, 0);
  put(g, 1, 1, 'plant', 0);
  put(g, 2, 1, 'city', 3);
  assert.ok(run(g, 5).population > 0);
});

test('送水塔は離れていても水を分け合う', () => {
  const g = blank(5, 0);
  put(g, 1, 1, 'source', 4);
  put(g, 2, 1, 'hub', 0);
  put(g, 15, 15, 'hub', 0);
  put(g, 16, 15, 'city', 0);
  const r = run(g, 30);
  assert.ok(r.map[15][15].waterLevel > 0);
  assert.ok(r.population > 0);
});

test('新天地へ移ると最初からになり、知恵で人口の増え方が上がる', () => {
  assert.equal(legacyGain({ ...blank(2), population: 1e6 }), 0); // 第四紀より前はもらえない
  const g = { ...blank(3, 5e6), population: 1e6, research: { ...blank(3).research, trade: 3 } };
  assert.equal(legacyGain(g), 10);
  const land = landChoices(g)[0].id;
  const n = gameReducer(g, { type: 'newland', land });
  assert.equal(n.land, land);
  assert.equal(n.legacy, 10);
  assert.equal(n.runs, 1);
  assert.equal(n.population, 0);
  assert.equal(n.funds, 150);
  assert.equal(n.eraIndex, 0);
  assert.equal(n.goalIndex, 0);
  assert.equal(n.research.trade, 0);
  const base = cityGain(blank(0, 0));
  assert.ok(Math.abs(cityGain({ ...blank(0, 0), legacy: 10 }) - base * 2) < 1e-9);
  // もらえる知恵が無ければ移れない
  const early = blank(1);
  assert.equal(gameReducer(early, { type: 'newland', land }), early);
  // 候補にない土地へは移れない
  assert.equal(gameReducer(g, { type: 'newland', land: 'meadow' }), g);
});

test('新天地の候補は今の土地を除いた 3 つで、開き直しても変わらない', () => {
  const g = { ...blank(3), runs: 2, land: 'desert' };
  const a = landChoices(g).map(l => l.id);
  assert.equal(a.length, 3);
  assert.ok(!a.includes('desert'));
  assert.deepEqual(landChoices({ ...g }).map(l => l.id), a);
  // 移った回数が変わると候補も変わる（いくつかの回数のうち、どこかで違う）
  assert.ok([3, 4, 5, 6].some(runs => landChoices({ ...g, runs }).map(l => l.id).join() !== a.join()));
});

test('どの土地の地図にも、最初の水源・川・そばの森があり、最初の開拓地は水でない', () => {
  for (const { id } of LANDS) {
    for (let i = 0; i < 20; i++) {
      const g = makeDefaultGame(Math.random, id);
      const cells = g.map.flat();
      const start = cells.filter(c => c.discovered);
      assert.equal(g.map[10][10].facility, 'source', id);
      assert.ok(start.some(c => c.terrain === 'river'), id);
      assert.ok(start.some(c => c.terrain === 'forest'), id);
      assert.ok(start.filter(c => c.terrain === 'grass').length >= 16, id);
      if (id === 'island') assert.ok(cells.filter(c => c.terrain === 'lake').length > 100);
      if (id === 'desert') assert.equal(cells.filter(c => c.terrain === 'lake').length, 0);
      if (id === 'marsh') assert.ok(cells.filter(c => c.terrain === 'lake').length >= 10);
    }
  }
});

test('土地の種類で、人口の増え方・蒸発・開拓の費用・高台の増え方が変わる', () => {
  const at = land => ({ ...blank(0, 1000), land });
  const c = { elevation: 2, big: false, level: 0, x: 0, y: 0 };
  const base = gainOfCity(at('meadow'), c);
  assert.ok(Math.abs(gainOfCity(at('desert'), c) - base * 1.3) < 1e-9);
  assert.ok(Math.abs(gainOfCity(at('marsh'), c) - base * 0.8) < 1e-9);
  assert.ok(gainOfCity(at('mountain'), c) > base);
  // 霧の開拓は島だと半額
  for (const [land, cost] of [['meadow', 30], ['island', 15]]) {
    const g = at(land);
    g.map[0][1].discovered = false;
    assert.equal(gameReducer(g, { type: 'click', x: 1, y: 0 }).funds, 1000 - cost);
  }
  // 砂漠は蒸発が多い
  const dry = land => {
    const g = at(land);
    put(g, 3, 3, 'channel', 0, { waterLevel: 5 });
    return gameReducer(g, { type: 'tick' }).map[3][3].waterLevel;
  };
  assert.ok(dry('desert') < dry('meadow'));
});

test('水源は 2 つ目から置くたびに値上がりする', () => {
  const tool = TOOLS.find(t => t.id === 'source');
  let g = blank(1, 1e6);
  assert.equal(toolCost(g, tool), tool.cost);
  g = click(g, 'source', 1, 1);
  assert.equal(toolCost(g, tool), tool.cost);
  g = click(g, 'source', 5, 5);
  assert.equal(toolCost(g, tool), Math.round(tool.cost * 1.8));
  // 次の 1 つは今の値段で引かれる
  assert.equal(click(g, 'source', 9, 9).funds, g.funds - toolCost(g, tool));
});

test('1 手戻すと、置いた物が消えて費用が戻る。なぞって置いた分はまとめて戻る', () => {
  const g = gameReducer(blank(), { type: 'selectTool', tool: 'channel' });
  let a = gameReducer(g, { type: 'click', x: 1, y: 1, group: 1 });
  a = gameReducer(a, { type: 'click', x: 2, y: 1, group: 1 });
  a = gameReducer(a, { type: 'click', x: 3, y: 1, group: 2 });
  assert.equal(a.funds, g.funds - 30);
  let b = gameReducer(a, { type: 'undo' });
  assert.equal(b.map[1][3].facility, null);
  assert.equal(b.map[1][2].facility, 'channel');
  assert.equal(b.funds, g.funds - 20);
  b = gameReducer(b, { type: 'undo' });
  assert.equal(b.map[1][1].facility, null);
  assert.equal(b.map[1][2].facility, null);
  assert.equal(b.funds, g.funds);
  // 戻すものが無ければ何もしない
  assert.equal(gameReducer(b, { type: 'undo' }), b);
});

test('開拓は戻せない', () => {
  const g = { ...makeDefaultGame(), funds: 1e6, activeTool: 'explore' };
  const fog = g.map.flat().find(c => !c.discovered && canClick(g, c.x, c.y));
  const a = click(g, 'explore', fog.x, fog.y);
  assert.equal(a.map[fog.y][fog.x].discovered, true);
  assert.equal(a.undo.length, 0);
});

test('目標の場所が見つからないときも、どこかを示す', () => {
  for (let i = 0; i < GOALS.length; i++) {
    const hint = goalHint({ ...blank(5), goalIndex: i });
    if (hint.tool && !['upgrade'].includes(hint.tool) && GOALS[i].label !== '大都市を育てる') assert.ok(hint.cells.length > 0, GOALS[i].label);
  }
});

test('都市ごとの増え方を足すと、1 回の流れで増える人口と同じになる', () => {
  let g = { ...blank(3), legacy: 4, research: { metro: 2 } };
  put(g, 1, 1, 'source', 2);
  put(g, 2, 1, 'city', 1, { level: 3, big: true, waterLevel: 5 });
  put(g, 1, 2, 'city', 0, { waterLevel: 5 });
  g.map[3][1].terrain = 'forest';
  const next = run(g, 1);
  const fed = next.map.flat().filter(c => c.facility === 'city' && c.fed);
  assert.equal(fed.length, 2);
  const sum = fed.reduce((a, c) => a + gainOfCity(next, c), 0);
  assert.ok(Math.abs(next.population - g.population - sum) < 1e-9);
});

test('最初の案内は最初の 3 つの目標にだけあり、最初の目標の案内の光るマスがある', () => {
  assert.deepEqual(GOALS.map((gl, i) => [i, Boolean(gl.guide)]).filter(([, v]) => v).map(([i]) => i), [0, 1, 2]);
  for (let i = 0; i < 10; i++) assert.ok(goalHint(makeDefaultGame()).cells.length > 0);
});

test('土地ごとの目標が、その土地の目標の並びにだけ入る', () => {
  for (const { id } of LANDS) {
    const list = goalsOf(id);
    const extra = list.filter(gl => gl.land);
    assert.ok(extra.length >= 2, id);
    assert.ok(extra.every(gl => gl.land === id && gl.reward > 0 && gl.check));
    assert.deepEqual(list.filter(gl => !gl.land), BASE_GOALS);
  }
});

test('砂漠の目標: 水辺から離れた都市に水を届けると達成する。届く前は水路を伸ばす先を示す', () => {
  const list = goalsOf('desert');
  const at = list.findIndex(gl => gl.label === '水辺から 5 マス離れた都市に水を届ける');
  let g = { ...blank(1), land: 'desert', goalIndex: at };
  put(g, 2, 2, 'source', 0, { waterLevel: 10 });
  let h = goalHint(g);
  assert.equal(h.tool, 'channel');
  for (let x = 3; x <= 6; x++) g = click(g, 'channel', x, 2);
  g = run(g, 10);
  h = goalHint(g);
  assert.equal(h.tool, 'city');
  assert.ok(has(h, 7, 2));
  g = run(click(g, 'city', 7, 2), 30);
  assert.ok(g.goalIndex > at);
});

test('山地の目標: 高さ 3 以上の都市に水を届けると達成する', () => {
  const at = goalsOf('mountain').findIndex(gl => gl.label === '高さ 3 以上の都市に水を届ける');
  let g = { ...blank(1), land: 'mountain', goalIndex: at };
  put(g, 2, 2, 'source', 4, { waterLevel: 10 });
  put(g, 3, 2, null, 3);
  assert.ok(has(goalHint(g), 3, 2));
  g = run(click(g, 'city', 3, 2), 5);
  assert.ok(g.goalIndex > at);
});

test('島は 120 マス開拓できるだけの陸地がある', () => {
  for (let i = 0; i < 20; i++) {
    const g = makeDefaultGame(Math.random, 'island');
    assert.ok(g.map.flat().filter(c => c.terrain !== 'river' && c.terrain !== 'lake').length >= 130);
  }
});

test('出来事は第二紀から、決まった回数ごとに起きる', () => {
  const g0 = { ...blank(0), eventIn: 1 };
  assert.equal(stepEvent(g0, 0).event, null);
  assert.equal(stepEvent(g0, 0).eventSeq, g0.eventSeq);
  let g = { ...blank(1), eventIn: 3, seed: 42 };
  g = stepEvent(stepEvent(g, 0), 0);
  assert.equal(g.eventSeq, 0);
  g = stepEvent(g, 0);
  assert.equal(g.eventSeq, 1);
  assert.ok(EVENTS.some(e => e.id === g.eventNews.id));
  assert.ok(g.eventIn >= 600 && g.eventIn <= 1200);
  // 同じ数からは同じ出来事
  assert.deepEqual(stepEvent({ ...blank(1), eventIn: 1, seed: 42 }, 0).eventNews, g.eventNews);
  // 続いている出来事は回数が尽きると終わる
  const e = stepEvent({ ...g, event: { id: 'rain', left: 1 } }, 0);
  assert.equal(e.event, null);
});

test('出来事の効き目: 干ばつは蒸発、豊作と寒波は人口、大雨は水、旅の商人は資金', () => {
  const g = blank(1);
  put(g, 3, 3, 'channel', 0, { waterLevel: 1 });
  const dry = w => tick({ ...g, event: w }).map[3][3].waterLevel;
  assert.ok(Math.abs((1 - dry({ id: 'drought', left: 9 })) - 2 * (1 - dry(null))) < 1e-9);
  assert.ok(dry({ id: 'rain', left: 9 }) > dry(null));
  const city = { ...g.map[3][3], facility: 'city', elevation: 0, level: 0, big: false };
  assert.ok(Math.abs(gainOfCity({ ...g, event: { id: 'harvest', left: 9 } }, city) - 1.5 * gainOfCity(g, city)) < 1e-9);
  assert.ok(Math.abs(gainOfCity({ ...g, event: { id: 'cold', left: 9 } }, city) - 0.7 * gainOfCity(g, city)) < 1e-9);
  // 旅の商人は続かず、すぐに資金が入る
  let t = { ...blank(1, 0), eventIn: 1 };
  for (let s = 0; s < 500; s++) {
    const n = stepEvent({ ...t, seed: s }, 10);
    if (n.eventNews.id === 'trader') {
      assert.equal(n.event, null);
      assert.equal(n.funds, 600);
      return;
    }
  }
  assert.fail('旅の商人が起きない');
});

test('人口と資金の移り変わりを記録し、多くなったら間引く', () => {
  let g = { ...makeDefaultGame(), population: 0, funds: 0 };
  g = { ...g, history: { every: 20, since: 0, t: 0, pts: [[0, 0]] } };
  for (let i = 0; i < 40; i++) g = recordHistory({ ...g, population: i + 1 });
  assert.equal(g.history.pts.length, 3);
  assert.deepEqual(g.history.pts.map(p => p[0]), [0, 20, 40]);
  assert.equal(g.history.t, 40);
  // 上限を超えたら 1 つおきにして間隔を倍にする
  for (let i = 0; i < 20 * HISTORY_MAX; i++) g = recordHistory(g);
  assert.ok(g.history.pts.length <= HISTORY_MAX);
  assert.equal(g.history.every, 40);
  // 点の時刻は最後が今に近く、等間隔
  const s = historySeries(g.history, [1, 1]);
  assert.equal(s[0].t, 0);
  assert.equal(s[1].t - s[0].t, 40);
  assert.equal(s.at(-1).t, g.history.t);
  // 一度に進めた分も時間に入る
  const h = recordHistory(g, 5000).history;
  assert.equal(h.t, g.history.t + 5000);
  assert.equal(h.since, 0);
});

test('流れるたびと、まとめて進めたときに記録が増える', () => {
  const g = advance(makeDefaultGame(), 3000);
  assert.equal(g.history.t, 3000);
  assert.ok(g.history.pts.length >= 2);
  assert.equal(timeText(200), '1 分');
  assert.equal(timeText(24000), '2.0 時間');
});
