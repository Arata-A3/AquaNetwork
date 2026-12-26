// 目標と、目標の手がかり（使う道具と光らせるマス）
import { RAIN_RADIUS, RECEIVERS, SENDERS, flowHeight, isWater, neighborsOf, nextToForest } from './rules.js';
import { popPerSec } from './sim.js';

// 目標: 順に 1 つずつ出し、達成すると報酬の資金がもらえる
const count = (game, pred) => game.map.reduce((n, row) => n + row.filter(c => c.discovered && pred(c)).length, 0);
const counter = (pred, target) => ({ check: g => count(g, pred) >= target, progress: g => [Math.min(target, count(g, pred)), target] });
const rate = target => ({ check: g => popPerSec(g) >= target, progress: g => [Math.min(target, Math.floor(popPerSec(g))), target] });
const era = index => ({ era: true, check: g => g.eraIndex >= index });

// 目標の手がかり: 使う道具と、置くと目標に近づくマス
const canBuild = c => c.discovered && !c.facility && c.terrain === 'grass';
// 水が流れ込めるマス（水のある送り手の隣で、同じ高さか低い所）
const wetSide = map => map.flat().filter(c => canBuild(c) && neighborsOf(map, c.x, c.y).some(s =>
  s.discovered && (isWater(s) || (SENDERS.includes(s.facility) && s.waterLevel > 0)) && c.elevation <= flowHeight(s)));
const pipeTo = { fallback: true, tool: 'channel', cells: g => wetSide(g.map) };
const cityAt = { fallback: true, tool: 'city', cells: g => wetSide(g.map) };
const frontier = { tool: null, cells: g => g.map.flat().filter(c => !c.discovered && neighborsOf(g.map, c.x, c.y).some(n => n.discovered)) };
const cityByForest = {
  tool: 'city',
  fallback: true,
  cells: g => {
    const near = g.map.flat().filter(c => canBuild(c) && nextToForest(g.map, c));
    const wet = new Set(wetSide(g.map));
    const both = near.filter(c => wet.has(c));
    return both.length ? both : near;
  },
};

// 水の来ていない都市へ水路を伸ばせるマス
const toDryCity = {
  tool: 'channel',
  cells: g => wetSide(g.map).filter(c => neighborsOf(g.map, c.x, c.y).some(n => n.discovered && n.facility === 'city' && !n.fed)),
};
// 水道橋を置くと、隣の高い水を橋の上で受けられるマス
const bridgeAt = {
  tool: 'aqueduct',
  fallback: true,
  cells: g => g.map.flat().filter(c => {
    if (!canBuild(c)) return false;
    const around = neighborsOf(g.map, c.x, c.y).filter(n => n.discovered && n.facility !== 'rock');
    const top = Math.max(c.elevation, ...around.map(flowHeight));
    return top > c.elevation && around.some(s =>
      flowHeight(s) === top && (isWater(s) || (SENDERS.includes(s.facility) && s.waterLevel > 0)));
  }),
};
const pumpAt = { tool: 'pump', fallback: true, cells: g => g.map.flat().filter(c => canBuild(c) && neighborsOf(g.map, c.x, c.y).some(n => n.discovered && isWater(n))) };
// 周りに都市があるマス
const rainAt = {
  tool: 'rain',
  fallback: true,
  cells: g => {
    const cities = g.map.flat().filter(t => t.discovered && t.facility === 'city');
    return g.map.flat().filter(c => canBuild(c) && cities.some(t => Math.abs(t.x - c.x) <= RAIN_RADIUS && Math.abs(t.y - c.y) <= RAIN_RADIUS));
  },
};

// 段階が足りない都市
const upgradeTo = n => ({ tool: 'upgrade', cells: g => g.map.flat().filter(c => c.discovered && c.facility === 'city' && c.level < n) });
// 水路・都市の隣（プラントの水を流し込めるマス）
const plantAt = {
  tool: 'plant',
  fallback: true,
  cells: g => g.map.flat().filter(c => canBuild(c) && neighborsOf(g.map, c.x, c.y).some(n => n.discovered && RECEIVERS.includes(n.facility) && n.facility !== 'hub')),
};
// 送水塔: まだ無ければ水のある所の隣。あれば、送水塔から 4 マス以上離れた所（水の来ていない都市の隣を先に）
const hubAt = {
  tool: 'hub',
  fallback: true,
  cells: g => {
    const hubs = g.map.flat().filter(c => c.discovered && c.facility === 'hub');
    if (!hubs.length) {
      return g.map.flat().filter(c => canBuild(c) && neighborsOf(g.map, c.x, c.y).some(n => n.discovered &&
        (isWater(n) || (SENDERS.includes(n.facility) && n.waterLevel > 0))));
    }
    const far = g.map.flat().filter(c => canBuild(c) && hubs.every(h => Math.abs(h.x - c.x) + Math.abs(h.y - c.y) >= 4));
    const dry = far.filter(c => neighborsOf(g.map, c.x, c.y).some(n => n.discovered && n.facility === 'city' && !n.fed));
    return dry.length ? dry : far;
  },
};
// 離れた（4 マス以上）送水塔の両方に水があるか
const hubsLinked = g => {
  const hubs = g.map.flat().filter(c => c.discovered && c.facility === 'hub' && c.waterLevel > 0);
  return hubs.some(a => hubs.some(b => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) >= 4));
};

