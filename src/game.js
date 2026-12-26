// ゲームの状態と計算（画面に頼らない純粋な関数）

export const MAP_SIZE = 22;
export const DISCOVER_COST = 30; // エリア開拓にかかる資金
export const FUNDS_PER_GAIN = 2; // 人口が 1 人増えるごとに入る資金（待っているだけでは収入が増えないように）
export const TICK_MS = 300; // 水が流れる間隔
// 別のタブにいた間に進める上限（12 時間分）
export const MAX_CATCHUP_TICKS = Math.round((12 * 60 * 60 * 1000) / TICK_MS);
// まとめて進めるとき、1 回ずつ計算する回数。これより多い分は直近の増え方の平均で足す（重くならないように）
const SIM_LIMIT = 400;
const AVG_WINDOW = 100;
const RATE_WINDOW = 10; // 人口増加率を何回分の流れで平均するか
export const MAX_ELEVATION = 4;
const ROCK_CHANCE = 0.15; // 開拓したマスが岩山になる確率

// 第二紀: 大都市への成長
export const GROW_TICKS = 100; // 水が続けて届くと大都市になるまでの回数（300ms × 100 = 30 秒）
const BIG_CITY_MULTIPLIER = 2;
const FOREST_BONUS = 1.5; // 森の隣の都市の増え方

// 第四紀: 降雨装置
const RAIN_RADIUS = 2; // 周り 5×5 マス
const RAIN_AMOUNT = 0.5; // 1 回の流れで降らせる水

// 第二紀から: 都市の強化。1 段ごとに人口の増え方が LEVEL_MULTIPLIER 倍、値段は UPGRADE_GROWTH 倍（上限は実質なし）
export const MAX_CITY_LEVEL = 200;
const LEVEL_MULTIPLIER = 1.5;
const UPGRADE_BASE = 500;
const UPGRADE_GROWTH = 3;
// 置くたびに値段が上がる施設（すでにある数 × 倍率）。水源は最初の 1 つを数えない
const ESCALATE = { source: 1.8, plant: 2 };
const FREE_COUNT = { source: 1 };
const UNDO_LIMIT = 30; // 戻せる操作の数

// 第五紀: 淡水化プラント（水が多くわき、高さに関係なく送る）
const PLANT_REFILL = 10;
const PLANT_FLOW = 6; // 1 回に送り出せる量（ほかは 2）
// 第六紀: 送水塔（すべての送水塔で水を分け合う）
const HUB_CAPACITY = 30;

// 研究: 資金を払って、ずっと効く強化を開ける（新天地へ移ると最初から）
export const RESEARCH = [
  { id: 'spring', label: '湧き水', desc: '水源の水が多くわく', max: 5, base: 2000 },
  { id: 'cheap', label: '建設の工夫', desc: '建てる費用が下がる', max: 5, base: 3000 },
  { id: 'trade', label: '交易', desc: '資金が多く入る', max: 5, base: 5000 },
  { id: 'cover', label: '水路の覆い', desc: '水が蒸発しにくくなる', max: 4, base: 4000 },
  { id: 'metro', label: '都市計画', desc: '大都市の人口が多く増える', max: 5, base: 8000 },
];
export const RESEARCH_ERA = 2; // 研究が使えるようになる時代
const level = (game, id) => game.research?.[id] ?? 0;
export const researchCost = (r, lv) => Math.round(r.base * 4 ** lv);

// 新天地: 第四紀から、地図を作り直す代わりに「知恵」をもらう。知恵 1 つで人口の増え方 +10%
export const NEWLAND_ERA = 4;
const LEGACY_BONUS = 0.1;
export const legacyGain = game => (ERAS[game.eraIndex].id >= NEWLAND_ERA ? Math.floor(Math.sqrt(game.population / 10000)) : 0);
export const legacyMultiplier = legacy => 1 + legacy * LEGACY_BONUS;

// 地形。川と湖は水が自然にわき、隣の低い施設へ流れる（施設は置けない）
export const TERRAINS = ['grass', 'forest', 'river', 'lake'];
const WATER_REFILL = { river: 1, lake: 2 };
export const isWater = cell => cell.terrain === 'river' || cell.terrain === 'lake';

