import { useEffect, useRef, useState } from 'react';
import { Icon } from '../icons.jsx';
import { capacity } from '../game.js';
import './GridMap.css';

const MIN_ZOOM = 0.35;
const MAX_ZOOM = 2;
const DRAG_THRESHOLD = 8; // これ以上動いたらマスを押したことにしない（px）
const SUPPRESS_CLICK_MS = 350; // ドラッグ・2 本指の操作を終えてから、この間のクリックは捨てる
// 地図（斜めにした 22 マス）の見た目のおおよその半分の幅・高さ。ここより外へは動かせない
const HALF_W = 730;
const HALF_H = 400;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// 画面の大きさに合わせた最初の拡大率
function initialZoom(el) {
  if (!el) return 1;
  const { width, height } = el.getBoundingClientRect();
  return clamp(Math.min(width / 1000, height / 600), 0.6, 1);
}

// 地図の表示と、ドラッグで動かす・拡大縮小を受け持つ（状態と計算は game.js）
export function GridMap({ map, onCellClick }) {
  const wrapperRef = useRef(null);
  const [view, setView] = useState({ x: 0, y: 0, zoom: 1 });
  const pointers = useRef(new Map()); // 押している指（pointerId → 位置）
  const gesture = useRef(null); // 今の操作（ドラッグ・2 本指）
  const gestureMoved = useRef(false); // 今の一連の操作で地図を動かしたか
  const suppressUntil = useRef(0);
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

  const startGesture = () => {
    const pts = [...pointers.current.values()];
    if (pts.length === 1) {
      gesture.current = { type: 'drag', start: pts[0], moved: false, base: viewRef.current };
    } else if (pts.length >= 2) {
      const [a, b] = pts;
      gesture.current = {
        type: 'pinch',
        dist: Math.hypot(a.x - b.x, a.y - b.y) || 1,
        mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
        base: viewRef.current,
      };
      gestureMoved.current = true; // 2 本指の操作のあとはマスを押さない
    }
  };

  const onPointerDown = e => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 1) gestureMoved.current = false;
    startGesture();
  };

  const onPointerMove = e => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    if (!g) return;

    if (g.type === 'drag') {
      const p = pointers.current.get(e.pointerId);
      const dx = p.x - g.start.x, dy = p.y - g.start.y;
      if (!g.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      if (!g.moved) {
        g.moved = true;
        gestureMoved.current = true;
        try {
          wrapperRef.current.setPointerCapture(e.pointerId); // 地図の外へ出てもドラッグを続ける
        } catch {
          // 取れなくてもドラッグはできる
        }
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
    // 2 本指から 1 本になったら、残った指でドラッグを続ける
    if (pointers.current.size > 0) {
      startGesture();
      return;
    }
    gesture.current = null;
    if (gestureMoved.current) suppressUntil.current = performance.now() + SUPPRESS_CLICK_MS;
  };

  // ドラッグや 2 本指の操作の直後に来るクリックを捨てる（指を離したときに起きるもの）
  const onClickCapture = e => {
    if (performance.now() < suppressUntil.current) {
      e.stopPropagation();
      suppressUntil.current = 0;
    }
  };

  const zoomButton = factor => setView(v => zoomAt(v, v.zoom * factor, { x: 0, y: 0 }));

  return (
    <div
      ref={wrapperRef}
      className="map-wrapper"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      onClickCapture={onClickCapture}
      onContextMenu={e => e.preventDefault()}
    >
      <div
        className="map-pan"
        style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})` }}
      >
        <div className="grid-container">
          {map.map((row, y) => (
            <div key={y} className="grid-row">
              {row.map((cell, x) => {
                const waterOpacity = cell.waterLevel > 0 ? Math.min((cell.waterLevel / capacity(cell)) * 0.8 + 0.2, 0.9) : 0;
                const isDiscovered = cell.discovered;

                return (
                  <div
                    key={`${x}-${y}`}
                    className={`grid-cell ${isDiscovered ? `elev-${cell.elevation}` : 'undiscovered'} ${cell.facility ? 'has-facility' : ''}`}
                    onClick={() => onCellClick(x, y)}
                  >
                    {isDiscovered && cell.waterLevel > 0 && (
                      <div className="water-layer" style={{ opacity: waterOpacity }} />
                    )}
                    {isDiscovered && cell.facility && (
                      <div
                        className={`facility-icon fac-${cell.facility}${cell.big ? ' big' : ''}`}
                        // 水道橋は橋の高さまで持ち上げる（1 段 10px）
                        style={cell.facility === 'aqueduct' ? { '--deck': `${(cell.deck - cell.elevation) * 10}px` } : undefined}
                      />
                    )}
                    {!isDiscovered && <Icon name="cloud" className="fog-icon" />}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      <div className="map-controls" onPointerDown={e => e.stopPropagation()}>
        <button type="button" aria-label="拡大" onClick={() => zoomButton(1.25)}>
          <Icon name="plus" />
        </button>
        <button type="button" aria-label="縮小" onClick={() => zoomButton(0.8)}>
          <Icon name="minus" />
        </button>
        <button type="button" aria-label="中央に戻す" onClick={resetView}>
          <Icon name="center" />
        </button>
      </div>
    </div>
  );
}
