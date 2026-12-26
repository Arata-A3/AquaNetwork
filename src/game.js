// ゲームの状態と計算（画面に頼らない純粋な関数）。中身は game/ に分けてある
import { ERAS, RESEARCH, RESEARCH_ERA, TOOLS, copyMap, landChoices, legacyGain, level, researchCost } from './game/rules.js';
import { makeDefaultGame } from './game/mapgen.js';
import { clickCell } from './game/build.js';
import { advance, tick } from './game/sim.js';
import { applyGoals } from './game/goals.js';
export * from './game/rules.js';
export * from './game/mapgen.js';
export * from './game/build.js';
export * from './game/sim.js';
export * from './game/goals.js';
export * from './game/events.js';
export * from './game/stats.js';

const UNDO_LIMIT = 30; // 戻せる操作の数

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
      return { ...action.game, goalDone: null, eventNews: null, gainLog: [], undo: [] };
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
      // 選んだ土地で地図を作り直し、知恵だけ持っていく
      const gain = legacyGain(game);
      const land = landChoices(game).find(l => l.id === action.land);
      if (gain <= 0 || !land) return game;
      return { ...makeDefaultGame(action.rand, land.id), legacy: (game.legacy ?? 0) + gain, runs: (game.runs ?? 0) + 1 };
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