export const ERAS = [
  { id: 1, label: '第一紀', name: '石器の泉水', req: 0 },
  { id: 2, label: '第二紀', name: 'ローマ水道橋', req: 1000 },
  { id: 3, label: '第三紀', name: '蒸気ポンプ', req: 10000 },
  { id: 4, label: '第四紀', name: '惑星テラフォーム', req: 100000 },
  { id: 5, label: '第五紀', name: '海の淡水化', req: 1000000 },
  { id: 6, label: '第六紀', name: '星をめぐる水', req: 10000000 },
];

export const TOOLS = [
  { id: 'move', label: '移動', cost: 0, reqEra: 1, desc: '地図を動かす。マスには何も置かない' },
  { id: 'source', label: '水源', cost: 100, reqEra: 1, desc: '水がわき出る。高い場所に置くと遠くまで流せる' },
  { id: 'channel', label: '水路', cost: 10, reqEra: 1, desc: '同じ高さか低いマスへ水を流す。なぞると続けて引ける' },
  { id: 'city', label: '都市', cost: 50, reqEra: 1, desc: '水が届くと人口が増える。高台と森の隣ほど多く増える' },
  { id: 'aqueduct', label: '水道橋', cost: 80, reqEra: 2, desc: '隣のいちばん高い所と同じ高さで水を渡す。谷をまたげる' },
  { id: 'reservoir', label: '貯水池', cost: 150, reqEra: 2, desc: '水を 30 までためて、少しずつ流し続ける' },
  { id: 'pump', label: 'ポンプ', cost: 500, reqEra: 3, desc: '高さに関係なく水をくみ上げて送る。湖や川からもくめる' },
  { id: 'raise', label: '盛り土', cost: 1000, reqEra: 4, desc: 'マスの標高を 1 段上げる' },
  { id: 'lower', label: '掘削', cost: 1000, reqEra: 4, desc: 'マスの標高を 1 段下げる。岩山も削れる' },
  { id: 'rain', label: '降雨装置', cost: 2000, reqEra: 4, desc: '周り 5×5 マスの施設に雨を降らせる' },
  { id: 'explore', label: '一斉開拓', cost: 200, reqEra: 4, desc: '霧のマスを 3×3 まとめて開拓する' },
  { id: 'plant', label: '淡水化', cost: 50000, reqEra: 5, desc: '水を多くわき出させ、高さに関係なく隣へ送る' },
  { id: 'hub', label: '送水塔', cost: 200000, reqEra: 6, desc: 'すべての送水塔で水を分け合う。離れた所へ水を送れる' },
  { id: 'upgrade', label: '強化', cost: 0, reqEra: 2, desc: '都市を押すと 1 段上がり、人口の増え方が 1.5 倍になる' },
  { id: 'remove', label: '撤去', cost: 5, reqEra: 1, desc: '置いた施設を取り除く。森を切り開く' },
];

// マスに置かれる物（道具のうち、置く物だけ + 岩山）
export const FACILITIES = ['source', 'channel', 'city', 'aqueduct', 'reservoir', 'pump', 'rain', 'plant', 'hub', 'rock'];
const PLACEABLE = ['source', 'channel', 'city', 'aqueduct', 'reservoir', 'pump', 'rain', 'plant', 'hub'];
const SENDERS = ['source', 'channel', 'pump', 'aqueduct', 'reservoir', 'plant', 'hub']; // 水を送り出せる
const RECEIVERS = ['channel', 'city', 'pump', 'aqueduct', 'reservoir', 'hub']; // 水を受け取れる
const LIFTS = ['pump', 'plant', 'hub']; // 高さに関係なく送り、受け取る
const RAIN_TARGETS = ['channel', 'city', 'aqueduct', 'reservoir', 'pump', 'hub'];
// 水路の絵をつなぐ相手（水をやり取りできる物）
export const WATER_LINKS = ['source', 'channel', 'city', 'aqueduct', 'reservoir', 'pump', 'plant', 'hub'];

// 水をためられる量
export function capacity(cell) {
  if (cell.facility === 'reservoir') return 30;
  if (cell.facility === 'hub') return HUB_CAPACITY;
  return 10;
}

const builtCount = (game, id) => game.map.reduce((n, row) => n + row.filter(c => c.discovered && c.facility === id).length, 0);
// 道具の費用（置くたびに上がる施設の分と、研究で下がった分を入れる）
export function toolCost(game, tool) {
  const up = ESCALATE[tool.id] ? ESCALATE[tool.id] ** Math.max(0, builtCount(game, tool.id) - (FREE_COUNT[tool.id] ?? 0)) : 1;
  return Math.round(tool.cost * up * (1 - 0.1 * level(game, 'cheap')));
}
// 都市を 1 段強化する費用
export const upgradeCost = (game, lv) => Math.round(UPGRADE_BASE * UPGRADE_GROWTH ** lv * (1 - 0.1 * level(game, 'cheap')));

