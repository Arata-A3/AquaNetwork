// 数の表示。大きな数は科学的表記（1.23e7）か万・億・兆で短くする（札からはみ出さないように）
import { loadNotation, saveNotation } from './appearance.js';

let notation = loadNotation();
export const getNotation = () => notation;
export const setNotation = n => {
  notation = n;
  saveNotation(n);
};

export const fmt = n => Math.floor(n).toLocaleString();
const UNITS = [[1e12, '兆'], [1e8, '億'], [1e4, '万']];
export const short = (n, from = 1e8) => {
  if (notation === 'sci') return n < Math.min(from, 1e5) ? fmt(n) : n.toExponential(2).replace('e+', 'e');
  if (n < from) return fmt(n);
  const [v, u] = UNITS.find(([v]) => n >= v);
  const x = n / v;
  return `${x < 100 ? x.toFixed(x < 10 ? 2 : 1) : fmt(x)}${u}`;
};
// 1 秒あたりの増え方: 小さいときは小数 1 桁まで
export const rateText = n => (n < 100 ? n.toFixed(1) : short(n, 1e4));
