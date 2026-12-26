// 新しい地図とゲームの初期状態を作る
import { MAP_SIZE, MAX_ELEVATION, RESEARCH, makeCell, neighborsOf } from './rules.js';
import { FIRST_EVENT_IN } from './events.js';
import { emptyHistory } from './stats.js';

const START = 10; // 最初の水源の位置（x, y とも）
const inStartArea = (x, y) => x >= 8 && x <= 13 && y >= 8 && y <= 13;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// 土地の種類ごとの地形の作り方
// hills: 丘の数と高さ・広さ、flat: 標高を縮める割合、lakes: 湖の数と大きさ、forests: 森の数、island: 周りを水にする
const GEN = {
  meadow: { hills: 3, h: [2, 4], r: [2.5, 5], flat: 1, lakes: 1, lakeSize: [4, 7], forests: 3, forestMin: 1 },
  island: { hills: 2, h: [2, 3.5], r: [2, 3.5], flat: 1, lakes: 0, lakeSize: [0, 0], forests: 2, forestMin: 1, island: true },
  mountain: { hills: 9, h: [3, 5], r: [1.5, 2.8], flat: 1, lakes: 1, lakeSize: [2, 4], forests: 3, forestMin: 1 },
  desert: { hills: 3, h: [2, 4], r: [2.5, 5], flat: 1, lakes: 0, lakeSize: [0, 0], forests: 0, forestMin: 1, riverMax: 10 },
  marsh: { hills: 3, h: [2, 4], r: [2.5, 5], flat: 0.55, lakes: 5, lakeSize: [4, 8], forests: 6, forestMin: 0 },
};
const between = (rand, [lo, hi]) => lo + rand() * (hi - lo);

