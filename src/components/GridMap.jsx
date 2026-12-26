import { memo, useEffect, useRef, useState } from 'react';
import { Icon } from '../icons.jsx';
import { GROW_TICKS, MAP_SIZE, WATER_LINKS, capacity, isWater } from '../game.js';
import './GridMap.css';

const MIN_ZOOM = 0.35;
const MAX_ZOOM = 2.5;
const DRAG_THRESHOLD = 8; // これ以上動いたらマスを押したことにしない（px）

// 斜めから見た地図の寸法（px）: マスの半分の幅・半分の高さ、標高 1 段の高さ、地面の厚み
const TW = 32;
const TH = 16;
const HZ = 8;
const BASE = 6;
const VIEW = { x: -TW * MAP_SIZE - 16, y: -64, w: TW * MAP_SIZE * 2 + 32, h: TH * MAP_SIZE * 2 + 96 };
// ここより外へは動かせない
const HALF_W = VIEW.w / 2;
const HALF_H = VIEW.h / 2;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const pts = list => list.map(p => p.join(',')).join(' ');

// マスの上の面の真ん中
const topOf = (x, y, e) => [(x - y) * TW, (x + y) * TH - e * HZ];
const diamond = (cx, cy, s = 1) => pts([[cx, cy - TH * s], [cx + TW * s, cy], [cx, cy + TH * s], [cx - TW * s, cy]]);

// 画面の大きさに合わせた最初の拡大率（最初の開拓地が見やすい大きさ）
function initialZoom(el) {
  if (!el) return 1;
  const { width, height } = el.getBoundingClientRect();
  return clamp(Math.min(width / 400, height / 420), 0.5, 1.2);
}

// 斜めから見た箱（屋根の形を選べる）。(x, y) は底の真ん中
function Box({ x, y, hw, h, roof = 0, cls }) {
  const hh = hw / 2;
  const t = y - h;
  return (
    <g className={cls}>
      <polygon className="bx-l" points={pts([[x - hw, t], [x, t + hh], [x, y + hh], [x - hw, y]])} />
      <polygon className="bx-r" points={pts([[x + hw, t], [x, t + hh], [x, y + hh], [x + hw, y]])} />
      {roof > 0 ? (
        <>
          <polygon className="rf-l" points={pts([[x - hw, t], [x, t + hh], [x, t - roof]])} />
          <polygon className="rf-r" points={pts([[x + hw, t], [x, t + hh], [x, t - roof]])} />
        </>
      ) : (
        <polygon className="bx-t" points={pts([[x, t - hh], [x + hw, t], [x, t + hh], [x - hw, t]])} />
      )}
    </g>
  );
}

// 水路の溝: 真ん中から、水をやり取りできる隣へ伸ばす
function Trough({ cx, cy, links, level }) {
  const ends = links.map(([dx, dy]) => [cx + ((dx - dy) * TW) / 2, cy + ((dx + dy) * TH) / 2]);
  const d = ends.length ? ends.map(([ex, ey]) => `M${cx},${cy}L${ex},${ey}`).join('') : `M${cx - 6},${cy}L${cx + 6},${cy}`;
  return (
    <g>
      <path className="trough" d={d} />
      <circle className="trough-node" cx={cx} cy={cy} r={5.5} />
      {level > 0 && (
        <g style={{ opacity: Math.min(1, 0.35 + level / 6) }}>
          <path className="flow" d={d} />
          <circle className="flow-node" cx={cx} cy={cy} r={3.2} />
        </g>
      )}
    </g>
  );
}

function Trees({ cx, cy }) {
  return (
    <g className="trees">
      {[[-11, -1, 1], [9, -3, 0.9], [-1, 5, 1.1]].map(([dx, dy, s], i) => (
        <g key={i} transform={`translate(${cx + dx},${cy + dy}) scale(${s})`}>
          <rect className="trunk" x={-1.3} y={-4} width={2.6} height={5} />
          <polygon className="leaf-l" points="0,-17 -6,-3 0,-1" />
          <polygon className="leaf-r" points="0,-17 6,-3 0,-1" />
        </g>
      ))}
    </g>
  );
}

