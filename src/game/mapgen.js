// 新しい地図とゲームの初期状態を作る
import { MAP_SIZE, MAX_ELEVATION, RESEARCH, makeCell, neighborsOf } from './rules.js';

const START = 10; // 最初の水源の位置（x, y とも）
const inStartArea = (x, y) => x >= 8 && x <= 13 && y >= 8 && y <= 13;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// 地形を作る: 真ん中の丘といくつかの丘、低い所の湖、丘から湖へ下る川、森
function generateInitialMap(rand = Math.random) {
  const hills = [{ x: START + 0.5, y: START + 0.5, h: 4.6, r: 5 }];
  for (let i = 0; i < 3; i++) {
    hills.push({ x: rand() * MAP_SIZE, y: rand() * MAP_SIZE, h: 2 + rand() * 2, r: 2.5 + rand() * 2.5 });
  }
  const map = [];
  for (let y = 0; y < MAP_SIZE; y++) {
    const row = [];
    for (let x = 0; x < MAP_SIZE; x++) {
      const h = Math.max(...hills.map(p => p.h * Math.exp(-((x - p.x) ** 2 + (y - p.y) ** 2) / (2 * p.r ** 2))));
      let elevation = Math.min(MAX_ELEVATION, Math.max(0, Math.floor(h)));
      if (rand() > 0.85 && elevation > 0) elevation -= 1;
      row.push(makeCell(x, y, elevation, inStartArea(x, y)));
    }
    map.push(row);
  }
  const center = { x: START, y: START };

  // 湖: 真ん中から離れたいちばん低い所に、4〜7 マスの塊
  const far = map.flat().filter(c => dist(c, center) >= 7 && dist(c, center) <= 10);
  const minElev = Math.min(...far.map(c => c.elevation));
  const lows = far.filter(c => c.elevation === minElev);
  const seed = lows[Math.floor(rand() * lows.length)];
  const lake = [seed];
  const lakeSize = 4 + Math.floor(rand() * 4);
  for (let i = 0; i < 40 && lake.length < lakeSize; i++) {
    const from = lake[Math.floor(rand() * lake.length)];
    const next = neighborsOf(map, from.x, from.y).filter(n => !lake.includes(n) && !inStartArea(n.x, n.y));
    if (next.length) lake.push(next[Math.floor(rand() * next.length)]);
  }
  for (const c of lake) Object.assign(c, { terrain: 'lake', elevation: 0 });

  // 川: 最初の開拓地の中の高台から、湖へ向かって下る（上り坂にならないよう削る）
  const springs = map.flat().filter(c => inStartArea(c.x, c.y) && dist(c, center) >= 2 && dist(c, center) <= 3 && c.elevation >= 2);
  let cur = springs.length ? springs[Math.floor(rand() * springs.length)] : map[START + 2][START + 2];
  cur.terrain = 'river';
  for (let i = 0; i < 60; i++) {
    const around = neighborsOf(map, cur.x, cur.y);
    if (around.some(n => n.terrain === 'lake')) break;
    const choices = around.filter(n => n.terrain === 'grass' && !(n.x === START && n.y === START));
    if (!choices.length) break;
    const score = n => n.elevation * 3 + dist(n, seed) + rand() * 0.8;
    const next = choices.reduce((a, b) => (score(b) < score(a) ? b : a));
    next.elevation = Math.min(next.elevation, cur.elevation);
    next.terrain = 'river';
    cur = next;
  }

  // 森: 最初の開拓地のそばに 1 つ（森の隣の都市を試せるように）と、ほかに 3 つ
  const forestCenters = [];
  const nearStart = map.flat().filter(c => c.terrain === 'grass' && dist(c, center) >= 2.5 && dist(c, center) <= 3.5 && inStartArea(c.x, c.y));
  if (nearStart.length) forestCenters.push(nearStart[Math.floor(rand() * nearStart.length)]);
  for (let i = 0; i < 3; i++) forestCenters.push(map[Math.floor(rand() * MAP_SIZE)][Math.floor(rand() * MAP_SIZE)]);
  forestCenters.forEach((fc, i) => {
    const r = i === 0 ? 1 : 1 + Math.floor(rand() * 2);
    for (const c of map.flat()) {
      if (c.terrain !== 'grass' || dist(c, fc) > r || (c.x === START && c.y === START)) continue;
      // 最初の開拓地のそばの 1 マスは高さに関係なく必ず森にする
      if ((i === 0 && c === fc) || (c.elevation >= 1 && c.elevation <= 3 && (c === fc || rand() < 0.65))) c.terrain = 'forest';
    }
  });

  // 中央に確定で1つ水源を置く（最初のチュートリアル用）
  Object.assign(map[START][START], { facility: 'source', elevation: MAX_ELEVATION, terrain: 'grass' });
  return map;
}

export function makeDefaultGame(rand = Math.random) {
  return {
    population: 0, // 水の届いた都市の住人（減らない。時代と目標に使う）
    funds: 150, // 建てるのに使う。増えた人口に応じて入る
    eraIndex: 0,
    activeTool: 'channel',
    map: generateInitialMap(rand),
    goalIndex: 0,
    research: Object.fromEntries(RESEARCH.map(r => [r.id, 0])),
    legacy: 0, // 新天地へ移ってためた知恵
    runs: 0, // 新天地へ移った回数
    goalDone: null, // 直前に達成した目標（お知らせ用。保存しない）
    gainLog: [], // 直近の流れごとの人口の増え方（保存しない）
    undo: [], // 戻せる操作（保存しない）
  };
}
