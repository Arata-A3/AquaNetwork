// セーブ。localStorage（主）と IndexedDB（副）に同じものを書き、予備も残す。このゲーム専用のキーだけを使う
import {
  ERAS, EVENTS, FACILITIES, FIRST_EVENT_IN, GOALS_ADDED, GOALS_ADDED_AT, GROW_TICKS, HISTORY_MAX, LANDS, MAP_SIZE, MAX_CITY_LEVEL, MAX_ELEVATION, RESEARCH, TERRAINS, TOOLS,
  capacity, emptyHistory, goalsOf, landGoalIndex, makeDefaultGame,
} from './game.js';

export const SAVE_KEY = 'aquanetwork_save';
const CORRUPTED_KEY = SAVE_KEY + '_corrupted';
const BACKUP_KEY = SAVE_KEY + '_backup'; // 一定時間ごとの予備（新しい順）
const BEFORE_UPDATE_KEY = SAVE_KEY + '_before_update'; // 版が上がる前のセーブ
const ALL_KEYS = [SAVE_KEY, CORRUPTED_KEY, BACKUP_KEY, BEFORE_UPDATE_KEY];
// 2: 水道橋の高さ・都市の育ち具合 3: 地形・目標・保存した時刻 4: 資金を人口と分けた 5: 強化・研究・知恵、目標を足した 6: 土地の目標
const SAVE_VERSION = 6;
const BACKUP_EVERY_MS = 5 * 60 * 1000;
const BACKUP_COUNT = 3;
const CODE_PREFIX = 'AQUANET1:';
const APP_VERSION = typeof __APP_VERSION__ === 'undefined' ? 'test' : __APP_VERSION__;
let resetting = false;

const lsGet = k => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const lsSet = (k, v) => {
  try {
    localStorage.setItem(k, v);
  } catch (err) {
    console.error(err);
  }
};

// IndexedDB（副）。失敗しても主には書けているので、書きっぱなしでよい
const DB_NAME = 'aquanetwork';
const STORE = 'save';
function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('no indexedDB'));
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function idbPut(key, value) {
  const db = await openDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(value, key);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}
async function idbGet(key) {
  const db = await openDb();
  const value = await new Promise((resolve, reject) => {
    const req = db.transaction(STORE).objectStore(STORE).get(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  db.close();
  return value;
}

const toJson = game => {
  const { population, funds, eraIndex, activeTool, map, goalIndex, research, legacy, runs, land, event, eventIn, seed, history } = game;
  return JSON.stringify({
    saveVersion: SAVE_VERSION, appVersion: APP_VERSION, population, funds, eraIndex, activeTool, map, goalIndex, research, legacy, runs, land,
    event, eventIn, seed, history,
    savedAt: Date.now(),
  });
};

const readBackups = () => {
  try {
    const list = JSON.parse(lsGet(BACKUP_KEY) || '[]');
    return Array.isArray(list) ? list.filter(b => typeof b?.data === 'string') : [];
  } catch {
    return [];
  }
};

export function saveGame(game) {
  if (resetting) return;
  const json = toJson(game);
  lsSet(SAVE_KEY, json);
  let backups = readBackups();
  if (!backups.length || Date.now() - (backups[0].at || 0) >= BACKUP_EVERY_MS) {
    backups = [{ at: Date.now(), data: json }, ...backups].slice(0, BACKUP_COUNT);
    lsSet(BACKUP_KEY, JSON.stringify(backups));
  }
  idbPut('main', json).catch(() => {});
  idbPut('backup', backups).catch(() => {});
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
        waterLevel: Math.min(capacity({ facility }), Math.max(0, num(c.waterLevel, 0))),
        facility,
        discovered: c.discovered === true,
        // 古いセーブには無い項目は初期値にする
        deck: facility === 'aqueduct' ? Math.min(MAX_ELEVATION, Math.max(elevation, Math.round(num(c.deck, elevation)))) : 0,
        growth: Math.min(GROW_TICKS, Math.max(0, Math.floor(num(c.growth, 0)))),
        big: facility === 'city' && c.big === true,
        fed: false,
        level: facility === 'city' ? Math.min(MAX_CITY_LEVEL, Math.max(0, Math.floor(num(c.level, 0)))) : 0,
      };
    }));
  }
  return out;
}

