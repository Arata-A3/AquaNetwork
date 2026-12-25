import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';
import './App.css';
import { GridMap } from './components/GridMap';
import { Icon } from './icons.jsx';
import {
  DISCOVER_COST, ERAS, GOALS, TICK_MS, TOOLS,
  advance, blockReason, canClick, gameReducer, goalHint, popPerSec, visibleTools,
} from './game.js';
import { clearSave, loadGame, saveGame } from './save.js';
import { applyAppearance, loadAppearance, saveAppearance } from './appearance.js';

const AUTOSAVE_MS = 10000;
const AWAY_NOTICE_MS = 60 * 1000; // これより長く離れていたら、増えた人口をお知らせする
const NUMERALS = ['I', 'II', 'III', 'IV'];

// 起動時に一度だけ読む（StrictMode で初期化が 2 回呼ばれても同じ結果にする）
// 閉じていた間の分も進める
const loaded = loadGame();
const initialGame = loaded.awayMs >= AWAY_NOTICE_MS ? advance(loaded.game, loaded.awayMs / TICK_MS) : loaded.game;
const awayGain = Math.floor(initialGame.population - loaded.game.population);
const initialNotice = loaded.corrupted
  ? { text: 'セーブデータが壊れていたため、最初から始めました' }
  : awayGain > 0
    ? { icon: 'clock', title: 'おかえりなさい', text: `留守の間に人口が ${awayGain.toLocaleString()} 人増えました` }
    : null;

const fmt = n => Math.floor(n).toLocaleString();