// 水の流れで使う高さ。水道橋は橋の上（deck）の高さで流れる
export function flowHeight(cell) {
  return cell.facility === 'aqueduct' ? cell.deck : cell.elevation;
}

export function makeCell(x, y, elevation, discovered, terrain = 'grass') {
  return { x, y, elevation, terrain, waterLevel: 0, facility: null, discovered, deck: 0, growth: 0, big: false, fed: false, level: 0 };
}

const NEIGHBORS = [
  { dx: 0, dy: -1 }, { dx: 0, dy: 1 }, { dx: -1, dy: 0 }, { dx: 1, dy: 0 },
];
const inMap = (x, y) => x >= 0 && x < MAP_SIZE && y >= 0 && y < MAP_SIZE;
export const neighborsOf = (map, x, y) =>
  NEIGHBORS.filter(({ dx, dy }) => inMap(x + dx, y + dy)).map(({ dx, dy }) => map[y + dy][x + dx]);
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

// 人口が 1 人増えるごとに入る資金（研究の交易で増える）
const fundsRate = game => FUNDS_PER_GAIN * (1 + 0.25 * level(game, 'trade'));

export function popPerSec(game) {
  if (game.gainLog.length === 0) return 0;
  const sum = game.gainLog.reduce((a, b) => a + b, 0);
  return sum / (game.gainLog.length * (TICK_MS / 1000));
}

export const fundsPerSec = game => popPerSec(game) * fundsRate(game);

export function visibleTools(game) {
  return TOOLS.filter(t => t.reqEra <= ERAS[game.eraIndex].id);
}

const copyMap = map => map.map(row => row.map(c => ({ ...c })));

// 開拓したマス: 草地はときどき岩山（障害物）になる
function discover(cell) {
  cell.discovered = true;
  if (cell.terrain === 'grass' && Math.random() < ROCK_CHANCE) {
    cell.facility = 'rock';
    cell.elevation = MAX_ELEVATION; // 岩は常に高い
  }
}

// 一斉開拓: 押したマスを中心に 3×3。開拓済みの土地に接していないとできない
function exploreArea(game, x, y, cost) {
  const area = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (inMap(x + dx, y + dy)) area.push(game.map[y + dy][x + dx]);
    }
  }
  const hidden = area.filter(c => !c.discovered);
  const touches = area.some(c => c.discovered || neighborsOf(game.map, c.x, c.y).some(n => n.discovered));
  if (hidden.length === 0 || !touches) return game;
  const map = copyMap(game.map);
  for (const c of hidden) discover(map[c.y][c.x]);
  return { ...game, map, funds: game.funds - cost };
}

// 水道橋の橋の高さ: 隣のいちばん高い所（隣が水道橋なら、その橋の高さ）
function deckHeight(map, x, y) {
  const heights = neighborsOf(map, x, y)
    .filter(n => n.discovered && n.facility !== 'rock')
    .map(flowHeight);
  return Math.max(map[y][x].elevation, ...heights);
}

