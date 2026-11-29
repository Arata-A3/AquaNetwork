// ゲームの状態と計算（画面に頼らない純粋な関数）

export const MAP_SIZE = 22;
export const DISCOVER_COST = 30; // エリア開拓にかかるコスト
export const TICK_MS = 300; // 水が流れる間隔
// 別のタブや最小化で遅れた分をまとめて流すときの上限（1 時間分。重くならないように）
export const MAX_CATCHUP_TICKS = Math.round((60 * 60 * 1000) / TICK_MS);
const RATE_WINDOW = 10; // 人口増加率を何回分の流れで平均するか
export const MAX_ELEVATION = 4;
const ROCK_CHANCE = 0.15; // 開拓したマスが岩山になる確率

// 第二紀: 大都市への成長
export const GROW_TICKS = 100; // 水が続けて届くと大都市になるまでの回数（300ms × 100 = 30 秒）
const BIG_CITY_MULTIPLIER = 2;

// 第四紀: 降雨装置
const RAIN_RADIUS = 2; // 周り 5×5 マス
const RAIN_AMOUNT = 0.5; // 1 回の流れで降らせる水

export const ERAS = [
  { id: 1, name: '第一紀: 石器の泉水', req: 0, desc: '自然の地形に沿って水を流す時代。' },
  { id: 2, name: '第二紀: ローマ水道橋', req: 1000, desc: '高い場所から水を引く技術が生まれた。' },
  { id: 3, name: '第三紀: 蒸気ポンプ', req: 10000, desc: '重力に逆らい、下から上へ水を押し上げる。' },
  { id: 4, name: '第四紀: 惑星テラフォーム', req: 100000, desc: '星の地形を変え、惑星規模のネットワークを構築する。' },
];

export const TOOLS = [
  { id: 'source', label: '水源', cost: 100, reqEra: 1, desc: '水がわき出る。高い場所に置くと遠くまで流せる' },
  { id: 'channel', label: '水路', cost: 10, reqEra: 1, desc: '同じ高さか低いマスへ水を流す' },
  { id: 'city', label: '都市', cost: 50, reqEra: 1, desc: '水が届くと人口が増える。高台ほど多く増える' },
  { id: 'aqueduct', label: '水道橋', cost: 80, reqEra: 2, desc: '隣のいちばん高い所と同じ高さで水を渡す。谷をまたげる' },
  { id: 'reservoir', label: '貯水池', cost: 150, reqEra: 2, desc: '水を 30 までためて、少しずつ流し続ける' },
  { id: 'pump', label: 'ポンプ', cost: 500, reqEra: 3, desc: '高さに関係なく、隣の施設へ水を送る' },
  { id: 'raise', label: '盛り土', cost: 1000, reqEra: 4, desc: 'マスの標高を 1 段上げる' },
  { id: 'lower', label: '掘削', cost: 1000, reqEra: 4, desc: 'マスの標高を 1 段下げる。岩山も削れる' },
  { id: 'rain', label: '降雨装置', cost: 2000, reqEra: 4, desc: '周り 5×5 マスの施設に雨を降らせる' },
  { id: 'explore', label: '一斉開拓', cost: 200, reqEra: 4, desc: '黒いマスを 3×3 まとめて開拓する' },
  { id: 'remove', label: '撤去', cost: 5, reqEra: 1, desc: '置いた施設を取り除く（岩山は除けない）' },
];

// マスに置かれる物（道具のうち、置く物だけ + 岩山）
export const FACILITIES = ['source', 'channel', 'city', 'aqueduct', 'reservoir', 'pump', 'rain', 'rock'];
const PLACEABLE = ['source', 'channel', 'city', 'aqueduct', 'reservoir', 'pump', 'rain'];
const SENDERS = ['source', 'channel', 'pump', 'aqueduct', 'reservoir']; // 水を送り出せる
const RECEIVERS = ['channel', 'city', 'pump', 'aqueduct', 'reservoir']; // 水を受け取れる
const RAIN_TARGETS = ['channel', 'city', 'aqueduct', 'reservoir', 'pump'];

