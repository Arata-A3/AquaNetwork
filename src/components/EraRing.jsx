// 左上の時代の輪（次の時代までの進み具合。たまったら押して進める）
import { ERAS } from '../game.js';
import { Icon } from '../icons.jsx';

const NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI'];

export function EraRing({ eraIndex, progress, ready, onEvolve }) {
  const r = 21;
  const len = 2 * Math.PI * r;
  return (
    <button
      type="button"
      className={`era-ring glass${ready ? ' ready' : ''}`}
      onClick={onEvolve}
      disabled={!ready}
      aria-label={ready ? '時代を進める' : `${ERAS[eraIndex].label}`}
    >
      <svg viewBox="0 0 52 52" aria-hidden="true">
        <circle className="ring-bg" cx="26" cy="26" r={r} />
        <circle
          className="ring-fill"
          cx="26"
          cy="26"
          r={r}
          strokeDasharray={`${len * progress} ${len}`}
          transform="rotate(-90 26 26)"
        />
      </svg>
      {ready ? <Icon name="arrowUp" className="ring-icon" /> : <span className="ring-num">{NUMERALS[eraIndex]}</span>}
    </button>
  );
}