// セーブの文字列から game を作る。読めなければ投げる
function parseSave(raw) {
  const p = JSON.parse(raw);
  if (!p || typeof p !== 'object') throw new Error('invalid save');
  const map = sanitizeMap(p.map);
  if (!map) throw new Error('invalid map');
  const game = makeDefaultGame();
  game.map = map;
  game.population = Math.max(0, num(p.population, 0));
  // 資金が無い（v1.2 まで）セーブは、人口と同じ数を資金として引き継ぐ
  game.funds = Math.max(0, num(p.funds, game.population));
  game.eraIndex = Math.min(ERAS.length - 1, Math.max(0, Math.floor(num(p.eraIndex, 0))));
  const tool = TOOLS.find(t => t.id === p.activeTool);
  if (tool && tool.reqEra <= ERAS[game.eraIndex].id) game.activeTool = tool.id;
  for (const r of RESEARCH) game.research[r.id] = Math.min(r.max, Math.max(0, Math.floor(num(p.research?.[r.id], 0))));
  game.legacy = Math.max(0, Math.floor(num(p.legacy, 0)));
  game.runs = Math.max(0, Math.floor(num(p.runs, 0)));
  game.land = LANDS.some(l => l.id === p.land) ? p.land : 'meadow'; // 土地の種類が無い前の版のセーブは草原
  const version = num(p.saveVersion, 0);
  let goalIndex = Math.max(0, Math.floor(num(p.goalIndex, 0)));
  // v1.3 までのセーブ: 目標を足した位置より先にいたら、足した分だけ進める
  if (version < 5 && goalIndex >= GOALS_ADDED_AT) goalIndex += GOALS_ADDED;
  // v1.12 までのセーブ: 土地の目標を入れた並びの番号に直す
  if (version < 6) goalIndex = landGoalIndex(game.land, goalIndex);
  game.goalIndex = Math.min(goalsOf(game.land).length, goalIndex);
  // 出来事（無い前の版のセーブは初期値のまま）
  const ev = EVENTS.find(e => e.id === p.event?.id && e.ticks);
  game.event = ev ? { id: ev.id, left: Math.min(ev.ticks, Math.max(1, Math.floor(num(p.event.left, 1)))) } : null;
  game.eventIn = Math.min(FIRST_EVENT_IN * 2, Math.max(1, Math.floor(num(p.eventIn, FIRST_EVENT_IN))));
  if (Number.isInteger(p.seed) && p.seed >= 0) game.seed = p.seed >>> 0;
  // 人口と資金の移り変わり（無い前の版のセーブは今の値から始める）
  const h = p.history;
  const pts = Array.isArray(h?.pts) ? h.pts.filter(q => Array.isArray(q) && q.length === 2 && q.every(v => Number.isFinite(v) && v >= 0)).slice(-HISTORY_MAX) : [];
  game.history = pts.length
    ? { every: Math.max(1, Math.floor(num(h.every, 20))), since: Math.max(0, Math.floor(num(h.since, 0))), t: Math.max(0, Math.floor(num(h.t, 0))), pts }
    : emptyHistory(game);
  return { game, appVersion: p.appVersion };
}

// 起動時に呼ぶ。主 → 予備の順に探す。どちらも無ければ初期状態（副は loadBackupFromDb で別に探す）
export function loadGame() {
  const raw = lsGet(SAVE_KEY);
  let corrupted = false;
  if (raw) {
    try {
      const r = parseSave(raw);
      if (r.appVersion !== APP_VERSION) lsSet(BEFORE_UPDATE_KEY, raw);
      return { game: r.game, corrupted: false, restored: false, fresh: false };
    } catch (err) {
      console.error(err);
      lsSet(CORRUPTED_KEY, raw);
      corrupted = true;
    }
  }
  for (const b of readBackups()) {
    try {
      const r = parseSave(b.data);
      lsSet(SAVE_KEY, b.data);
      return { game: r.game, corrupted: false, restored: true, fresh: false };
    } catch {
      // 次の予備を試す
    }
  }
  return { game: makeDefaultGame(), corrupted, restored: false, fresh: true };
}

// 主にも予備にも無かったとき、副（IndexedDB）から探す。見つからなければ null
export async function loadBackupFromDb() {
  try {
    const candidates = [await idbGet('main'), ...((await idbGet('backup')) || []).map(b => b?.data)];
    for (const raw of candidates) {
      if (typeof raw !== 'string') continue;
      try {
        const r = parseSave(raw);
        lsSet(SAVE_KEY, raw);
        return r;
      } catch {
        // 次を試す
      }
    }
  } catch {
    // 副が使えない
  }
  return null;
}

// ブラウザに、容量が足りないときもこのサイトの保存を消さないよう頼む
export function requestPersist() {
  navigator.storage?.persist?.().catch(() => {});
}

// セーブコード: 接頭辞 + UTF-8 の JSON を Base64 にしたもの
export function exportCode(game) {
  const bytes = new TextEncoder().encode(toJson(game));
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return CODE_PREFIX + btoa(bin);
}

// セーブコード（または書き出したファイルの中身）から game を作る。読めなければ投げる
export function importCode(text) {
  const t = String(text).trim();
  let json = t;
  if (t.startsWith(CODE_PREFIX)) {
    const bin = atob(t.slice(CODE_PREFIX.length).replace(/\s/g, ''));
    json = new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0)));
  }
  return parseSave(json).game;
}

// 自分のキーと副を全部消す。消したあとの自動セーブで書き戻さないようにする（消し終わるまで待てる）
export async function clearSave() {
  resetting = true;
  for (const k of ALL_KEYS) {
    try {
      localStorage.removeItem(k);
    } catch (err) {
      console.error(err);
    }
  }
  await new Promise(resolve => {
    if (typeof indexedDB === 'undefined') return resolve();
    const req = indexedDB.deleteDatabase(DB_NAME);
    req.onsuccess = req.onerror = req.onblocked = () => resolve();
  });
}