function Facility({ cell, cx, cy, links }) {
  switch (cell.facility) {
    case 'channel':
      return <Trough cx={cx} cy={cy} links={links} level={cell.waterLevel} />;
    case 'source':
      return (
        <g>
          <Trough cx={cx} cy={cy} links={links} level={cell.waterLevel} />
          <ellipse className="stone" cx={cx} cy={cy} rx={13} ry={7} />
          <ellipse className="pool" cx={cx} cy={cy - 0.5} rx={9.5} ry={4.8} />
          <ellipse className="ripple" cx={cx} cy={cy - 0.5} rx={4} ry={2} />
          <path className="spout" d={`M${cx},${cy - 1}q-1,-9 -6,-8M${cx},${cy - 1}q1,-9 6,-8M${cx},${cy - 1}v-10`} />
        </g>
      );
    case 'city':
      return (
        <g>
          <g className={`city${cell.fed ? '' : ' dry'}`}>
          {cell.big ? (
            <>
              <Box x={cx + 3} y={cy - 2} hw={9} h={26} cls="tower" />
              <Box x={cx - 12} y={cy + 1} hw={7} h={9} roof={6} cls="house" />
              <Box x={cx + 11} y={cy + 4} hw={6} h={12} cls="tower" />
              <Box x={cx - 2} y={cy + 8} hw={7} h={7} roof={5} cls="house" />
            </>
          ) : (
            <>
              <Box x={cx + 8} y={cy - 3} hw={7} h={8} roof={6} cls="house" />
              <Box x={cx - 11} y={cy} hw={7} h={7} roof={6} cls="house" />
              <Box x={cx} y={cy + 6} hw={8} h={7} roof={6} cls="house" />
            </>
          )}
          </g>
          {cell.fed && !cell.big && cell.growth > 0 && (
            <g className="growing" transform={`translate(${cx},${cy - 26})`}>
              <circle className="grow-bg" r={6} />
              <circle
                className="grow-fill"
                r={6}
                strokeDasharray={`${2 * Math.PI * 6 * (cell.growth / GROW_TICKS)} ${2 * Math.PI * 6}`}
                transform="rotate(-90)"
              />
            </g>
          )}
          {cell.level > 0 && (
            <g className={`city-level${cell.level >= 100 ? ' l3' : cell.level >= 10 ? ' l2' : ''}`} transform={`translate(${cx - 18},${cy - 11})`}>
              <circle r={cell.level >= 100 ? 8 : cell.level >= 10 ? 6.5 : 5.5} />
              <text y={2.6}>{cell.level}</text>
            </g>
          )}
          {!cell.fed && (
            <g className="thirsty" transform={`translate(${cx},${cy - (cell.big ? 40 : 26)})`}>
              <path d="M0,-9C3,-4 6,-1 6,3A6,6 0 0 1 -6,3C-6,-1 -3,-4 0,-9Z" />
            </g>
          )}
        </g>
      );
    case 'aqueduct': {
      const lift = (cell.deck - cell.elevation) * HZ + 7;
      const dy = cy - lift;
      return (
        <g>
          <Box x={cx - 11} y={cy + 1} hw={4} h={lift} cls="pillar" />
          <Box x={cx + 11} y={cy + 1} hw={4} h={lift} cls="pillar" />
          <polygon className="deck" points={diamond(cx, dy, 0.82)} />
          <Trough cx={cx} cy={dy} links={links} level={cell.waterLevel} />
        </g>
      );
    }
    case 'reservoir':
      return (
        <g>
          <Box x={cx} y={cy + TH * 0.8} hw={TW * 0.8} h={6} cls="rim" />
          <polygon
            className="pool"
            points={diamond(cx, cy - 6, 0.62)}
            style={{ opacity: 0.25 + 0.75 * (cell.waterLevel / capacity(cell)) }}
          />
        </g>
      );
    case 'pump':
      return (
        <g>
          <Trough cx={cx} cy={cy} links={links} level={cell.waterLevel} />
          <Box x={cx - 2} y={cy + 2} hw={10} h={13} roof={7} cls="pump" />
          <circle className="wheel" cx={cx + 9} cy={cy - 6} r={5} />
          <path className="wheel-spoke" d={`M${cx + 4},${cy - 6}h10M${cx + 9},${cy - 11}v10`} />
        </g>
      );
    case 'plant':
      return (
        <g>
          <Trough cx={cx} cy={cy} links={links} level={cell.waterLevel} />
          <Box x={cx - 4} y={cy + 5} hw={12} h={9} cls="tower" />
          <Box x={cx + 10} y={cy + 1} hw={5} h={16} cls="tower" />
          <ellipse className="pool" cx={cx - 4} cy={cy - 4} rx={7} ry={3.5} />
        </g>
      );
    case 'hub':
      return (
        <g>
          <Trough cx={cx} cy={cy} links={links} level={cell.waterLevel} />
          <Box x={cx} y={cy + 3} hw={4} h={22} cls="pillar" />
          <Box x={cx} y={cy - 17} hw={10} h={9} cls="tower" />
          <ellipse className="pool hub-water" cx={cx} cy={cy - 31} rx={6} ry={3} style={{ opacity: 0.25 + 0.75 * (cell.waterLevel / capacity(cell)) }} />
        </g>
      );
    case 'rain':
      return (
        <g>
          <path className="pole" d={`M${cx},${cy}v-26`} />
          <g className="raincloud">
            <ellipse cx={cx - 6} cy={cy - 30} rx={8} ry={5.5} />
            <ellipse cx={cx + 5} cy={cy - 32} rx={9} ry={7} />
            <ellipse cx={cx + 1} cy={cy - 27} rx={11} ry={4.5} />
          </g>
          <path className="drops" d={`M${cx - 8},${cy - 20}l-2,6M${cx},${cy - 20}l-2,6M${cx + 8},${cy - 20}l-2,6`} />
        </g>
      );
    case 'rock':
      return (
        <g>
          <polygon className="rock-l" points={pts([[cx - 20, cy + 2], [cx - 12, cy - 16], [cx - 1, cy - 22], [cx + 2, cy + 8]])} />
          <polygon className="rock-r" points={pts([[cx + 2, cy + 8], [cx - 1, cy - 22], [cx + 10, cy - 14], [cx + 20, cy + 1]])} />
          <polygon className="rock-t" points={pts([[cx - 12, cy - 16], [cx - 1, cy - 22], [cx + 10, cy - 14], [cx - 2, cy - 11]])} />
        </g>
      );
    default:
      return null;
  }
}

