// 画面全体に出す一度きりの演出: 時代が進んだときの波と時代の名、目標の報酬が資金の欄へ飛ぶ
import { useEffect, useState } from 'react';
import { Icon } from '../icons.jsx';
import { calm } from './fx.js';

const ERA_MS = 2600;
const COIN_MS = 1100;
const COINS = 5;

export function EraSplash({ era }) {
  const [over, setOver] = useState(null); // 出し終えた演出
  useEffect(() => {
    if (!era) return;
    const id = setTimeout(() => setOver(era.seq), ERA_MS);
    return () => clearTimeout(id);
  }, [era]);
  if (!era || over === era.seq || calm()) return null;
  const shown = era;
  return (
    <div className="era-splash" key={shown.seq} aria-hidden="true">
      {[0, 1, 2].map(i => (
        <span key={i} className="era-wave" style={{ animationDelay: `${i * 260}ms` }} />
      ))}
      <div className="era-banner">
        <span>時代が進んだ</span>
        <b>
          {shown.label} {shown.name}
        </b>
      </div>
    </div>
  );
}

// from の要素から to の要素へ、硬貨を飛ばす
export function CoinFly({ req }) {
  const [coins, setCoins] = useState(null);
  useEffect(() => {
    if (!req || calm()) return;
    let timer, bump;
    const raf = requestAnimationFrame(() => {
      const a = document.querySelector(req.from)?.getBoundingClientRect();
      const b = document.querySelector(req.to)?.getBoundingClientRect();
      if (!a || !b || !a.width || !b.width) return;
      const p = r => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
      setCoins({ seq: req.seq, from: p(a), to: p(b) });
      timer = setTimeout(() => setCoins(null), COIN_MS + COINS * 80);
      // 硬貨が着いたら、受け取った欄を弾ませる
      const box = document.querySelector(req.to)?.closest('.card');
      bump = setTimeout(() => {
        box?.classList.remove('bump');
        void box?.offsetWidth;
        box?.classList.add('bump');
      }, COIN_MS - 200);
    });
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(timer);
      clearTimeout(bump);
    };
  }, [req]);
  if (!coins) return null;
  const { from, to } = coins;
  return (
    <div className="coin-fly" key={coins.seq} aria-hidden="true">
      {Array.from({ length: COINS }, (_, i) => (
        <span
          key={i}
          className="coin"
          style={{
            left: from.x,
            top: from.y,
            '--tx': `${to.x - from.x}px`,
            '--ty': `${to.y - from.y}px`,
            '--lift': `${-30 - i * 8}px`,
            animationDelay: `${i * 80}ms`,
          }}
        >
          <Icon name="coin" />
        </span>
      ))}
    </div>
  );
}
