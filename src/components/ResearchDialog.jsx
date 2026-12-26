// 研究と新天地の画面
import { ERAS, NEWLAND_ERA, RESEARCH, RESEARCH_ERA, legacyMultiplier, researchCost } from '../game.js';
import { Icon } from '../icons.jsx';
import { short } from '../format.js';

const eraLabel = id => ERAS.find(e => e.id === id).label;

export function ResearchDialog({ dialogRef, eraId, research, legacy, funds, gain, land, lands, onResearch, onNewland }) {
  return (
    <dialog
      ref={dialogRef}
      className="settings"
      onClick={e => {
        if (e.target === e.currentTarget) e.currentTarget.close();
      }}
    >
      <div className="settings-head">
        <h2>研究</h2>
        <button type="button" className="icon-btn" aria-label="閉じる" onClick={() => dialogRef.current?.close()}>
          <Icon name="close" />
        </button>
      </div>
      <section>
        {eraId >= RESEARCH_ERA ? (
          <ul className="research-list">
            {RESEARCH.map(r => {
              const lv = research[r.id];
              const cost = researchCost(r, lv);
              const done = lv >= r.max;
              return (
                <li key={r.id} className="research-row">
                  <span className="research-name">
                    <b>{r.label}</b>
                    <span className="research-lv">
                      {lv}/{r.max}
                    </span>
                    <small>{r.desc}</small>
                  </span>
                  <button type="button" className="plain-btn" disabled={done || cost > funds} onClick={() => onResearch(r.id)}>
                    {done ? '最大' : (
                      <>
                        <Icon name="coin" /> {short(cost, 1e6)}
                      </>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="research-locked">{eraLabel(RESEARCH_ERA)}から</p>
        )}
      </section>
      <section>
        <h3>
          新天地 <span className="research-lv">知恵 {legacy}・人口 ×{legacyMultiplier(legacy).toFixed(1)}</span>
        </h3>
        <p className="land-now">
          今の土地 <b>{land.label}</b> <small>{land.rule}</small>
        </p>
        <p className="research-locked">
          {eraId >= NEWLAND_ERA ? `選ぶと、知恵 +${gain} を持って移ります` : `${eraLabel(NEWLAND_ERA)}から移れます`}
        </p>
        <ul className="land-list">
          {lands.map(l => (
            <li key={l.id}>
              <button type="button" className="plain-btn land-btn" disabled={gain <= 0} onClick={() => onNewland(l)}>
                <Icon name="newland" />
                <span className="research-name">
                  <b>{l.label}</b>
                  <small>{l.desc}</small>
                  <small className="land-rule">{l.rule}</small>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </dialog>
  );
}