const DIRS = [[0, -1], [0, 1], [-1, 0], [1, 0]];

// 水路の絵をつなぐ隣
function linksOf(map, cell) {
  return DIRS.filter(([dx, dy]) => {
    const n = map[cell.y + dy]?.[cell.x + dx];
    return n && n.discovered && (WATER_LINKS.includes(n.facility) || isWater(n));
  });
}

const Cell = memo(function Cell({ cell, map, frontier, target }) {
  const { x, y } = cell;
  if (!cell.discovered) {
    const [cx, cy] = topOf(x, y, 0);
    return (
      <g data-x={x} data-y={y} className={`cell fog${frontier ? ' frontier' : ''}`}>
        <polygon className="fog-top" points={diamond(cx, cy + 4)} />
        {target && <polygon className="target" points={diamond(cx, cy + 4, 0.86)} />}
        {frontier && <path className="fog-plus" d={`M${cx - 4},${cy + 4}h8M${cx},${cy}v8`} />}
      </g>
    );
  }
  const e = cell.elevation;
  const [cx, cy] = topOf(x, y, e);
  const h = e * HZ + BASE;
  const water = isWater(cell);
  const topCls = water ? `top water-${cell.terrain}` : `top g-${e}`;
  return (
    <g data-x={x} data-y={y} className="cell">
      <polygon className="side-l" points={pts([[cx - TW, cy], [cx, cy + TH], [cx, cy + TH + h], [cx - TW, cy + h]])} />
      <polygon className="side-r" points={pts([[cx + TW, cy], [cx, cy + TH], [cx, cy + TH + h], [cx + TW, cy + h]])} />
      <polygon className={topCls} points={diamond(cx, cy)} />
      {target && <polygon className="target" points={diamond(cx, cy, 0.86)} />}
      {water && <path className="wave" d={`M${cx - 12},${cy}q6,-3 12,0t12,0`} />}
      {cell.terrain === 'forest' && <Trees cx={cx} cy={cy} />}
      {cell.facility && <Facility cell={cell} cx={cx} cy={cy} links={linksOf(map, cell)} />}
    </g>
  );
});

// 地図の全マス（奥から手前の順に描く）
const MapLayer = memo(function MapLayer({ map, targets }) {
  const marked = new Set((targets ?? []).map(t => `${t.x}-${t.y}`));
  const order = [];
  for (let s = 0; s <= (MAP_SIZE - 1) * 2; s++) {
    for (let x = Math.max(0, s - MAP_SIZE + 1); x <= Math.min(s, MAP_SIZE - 1); x++) order.push(map[s - x][x]);
  }
  const isFrontier = c => DIRS.some(([dx, dy]) => map[c.y + dy]?.[c.x + dx]?.discovered);
  return order.map(c => {
    const key = `${c.x}-${c.y}`;
    return <Cell key={key} cell={c} map={map} frontier={!c.discovered && isFrontier(c)} target={marked.has(key)} />;
  });
});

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

// 地図の表示と、なぞって置く・ドラッグで動かす・拡大縮小を受け持つ（状態と計算は game.js）
export function GridMap({ map, activeTool, targets, canApply, onApply, onTap, canUndo, onUndo, focusReq }) {
  const wrapperRef = useRef(null);
  const [view, setView] = useState({ x: 0, y: 0, zoom: 1 });
  const [hover, setHover] = useState(null);
  const pointers = useRef(new Map()); // 押している指（pointerId → 位置）
  const gesture = useRef(null); // 今の操作（なぞる・ドラッグ・2 本指）
  const viewRef = useRef(view); // 操作を始めたときの位置を取るため
  useEffect(() => {
    viewRef.current = view;
  }, [view]);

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
        </svg>
      </div>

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
