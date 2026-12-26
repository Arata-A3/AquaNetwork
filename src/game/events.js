// ときどき起きる出来事（大雨・豊作・干ばつなど）。第二紀から起きる
import { ERAS } from './rules.js';

// effect: 続いている間に画面の上に出す短い説明。ticks: 続く回数（1 回 = 0.3 秒）。gain: 人口の増え方の倍率、evap: 蒸発の倍率、rain: 1 回の流れで施設に増える水
// funds: すぐにもらえる資金（毎秒の資金の何秒分か。少なくとも min）
export const EVENTS = [
  { id: 'rain', label: '大雨', icon: 'rain', good: true, text: '川があふれ、水路と都市に水が増えます', effect: '水が増える', ticks: 200, rain: 0.4 },
  { id: 'harvest', label: '豊作', icon: 'wheat', good: true, text: '人口の増え方が 1.5 倍になります', effect: '人口 ×1.5', ticks: 200, gain: 1.5 },
  { id: 'trader', label: '旅の商人', icon: 'coin', good: true, text: '水を買い取って、資金を置いていきました', funds: 60, min: 200 },
  { id: 'drought', label: '干ばつ', icon: 'sun', good: false, text: '蒸発が 2 倍になります', effect: '蒸発 ×2', ticks: 200, evap: 2 },
  { id: 'cold', label: '寒波', icon: 'snow', good: false, text: '人口の増え方が 0.7 倍になります', effect: '人口 ×0.7', ticks: 150, gain: 0.7 },
];

// 土地ごとの起きやすさ（書いていないものは 1）
const WEIGHTS = {
  island: { rain: 1.5 },
  desert: { rain: 0.5, drought: 2 },
  marsh: { rain: 1.5, drought: 0.5 },
  mountain: { cold: 1.5 },
};

export const EVENT_START_ERA = 2; // 第二紀から
const EVENT_GAP = [600, 1200]; // 次の出来事までの回数（3〜6 分）
export const FIRST_EVENT_IN = 600;

// 今続いている出来事（無ければ null）
export const eventOf = game => (game.event ? EVENTS.find(e => e.id === game.event.id) ?? null : null);
export const eventGain = game => eventOf(game)?.gain ?? 1;
export const eventEvap = game => eventOf(game)?.evap ?? 1;
export const eventRain = game => eventOf(game)?.rain ?? 0;

// 決まった数から次の数を作る（同じセーブからは同じ出来事が起きる）
const nextSeed = s => (Math.imul(s >>> 0, 1664525) + 1013904223) >>> 0;
const unit = s => s / 4294967296;

export function pickEvent(land, r) {
  const w = EVENTS.map(e => WEIGHTS[land]?.[e.id] ?? 1);
  let t = r * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < EVENTS.length; i++) {
    t -= w[i];
    if (t < 0) return EVENTS[i];
  }
  return EVENTS[EVENTS.length - 1];
}

// 1 回の流れごとに、出来事を進める・終える・起こす。fundsPerSec は旅の商人の資金に使う
export function stepEvent(game, fundsPerSec) {
  if (game.event) {
    const left = game.event.left - 1;
    return left > 0 ? { ...game, event: { ...game.event, left } } : { ...game, event: null };
  }
  if (ERAS[game.eraIndex].id < EVENT_START_ERA) return game;
  const eventIn = (game.eventIn ?? FIRST_EVENT_IN) - 1;
  if (eventIn > 0) return { ...game, eventIn };
  const s1 = nextSeed(game.seed ?? 1);
  const s2 = nextSeed(s1);
  const e = pickEvent(game.land, unit(s1));
  const next = {
    ...game,
    seed: s2,
    eventIn: EVENT_GAP[0] + Math.floor(unit(s2) * (EVENT_GAP[1] - EVENT_GAP[0])),
    eventSeq: (game.eventSeq ?? 0) + 1,
  };
  if (e.funds) {
    const funds = Math.max(e.min, Math.round(fundsPerSec * e.funds));
    return { ...next, funds: game.funds + funds, eventNews: { id: e.id, funds } };
  }
  return { ...next, event: { id: e.id, left: e.ticks }, eventNews: { id: e.id } };
}
