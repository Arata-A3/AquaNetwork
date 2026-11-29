// ゲームの状態と計算（画面に頼らない純粋な関数）

export const MAP_SIZE = 22;
export const DISCOVER_COST = 30; // エリア開拓にかかるコスト
export const TICK_MS = 300; // 水が流れる間隔
const RATE_WINDOW = 10; // 人口増加率を何回分の流れで平均するか

export const ERAS = [
  { id: 1, name: '第一紀: 石器の泉水', req: 0, desc: '自然の地形に沿って水を流す時代。' },
  { id: 2, name: '第二紀: ローマ水道橋', req: 1000, desc: '高い場所から水を引く技術が生まれた。' },
  { id: 3, name: '第三紀: 蒸気ポンプ', req: 10000, desc: '重力に逆らい、下から上へ水を押し上げる。' },
  { id: 4, name: '第四紀: 惑星テラフォーム', req: 100000, desc: '星の地形を変え、惑星規模のネットワークを構築する。' },
];

export const TOOLS = [
  { id: 'source', label: '水源', cost: 100, reqEra: 1 },
  { id: 'channel', label: '水路', cost: 10, reqEra: 1 },
  { id: 'city', label: '都市', cost: 50, reqEra: 1 },
  { id: 'pump', label: 'ポンプ', cost: 500, reqEra: 3 },
  { id: 'remove', label: '撤去', cost: 5, reqEra: 1 },
];

export const FACILITIES = ['source', 'channel', 'city', 'pump', 'rock'];

function generateInitialMap() {
  const map = [];
  for (let y = 0; y < MAP_SIZE; y++) {
    const row = [];
    for (let x = 0; x < MAP_SIZE; x++) {
      const distFromCenter = Math.sqrt((x - MAP_SIZE / 2) ** 2 + (y - MAP_SIZE / 2) ** 2);
      let elevation = Math.min(4, Math.max(0, 4 - Math.floor(distFromCenter / 3.5)));
      if (Math.random() > 0.8 && elevation > 0) elevation -= 1;
      // 中央付近は初期から開拓済み
      const discovered = x >= 8 && x <= 13 && y >= 8 && y <= 13;
      row.push({ x, y, elevation, waterLevel: 0, facility: null, discovered });
    }
    map.push(row);
  }
  // 中央に確定で1つ水源を置く（最初のチュートリアル用）
  map[10][10].facility = 'source';
  map[10][10].elevation = 4;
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

// マスを押したとき
function clickCell(game, x, y) {
  const prevMap = game.map;
  const cell = prevMap[y][x];

  // 未開拓の場合: 隣が開拓済みなら開拓できる
  if (!cell.discovered) {
    const adjacent = NEIGHBORS.some(({ dx, dy }) => inMap(x + dx, y + dy) && prevMap[y + dy][x + dx].discovered);
    if (!adjacent || game.population < DISCOVER_COST) return game;
    const map = copyMap(prevMap);
    map[y][x].discovered = true;
    // 開拓時に15%の確率で「岩山（障害物）」になる
    if (Math.random() < 0.15) {
      map[y][x].facility = 'rock';
      map[y][x].elevation = 4; // 岩は常に高い
    }
    return { ...game, map, population: game.population - DISCOVER_COST };
  }

  // 岩山には何もできない（撤去不可の障害物）
  if (cell.facility === 'rock') return game;

  const tool = TOOLS.find(t => t.id === game.activeTool);
  if (!tool || game.population < tool.cost) return game;

  if (tool.id === 'remove') {
    if (!cell.facility) return game;
    const map = copyMap(prevMap);
    map[y][x].facility = null;
    map[y][x].waterLevel = 0;
    return { ...game, map, population: game.population - tool.cost };
  }

  if (cell.facility) return game;
  const map = copyMap(prevMap);
  map[y][x].facility = tool.id;
  if (tool.id === 'source') map[y][x].waterLevel = 10;
  return { ...game, map, population: game.population - tool.cost };
}

// 水が 1 回流れる
function tick(game) {
  const prevMap = game.map;
  const map = copyMap(prevMap);
  let gained = 0;

  for (const row of map) {
    for (const c of row) {
      if (c.facility === 'source') c.waterLevel = Math.min(10, c.waterLevel + 3);
    }
  }

  const changes = Array.from({ length: MAP_SIZE }, () => Array(MAP_SIZE).fill(0));

  for (let y = 0; y < MAP_SIZE; y++) {
    for (let x = 0; x < MAP_SIZE; x++) {
      const cell = prevMap[y][x];
      if (cell.waterLevel <= 0 || !cell.discovered) continue;
      if (!['channel', 'source', 'pump'].includes(cell.facility)) continue;

      const targets = [];
      for (const { dx, dy } of NEIGHBORS) {
        const nx = x + dx, ny = y + dy;
        if (!inMap(nx, ny)) continue;
        const nb = prevMap[ny][nx];
        if (!nb.discovered) continue;
        if (!['channel', 'city', 'pump'].includes(nb.facility) || nb.waterLevel >= 10) continue;
        // 重力による流れ。ポンプは標高を無視して上に送れる
        if (cell.facility === 'pump' || nb.elevation <= cell.elevation) targets.push({ nx, ny });
      }

      if (targets.length > 0) {
        const per = Math.min(cell.waterLevel, 2) / targets.length;
        for (const t of targets) {
          changes[t.ny][t.nx] += per;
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
      c.waterLevel = Math.min(10, Math.max(0, c.waterLevel));

      if (c.facility === 'city' && c.waterLevel >= 1) {
        // 都市で人口加算。高台にある都市ほど倍率が高い
        gained += 1 + c.elevation * 0.5;
        c.waterLevel -= 1;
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
