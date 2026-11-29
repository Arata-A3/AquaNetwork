import { useEffect, useReducer, useRef, useState } from 'react';
import './App.css';
import { GridMap } from './components/GridMap';
import { Icon } from './icons.jsx';
import { DISCOVER_COST, ERAS, TICK_MS, TOOLS, gameReducer, popPerSec, visibleTools } from './game.js';
import { clearSave, loadGame, saveGame } from './save.js';

const AUTOSAVE_MS = 10000;

// 起動時に一度だけ読む（StrictMode で初期化が 2 回呼ばれても同じ結果にする）
const initial = loadGame();

function App() {
  const [game, dispatch] = useReducer(gameReducer, initial.game);
  const [notice, setNotice] = useState(initial.corrupted ? 'セーブデータが壊れていたため、最初から始めました' : '');
  const versionRef = useRef(null);

  // 水の流れ。別のタブや最小化の間はブラウザがタイマーを遅らせるので、
  // 実際に過ぎた時間から流す回数を数え、遅れた分はまとめて流す
  useEffect(() => {
    let last = performance.now();
    const step = () => {
      const now = performance.now();
      const n = Math.floor((now - last) / TICK_MS);
      if (n <= 0) return;
      last += n * TICK_MS;
      dispatch(n === 1 ? { type: 'tick' } : { type: 'ticks', n });
    };
    const id = setInterval(step, TICK_MS);
    document.addEventListener('visibilitychange', step);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', step);
    };
  }, []);

  // 自動セーブ: 10 秒ごと・閉じるとき・裏に回ったとき
  const gameRef = useRef(game);
  useEffect(() => {
    gameRef.current = game;
  }, [game]);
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

  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => setNotice(''), 5000);
    return () => clearTimeout(id);
  }, [notice]);

  // 版を押すと変更の記録を開く
  useEffect(() => {
    if (versionRef.current && window.VersionHistory) {
      window.VersionHistory.attach(versionRef.current, `${import.meta.env.BASE_URL}version.json?v=${__APP_VERSION__}`);
    }
  }, []);

  const resetGame = () => {
    if (!window.confirm('最初からやり直しますか？（今の進み具合は消え、元に戻せません）')) return;
    clearSave();
    window.location.reload();
  };

  const currentEra = ERAS[game.eraIndex];
  const nextEra = ERAS[game.eraIndex + 1];
  const population = Math.floor(game.population);
  const canEvolve = nextEra && population >= nextEra.req;
  const activeTool = TOOLS.find(t => t.id === game.activeTool);

  const evolve = () => {
    if (!canEvolve) return;
    dispatch({ type: 'evolve' });
    const added = TOOLS.filter(t => t.reqEra === nextEra.id).map(t => t.label);
    setNotice(`${nextEra.name}。${nextEra.desc}${added.length ? ` 新しく ${added.join('・')} が使えるようになった` : ''}`);
  };

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="header-left">
          <h1 className="title">Aqua Network</h1>
          <div className="era-badge">{currentEra.name}</div>
        </div>

        <div className="stats">
          <div className="stat-item">
            <span className="label">人口増加率</span>
            <span className="value pop-sec">+{popPerSec(game).toFixed(1)}/s</span>
          </div>
          <div className="stat-item">
            <span className="label">総人口 (資金)</span>
            <span className="value total-pop">{population.toLocaleString()}</span>
          </div>

          {nextEra && (
            <div className="evolution-container">
              <span className="next-req">次代まで: {nextEra.req.toLocaleString()}</span>
              {canEvolve ? (
                <button className="evolve-btn ready" onClick={evolve}>
                  時代を進める <Icon name="arrowUp" />
                </button>
              ) : (
                <div className="evolve-progress-bar">
                  <div
                    className="progress-fill"
                    style={{ width: `${Math.min(100, (population / nextEra.req) * 100)}%` }}
                  ></div>
                </div>
              )}
            </div>
          )}
        </div>
      </header>

      <main className="app-main">
        <GridMap map={game.map} onCellClick={(x, y) => dispatch({ type: 'click', x, y })} />
        {notice && <div className="notice">{notice}</div>}
      </main>

      <footer className="app-footer">
        <div className="palette">
          {visibleTools(game).map(tool => (
            <button
              type="button"
              key={tool.id}
              className={`palette-item ${game.activeTool === tool.id ? 'active' : ''}`}
              onClick={() => dispatch({ type: 'selectTool', tool: tool.id })}
            >
              <div className="tool-label">{tool.label}</div>
              <div className="tool-cost">-{tool.cost.toLocaleString()}</div>
            </button>
          ))}
        </div>
        <div className="footer-bottom">
          <span className="tool-desc">
            {activeTool && <b>{activeTool.label}: </b>}
            {activeTool?.desc}
            <span className="discover-cost">黒いマスの開拓: -{DISCOVER_COST}</span>
          </span>
          <button type="button" className="reset-btn" onClick={resetGame}>
            <Icon name="restart" /> 最初から
          </button>
          <button type="button" className="version" ref={versionRef}>
            v{__APP_VERSION__}
          </button>
        </div>
      </footer>
    </div>
  );
}

export default App;
