// マスを押したとき（開拓・建てる・撤去・強化）
import {
  MAX_CITY_LEVEL, MAX_ELEVATION, PLACEABLE, TOOLS,
  copyMap, discoverCost, flowHeight, inMap, isWater, landOf, neighborsOf, toolCost, upgradeCost,
} from './rules.js';

// 開拓したマス: 草地はときどき岩山（障害物）になる。確率は土地の種類で変わる
function discover(game, cell) {
  cell.discovered = true;
  if (cell.terrain === 'grass' && Math.random() < landOf(game).rock) {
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
  for (const c of hidden) discover(game, map[c.y][c.x]);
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
export function clickCell(game, x, y) {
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
    const cost = discoverCost(game);
    if (!adjacent || game.funds < cost) return game;
    const map = copyMap(prevMap);
    discover(game, map[y][x]);
    return { ...game, map, funds: game.funds - cost };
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

// 押しても何も起きないときの理由（起きるときは null。言うことがないときは ''）。format は数の書き方
export function blockReason(game, x, y, format = n => n.toLocaleString()) {
  if (!inMap(x, y) || clickCell(game, x, y) !== game) return null;
  const cell = game.map[y][x];
  const tool = TOOLS.find(t => t.id === game.activeTool);
  const short = cost => game.funds < cost;
  if (tool?.id === 'move') return '';
  if (tool?.id === 'explore') {
    if (short(toolCost(game, tool))) return '資金が足りません';
    const around = [-1, 0, 1].flatMap(dy => [-1, 0, 1].map(dx => game.map[y + dy]?.[x + dx])).filter(Boolean);
    return around.every(c => c.discovered) ? '霧のマスの上で使えます' : '開拓した土地の隣で使えます';
  }
  if (!cell.discovered) {
    if (!neighborsOf(game.map, x, y).some(n => n.discovered)) return '開拓した土地の隣だけ開拓できます';
    return short(discoverCost(game)) ? '資金が足りません' : '';
  }
  if (!tool || tool.id === 'move') return '';
  if (tool.id === 'upgrade') {
    if (cell.facility !== 'city') return '都市を押すと強化できます';
    if (cell.level >= MAX_CITY_LEVEL) return 'これ以上は強化できません';
    return `強化に資金 ${format(upgradeCost(game, cell.level))} が要ります`;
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
