// 決まり: 数値・道具・時代・研究と、マスの基本の計算
export const MAP_SIZE = 22;
export const DISCOVER_COST = 30; // エリア開拓にかかる資金
export const FUNDS_PER_GAIN = 2; // 人口が 1 人増えるごとに入る資金（待っているだけでは収入が増えないように）
export const TICK_MS = 300; // 水が流れる間隔
export const MAX_ELEVATION = 4;

// 第二紀: 大都市への成長
export const GROW_TICKS = 100; // 水が続けて届くと大都市になるまでの回数（300ms × 100 = 30 秒）

// 第四紀: 降雨装置が雨を降らせる範囲
export const RAIN_RADIUS = 2; // 周り 5×5 マス

// 第二紀から: 都市の強化。1 段ごとに人口の増え方が LEVEL_MULTIPLIER 倍、値段は UPGRADE_GROWTH 倍（上限は実質なし）
export const MAX_CITY_LEVEL = 200;
export const LEVEL_MULTIPLIER = 1.5;
const UPGRADE_BASE = 500;
const UPGRADE_GROWTH = 3;
// 置くたびに値段が上がる施設（すでにある数 × 倍率）。水源は最初の 1 つを数えない
const ESCALATE = { source: 1.8, plant: 2 };
const FREE_COUNT = { source: 1 };

// 第六紀: 送水塔にためられる量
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
export const level = (game, id) => game.research?.[id] ?? 0;
export const researchCost = (r, lv) => Math.round(r.base * 4 ** lv);

// 新天地: 第四紀から、地図を作り直す代わりに「知恵」をもらう。知恵 1 つで人口の増え方 +10%
export const NEWLAND_ERA = 4;
const LEGACY_BONUS = 0.1;
export const legacyGain = game => (ERAS[game.eraIndex].id >= NEWLAND_ERA ? Math.floor(Math.sqrt(game.population / 10000)) : 0);
export const legacyMultiplier = legacy => 1 + legacy * LEGACY_BONUS;

// 土地の種類。新天地へ移るときに候補から選ぶ（最初は草原）
// gain: 人口の増え方、elev: 標高 1 段ごとの増え方、evap: 蒸発、discover: 霧の開拓の費用、rock: 開拓したマスが岩山になる確率
export const LANDS = [
  { id: 'meadow', label: '草原', desc: '川と湖と森がほどよくある', rule: '決まりはふだんどおり' },
  { id: 'island', label: '島', desc: '周りを水に囲まれ、置ける土地が狭い', rule: '霧の開拓が半額', discover: 0.5, rock: 0.1 },
  { id: 'mountain', label: '山地', desc: '高低差が大きく、岩山が多い', rule: '高台の都市がさらに多く増える', elev: 0.8, rock: 0.3 },
  { id: 'desert', label: '砂漠', desc: '川と湖が少なく、森がほとんどない', rule: '蒸発が 2 倍、人口の増え方 ×1.3', evap: 2, gain: 1.3, rock: 0.1 },
  { id: 'marsh', label: '湿地', desc: '低地に湖と川と森が多い', rule: '人口の増え方 ×0.8', gain: 0.8, rock: 0.05 },
];
const LAND_DEFAULT = { gain: 1, elev: 0.5, evap: 1, discover: 1, rock: 0.15 };
export const landOf = game => ({ ...LAND_DEFAULT, ...(LANDS.find(l => l.id === game.land) ?? LANDS[0]) });
export const discoverCost = game => Math.round(DISCOVER_COST * landOf(game).discover);

// 新天地の候補: 今の土地を除いた中から 3 つ。移った回数で決まる（画面を開き直しても変わらない）
export function landChoices(game) {
  const pool = LANDS.filter(l => l.id !== (game.land ?? 'meadow'));
  let seed = ((game.runs ?? 0) + 1) * 2654435761 % 4294967296;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, 3);
}

// 地形。川と湖は水が自然にわき、隣の低い施設へ流れる（施設は置けない）
export const TERRAINS = ['grass', 'forest', 'river', 'lake'];
export const WATER_REFILL = { river: 1, lake: 2 };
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
export const PLACEABLE = ['source', 'channel', 'city', 'aqueduct', 'reservoir', 'pump', 'rain', 'plant', 'hub'];
export const SENDERS = ['source', 'channel', 'pump', 'aqueduct', 'reservoir', 'plant', 'hub']; // 水を送り出せる
export const RECEIVERS = ['channel', 'city', 'pump', 'aqueduct', 'reservoir', 'hub']; // 水を受け取れる
export const LIFTS = ['pump', 'plant', 'hub']; // 高さに関係なく送り、受け取る
export const RAIN_TARGETS = ['channel', 'city', 'aqueduct', 'reservoir', 'pump', 'hub'];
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
export const inMap = (x, y) => x >= 0 && x < MAP_SIZE && y >= 0 && y < MAP_SIZE;
export const neighborsOf = (map, x, y) =>
  NEIGHBORS.filter(({ dx, dy }) => inMap(x + dx, y + dy)).map(({ dx, dy }) => map[y + dy][x + dx]);

export function visibleTools(game) {
  return TOOLS.filter(t => t.reqEra <= ERAS[game.eraIndex].id);
}

export const copyMap = map => map.map(row => row.map(c => ({ ...c })));

// 森の隣か
export const nextToForest = (map, c) => neighborsOf(map, c.x, c.y).some(n => n.discovered && n.terrain === 'forest');