// 地形を作る: 真ん中の丘といくつかの丘、低い所の湖、丘から湖へ下る川、森
function generateInitialMap(rand = Math.random, land = 'meadow') {
  const gen = GEN[land] ?? GEN.meadow;
  const hills = [{ x: START + 0.5, y: START + 0.5, h: 4.6, r: 5 }];
  for (let i = 0; i < gen.hills; i++) {
    hills.push({ x: rand() * MAP_SIZE, y: rand() * MAP_SIZE, h: between(rand, gen.h), r: between(rand, gen.r) });
  }
  const map = [];
  for (let y = 0; y < MAP_SIZE; y++) {
    const row = [];
    for (let x = 0; x < MAP_SIZE; x++) {
      const h = gen.flat * Math.max(...hills.map(p => p.h * Math.exp(-((x - p.x) ** 2 + (y - p.y) ** 2) / (2 * p.r ** 2))));
      let elevation = Math.min(MAX_ELEVATION, Math.max(0, Math.floor(h)));
      if (rand() > 0.85 && elevation > 0) elevation -= 1;
      row.push(makeCell(x, y, elevation, inStartArea(x, y)));
    }
    map.push(row);
  }
  const center = { x: START, y: START };

  // 島: 真ん中から離れた所を水にする（岸の形は向きで少し揺らす）
  if (gen.island) {
    const a = rand() * Math.PI * 2, b = rand() * Math.PI * 2;
    for (const c of map.flat()) {
      const t = Math.atan2(c.y - START, c.x - START);
      const shore = 7.5 + Math.sin(t * 2 + a) * 0.9 + Math.sin(t * 3 + b) * 0.6;
      if (dist(c, center) > shore) Object.assign(c, { terrain: 'lake', elevation: 0 });
    }
  }

  // 湖: 真ん中から離れた低い所に、いくつかのマスの塊
  for (let n = 0; n < gen.lakes; n++) {
    const far = map.flat().filter(c => c.terrain === 'grass' && dist(c, center) >= 6.5 && dist(c, center) <= 10.5);
    if (!far.length) break;
    const minElev = Math.min(...far.map(c => c.elevation));
    const lows = far.filter(c => c.elevation <= minElev + (n > 0 ? 1 : 0));
    const lake = [lows[Math.floor(rand() * lows.length)]];
    const lakeSize = Math.round(between(rand, gen.lakeSize));
    for (let i = 0; i < 40 && lake.length < lakeSize; i++) {
      const from = lake[Math.floor(rand() * lake.length)];
      const next = neighborsOf(map, from.x, from.y).filter(c => !lake.includes(c) && !inStartArea(c.x, c.y));
      if (next.length) lake.push(next[Math.floor(rand() * next.length)]);
    }
    for (const c of lake) Object.assign(c, { terrain: 'lake', elevation: 0 });
  }

  // 川: 最初の開拓地の中の高台から、いちばん近い湖へ向かって下る（上り坂にならないよう削る）
  // 湖が無ければ、離れた低い所へ向かって途中まで
  const springs = map.flat().filter(c => inStartArea(c.x, c.y) && dist(c, center) >= 2 && dist(c, center) <= 3 && c.elevation >= 2);
  let cur = springs.length ? springs[Math.floor(rand() * springs.length)] : map[START + 2][START + 2];
  const lakes = map.flat().filter(c => c.terrain === 'lake');
  const far = map.flat().filter(c => dist(c, center) >= 7 && dist(c, center) <= 10);
  const goal = lakes.length
    ? lakes.reduce((a, b) => (dist(b, cur) < dist(a, cur) ? b : a))
    : far.reduce((a, b) => (b.elevation < a.elevation || (b.elevation === a.elevation && rand() < 0.3) ? b : a));
  cur.terrain = 'river';
  for (let i = 0; i < (gen.riverMax ?? 60); i++) {
    const around = neighborsOf(map, cur.x, cur.y);
    if (around.some(n => n.terrain === 'lake')) break;
    const choices = around.filter(n => n.terrain === 'grass' && !(n.x === START && n.y === START));
    if (!choices.length) break;
    const score = n => n.elevation * 3 + dist(n, goal) + rand() * 0.8;
    const next = choices.reduce((a, b) => (score(b) < score(a) ? b : a));
    next.elevation = Math.min(next.elevation, cur.elevation);
    next.terrain = 'river';
    cur = next;
  }

  // 森: 最初の開拓地のそばに 1 つ（森の隣の都市を試せるように）と、ほかにいくつか
  const forestCenters = [];
  const nearStart = map.flat().filter(c => c.terrain === 'grass' && dist(c, center) >= 2.5 && dist(c, center) <= 3.5 && inStartArea(c.x, c.y));
  if (nearStart.length) forestCenters.push(nearStart[Math.floor(rand() * nearStart.length)]);
  for (let i = 0; i < gen.forests; i++) forestCenters.push(map[Math.floor(rand() * MAP_SIZE)][Math.floor(rand() * MAP_SIZE)]);
  forestCenters.forEach((fc, i) => {
    const r = i === 0 ? 1 : 1 + Math.floor(rand() * 2);
    for (const c of map.flat()) {
      if (c.terrain !== 'grass' || dist(c, fc) > r || (c.x === START && c.y === START)) continue;
      // 湿地は森が多いので、ほかの森は最初の開拓地に入れない（建てる場所が残るように）
      if (i > 0 && gen.forestMin === 0 && inStartArea(c.x, c.y)) continue;
      // 最初の開拓地のそばの 1 マスは高さに関係なく必ず森にする
      const fits = c.elevation >= gen.forestMin && c.elevation <= 3;
      if ((i === 0 && c === fc) || (fits && (c === fc || rand() < 0.65))) c.terrain = 'forest';
    }
  });

  // 中央に確定で1つ水源を置く（最初のチュートリアル用）
  Object.assign(map[START][START], { facility: 'source', elevation: MAX_ELEVATION, terrain: 'grass' });
  return map;
}

export function makeDefaultGame(rand = Math.random, land = 'meadow') {
  const game = {
    land, // 土地の種類
    population: 0, // 水の届いた都市の住人（減らない。時代と目標に使う）
    funds: 150, // 建てるのに使う。増えた人口に応じて入る
    eraIndex: 0,
    activeTool: 'channel',
    map: generateInitialMap(rand, land),
    goalIndex: 0,
    research: Object.fromEntries(RESEARCH.map(r => [r.id, 0])),
    legacy: 0, // 新天地へ移ってためた知恵
    runs: 0, // 新天地へ移った回数
    event: null, // 続いている出来事 { id, left: 残りの回数 }
    eventIn: FIRST_EVENT_IN, // 次の出来事までの回数
    seed: Math.floor(rand() * 4294967296) >>> 0, // 出来事を選ぶ数
    eventSeq: 0, // 出来事が起きた回数（お知らせ用）
    eventNews: null, // 直前に起きた出来事（お知らせ用。保存しない）
    goalDone: null, // 直前に達成した目標（お知らせ用。保存しない）
    gainLog: [], // 直近の流れごとの人口の増え方（保存しない）
    undo: [], // 戻せる操作（保存しない）
  };
  return { ...game, history: emptyHistory(game) }; // 人口と資金の移り変わり
}