// マスを押したとき。何も変わらないときは同じ game を返す
function clickCell(game, x, y) {
  if (!inMap(x, y)) return game;
  const prevMap = game.map;
  const cell = prevMap[y][x];
  const tool = TOOLS.find(t => t.id === game.activeTool);
  if (tool?.id === 'move') return game;

  if (tool && tool.id === 'explore') {
    if (game.funds < toolCost(game, tool)) return game;
    return exploreArea(game, x, y, toolCost(game, tool));
  }

  // 未開拓の場合: 隣が開拓済みなら開拓できる
  if (!cell.discovered) {
    const adjacent = neighborsOf(prevMap, x, y).some(n => n.discovered);
    if (!adjacent || game.funds < DISCOVER_COST) return game;
    const map = copyMap(prevMap);
    discover(map[y][x]);
    return { ...game, map, funds: game.funds - DISCOVER_COST };
  }

  if (!tool) return game;
  // 都市の強化
  if (tool.id === 'upgrade') {
    if (cell.facility !== 'city' || cell.level >= MAX_CITY_LEVEL) return game;
    const cost = upgradeCost(game, cell.level);
    if (game.funds < cost) return game;
    const map = copyMap(prevMap);
    map[y][x].level += 1;
    return { ...game, map, funds: game.funds - cost };
  }
  const cost = toolCost(game, tool);
  if (game.funds < cost) return game;
  // 川・湖には何もできない
  if (isWater(cell)) return game;

  // 地形の上げ下げ（施設はそのまま。岩山は掘削で削れる）
  if (tool.id === 'raise' || tool.id === 'lower') {
    const map = copyMap(prevMap);
    const c = map[y][x];
    if (tool.id === 'lower' && c.facility === 'rock') {
      c.facility = null;
      c.elevation = Math.max(0, c.elevation - 1);
    } else if (tool.id === 'raise' && c.elevation < MAX_ELEVATION && c.facility !== 'rock') {
      c.elevation += 1;
    } else if (tool.id === 'lower' && c.elevation > 0) {
      c.elevation -= 1;
    } else {
      return game;
    }
    if (c.facility === 'aqueduct') c.deck = Math.max(c.deck, c.elevation);
    return { ...game, map, funds: game.funds - cost };
  }

  // 岩山には何もできない（撤去不可の障害物）
  if (cell.facility === 'rock') return game;

  if (tool.id === 'remove') {
    const map = copyMap(prevMap);
    if (cell.facility) {
      Object.assign(map[y][x], { facility: null, waterLevel: 0, deck: 0, growth: 0, big: false, fed: false, level: 0 });
    } else if (cell.terrain === 'forest') {
      map[y][x].terrain = 'grass'; // 森を切り開く
    } else {
      return game;
    }
    return { ...game, map, funds: game.funds - cost };
  }

  if (cell.facility || cell.terrain === 'forest' || !PLACEABLE.includes(tool.id)) return game;
  const map = copyMap(prevMap);
  const c = map[y][x];
  c.facility = tool.id;
  c.growth = 0;
  c.big = false;
  c.level = 0;
  c.fed = false;
  if (tool.id === 'source') c.waterLevel = 10;
  if (tool.id === 'aqueduct') c.deck = deckHeight(map, x, y);
  return { ...game, map, funds: game.funds - cost };
}

// 押しても何も起きないときの理由（起きるときは null。言うことがないときは ''）
export function blockReason(game, x, y) {
  if (!inMap(x, y) || clickCell(game, x, y) !== game) return null;
  const cell = game.map[y][x];
  const tool = TOOLS.find(t => t.id === game.activeTool);
  const short = cost => game.funds < cost;
  if (tool?.id === 'move') return '';
  if (tool?.id === 'explore') return short(toolCost(game, tool)) ? '資金が足りません' : '開拓した土地の隣で使えます';
  if (!cell.discovered) {
    if (!neighborsOf(game.map, x, y).some(n => n.discovered)) return '開拓した土地の隣だけ開拓できます';
    return short(DISCOVER_COST) ? '資金が足りません' : '';
  }
  if (!tool || tool.id === 'move') return '';
  if (tool.id === 'upgrade') {
    if (cell.facility !== 'city') return '都市を押すと強化できます';
    if (cell.level >= MAX_CITY_LEVEL) return 'これ以上は強化できません';
    return `強化に資金 ${upgradeCost(game, cell.level).toLocaleString()} が要ります`;
  }
  if (short(toolCost(game, tool))) return '資金が足りません';
  if (isWater(cell)) return '水の上には置けません';
  if (tool.id === 'raise') return cell.facility === 'rock' ? '岩山は上げられません' : 'これ以上は上げられません';
  if (tool.id === 'lower') return 'これ以上は下げられません';
  if (cell.facility === 'rock') return '岩山には置けません';
  if (tool.id === 'remove') return '';
  if (cell.terrain === 'forest') return '森は撤去で切り開けます';
  if (cell.facility) return 'すでに建っています';
  return '';
}

export const canClick = (game, x, y) => clickCell(game, x, y) !== game;

// 森の隣か
const nextToForest = (map, c) => neighborsOf(map, c.x, c.y).some(n => n.discovered && n.terrain === 'forest');