// 水をためられる量
export function capacity(cell) {
  return cell.facility === 'reservoir' ? 30 : 10;
}

// 水の流れで使う高さ。水道橋は橋の上（deck）の高さで流れる
export function flowHeight(cell) {
  return cell.facility === 'aqueduct' ? cell.deck : cell.elevation;
}

function makeCell(x, y, elevation, discovered) {
  return { x, y, elevation, waterLevel: 0, facility: null, discovered, deck: 0, growth: 0, big: false };
}

function generateInitialMap() {
  const map = [];
  for (let y = 0; y < MAP_SIZE; y++) {
    const row = [];
    for (let x = 0; x < MAP_SIZE; x++) {
      const distFromCenter = Math.sqrt((x - MAP_SIZE / 2) ** 2 + (y - MAP_SIZE / 2) ** 2);
      let elevation = Math.min(MAX_ELEVATION, Math.max(0, MAX_ELEVATION - Math.floor(distFromCenter / 3.5)));
      if (Math.random() > 0.8 && elevation > 0) elevation -= 1;
      // 中央付近は初期から開拓済み
      const discovered = x >= 8 && x <= 13 && y >= 8 && y <= 13;
      row.push(makeCell(x, y, elevation, discovered));
    }
    map.push(row);
  }
  // 中央に確定で1つ水源を置く（最初のチュートリアル用）
  map[10][10].facility = 'source';
  map[10][10].elevation = MAX_ELEVATION;
  return map;
}

export function makeDefaultGame() {
  return {
    population: 150, // 初期資金150からスタート
    eraIndex: 0,
    activeTool: 'channel',
    map: generateInitialMap(),
    gainLog: [], // 直近の流れごとの人口の増え方（保存しない）
  };
}

export function popPerSec(game) {
  if (game.gainLog.length === 0) return 0;
  const sum = game.gainLog.reduce((a, b) => a + b, 0);
  return sum / (game.gainLog.length * (TICK_MS / 1000));
}

export function visibleTools(game) {
  return TOOLS.filter(t => t.reqEra <= ERAS[game.eraIndex].id);
}

const copyMap = map => map.map(row => row.map(c => ({ ...c })));

const NEIGHBORS = [
  { dx: 0, dy: -1 }, { dx: 0, dy: 1 }, { dx: -1, dy: 0 }, { dx: 1, dy: 0 },
];
const inMap = (x, y) => x >= 0 && x < MAP_SIZE && y >= 0 && y < MAP_SIZE;
const neighborsOf = (map, x, y) =>
  NEIGHBORS.filter(({ dx, dy }) => inMap(x + dx, y + dy)).map(({ dx, dy }) => map[y + dy][x + dx]);

