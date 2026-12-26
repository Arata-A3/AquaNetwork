// 水の流れと人口・資金の増え方
import {
  ERAS, FUNDS_PER_GAIN, GROW_TICKS, LEVEL_MULTIPLIER, LIFTS, MAP_SIZE, RAIN_RADIUS, RAIN_TARGETS, RECEIVERS, SENDERS, TICK_MS, WATER_REFILL,
  capacity, copyMap, flowHeight, inMap, isWater, landOf, legacyMultiplier, level, neighborsOf, nextToForest,
} from './rules.js';
import { eventEvap, eventGain, eventRain, stepEvent } from './events.js';
import { recordHistory } from './stats.js';

// 別のタブにいた間に進める上限（12 時間分）
export const MAX_CATCHUP_TICKS = Math.round((12 * 60 * 60 * 1000) / TICK_MS);
// まとめて進めるとき、1 回ずつ計算する回数。これより多い分は直近の増え方の平均で足す（重くならないように）
const SIM_LIMIT = 400;
const AVG_WINDOW = 100;
const RATE_WINDOW = 10; // 人口増加率を何回分の流れで平均するか
const BIG_CITY_MULTIPLIER = 2; // 第二紀: 大都市の増え方
const FOREST_BONUS = 1.5; // 森の隣の都市の増え方
const RAIN_AMOUNT = 0.5; // 1 回の流れで降らせる水
// 第五紀: 淡水化プラント（水が多くわき、高さに関係なく送る）
const PLANT_REFILL = 10;
const PLANT_FLOW = 6; // 1 回に送り出せる量（ほかは 2）

// 人口が 1 人増えるごとに入る資金（研究の交易で増える）
const fundsRate = game => FUNDS_PER_GAIN * (1 + 0.25 * level(game, 'trade'));

export function popPerSec(game) {
  if (game.gainLog.length === 0) return 0;
  const sum = game.gainLog.reduce((a, b) => a + b, 0);
  return sum / (game.gainLog.length * (TICK_MS / 1000));
}

export const fundsPerSec = game => popPerSec(game) * fundsRate(game);

// 水の届いた都市 1 つが 1 回の流れで増やす人口。高台ほど多く、大都市・森の隣・強化・土地の種類で変わる
export function cityGain(game, c, map = game.map) {
  const big = c.big ? BIG_CITY_MULTIPLIER + 0.5 * level(game, 'metro') : 1;
  const land = landOf(game);
  return (1 + c.elevation * land.elev) * land.gain * big * (nextToForest(map, c) ? FOREST_BONUS : 1) * LEVEL_MULTIPLIER ** c.level *
    legacyMultiplier(game.legacy ?? 0) * eventGain(game);
}

// 水が 1 回流れる
export function tick(game) {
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

  // 大雨: 水路や都市などに水が増える
  const rain = eventRain(game);
  if (rain > 0) {
    for (const t of map.flat()) {
      if (t.discovered && RAIN_TARGETS.includes(t.facility)) t.waterLevel = Math.min(capacity(t), t.waterLevel + rain);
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

  const evaporation = (0.1 - 0.02 * level(game, 'cover')) * landOf(game).evap * eventEvap(game);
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
          gained += cityGain(game, c, map);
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
  const next = { ...game, map, population: game.population + gained, funds: game.funds + income, gainLog };
  return recordHistory(stepEvent(next, fundsPerSec(next)));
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
    // 続いていた出来事はそこで終わり、次の出来事までの回数だけ減らす
    g = { ...g, population: g.population + avg * r, funds: g.funds + avg * r * fundsRate(g), event: null, eventIn: Math.max(1, (g.eventIn ?? 1) - r) };
    g = recordHistory(g, r);
  }
  return g;
}
