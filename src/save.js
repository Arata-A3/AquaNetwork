// セーブ（localStorage）。このゲーム専用のキーだけを使う
import { ERAS, FACILITIES, MAP_SIZE, TOOLS, makeDefaultGame } from './game.js';

export const SAVE_KEY = 'aquanetwork_save';
const CORRUPTED_KEY = SAVE_KEY + '_corrupted';
const SAVE_VERSION = 1;
let resetting = false;

export function saveGame(game) {
  if (resetting) return;
  try {
    const { population, eraIndex, activeTool, map } = game;
    localStorage.setItem(SAVE_KEY, JSON.stringify({ saveVersion: SAVE_VERSION, population, eraIndex, activeTool, map }));
  } catch (err) {
    console.error(err);
  }
}

const num = (v, fallback) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

// 読み込んだ地図が正しい形か確かめ、値をそろえる。だめなら null
function sanitizeMap(map) {
  if (!Array.isArray(map) || map.length !== MAP_SIZE) return null;
  const out = [];
  for (let y = 0; y < MAP_SIZE; y++) {
    const row = map[y];
    if (!Array.isArray(row) || row.length !== MAP_SIZE) return null;
    out.push(row.map((c, x) => {
      if (!c || typeof c !== 'object') throw new Error('invalid cell');
      return {
        x,
        y,
        elevation: Math.min(4, Math.max(0, Math.round(num(c.elevation, 0)))),
        waterLevel: Math.min(10, Math.max(0, num(c.waterLevel, 0))),
        facility: FACILITIES.includes(c.facility) ? c.facility : null,
        discovered: c.discovered === true,
      };
    }));
  }
  return out;
}

// 起動時に呼ぶ。保存がなければ初期状態、壊れていれば退避して初期状態
export function loadGame() {
  const game = makeDefaultGame();
  let raw = null;
  try {
    raw = localStorage.getItem(SAVE_KEY);
  } catch (err) {
    console.error(err);
  }
  if (!raw) return { game, corrupted: false };

  try {
    const p = JSON.parse(raw);
    if (!p || typeof p !== 'object') throw new Error('invalid save');
    const map = sanitizeMap(p.map);
    if (!map) throw new Error('invalid map');
    game.map = map;
    game.population = Math.max(0, num(p.population, game.population));
    game.eraIndex = Math.min(ERAS.length - 1, Math.max(0, Math.floor(num(p.eraIndex, 0))));
    const tool = TOOLS.find(t => t.id === p.activeTool);
    if (tool && tool.reqEra <= ERAS[game.eraIndex].id) game.activeTool = tool.id;
    return { game, corrupted: false };
  } catch (err) {
    console.error(err);
    try {
      localStorage.setItem(CORRUPTED_KEY, raw);
    } catch {
      // 退避できなくても初期状態で始める
    }
    return { game: makeDefaultGame(), corrupted: true };
  }
}

// 自分のキーだけ消す。消したあとの自動セーブで書き戻さないようにする
export function clearSave() {
  resetting = true;
  try {
    localStorage.removeItem(SAVE_KEY);
    localStorage.removeItem(CORRUPTED_KEY);
  } catch (err) {
    console.error(err);
  }
}

export function resumeSaving() {
  resetting = false;
}