// 水が 1 回流れる
function tick(game) {
  const prevMap = game.map;
  const map = copyMap(prevMap);
  const canGrow = ERAS[game.eraIndex].id >= 2;
  let gained = 0;

  for (const row of map) {
    for (const c of row) {
      if (c.facility === 'source') c.waterLevel = Math.min(10, c.waterLevel + 3 + level(game, 'spring'));
      else if (c.facility === 'plant') c.waterLevel = Math.min(10, c.waterLevel + PLANT_REFILL);
      else if (isWater(c)) c.waterLevel = Math.min(10, c.waterLevel + WATER_REFILL[c.terrain]);
    }
  }

  // 降雨装置: 周りの施設に雨を降らせる
  for (const row of prevMap) {
    for (const r of row) {
      if (r.facility !== 'rain') continue;
      for (let dy = -RAIN_RADIUS; dy <= RAIN_RADIUS; dy++) {
        for (let dx = -RAIN_RADIUS; dx <= RAIN_RADIUS; dx++) {
          if (!inMap(r.x + dx, r.y + dy)) continue;
          const t = map[r.y + dy][r.x + dx];
          if (t.discovered && RAIN_TARGETS.includes(t.facility)) {
            t.waterLevel = Math.min(capacity(t), t.waterLevel + RAIN_AMOUNT);
          }
        }
      }
    }
  }

  const changes = Array.from({ length: MAP_SIZE }, () => Array(MAP_SIZE).fill(0));

  for (let y = 0; y < MAP_SIZE; y++) {
    for (let x = 0; x < MAP_SIZE; x++) {
      const cell = prevMap[y][x];
      if (cell.waterLevel <= 0 || !cell.discovered || !(SENDERS.includes(cell.facility) || isWater(cell))) continue;

      const targets = neighborsOf(prevMap, x, y).filter(nb =>
        nb.discovered &&
        RECEIVERS.includes(nb.facility) &&
        nb.waterLevel < capacity(nb) &&
        // 重力による流れ。ポンプは高さに関係なく送り、くみ上げる
        (LIFTS.includes(cell.facility) || LIFTS.includes(nb.facility) || flowHeight(nb) <= flowHeight(cell)));

      if (targets.length > 0) {
        const per = Math.min(cell.waterLevel, cell.facility === 'plant' ? PLANT_FLOW : 2) / targets.length;
        for (const t of targets) {
          changes[t.y][t.x] += per;
          changes[y][x] -= per;
        }
      }
    }
  }

  const evaporation = 0.1 - 0.02 * level(game, 'cover');
  const bigMultiplier = BIG_CITY_MULTIPLIER + 0.5 * level(game, 'metro');
  const legacy = legacyMultiplier(game.legacy ?? 0);
  // 送水塔: 流れたあとの水を、すべての送水塔で分け合う
  const hubs = map.flat().filter(c => c.discovered && c.facility === 'hub');
  if (hubs.length > 1) {
    const share = hubs.reduce((n, c) => n + c.waterLevel + changes[c.y][c.x], 0) / hubs.length;
    for (const c of hubs) changes[c.y][c.x] = share - c.waterLevel;
  }

  for (let y = 0; y < MAP_SIZE; y++) {
    for (let x = 0; x < MAP_SIZE; x++) {
      const c = map[y][x];
      c.waterLevel += changes[y][x];
      if (c.facility !== 'source' && c.facility !== 'plant' && !isWater(c)) c.waterLevel -= evaporation; // 蒸発
      c.waterLevel = Math.min(capacity(c), Math.max(0, c.waterLevel));

      if (c.facility === 'city') {
        c.fed = c.waterLevel >= 1;
        if (c.fed) {
          // 都市で人口加算。高台にある都市ほど倍率が高い。大都市・森の隣はさらに増える
          gained += (1 + c.elevation * 0.5) * (c.big ? bigMultiplier : 1) * (nextToForest(map, c) ? FOREST_BONUS : 1) *
            LEVEL_MULTIPLIER ** c.level * legacy;
          c.waterLevel -= 1;
          if (canGrow && !c.big) {
            c.growth += 1;
            if (c.growth >= GROW_TICKS) c.big = true;
          }
        } else if (!c.big) {
          c.growth = Math.max(0, c.growth - 1); // 水が途切れると育ちが戻る
        }
      }
    }
  }

  const gainLog = [...game.gainLog, gained].slice(-RATE_WINDOW);
  const income = gained * fundsRate(game);
  return { ...game, map, population: game.population + gained, funds: game.funds + income, gainLog };
}

