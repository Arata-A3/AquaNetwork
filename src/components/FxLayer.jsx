// 地図の上に一度だけ出す演出（置いたときの水しぶき・強化のきらめき・目標の波紋・増えた人口）
import { memo } from 'react';
import { topOf } from './iso.js';

const SPLASH = [[-16, -6], [-10, -15], [0, -19], [10, -15], [16, -6], [0, 6]];
const SPARKS = [[-15, -20, 5], [14, -26, 6], [3, -38, 4], [-6, -4, 3.5]];
const star = r => `M0,${-r}L${r * 0.3},${-r * 0.3}L${r},0L${r * 0.3},${r * 0.3}L0,${r}L${-r * 0.3},${r * 0.3}L${-r},0L${-r * 0.3},${-r * 0.3}Z`;

function Fx({ f }) {
  const [cx, cy] = topOf(f.x, f.y, f.e);
  switch (f.kind) {
    case 'place':
      return (
        <g transform={`translate(${cx},${cy})`}>
          <ellipse className="fx-ring" rx={20} ry={10} />
          {SPLASH.map(([dx, dy], i) => (
            <circle key={i} className="fx-drop" r={2.2} style={{ '--dx': `${dx}px`, '--dy': `${dy}px` }} />
          ))}
        </g>
      );
    case 'spark':
      return (
        <g transform={`translate(${cx},${cy})`}>
          {SPARKS.map(([dx, dy, r], i) => (
            <path key={i} className="fx-spark" d={star(r)} transform={`translate(${dx},${dy})`} style={{ animationDelay: `${i * 70}ms` }} />
          ))}
        </g>
      );
    case 'goal':
      return (
        <g transform={`translate(${cx},${cy})`}>
          {[0, 1, 2].map(i => (
            <ellipse key={i} className="fx-wave" rx={28} ry={14} style={{ animationDelay: `${i * 220}ms` }} />
          ))}
        </g>
      );
    case 'float':
      return (
        <text className="fx-float" x={cx} y={cy - (f.big ? 44 : 30)}>
          {f.text}
        </text>
      );
    default:
      return null;
  }
}

export const FxLayer = memo(function FxLayer({ fx }) {
  return (
    <g className="fx" aria-hidden="true">
      {fx.map(f => (
        <Fx key={f.id} f={f} />
      ))}
    </g>
  );
});