// 開拓したマス: ときどき岩山（障害物）になる
function discover(cell) {
  cell.discovered = true;
  if (Math.random() < ROCK_CHANCE) {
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
  return { ...game, map, population: game.population - cost };
}

// 水道橋の橋の高さ: 隣のいちばん高い所（隣が水道橋なら、その橋の高さ）
function deckHeight(map, x, y) {
  const heights = neighborsOf(map, x, y)
    .filter(n => n.discovered && n.facility !== 'rock')
    .map(flowHeight);
  return Math.max(map[y][x].elevation, ...heights);
}

// マスを押したとき
function clickCell(game, x, y) {
  const prevMap = game.map;
  const cell = prevMap[y][x];
  const tool = TOOLS.find(t => t.id === game.activeTool);

  if (tool && tool.id === 'explore') {
    if (game.population < tool.cost) return game;
    return exploreArea(game, x, y, tool.cost);
  }

  // 未開拓の場合: 隣が開拓済みなら開拓できる
  if (!cell.discovered) {
    const adjacent = neighborsOf(prevMap, x, y).some(n => n.discovered);
    if (!adjacent || game.population < DISCOVER_COST) return game;
    const map = copyMap(prevMap);
    discover(map[y][x]);
    return { ...game, map, population: game.population - DISCOVER_COST };
  }

  if (!tool || game.population < tool.cost) return game;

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
    return { ...game, map, population: game.population - tool.cost };
  }

  // 岩山には何もできない（撤去不可の障害物）
  if (cell.facility === 'rock') return game;

  if (tool.id === 'remove') {
    if (!cell.facility) return game;
    const map = copyMap(prevMap);
    Object.assign(map[y][x], { facility: null, waterLevel: 0, deck: 0, growth: 0, big: false });
    return { ...game, map, population: game.population - tool.cost };
  }

  if (cell.facility || !PLACEABLE.includes(tool.id)) return game;
  const map = copyMap(prevMap);
  const c = map[y][x];
  c.facility = tool.id;
  c.growth = 0;
  c.big = false;
  if (tool.id === 'source') c.waterLevel = 10;
  if (tool.id === 'aqueduct') c.deck = deckHeight(map, x, y);
  return { ...game, map, population: game.population - tool.cost };
}

// 水が 1 回流れる
function tick(game) {
  const prevMap = game.map;
  const map = copyMap(prevMap);
  const canGrow = ERAS[game.eraIndex].id >= 2;
  let gained = 0;

  for (const row of map) {
    for (const c of row) {
      if (c.facility === 'source') c.waterLevel = Math.min(10, c.waterLevel + 3);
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
      if (cell.waterLevel <= 0 || !cell.discovered || !SENDERS.includes(cell.facility)) continue;

      const targets = neighborsOf(prevMap, x, y).filter(nb =>
        nb.discovered &&
        RECEIVERS.includes(nb.facility) &&
        nb.waterLevel < capacity(nb) &&
        // 重力による流れ。ポンプは高さを無視して送れる
        (cell.facility === 'pump' || flowHeight(nb) <= flowHeight(cell)));

      if (targets.length > 0) {
        const per = Math.min(cell.waterLevel, 2) / targets.length;
        for (const t of targets) {
          changes[t.y][t.x] += per;
          changes[y][x] -= per;
        }
      }
    }
  }

  for (let y = 0; y < MAP_SIZE; y++) {
    for (let x = 0; x < MAP_SIZE; x++) {
      const c = map[y][x];
      c.waterLevel += changes[y][x];
      if (c.facility !== 'source') c.waterLevel -= 0.1; // 蒸発
      c.waterLevel = Math.min(capacity(c), Math.max(0, c.waterLevel));

      if (c.facility === 'city') {
        if (c.waterLevel >= 1) {
          // 都市で人口加算。高台にある都市ほど倍率が高い。大都市はさらに倍
          gained += (1 + c.elevation * 0.5) * (c.big ? BIG_CITY_MULTIPLIER : 1);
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
  return { ...game, map, population: game.population + gained, gainLog };
}

export function gameReducer(game, action) {
  switch (action.type) {
    case 'tick':
      return tick(game);
    case 'ticks': {
      // 遅れた回数だけまとめて流す
      const n = Math.min(Math.max(0, Math.floor(action.n) || 0), MAX_CATCHUP_TICKS);
      let g = game;
      for (let i = 0; i < n; i++) g = tick(g);
      return g;
    }
    case 'click':
      return clickCell(game, action.x, action.y);
    case 'selectTool': {
      const tool = TOOLS.find(t => t.id === action.tool);
      if (!tool || tool.reqEra > ERAS[game.eraIndex].id) return game;
      return { ...game, activeTool: tool.id };
    }
    case 'evolve': {
      const next = ERAS[game.eraIndex + 1];
      if (!next || Math.floor(game.population) < next.req) return game;
      return { ...game, eraIndex: game.eraIndex + 1 };
    }
    case 'reset':
      return makeDefaultGame();
    default:
      return game;
  }
}