// n 回分進める。多いときは SIM_LIMIT 回だけ計算し、残りは直近の増え方の平均で足す
export function advance(game, n) {
  const total = Math.min(Math.max(0, Math.floor(n) || 0), MAX_CATCHUP_TICKS);
  const sim = Math.min(total, SIM_LIMIT);
  let g = game;
  const recent = [];
  for (let i = 0; i < sim; i++) {
    const before = g.population;
    g = tick(g);
    recent.push(g.population - before);
    if (recent.length > AVG_WINDOW) recent.shift();
  }
  if (total > sim && recent.length) {
    // 残りの回数 r: 人口は平均の増え方で増え、資金は増えた人口に応じて入る
    const avg = recent.reduce((a, b) => a + b, 0) / recent.length;
    const r = total - sim;
    g = { ...g, population: g.population + avg * r, funds: g.funds + avg * r * fundsRate(g) };
  }
  return g;
}

// 目標: 順に 1 つずつ出し、達成すると報酬の資金がもらえる
const count = (game, pred) => game.map.reduce((n, row) => n + row.filter(c => c.discovered && pred(c)).length, 0);
const counter = (pred, target) => ({ check: g => count(g, pred) >= target, progress: g => [Math.min(target, count(g, pred)), target] });
const rate = target => ({ check: g => popPerSec(g) >= target, progress: g => [Math.min(target, Math.floor(popPerSec(g))), target] });
const era = index => ({ era: true, check: g => g.eraIndex >= index });

// 目標の手がかり: 使う道具と、置くと目標に近づくマス
const canBuild = c => c.discovered && !c.facility && c.terrain === 'grass';
// 水が流れ込めるマス（水のある送り手の隣で、同じ高さか低い所）
const wetSide = map => map.flat().filter(c => canBuild(c) && neighborsOf(map, c.x, c.y).some(s =>
  s.discovered && (isWater(s) || (SENDERS.includes(s.facility) && s.waterLevel > 0)) && c.elevation <= flowHeight(s)));
const pipeTo = { fallback: true, tool: 'channel', cells: g => wetSide(g.map) };
const cityAt = { fallback: true, tool: 'city', cells: g => wetSide(g.map) };
const frontier = { tool: null, cells: g => g.map.flat().filter(c => !c.discovered && neighborsOf(g.map, c.x, c.y).some(n => n.discovered)) };
const cityByForest = {
  tool: 'city',
  fallback: true,
  cells: g => {
    const near = g.map.flat().filter(c => canBuild(c) && nextToForest(g.map, c));
    const wet = new Set(wetSide(g.map));
    const both = near.filter(c => wet.has(c));
    return both.length ? both : near;
  },
};

// 水の来ていない都市へ水路を伸ばせるマス
const toDryCity = {
  tool: 'channel',
  cells: g => wetSide(g.map).filter(c => neighborsOf(g.map, c.x, c.y).some(n => n.discovered && n.facility === 'city' && !n.fed)),
};
// 水道橋を置くと、隣の高い水を橋の上で受けられるマス
const bridgeAt = {
  tool: 'aqueduct',
  fallback: true,
  cells: g => g.map.flat().filter(c => {
    if (!canBuild(c)) return false;
    const around = neighborsOf(g.map, c.x, c.y).filter(n => n.discovered && n.facility !== 'rock');
    const top = Math.max(c.elevation, ...around.map(flowHeight));
    return top > c.elevation && around.some(s =>
      flowHeight(s) === top && (isWater(s) || (SENDERS.includes(s.facility) && s.waterLevel > 0)));
  }),
};
const pumpAt = { tool: 'pump', fallback: true, cells: g => g.map.flat().filter(c => canBuild(c) && neighborsOf(g.map, c.x, c.y).some(n => n.discovered && isWater(n))) };
// 周りに都市があるマス
const rainAt = {
  tool: 'rain',
  fallback: true,
  cells: g => {
    const cities = g.map.flat().filter(t => t.discovered && t.facility === 'city');
    return g.map.flat().filter(c => canBuild(c) && cities.some(t => Math.abs(t.x - c.x) <= RAIN_RADIUS && Math.abs(t.y - c.y) <= RAIN_RADIUS));
  },
};

