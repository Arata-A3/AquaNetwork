// セーブ（localStorage）。このゲーム専用のキーだけを使う
import { ERAS, FACILITIES, GOALS, GROW_TICKS, MAP_SIZE, MAX_ELEVATION, TERRAINS, TOOLS, makeDefaultGame } from './game.js';

export const SAVE_KEY = 'aquanetwork_save';
const CORRUPTED_KEY = SAVE_KEY + '_corrupted';
const SAVE_VERSION = 3; // 2: 水道橋の高さ・都市の育ち具合を追加 3: 地形・目標・保存した時刻を追加
let resetting = false;

export function saveGame(game) {
  if (resetting) return;
  try {
    const { population, eraIndex, activeTool, map, goalIndex } = game;
    const savedAt = Date.now();
    localStorage.setItem(SAVE_KEY, JSON.stringify({ saveVersion: SAVE_VERSION, population, eraIndex, activeTool, map, goalIndex, savedAt }));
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
      const terrain = TERRAINS.includes(c.terrain) ? c.terrain : 'grass';
      const water = terrain === 'river' || terrain === 'lake';
      const facility = !water && FACILITIES.includes(c.facility) ? c.facility : null;
      const elevation = Math.min(MAX_ELEVATION, Math.max(0, Math.round(num(c.elevation, 0))));
      return {
        x,
        y,
        elevation,
        terrain,
        waterLevel: Math.min(facility === 'reservoir' ? 30 : 10, Math.max(0, num(c.waterLevel, 0))),
        facility,
        discovered: c.discovered === true,
        // 古いセーブには無い項目は初期値にする
        deck: facility === 'aqueduct' ? Math.min(MAX_ELEVATION, Math.max(elevation, Math.round(num(c.deck, elevation)))) : 0,
        growth: Math.min(GROW_TICKS, Math.max(0, Math.floor(num(c.growth, 0)))),
        big: facility === 'city' && c.big === true,
        fed: false,
      };
    }));
  }
  return out;
}

// 起動時に呼ぶ。保存がなければ初期状態、壊れていれば退避して初期状態
// awayMs: 前に保存してから過ぎた時間（閉じていた間の分を進めるため。分からなければ 0）
export function loadGame(now = Date.now()) {
  const game = makeDefaultGame();
  let raw = null;
  try {
    raw = localStorage.getItem(SAVE_KEY);
  } catch (err) {
    console.error(err);
  }
  if (!raw) return { game, corrupted: false, awayMs: 0 };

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
    game.goalIndex = Math.min(GOALS.length, Math.max(0, Math.floor(num(p.goalIndex, 0))));
    const savedAt = num(p.savedAt, now);
    return { game, corrupted: false, awayMs: Math.max(0, now - savedAt) };
  } catch (err) {
    console.error(err);
    try {
      localStorage.setItem(CORRUPTED_KEY, raw);
    } catch {
      // 退避できなくても初期状態で始める
    }
    return { game: makeDefaultGame(), corrupted: true, awayMs: 0 };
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
