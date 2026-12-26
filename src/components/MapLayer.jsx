// 斜めから見た地図の絵（マス・地形・施設）。操作は GridMap.jsx
import { memo } from 'react';
import { GROW_TICKS, MAP_SIZE, WATER_LINKS, capacity, isWater } from '../game.js';
import { BASE, HZ, TH, TW, diamond, pts, topOf } from './iso.js';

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
export const MapLayer = memo(function MapLayer({ map, targets }) {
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