// 段階が足りない都市
const upgradeTo = n => ({ tool: 'upgrade', cells: g => g.map.flat().filter(c => c.discovered && c.facility === 'city' && c.level < n) });
// 水路・都市の隣（プラントの水を流し込めるマス）
const plantAt = {
  tool: 'plant',
  fallback: true,
  cells: g => g.map.flat().filter(c => canBuild(c) && neighborsOf(g.map, c.x, c.y).some(n => n.discovered && RECEIVERS.includes(n.facility) && n.facility !== 'hub')),
};
// 送水塔: まだ無ければ水のある所の隣。あれば、送水塔から 4 マス以上離れた所（水の来ていない都市の隣を先に）
const hubAt = {
  tool: 'hub',
  fallback: true,
  cells: g => {
    const hubs = g.map.flat().filter(c => c.discovered && c.facility === 'hub');
    if (!hubs.length) {
      return g.map.flat().filter(c => canBuild(c) && neighborsOf(g.map, c.x, c.y).some(n => n.discovered &&
        (isWater(n) || (SENDERS.includes(n.facility) && n.waterLevel > 0))));
    }
    const far = g.map.flat().filter(c => canBuild(c) && hubs.every(h => Math.abs(h.x - c.x) + Math.abs(h.y - c.y) >= 4));
    const dry = far.filter(c => neighborsOf(g.map, c.x, c.y).some(n => n.discovered && n.facility === 'city' && !n.fed));
    return dry.length ? dry : far;
  },
};
// 離れた（4 マス以上）送水塔の両方に水があるか
const hubsLinked = g => {
  const hubs = g.map.flat().filter(c => c.discovered && c.facility === 'hub' && c.waterLevel > 0);
  return hubs.some(a => hubs.some(b => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) >= 4));
};

// 置けるマスが無いときは、開拓できる霧のマス（それも無ければ空いているマス）を示す
export function goalHint(game) {
  const hint = GOALS[game.goalIndex]?.hint;
  if (!hint) return { tool: null, cells: [] };
  let cells = hint.cells(game);
  if (!cells.length && hint.fallback) {
    cells = frontier.cells(game);
    if (!cells.length) cells = game.map.flat().filter(canBuild);
  }
  return { tool: hint.tool, cells: cells.map(c => ({ x: c.x, y: c.y })) };
}

export const GOALS = [
  { label: '水路で水源から水を引く', reward: 30, hint: pipeTo, ...counter(c => c.facility === 'channel' && c.waterLevel > 0, 1) },
  { label: '都市に水を届ける', reward: 50, hint: cityAt, ...counter(c => c.facility === 'city' && c.fed, 1) },
  { label: '霧のマスを開拓する', reward: 30, hint: frontier, ...counter(() => true, 37) },
  { label: '森の隣に都市を建てる', reward: 80, hint: cityByForest, check: g => g.map.flat().some(c => c.discovered && c.facility === 'city' && nextToForest(g.map, c)) },
  { label: '3 つの都市に水を届ける', reward: 150, hint: cityAt, ...counter(c => c.facility === 'city' && c.fed, 3) },
  { label: '人口を毎秒 5 人増やす', reward: 200, hint: cityAt, ...rate(5) },
  { label: '第二紀に進む', reward: 300, ...era(1) },
  { label: '大都市を育てる', reward: 500, hint: toDryCity, ...counter(c => c.facility === 'city' && c.big, 1) },
  { label: '都市を強化する', reward: 800, hint: upgradeTo(1), ...counter(c => c.facility === 'city' && c.level >= 1, 1) },
  { label: '研究を進める', reward: 1000, research: true, check: g => Object.values(g.research ?? {}).some(v => v > 0) },
  { label: '水道橋で谷の向こうへ水を渡す', reward: 500, hint: bridgeAt, ...counter(c => c.facility === 'aqueduct' && c.deck > c.elevation && c.waterLevel > 0, 1) },
  { label: '人口を毎秒 50 人増やす', reward: 2000, hint: cityAt, ...rate(50) },
  { label: '第三紀に進む', reward: 3000, ...era(2) },
  { label: 'ポンプで湖か川から水をくむ', reward: 3000, hint: pumpAt, check: g => g.map.flat().some(c => c.facility === 'pump' && c.waterLevel > 0 && neighborsOf(g.map, c.x, c.y).some(n => n.discovered && isWater(n))) },
  { label: '10 の都市に水を届ける', reward: 5000, hint: cityAt, ...counter(c => c.facility === 'city' && c.fed, 10) },
  { label: '第四紀に進む', reward: 30000, ...era(3) },
  { label: '降雨装置で雨を降らせる', reward: 20000, hint: rainAt, ...counter(c => c.facility === 'rain', 1) },
  { label: '人口を毎秒 500 人増やす', reward: 100000, hint: cityAt, ...rate(500) },
  { label: '都市を 5 段まで強化する', reward: 100000, hint: upgradeTo(5), ...counter(c => c.facility === 'city' && c.level >= 5, 1) },
  { label: '第五紀に進む', reward: 300000, ...era(4) },
  { label: '淡水化プラントから水を送る', reward: 300000, hint: plantAt, check: g => g.map.flat().some(c => c.discovered && c.facility === 'plant' && neighborsOf(g.map, c.x, c.y).some(n => RECEIVERS.includes(n.facility) && n.waterLevel > 0)) },
  { label: '人口を毎秒 5,000 人増やす', reward: 1000000, hint: cityAt, ...rate(5000) },
  { label: '第六紀に進む', reward: 3000000, ...era(5) },
  { label: '送水塔で離れた所へ水を送る', reward: 3000000, hint: hubAt, check: hubsLinked },
  { label: '人口を毎秒 50,000 人増やす', reward: 10000000, hint: cityAt, ...rate(50000) },
];
// 前の版のセーブの目標の番号を、目標を足したあとの番号に直すため
export const GOALS_ADDED_AT = 8;
export const GOALS_ADDED = 2;

