// 統計の画面のための記録: 人口と資金の移り変わり
// every 回の流れごとに 1 点ずつ残し、HISTORY_MAX 点を超えたら 1 つおきに間引いて間隔を倍にする（遊んだ時間の全体が残る）
import { TICK_MS } from './rules.js';

export const HISTORY_MAX = 240;
const FIRST_EVERY = 20; // 6 秒ごと

export const emptyHistory = game => ({ every: FIRST_EVERY, since: 0, t: 0, pts: [[game.population, game.funds]] });

// n 回分の流れが進んだことを記録する
export function recordHistory(game, n = 1) {
  const h = game.history ?? emptyHistory(game);
  let { every, pts } = h;
  let since = h.since + n;
  if (since >= every) {
    since = n >= every ? 0 : since - every;
    pts = [...pts, [game.population, game.funds]];
    if (pts.length > HISTORY_MAX) {
      pts = pts.filter((_, i) => i % 2 === 0);
      every *= 2;
    }
  }
  return { ...game, history: { every, since, t: h.t + n, pts } };
}

// 回数を「12 秒」「5 分」「1.5 時間」にする
export function timeText(ticks) {
  const s = (ticks * TICK_MS) / 1000;
  if (s < 60) return `${Math.floor(s)} 秒`;
  if (s < 3600) return `${Math.floor(s / 60)} 分`;
  return `${(s / 3600).toFixed(s < 36000 ? 1 : 0)} 時間`;
}

// 記録の点に、それぞれの時刻（回数）を付ける。最後に今の値を足す
export function historySeries(history, now) {
  const { every, since, t, pts } = history;
  const end = t - since;
  const out = pts.map((p, i) => ({ t: Math.max(0, end - (pts.length - 1 - i) * every), v: p }));
  if (since > 0 || out.length < 2) out.push({ t, v: now });
  return out;
}