// 置けるマスが無いときは、開拓できる霧のマス（それも無ければ空いているマス）を示す
export function goalHint(game) {
  const hint = GOALS[game.goalIndex]?.hint;
  if (!hint) return { tool: null, cells: [] };
  let cells = hint.cells(game);
  if (!cells.length && hint.fallback) {
    cells = frontier.cells(game);
    if (!cells.length) cells = game.map.flat().filter(canBuild);
  }
  return { tool: hint.tool, cells: cells.map(c => ({ x: c.x, y: c.y })) };
}

export const GOALS = [
  // guide: 初めて遊ぶ人に、地図の上の吹き出しで出す案内。trace は水源からなぞる手の動きを見せる
  { label: '水路で水源から水を引く', reward: 30, hint: pipeTo, guide: '水は高い所から低い所へ流れます。水源から光るマスへ、なぞって水路を引きましょう', trace: true, ...counter(c => c.facility === 'channel' && c.waterLevel > 0, 1) },
  { label: '都市に水を届ける', reward: 50, hint: cityAt, guide: '水の来ている光るマスに都市を建てると、人口が増えます', ...counter(c => c.facility === 'city' && c.fed, 1) },
  { label: '霧のマスを開拓する', reward: 30, hint: frontier, guide: '霧のマスを押すと、資金を払って開拓できます', ...counter(() => true, 37) },
  { label: '森の隣に都市を建てる', reward: 80, hint: cityByForest, check: g => g.map.flat().some(c => c.discovered && c.facility === 'city' && nextToForest(g.map, c)) },
  { label: '3 つの都市に水を届ける', reward: 150, hint: cityAt, ...counter(c => c.facility === 'city' && c.fed, 3) },
  { label: '人口を毎秒 5 人増やす', reward: 200, hint: cityAt, ...rate(5) },
  { label: '第二紀に進む', reward: 300, ...era(1) },
  { label: '大都市を育てる', reward: 500, hint: toDryCity, ...counter(c => c.facility === 'city' && c.big, 1) },
  { label: '都市を強化する', reward: 800, hint: upgradeTo(1), ...counter(c => c.facility === 'city' && c.level >= 1, 1) },
  { label: '研究を進める', reward: 1000, research: true, check: g => Object.values(g.research ?? {}).some(v => v > 0) },
  { label: '水道橋で谷の向こうへ水を渡す', reward: 500, hint: bridgeAt, ...counter(c => c.facility === 'aqueduct' && c.deck > c.elevation && c.waterLevel > 0, 1) },
  { label: '人口を毎秒 50 人増やす', reward: 2000, hint: cityAt, ...rate(50) },
  { label: '第三紀に進む', reward: 3000, ...era(2) },
  { label: 'ポンプで湖か川から水をくむ', reward: 3000, hint: pumpAt, check: g => g.map.flat().some(c => c.facility === 'pump' && c.waterLevel > 0 && neighborsOf(g.map, c.x, c.y).some(n => n.discovered && isWater(n))) },
  { label: '10 の都市に水を届ける', reward: 5000, hint: cityAt, ...counter(c => c.facility === 'city' && c.fed, 10) },
  { label: '第四紀に進む', reward: 30000, ...era(3) },
  { label: '降雨装置で雨を降らせる', reward: 20000, hint: rainAt, ...counter(c => c.facility === 'rain', 1) },
  { label: '人口を毎秒 500 人増やす', reward: 100000, hint: cityAt, ...rate(500) },
  { label: '都市を 5 段まで強化する', reward: 100000, hint: upgradeTo(5), ...counter(c => c.facility === 'city' && c.level >= 5, 1) },
  { label: '第五紀に進む', reward: 300000, ...era(4) },
  { label: '淡水化プラントから水を送る', reward: 300000, hint: plantAt, check: g => g.map.flat().some(c => c.discovered && c.facility === 'plant' && neighborsOf(g.map, c.x, c.y).some(n => RECEIVERS.includes(n.facility) && n.waterLevel > 0)) },
  { label: '人口を毎秒 5,000 人増やす', reward: 1000000, hint: cityAt, ...rate(5000) },
  { label: '第六紀に進む', reward: 3000000, ...era(5) },
  { label: '送水塔で離れた所へ水を送る', reward: 3000000, hint: hubAt, check: hubsLinked },
  { label: '人口を毎秒 50,000 人増やす', reward: 10000000, hint: cityAt, ...rate(50000) },
];
// 前の版のセーブの目標の番号を、目標を足したあとの番号に直すため
export const GOALS_ADDED_AT = 8;
export const GOALS_ADDED = 2;

// 今の目標を達成していたら報酬を渡して次へ（1 回に 1 つずつ）
export function applyGoals(game) {
  const goal = GOALS[game.goalIndex];
  if (!goal || !goal.check(game)) return game;
  const seq = (game.goalDone?.seq ?? 0) + 1;
  return {
    ...game,
    funds: game.funds + goal.reward,
    goalIndex: game.goalIndex + 1,
    goalDone: { label: goal.label, reward: goal.reward, seq },
  };
}