// 今の目標を達成していたら報酬を渡して次へ（1 回に 1 つずつ）
function applyGoals(game) {
  const goal = GOALS[game.goalIndex];
  if (!goal || !goal.check(game)) return game;
  const seq = (game.goalDone?.seq ?? 0) + 1;
  return {
    ...game,
    funds: game.funds + goal.reward,
    goalIndex: game.goalIndex + 1,
    goalDone: { label: goal.label, reward: goal.reward, seq },
  };
}

// 押したマスの前の状態と払った資金を、戻せるように覚える。なぞって続けて置いた分は 1 回にまとめる
// 開拓は戻せない（開けてみて岩山なら戻してやり直す、ができないように）
function recordUndo(game, next, action) {
  const cell = game.map[action.y][action.x];
  if (!cell.discovered || game.activeTool === 'explore') return next;
  const spent = game.funds - next.funds;
  const undo = game.undo ?? [];
  const top = undo[0];
  if (top && action.group !== undefined && top.group === action.group) {
    const cells = top.cells.some(c => c.x === cell.x && c.y === cell.y) ? top.cells : [...top.cells, { ...cell }];
    return { ...next, undo: [{ ...top, cells, spent: top.spent + spent }, ...undo.slice(1)] };
  }
  return { ...next, undo: [{ group: action.group, cells: [{ ...cell }], spent }, ...undo].slice(0, UNDO_LIMIT) };
}

function baseReducer(game, action) {
  switch (action.type) {
    case 'tick':
      return tick(game);
    case 'ticks':
      // 遅れた回数だけまとめて流す
      return advance(game, action.n);
    case 'click': {
      const next = clickCell(game, action.x, action.y);
      return next === game ? game : recordUndo(game, next, action);
    }
    case 'undo': {
      const [last, ...rest] = game.undo ?? [];
      if (!last) return game;
      const map = copyMap(game.map);
      for (const prev of last.cells) map[prev.y][prev.x] = { ...prev };
      return { ...game, map, funds: game.funds + last.spent, undo: rest };
    }
    case 'load':
      // 読み込んだセーブに置き換える（お知らせ用の項目は今のものを外す）
      return { ...action.game, goalDone: null, gainLog: [], undo: [] };
    case 'selectTool': {
      const tool = TOOLS.find(t => t.id === action.tool);
      if (!tool || tool.reqEra > ERAS[game.eraIndex].id) return game;
      return { ...game, activeTool: tool.id };
    }
    case 'research': {
      const r = RESEARCH.find(t => t.id === action.id);
      const lv = level(game, action.id);
      if (!r || ERAS[game.eraIndex].id < RESEARCH_ERA || lv >= r.max) return game;
      const cost = researchCost(r, lv);
      if (game.funds < cost) return game;
      return { ...game, funds: game.funds - cost, research: { ...game.research, [r.id]: lv + 1 } };
    }
    case 'newland': {
      // 地図を作り直し、知恵だけ持っていく
      const gain = legacyGain(game);
      if (gain <= 0) return game;
      return { ...makeDefaultGame(action.rand), legacy: (game.legacy ?? 0) + gain, runs: (game.runs ?? 0) + 1 };
    }
    case 'evolve': {
      const next = ERAS[game.eraIndex + 1];
      if (!next || Math.floor(game.population) < next.req) return game;
      return { ...game, eraIndex: game.eraIndex + 1 };
    }
    default:
      return game;
  }
}

export function gameReducer(game, action) {
  const next = baseReducer(game, action);
  return next === game || action.type === 'selectTool' ? next : applyGoals(next);
}
