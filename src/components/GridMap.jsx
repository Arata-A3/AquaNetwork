import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { TICK_MS } from '../game.js';
import { Icon } from '../icons.jsx';
import { short } from '../format.js';
import { calm, markFxReady } from './fx.js';
import { FxLayer } from './FxLayer.jsx';
import { MapLayer } from './MapLayer.jsx';
import { VIEW, diamond, topOf } from './iso.js';
import './GridMap.css';

const MIN_ZOOM = 0.35;
const MAX_ZOOM = 2.5;
const DRAG_THRESHOLD = 8; // これ以上動いたらマスを押したことにしない（px）

// ここより外へは動かせない
const HALF_W = VIEW.w / 2;
const HALF_H = VIEW.h / 2;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// 画面の大きさに合わせた最初の拡大率（最初の開拓地が見やすい大きさ）
function initialZoom(el) {
  if (!el) return 1;
  const { width, height } = el.getBoundingClientRect();
  return clamp(Math.min(width / 400, height / 420), 0.5, 1.2);
}

// 押したところのマス
function cellFrom(el) {
  const g = el?.closest?.('[data-x]');
  return g ? { x: Number(g.dataset.x), y: Number(g.dataset.y) } : null;
}

// 2 つのマスの間を、1 マスずつたどる（なぞる手が速くても飛ばさないように）
function cellsBetween(a, b) {
  const out = [];
  const n = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y));
  for (let i = 1; i <= n; i++) {
    out.push({ x: Math.round(a.x + ((b.x - a.x) * i) / n), y: Math.round(a.y + ((b.y - a.y) * i) / n) });
  }
  return out;
}

// 道具ごとの範囲の表示（一斉開拓は 3×3、降雨装置は 5×5）
const RANGE = { explore: 1, rain: 2 };

const FX_MS = { place: 700, spark: 900, goal: 1400, float: 1600 }; // 演出が消えるまで
const FX_MAX = 40; // 一度に出す演出の上限
const BULK = 30; // 一度にこれより多くのマスが変わったとき（読み込み・新天地）は演出を出さない
const FLOAT_EVERY = 10; // 都市ごとに、この回数の流れに 1 回、増えた人口を浮かべる
const FLOAT_MAX = 16;

// 地図の表示と、なぞって置く・ドラッグで動かす・拡大縮小を受け持つ（状態と計算は game.js）
// 案内の吹き出しを付ける位置: 光るマスのうち画面の真ん中に近いもの。なぞる手は水源からいちばん近い光るマスへ動かす
// 光るマス全体の上端と下端も返す（吹き出しでマスを隠さないように）
function guidePoints(map, targets, view, trace) {
  if (!targets?.length) return null;
  const at = ({ x, y }) => {
    const c = map[y][x];
    const [px, py] = topOf(x, y, c.discovered ? c.elevation : 0);
    return { x: view.x + view.zoom * (px - (VIEW.x + VIEW.w / 2)), y: view.y + view.zoom * (py - (VIEW.y + VIEW.h / 2)) };
  };
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const near = (list, p) => list.reduce((a, b) => (dist(b, p) < dist(a, p) ? b : a));
  const pts = targets.map(at);
  const src = trace ? map.flat().find(c => c.discovered && c.facility === 'source') : null;
  let path = null;
  if (src) {
    const cell = near(targets, src);
    const next = { x: 2 * cell.x - src.x, y: 2 * cell.y - src.y };
    path = [src, cell, map[next.y]?.[next.x] ? next : cell].map(at);
  }
  const anchor = path ? path[1] : near(pts, { x: 0, y: 0 });
  // 吹き出しを付けるのは、真ん中の光るマスの近くの分だけ（遠くの光るマスは隠してもよい）
  const close = [...pts, ...(path ?? [])].filter(p => dist(p, anchor) < 120 * view.zoom);
  const ys = close.map(p => p.y);
  return { anchor, path, top: Math.min(...ys), bottom: Math.max(...ys) };
}