function EraRing({ eraIndex, progress, ready, onEvolve }) {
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

function App() {
  const [game, dispatch] = useReducer(gameReducer, initialGame);
  const [notice, setNotice] = useState(initialNotice);
  const [appearance, setAppearance] = useState(loadAppearance);
  const versionRef = useRef(null);
  const toastRef = useRef(null);
  const settingsRef = useRef(null);
  const dockRef = useRef(null);
  const appRef = useRef(null);

  const gameRef = useRef(game);
  useEffect(() => {
    gameRef.current = game;
  }, [game]);

  // 水の流れ。別のタブや最小化の間はブラウザがタイマーを遅らせるので、
  // 実際に過ぎた時間から流す回数を数え、遅れた分はまとめて流す
  const awayFrom = useRef(null);
  useEffect(() => {
    let last = performance.now();
    const step = () => {
      const now = performance.now();
      const n = Math.floor((now - last) / TICK_MS);
      if (n <= 0) return;
      last += n * TICK_MS;
      if (n * TICK_MS >= AWAY_NOTICE_MS) awayFrom.current = gameRef.current.population;
      dispatch(n === 1 ? { type: 'tick' } : { type: 'ticks', n });
    };
    const id = setInterval(step, TICK_MS);
    document.addEventListener('visibilitychange', step);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', step);
    };
  }, []);

  // 別のタブから戻ったとき、増えた人口をお知らせする
  useEffect(() => {
    if (awayFrom.current === null) return;
    const gain = Math.floor(game.population - awayFrom.current);
    awayFrom.current = null;
    if (gain > 0) setNotice({ icon: 'clock', title: 'おかえりなさい', text: `留守の間に人口が ${gain.toLocaleString()} 人増えました` });
  }, [game.population]);

  // 目標を達成したらお知らせする
  const goalSeq = game.goalDone?.seq;
  useEffect(() => {
    const done = gameRef.current.goalDone;
    if (!goalSeq || !done) return;
    setNotice({ icon: 'check', title: '目標を達成', text: done.label, reward: done.reward });
  }, [goalSeq]);

  // 自動セーブ: 10 秒ごと・閉じるとき・裏に回ったとき
  useEffect(() => {
    const save = () => saveGame(gameRef.current);
    const onHidden = () => {
      if (document.hidden) save();
    };
    const id = setInterval(save, AUTOSAVE_MS);
    window.addEventListener('beforeunload', save);
    document.addEventListener('visibilitychange', onHidden);
    return () => {
      clearInterval(id);
      window.removeEventListener('beforeunload', save);
      document.removeEventListener('visibilitychange', onHidden);
    };
  }, []);

  // お知らせ: ダイアログより手前に出すため、ポップオーバーにする
  useEffect(() => {
    const el = toastRef.current;
    if (!notice || !el) return;
    if (el.showPopover) {
      try {
        el.hidePopover();
      } catch {
        // 出ていないときは何もしない
      }
      el.showPopover();
    }
    const id = setTimeout(() => setNotice(null), 4500);
    return () => clearTimeout(id);
  }, [notice]);

  // 明るさ
  useEffect(() => {
    applyAppearance(appearance);
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applyAppearance(appearance);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [appearance]);

  const chooseAppearance = a => {
    setAppearance(a);
    saveAppearance(a);
  };

  // 版を押すと変更の記録を開く
  useEffect(() => {
    if (versionRef.current && window.VersionHistory) {
      window.VersionHistory.attach(versionRef.current, `${import.meta.env.BASE_URL}version.json?v=${__APP_VERSION__}`);
    }
  }, []);

  // 下の道具の列の高さ（拡大・縮小のボタンをその上に置くため）
  useLayoutEffect(() => {
    const dock = dockRef.current;
    if (!dock) return;
    const ro = new ResizeObserver(() => appRef.current?.style.setProperty('--dock-h', `${dock.offsetHeight}px`));
    ro.observe(dock);
    return () => ro.disconnect();
  }, []);

  const resetGame = () => {
    if (!window.confirm('最初からやり直しますか？ 今の進み具合は消え、元に戻せません')) return;
    clearSave();
    window.location.reload();
  };

  const currentEra = ERAS[game.eraIndex];
  const nextEra = ERAS[game.eraIndex + 1];
  const population = Math.floor(game.population);
  const canEvolve = Boolean(nextEra && population >= nextEra.req);
  const progress = nextEra ? Math.min(1, population / nextEra.req) : 1;
  const activeTool = TOOLS.find(t => t.id === game.activeTool);
  const goal = GOALS[game.goalIndex];
  const goalProgress = goal?.progress?.(game);
  const hint = useMemo(() => goalHint(game), [game]);
  const hintOnMap = hint.tool === null || hint.tool === game.activeTool;

  const evolve = () => {
    if (!canEvolve) return;
    dispatch({ type: 'evolve' });
    const added = TOOLS.filter(t => t.reqEra === nextEra.id).map(t => t.label);
    setNotice({
      icon: 'arrowUp',
      title: `${nextEra.label} ${nextEra.name}`,
      text: added.length ? `${added.join('・')}が使えるようになりました` : '新しい時代に入りました',
    });
  };

  const canApply = useCallback((x, y) => canClick(gameRef.current, x, y), []);
  const apply = useCallback((x, y) => dispatch({ type: 'click', x, y }), []);
  const tap = useCallback((x, y) => {
    const g = gameRef.current;
    if (canClick(g, x, y)) {
      dispatch({ type: 'click', x, y });
      return;
    }
    const reason = blockReason(g, x, y);
    if (reason) setNotice({ text: reason, warn: true });
  }, []);

  return (
    <div className="app" ref={appRef}>
      <GridMap map={game.map} activeTool={game.activeTool} targets={hintOnMap ? hint.cells : null} canApply={canApply} onApply={apply} onTap={tap} />

      <header className="hud-top">
        <EraRing eraIndex={game.eraIndex} progress={progress} ready={canEvolve} onEvolve={evolve} />
        <div className="hud-cards">
          <div className="card pop-card glass">
            <Icon name="people" />
            <span className="pop-num">{population.toLocaleString()}</span>
            <span className="pop-unit">人</span>
            <span className="pop-rate">+{popPerSec(game).toFixed(1)} 人/秒</span>
          </div>
          <div className="card era-card glass">
            <span className="era-name">
              <b>{currentEra.label}</b> <span className="era-title">{currentEra.name}</span>
            </span>
            {canEvolve ? (
              <button type="button" className="evolve-btn" onClick={evolve}>
                時代を進める
              </button>
            ) : nextEra ? (
              <span className="era-next">次の時代まで {fmt(nextEra.req - population)} 人</span>
            ) : (
              <span className="era-next">最後の時代</span>
            )}
          </div>
          {goal && (
            <button
              type="button"
              className="card goal-card glass"
              onClick={() => hint.tool && dispatch({ type: 'selectTool', tool: hint.tool })}
            >
              <Icon name="goal" />
              <span className="goal-text">{goal.label}</span>
              {goalProgress && (
                <span className="goal-progress">
                  {goalProgress[0].toLocaleString()}/{goalProgress[1].toLocaleString()}
                </span>
              )}
              <span className="goal-reward">+{goal.reward.toLocaleString()} 人</span>
            </button>
          )}
        </div>
        <div className="hud-right">
          <button type="button" className="icon-btn glass" aria-label="設定" onClick={() => settingsRef.current?.showModal()}>
            <Icon name="settings" />
          </button>
          <button type="button" className="version" ref={versionRef}>
            v{__APP_VERSION__}
          </button>
        </div>
      </header>

      <footer className="dock" ref={dockRef}>
        <div className="hint glass">
          {activeTool && <b>{activeTool.label}</b>}
          <span className="hint-desc">{activeTool?.desc}</span>
          <span className="hint-chip">霧の開拓 {DISCOVER_COST} 人</span>
        </div>
        <div className="toolbar glass">
          {visibleTools(game).map(tool => (
            <button
              type="button"
              key={tool.id}
              className={`tool${game.activeTool === tool.id ? ' active' : ''}${tool.cost > population ? ' short' : ''}${hint.tool === tool.id && !hintOnMap ? ' goal-tool' : ''}`}
              aria-pressed={game.activeTool === tool.id}
              onClick={() => dispatch({ type: 'selectTool', tool: tool.id })}
            >
              <Icon name={tool.id} />
              <span className="tool-label">{tool.label}</span>
              <span className="tool-cost">{tool.cost ? tool.cost.toLocaleString() : ''}</span>
            </button>
          ))}
        </div>
      </footer>

      <div ref={toastRef} className={`toast${notice?.warn ? ' warn' : ''}`} popover="manual" role="status" aria-live="polite">
        {notice && (
          <>
            {notice.icon && <Icon name={notice.icon} className="toast-icon" />}
            <span className="toast-body">
              {notice.title && <b>{notice.title}</b>}
              <span>{notice.text}</span>
            </span>
            {notice.reward && <span className="toast-reward">+{notice.reward.toLocaleString()} 人</span>}
          </>
        )}
      </div>

      <dialog
        ref={settingsRef}
        className="settings"
        onClick={e => {
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
      >
        <div className="settings-head">
          <h2>設定</h2>
          <button type="button" className="icon-btn" aria-label="閉じる" onClick={() => settingsRef.current?.close()}>
            <Icon name="close" />
          </button>
        </div>
        <section>
          <h3>明るさ</h3>
          <div className="seg">
            {[
              ['auto', 'auto', '端末に合わせる'],
              ['light', 'sun', 'ライト'],
              ['dark', 'moon', 'ダーク'],
            ].map(([id, icon, label]) => (
              <button type="button" key={id} aria-pressed={appearance === id} onClick={() => chooseAppearance(id)}>
                <Icon name={icon} />
                {label}
              </button>
            ))}
          </div>
        </section>
        <section>
          <h3>進み具合</h3>
          <button type="button" className="danger-btn" onClick={resetGame}>
            <Icon name="restart" /> 最初からやり直す
          </button>
        </section>
      </dialog>
    </div>
  );
}

export default App;
