// 斜めから見た地図の座標
import { MAP_SIZE } from '../game.js';

// 斜めから見た地図の寸法（px）: マスの半分の幅・半分の高さ、標高 1 段の高さ、地面の厚み
export const TW = 32;
export const TH = 16;
export const HZ = 8;
export const BASE = 6;
export const VIEW = { x: -TW * MAP_SIZE - 16, y: -64, w: TW * MAP_SIZE * 2 + 32, h: TH * MAP_SIZE * 2 + 96 };

export const pts = list => list.map(p => p.join(',')).join(' ');

// マスの上の面の真ん中
export const topOf = (x, y, e) => [(x - y) * TW, (x + y) * TH - e * HZ];
export const diamond = (cx, cy, s = 1) => pts([[cx, cy - TH * s], [cx + TW * s, cy], [cx, cy + TH * s], [cx - TW * s, cy]]);