export function GridMap({ map, activeTool, targets, canApply, onApply, onTap, canUndo, onUndo, focusReq, goalSeq, gainOf, guide }) {
  const wrapperRef = useRef(null);
  const [view, setView] = useState({ x: 0, y: 0, zoom: 1 });
  const [hover, setHover] = useState(null);
  const [fx, setFx] = useState([]);
  const fxId = useRef(0);
  const prevMap = useRef(map);
  const prevGoal = useRef(goalSeq);
  const mapRef = useRef(map);
  const pointers = useRef(new Map()); // 押している指（pointerId → 位置）
  const gesture = useRef(null); // 今の操作（なぞる・ドラッグ・2 本指）
  const viewRef = useRef(view); // 操作を始めたときの位置を取るため
  const [size, setSize] = useState({ w: 0, h: 0 }); // 地図の枠の大きさ（案内の吹き出しを枠に収めるため）
  useLayoutEffect(() => {
    const el = wrapperRef.current;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    viewRef.current = view;
  }, [view]);

  // 一度きりの演出を足し、時間がたったら消す
  const addFx = list => {
    if (!list.length) return;
    const items = list.map(f => ({ ...f, id: ++fxId.current }));
    setFx(cur => [...cur, ...items].slice(-FX_MAX));
    const ids = new Set(items.map(f => f.id));
    setTimeout(() => setFx(cur => cur.filter(f => !ids.has(f.id))), Math.max(...items.map(f => FX_MS[f.kind])));
  };

  useEffect(() => {
    const id = setTimeout(markFxReady, 1000);
    return () => clearTimeout(id);
  }, []);

  // 地図が変わったら、置いたマス・強化した都市・目標を達成した場所に演出を出す
  useEffect(() => {
    const before = prevMap.current;
    const goalDone = goalSeq !== prevGoal.current;
    prevMap.current = map;
    mapRef.current = map;
    prevGoal.current = goalSeq;
    if (before === map || calm()) return;
    const out = [];
    for (const row of map) {
      for (const c of row) {
        const b = before[c.y]?.[c.x];
        if (!b || !c.discovered) continue;
        const at = { x: c.x, y: c.y, e: c.elevation };
        if (c.facility && c.facility !== 'rock' && c.facility !== b.facility) out.push({ ...at, kind: 'place' });
        else if (c.facility === 'city' && b.facility === 'city' && (c.level > b.level || (c.big && !b.big))) out.push({ ...at, kind: 'spark' });
      }
    }
    if (out.length > BULK) return;
    if (goalDone && out.length) out.push({ ...out[out.length - 1], kind: 'goal' });
    addFx(out);
    // 演出を足すのは地図が変わったときだけ
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map]);

  // 都市の上に、増えた人口を浮かべる（都市ごとに時間をずらす）
  useEffect(() => {
    let n = 0;
    const id = setInterval(() => {
      n++;
      if (document.hidden || calm()) return;
      const out = [];
      for (const c of mapRef.current.flat()) {
        if (out.length >= FLOAT_MAX) break;
        if (c.facility !== 'city' || !c.fed || (c.x * 7 + c.y * 3 + n) % FLOAT_EVERY) continue;
        const gain = gainOf(c) * FLOAT_EVERY;
        if (gain >= 1) out.push({ x: c.x, y: c.y, e: c.elevation, big: c.big, kind: 'float', text: `+${short(gain, 1e4)} 人` });
      }
      addFx(out);
    }, TICK_MS);
    return () => clearInterval(id);
  }, [gainOf]);

  const limit = v => {
    const zoom = clamp(v.zoom, MIN_ZOOM, MAX_ZOOM);
    return { zoom, x: clamp(v.x, -HALF_W * zoom, HALF_W * zoom), y: clamp(v.y, -HALF_H * zoom, HALF_H * zoom) };
  };

  // 点 p（地図の枠の中心からの位置）を動かさずに拡大率を変える
  const zoomAt = (v, newZoom, p) => {
    const z = clamp(newZoom, MIN_ZOOM, MAX_ZOOM);
    const k = z / v.zoom;
    return limit({ zoom: z, x: p.x - (p.x - v.x) * k, y: p.y - (p.y - v.y) * k });
  };

  const fromCenter = (clientX, clientY) => {
    const r = wrapperRef.current.getBoundingClientRect();
    return { x: clientX - (r.left + r.width / 2), y: clientY - (r.top + r.height / 2) };
  };

  const resetView = () => setView({ x: 0, y: 0, zoom: initialZoom(wrapperRef.current) });

  useEffect(() => {
    setView(v => ({ ...v, zoom: initialZoom(wrapperRef.current) }));
  }, []);

  // 頼まれたマスのうち今の真ん中にいちばん近いものが、画面の端か外にあれば、真ん中へ寄せる
  useEffect(() => {
    const el = wrapperRef.current;
    if (!focusReq?.cells.length || !el) return;
    const { width, height } = el.getBoundingClientRect();
    setView(v => {
      const at = ({ x, y }) => {
        const c = map[y][x];
        const [px, py] = topOf(x, y, c.discovered ? c.elevation : 0);
        const sx = px - (VIEW.x + VIEW.w / 2), sy = py - (VIEW.y + VIEW.h / 2);
        return { sx, sy, ox: v.x + v.zoom * sx, oy: v.y + v.zoom * sy };
      };
      const near = focusReq.cells.map(at).reduce((a, b) => (Math.hypot(b.ox, b.oy) < Math.hypot(a.ox, a.oy) ? b : a));
      if (Math.abs(near.ox) < width * 0.3 && Math.abs(near.oy) < height * 0.25) return v;
      return limit({ ...v, x: -v.zoom * near.sx, y: -v.zoom * near.sy });
    });
    // 頼まれたときだけ動かす（地図が変わるたびには動かさない）
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusReq]);

  // ホイールで拡大縮小（ページのスクロールを止めるため passive: false で付ける）
  useEffect(() => {
    const el = wrapperRef.current;
    const onWheel = e => {
      e.preventDefault();
      const p = fromCenter(e.clientX, e.clientY);
      setView(v => zoomAt(v, v.zoom * Math.exp(-e.deltaY * 0.0015), p));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
    // zoomAt / fromCenter は ref と定数だけを使うので、付け直さなくてよい
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const capture = id => {
    try {
      wrapperRef.current.setPointerCapture(id); // 地図の外へ出ても操作を続ける
    } catch {
      // 取れなくても操作はできる
    }
  };

  const startPinch = () => {
    const [a, b] = [...pointers.current.values()];
    gesture.current = {
      type: 'pinch',
      dist: Math.hypot(a.x - b.x, a.y - b.y) || 1,
      mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      base: viewRef.current,
    };
  };

  const startDrag = (p, tapCell = null) => {
    gesture.current = { type: 'drag', start: p, moved: false, base: viewRef.current, tapCell };
  };

  const onPointerDown = e => {
    const p = { x: e.clientX, y: e.clientY };
    pointers.current.set(e.pointerId, p);
    setHover(null);
    if (pointers.current.size >= 2) {
      startPinch(); // 2 本指: なぞるのをやめて、動かす・拡大縮小にする
      return;
    }
    // マウスの右・真ん中のボタンは、いつでも地図を動かす
    if (e.pointerType === 'mouse' && e.button !== 0) {
      startDrag(p);
      return;
    }
    const cell = cellFrom(e.target);
    // 開拓済みの置けるマスから押し始めたら、なぞって続けて置く（霧は押して離したときだけ開拓する）
    // 撤去は 1 マスずつ（なぞって強化した都市をまとめて消さないように）
    if (cell && activeTool !== 'move' && activeTool !== 'remove' && map[cell.y][cell.x].discovered && canApply(cell.x, cell.y)) {
      const group = performance.now();
      onApply(cell.x, cell.y, group);
      gesture.current = { type: 'paint', last: cell, done: new Set([`${cell.x},${cell.y}`]), group };
      capture(e.pointerId);
      return;
    }
    startDrag(p, cell);
  };

  const paintTo = (g, cell) => {
    for (const c of cellsBetween(g.last, cell)) {
      const key = `${c.x},${c.y}`;
      if (g.done.has(key)) continue;
      g.done.add(key);
      if (map[c.y]?.[c.x]?.discovered && canApply(c.x, c.y)) onApply(c.x, c.y, g.group);
    }
    g.last = cell;
  };

  const onPointerMove = e => {
    if (!pointers.current.has(e.pointerId)) {
      // 押していないマウス: 指しているマスを示す
      if (e.pointerType === 'mouse') {
        const c = cellFrom(e.target);
        setHover(h => (h?.x === c?.x && h?.y === c?.y ? h : c));
      }
      return;
    }
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    if (!g) return;

    if (g.type === 'paint') {
      const cell = cellFrom(document.elementFromPoint(e.clientX, e.clientY));
      if (cell && (cell.x !== g.last.x || cell.y !== g.last.y)) paintTo(g, cell);
    } else if (g.type === 'drag') {
      const p = pointers.current.get(e.pointerId);
      const dx = p.x - g.start.x, dy = p.y - g.start.y;
      if (!g.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      if (!g.moved) {
        g.moved = true;
        capture(e.pointerId);
      }
      setView(limit({ ...g.base, x: g.base.x + dx, y: g.base.y + dy }));
    } else if (g.type === 'pinch') {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const moved = { ...g.base, x: g.base.x + mid.x - g.mid.x, y: g.base.y + mid.y - g.mid.y };
      setView(zoomAt(moved, g.base.zoom * (dist / g.dist), fromCenter(mid.x, mid.y)));
    }
  };

  const onPointerEnd = e => {
    if (!pointers.current.delete(e.pointerId)) return;
    const g = gesture.current;
    // 2 本指から 1 本になったら、残った指で動かし続ける（マスは押さない）
    if (pointers.current.size > 0) {
      const [rest] = [...pointers.current.values()];
      startDrag(rest);
      gesture.current.moved = true;
      gesture.current.start = rest;
      return;
    }
    gesture.current = null;
    // 動かさずに離したら、そのマスを押したことにする
    if (e.type === 'pointerup' && g?.type === 'drag' && !g.moved && g.tapCell) onTap(g.tapCell.x, g.tapCell.y);
  };

  const zoomButton = factor => setView(v => zoomAt(v, v.zoom * factor, { x: 0, y: 0 }));

  // 指しているマス（と道具の範囲）の枠
  const range = RANGE[activeTool] ?? 0;
  const marks = [];
  if (hover && activeTool !== 'move') {
    const ok = canApply(hover.x, hover.y);
    for (let dy = -range; dy <= range; dy++) {
      for (let dx = -range; dx <= range; dx++) {
        const c = map[hover.y + dy]?.[hover.x + dx];
        if (!c) continue;
        const [cx, cy] = topOf(c.x, c.y, c.discovered ? c.elevation : 0);
        marks.push(<polygon key={`${dx},${dy}`} className={`mark ${ok ? 'ok' : 'ng'}`} points={diamond(cx, cy + (c.discovered ? 0 : 4))} />);
      }
    }
  }

  // 案内の吹き出し。マスの上に出し、画面の上のほうなら下に出す。枠からはみ出さないようにする
  let guideEl = null;
  const gp = guide && size.w ? guidePoints(map, targets, view, guide.trace) : null;
  if (gp) {
    const half = Math.min(150, size.w / 2 - 12);
    const left = clamp(size.w / 2 + gp.anchor.x, half + 8, size.w - half - 8);
    const top = size.h / 2 + gp.top - 20 * view.zoom - 10;
    const bottom = size.h / 2 + gp.bottom + 24 * view.zoom + 10;
    const below = top < size.h * 0.3;
    const [a, b, c] = gp.path ?? [];
    guideEl = (
      <>
        {gp.path && (
          <span
            className="guide-finger"
            aria-hidden="true"
            style={{
              left: size.w / 2, top: size.h / 2,
              '--x0': `${a.x}px`, '--y0': `${a.y}px`, '--x1': `${b.x}px`, '--y1': `${b.y}px`, '--x2': `${c.x}px`, '--y2': `${c.y}px`,
            }}
          />
        )}
        <div
          className={`guide-bubble${below ? ' below' : ''}`}
          role="note"
          style={{ left, top: below ? bottom : top, maxWidth: half * 2, '--tail': `${size.w / 2 + gp.anchor.x - left}px` }}
        >
          {guide.text}
        </div>
      </>
    );
  }

  return (
    <div
      ref={wrapperRef}
      className={`map-wrapper${activeTool === 'move' ? ' moving' : ''}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      onPointerLeave={() => setHover(null)}
      onContextMenu={e => e.preventDefault()}
    >
      <div className="map-pan" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})` }}>
        <svg className="map-svg" width={VIEW.w} height={VIEW.h} viewBox={`${VIEW.x} ${VIEW.y} ${VIEW.w} ${VIEW.h}`}>
          <MapLayer map={map} targets={targets} />
          <g className="marks">{marks}</g>
          <FxLayer fx={fx} />
        </svg>
      </div>

      {guideEl}

      <div className="map-controls" onPointerDown={e => e.stopPropagation()}>
        <button type="button" className="glass" aria-label="1 手戻す" disabled={!canUndo} onClick={onUndo}>
          <Icon name="undo" />
        </button>
        <button type="button" className="glass" aria-label="拡大" onClick={() => zoomButton(1.25)}>
          <Icon name="plus" />
        </button>
        <button type="button" className="glass" aria-label="縮小" onClick={() => zoomButton(0.8)}>
          <Icon name="minus" />
        </button>
        <button type="button" className="glass" aria-label="中央に戻す" onClick={resetView}>
          <Icon name="center" />
        </button>
      </div>
    </div>
  );
}
