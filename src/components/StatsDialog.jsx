// 統計の画面: 人口と資金の移り変わりのグラフと、都市ごとの水
import { useState } from 'react';
import { TICK_MS, capacity, cityGain, historySeries, timeText } from '../game.js';
import { Icon } from '../icons.jsx';
import { rateText, short } from '../format.js';

const W = 320;
const H = 120;
const PAD = { l: 54, r: 8, t: 10, b: 20 };
const CITY_LIMIT = 60; // 一覧に出す都市の数

function LineChart({ title, series, which, unit }) {
  const [hover, setHover] = useState(null);
  const vals = series.map(s => s.v[which]);
  const max = Math.max(1, ...vals);
  const t0 = series[0].t;
  const t1 = Math.max(t0 + 1, series[series.length - 1].t);
  const x = t => PAD.l + ((t - t0) / (t1 - t0)) * (W - PAD.l - PAD.r);
  const y = v => PAD.t + (1 - v / max) * (H - PAD.t - PAD.b);
  const d = series.map((s, i) => `${i ? 'L' : 'M'}${x(s.t).toFixed(1)},${y(s.v[which]).toFixed(1)}`).join('');
  const pick = e => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    let best = 0;
    for (let i = 1; i < series.length; i++) if (Math.abs(x(series[i].t) - px) < Math.abs(x(series[best].t) - px)) best = i;
    setHover(best);
  };
  const h = hover !== null ? series[hover] : null;
  const last = series[series.length - 1];
  return (
    <figure className="chart">
      <figcaption>
        <b>{title}</b>
        <span className="chart-now">
          {h ? `${timeText(h.t)}: ` : ''}
          {short(Math.floor((h ?? last).v[which]), 1e6)}
          {unit}
        </span>
      </figcaption>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`${title}の移り変わり。今は ${short(Math.floor(last.v[which]), 1e6)}${unit}`}
        onPointerMove={pick}
        onPointerDown={pick}
        onPointerLeave={() => setHover(null)}
      >
        {[0, 0.5, 1].map(f => (
          <g key={f}>
            <line className="chart-grid" x1={PAD.l} x2={W - PAD.r} y1={y(max * f)} y2={y(max * f)} />
            <text className="chart-axis" x={PAD.l - 6} y={y(max * f) + 4} textAnchor="end">
              {short(Math.floor(max * f), 1e5)}
            </text>
          </g>
        ))}
        <text className="chart-axis" x={PAD.l} y={H - 4}>
          {timeText(t0)}
        </text>
        <text className="chart-axis" x={W - PAD.r} y={H - 4} textAnchor="end">
          {timeText(t1)}
        </text>
        <path className="chart-line" d={d} />
        {h && (
          <>
            <line className="chart-cross" x1={x(h.t)} x2={x(h.t)} y1={PAD.t} y2={H - PAD.b} />
            <circle className="chart-dot" cx={x(h.t)} cy={y(h.v[which])} r={4} />
          </>
        )}
      </svg>
    </figure>
  );
}

export function StatsDialog({ dialogRef, open, onClose, game, onFocus }) {
  if (!open) return <dialog ref={dialogRef} className="settings stats" onClose={onClose} />;
  const series = historySeries(game.history, [game.population, game.funds]);
  const cities = game.map.flat().filter(c => c.discovered && c.facility === 'city');
  const fed = cities.filter(c => c.fed).length;
  const channels = game.map.flat().filter(c => c.discovered && c.facility === 'channel').length;
  const sorted = [...cities].sort((a, b) => a.fed - b.fed || a.waterLevel / capacity(a) - b.waterLevel / capacity(b));
  const perSec = 1000 / TICK_MS;
  return (
    <dialog
      ref={dialogRef}
      className="settings stats"
      onClose={onClose}
      onClick={e => {
        if (e.target === e.currentTarget) e.currentTarget.close();
      }}
    >
      <div className="settings-head">
        <h2>統計</h2>
        <button type="button" className="icon-btn" aria-label="閉じる" onClick={() => dialogRef.current?.close()}>
          <Icon name="close" />
        </button>
      </div>
      <dl className="stat-tiles">
        <div>
          <dt>水の届いた都市</dt>
          <dd>
            {fed}/{cities.length}
          </dd>
        </div>
        <div>
          <dt>水路</dt>
          <dd>{channels}</dd>
        </div>
        <div>
          <dt>この土地で遊んだ時間</dt>
          <dd>{timeText(game.history.t)}</dd>
        </div>
      </dl>
      <section>
        <LineChart title="人口" series={series} which={0} unit=" 人" />
        <LineChart title="資金" series={series} which={1} unit="" />
      </section>
      <section>
        <h3>都市ごとの水</h3>
        {cities.length === 0 ? (
          <p className="research-locked">まだ都市がありません</p>
        ) : (
          <ul className="city-list">
            {sorted.slice(0, CITY_LIMIT).map(c => {
              const cap = capacity(c);
              return (
                <li key={`${c.x},${c.y}`}>
                  <button
                    type="button"
                    className={`city-row${c.fed ? '' : ' dry'}`}
                    onClick={() => {
                      dialogRef.current?.close();
                      onFocus([c]);
                    }}
                  >
                    <span className="city-state">
                      <Icon name={c.fed ? 'drop' : 'close'} />
                      {c.fed ? '水あり' : '水なし'}
                    </span>
                    <span className="city-name">
                      {c.big ? '大都市' : '都市'}
                      <small>
                        高さ {c.elevation}
                        {c.level > 0 && `・強化 ${c.level}`}
                      </small>
                    </span>
                    <span className="city-water" aria-label={`水 ${Math.floor(c.waterLevel)}/${cap}`}>
                      <span style={{ width: `${(Math.min(cap, c.waterLevel) / cap) * 100}%` }} />
                    </span>
                    <span className="city-gain">{c.fed ? `+${rateText(cityGain(game, c) * perSec)}/秒` : '-'}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {cities.length > CITY_LIMIT && <p className="city-more">ほか {cities.length - CITY_LIMIT} の都市</p>}
      </section>
    </dialog>
  );
}
