import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';
import './App.css';
import { GridMap } from './components/GridMap';
import { Icon } from './icons.jsx';
import {
  DISCOVER_COST, ERAS, GOALS, MAX_CITY_LEVEL, NEWLAND_ERA, RESEARCH, RESEARCH_ERA, TICK_MS, TOOLS,
  blockReason, canClick, fundsPerSec, gameReducer, goalHint, legacyGain, legacyMultiplier, popPerSec,
  researchCost, toolCost, upgradeCost, visibleTools,
} from './game.js';
import { clearSave, exportCode, importCode, loadBackupFromDb, loadGame, requestPersist, saveGame } from './save.js';
import { applyAppearance, loadAppearance, loadNotation, saveAppearance, saveNotation } from './appearance.js';

const AUTOSAVE_MS = 10000;
const AWAY_NOTICE_MS = 60 * 1000; // 別のタブにこれより長くいたら、増えた人口をお知らせする
const NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI'];

// 起動時に一度だけ読む（StrictMode で初期化が 2 回呼ばれても同じ結果にする）
// 閉じていた間は進めない（遊んでいる間と、別のタブにいる間だけ進む）
const loaded = loadGame();
const initialGame = loaded.game;
const fmt = n => Math.floor(n).toLocaleString();
// 大きな数は科学的表記（1.23e7）か万・億・兆で短くする（札からはみ出さないように）
const numberStyle = { notation: loadNotation() };
const setNumberStyle = n => {
  numberStyle.notation = n;
  saveNotation(n);
};
const UNITS = [[1e12, '兆'], [1e8, '億'], [1e4, '万']];
const short = (n, from = 1e8) => {
  if (numberStyle.notation === 'sci') return n < Math.min(from, 1e5) ? fmt(n) : n.toExponential(2).replace('e+', 'e');
  if (n < from) return fmt(n);
  const [v, u] = UNITS.find(([v]) => n >= v);
  const x = n / v;
  return `${x < 100 ? x.toFixed(x < 10 ? 2 : 1) : fmt(x)}${u}`;
};
// 1 秒あたりの増え方: 小さいときは小数 1 桁まで
const rateText = n => (n < 100 ? n.toFixed(1) : short(n, 1e4));
// 離れていた間に増えた分のお知らせ
const awayNotice = (before, after) => {
  const pop = Math.floor(after.population - before.population);
  const funds = Math.floor(after.funds - before.funds);
  if (pop <= 0 && funds <= 0) return null;
  return { icon: 'clock', title: 'おかえりなさい', text: `人口 +${short(pop, 1e6)} 人・資金 +${short(funds, 1e6)}` };
};
const initialNotice = loaded.corrupted
  ? { text: 'セーブデータが壊れていたため、最初から始めました' }
  : loaded.restored
    ? { icon: 'check', text: '予備のセーブから戻しました' }
    : null;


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
  const [notation, setNotation] = useState(numberStyle.notation);
  const versionRef = useRef(null);
  const toastRef = useRef(null);
  const settingsRef = useRef(null);
  const researchRef = useRef(null);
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
      if (n * TICK_MS >= AWAY_NOTICE_MS) awayFrom.current = gameRef.current;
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
    const before = awayFrom.current;
    awayFrom.current = null;
    const n = awayNotice(before, game);
    if (n) setNotice(n);
  }, [game]);

  // 目標を達成したらお知らせする
  const goalSeq = game.goalDone?.seq;
  useEffect(() => {
    const done = gameRef.current.goalDone;
    if (!goalSeq || !done) return;
    setNotice({ icon: 'check', title: '目標を達成', text: done.label, reward: done.reward });
  }, [goalSeq]);

  // 主にも予備にも無かったときは、副から探して戻す。ブラウザに保存を消さないよう頼む
  useEffect(() => {
    requestPersist();
    if (!loaded.fresh) return;
    let alive = true;
    loadBackupFromDb().then(r => {
      if (!alive || !r) return;
      dispatch({ type: 'load', game: r.game });
      setNotice({ icon: 'check', text: '予備のセーブから戻しました' });
    });
    return () => {
      alive = false;
    };
  }, []);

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

  const chooseNotation = n => {
    setNumberStyle(n);
    setNotation(n);
  };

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

  // 道具の列: 入りきらないときは端をぼかし、ホイールで横に送る。選んだ道具が見えるようにする
  const toolbarRef = useRef(null);
  const [toolEdge, setToolEdge] = useState({ left: false, right: false });
  const updateToolEdge = useCallback(() => {
    const el = toolbarRef.current;
    if (!el) return;
    const left = el.scrollLeft > 2;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
    setToolEdge(e => (e.left === left && e.right === right ? e : { left, right }));
  }, []);
  const toolCount = visibleTools(game).length;
  useLayoutEffect(() => {
    const el = toolbarRef.current;
    if (!el) return;
    updateToolEdge();
    const ro = new ResizeObserver(updateToolEdge);
    ro.observe(el);
    const onWheel = e => {
      if (el.scrollWidth <= el.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      e.preventDefault();
      el.scrollLeft += e.deltaY;
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      ro.disconnect();
      el.removeEventListener('wheel', onWheel);
    };
  }, [updateToolEdge, toolCount]);
  useEffect(() => {
    toolbarRef.current?.querySelector('.tool.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  }, [game.activeTool]);

  // 1 手戻す（Ctrl+Z でも）
  const undo = useCallback(() => {
    if (!gameRef.current.undo?.length) return;
    dispatch({ type: 'undo' });
  }, []);
  useEffect(() => {
    const onKey = e => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !e.target.closest?.('textarea, input')) {
        e.preventDefault();
        undo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo]);

  // 目標を押したとき、光っているマスへ地図を寄せる
  const [focusReq, setFocusReq] = useState(null);

  const resetGame = async () => {
    if (!window.confirm('最初からやり直しますか？ 今の進み具合と予備は消え、元に戻せません')) return;
    await clearSave();
    window.location.reload();
  };

  // 書き出し・読み込み
  const [importText, setImportText] = useState('');
  const fileRef = useRef(null);
  const exportFile = () => {
    const blob = new Blob([exportCode(gameRef.current)], { type: 'text/plain' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `aquanet-${new Date().toISOString().slice(0, 10)}.txt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(exportCode(gameRef.current));
      setNotice({ icon: 'check', text: 'セーブコードをコピーしました' });
    } catch {
      setNotice({ text: 'コピーできませんでした', warn: true });
    }
  };
  const importFrom = text => {
    let next;
    try {
      next = importCode(text);
    } catch {
      setNotice({ text: '読み込めませんでした', warn: true });
      return;
    }
    if (!window.confirm('今の進み具合を、読み込んだものに置き換えますか？')) return;
    dispatch({ type: 'load', game: next });
    saveGame(next);
    setImportText('');
    settingsRef.current?.close();
    setNotice({ icon: 'check', text: '読み込みました' });
  };
  const importFile = async e => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) importFrom(await file.text());
  };

  const currentEra = ERAS[game.eraIndex];
  const nextEra = ERAS[game.eraIndex + 1];
  const population = Math.floor(game.population);
  const funds = Math.floor(game.funds);
  const canEvolve = Boolean(nextEra && population >= nextEra.req);
  const progress = nextEra ? Math.min(1, population / nextEra.req) : 1;
  const activeTool = TOOLS.find(t => t.id === game.activeTool);
  const goal = GOALS[game.goalIndex];
  const goalProgress = goal?.progress?.(game);
  const hint = useMemo(() => goalHint(game), [game]);
  const hintOnMap = hint.tool === null || hint.tool === game.activeTool;

  const eraId = currentEra.id;
  const showResearch = eraId >= RESEARCH_ERA || game.legacy > 0;
  const gain = legacyGain(game);
  // 強化の道具を持っているときは、いちばん安い強化の値段を出す
  const cheapestUpgrade = useMemo(() => {
    if (game.activeTool !== 'upgrade') return null;
    const levels = game.map.flat().filter(c => c.discovered && c.facility === 'city' && c.level < MAX_CITY_LEVEL).map(c => c.level);
    return levels.length ? upgradeCost(game, Math.min(...levels)) : null;
  }, [game]);

  const moveToNewLand = () => {
    if (gain <= 0) return;
    if (!window.confirm(`新天地へ移りますか？ 地図・人口・資金・時代・研究は最初からになり、知恵 +${gain} を持っていきます`)) return;
    const before = gameRef.current;
    dispatch({ type: 'newland' });
    researchRef.current?.close();
    setNotice({ icon: 'newland', title: '新天地へ', text: `知恵 ${before.legacy + gain}・人口の増え方 ×${legacyMultiplier(before.legacy + gain).toFixed(1)}` });
  };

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
  const apply = useCallback((x, y, group) => dispatch({ type: 'click', x, y, group }), []);
  const tap = useCallback((x, y) => {
    const g = gameRef.current;
    if (canClick(g, x, y)) {
      dispatch({ type: 'click', x, y, group: performance.now() });
      return;
    }
    const reason = blockReason(g, x, y);
    if (reason) setNotice({ text: reason, warn: true });
  }, []);

  return (
    <div className="app" ref={appRef}>
      <GridMap
        map={game.map}
        activeTool={game.activeTool}
        targets={hintOnMap ? hint.cells : null}
        canApply={canApply}
        onApply={apply}
        onTap={tap}
        canUndo={game.undo.length > 0}
        onUndo={undo}
        focusReq={focusReq}
      />

      <header className="hud-top">
        <EraRing eraIndex={game.eraIndex} progress={progress} ready={canEvolve} onEvolve={evolve} />
        <div className="hud-cards">
          <div className="card pop-card glass">
            <Icon name="people" />
            <span className="pop-num">{short(population, 1e7)}</span>
            <span className="pop-unit">人</span>
            <span className="pop-rate">+{rateText(popPerSec(game))} 人/秒</span>
          </div>
          <div className="card pop-card funds-card glass">
            <Icon name="coin" />
            <span className="pop-num">{short(funds)}</span>
            <span className="pop-rate">+{rateText(fundsPerSec(game))} /秒</span>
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
              onClick={() => {
                if (hint.tool) dispatch({ type: 'selectTool', tool: hint.tool });
                else if (goal.era) evolve();
                else if (goal.research) researchRef.current?.showModal();
                if (hint.cells.length) setFocusReq({ cells: hint.cells, seq: performance.now() });
              }}
            >
              <Icon name="goal" />
              <span className="goal-text">{goal.label}</span>
              {goalProgress && (
                <span className="goal-progress">
                  {short(goalProgress[0], 1e4)}/{short(goalProgress[1], 1e4)}
                </span>
              )}
              <span className="goal-reward">
                <Icon name="coin" /> +{short(goal.reward, 1e6)}
              </span>
            </button>
          )}
        </div>
        <div className="hud-right">
          <button type="button" className="icon-btn glass" aria-label="設定" onClick={() => settingsRef.current?.showModal()}>
            <Icon name="settings" />
          </button>
          {showResearch && (
            <button
              type="button"
              className={`icon-btn glass${goal?.research ? ' goal-tool' : ''}`}
              aria-label="研究"
              onClick={() => researchRef.current?.showModal()}
            >
              <Icon name="research" />
            </button>
          )}
          <button type="button" className="version" ref={versionRef}>
            v{__APP_VERSION__}
          </button>
        </div>
      </header>

      <footer className="dock" ref={dockRef}>
        <div className="hint glass">
          {activeTool && <b>{activeTool.label}</b>}
          <span className="hint-desc">{activeTool?.desc}</span>
          {game.activeTool === 'upgrade' ? (
            cheapestUpgrade !== null && (
              <span className="hint-chip">
                強化 <Icon name="coin" /> {short(cheapestUpgrade, 1e6)}〜
              </span>
            )
          ) : (
            <span className="hint-chip">
              霧の開拓 <Icon name="coin" /> {DISCOVER_COST}
            </span>
          )}
        </div>
        <div className={`toolbar glass${toolEdge.left ? ' more-left' : ''}${toolEdge.right ? ' more-right' : ''}`} ref={toolbarRef} onScroll={updateToolEdge}>
          {visibleTools(game).map(tool => {
            const cost = toolCost(game, tool);
            return (
            <button
              type="button"
              key={tool.id}
              className={`tool${game.activeTool === tool.id ? ' active' : ''}${cost > funds ? ' short' : ''}${hint.tool === tool.id && !hintOnMap ? ' goal-tool' : ''}`}
              aria-pressed={game.activeTool === tool.id}
              onClick={() => dispatch({ type: 'selectTool', tool: tool.id })}
            >
              <Icon name={tool.id} />
              <span className="tool-label">{tool.label}</span>
              <span className="tool-cost">{cost ? short(cost, 1e6) : ''}</span>
            </button>
            );
          })}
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
            {notice.reward && (
              <span className="toast-reward">
                <Icon name="coin" /> +{short(notice.reward, 1e6)}
              </span>
            )}
          </>
        )}
      </div>

      <dialog
        ref={researchRef}
        className="settings"
        onClick={e => {
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
      >
        <div className="settings-head">
          <h2>研究</h2>
          <button type="button" className="icon-btn" aria-label="閉じる" onClick={() => researchRef.current?.close()}>
            <Icon name="close" />
          </button>
        </div>
        <section>
          {eraId >= RESEARCH_ERA ? (
            <ul className="research-list">
              {RESEARCH.map(r => {
                const lv = game.research[r.id];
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
                    <button
                      type="button"
                      className="plain-btn"
                      disabled={done || cost > funds}
                      onClick={() => dispatch({ type: 'research', id: r.id })}
                    >
                      {done ? '最大' : (
                        <>
                          <Icon name="coin" /> {cost.toLocaleString()}
                        </>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="research-locked">{ERAS.find(e => e.id === RESEARCH_ERA).label}から</p>
          )}
        </section>
        <section>
          <h3>
            新天地 <span className="research-lv">知恵 {game.legacy}・人口 ×{legacyMultiplier(game.legacy).toFixed(1)}</span>
          </h3>
          <button type="button" className="plain-btn newland-btn" disabled={gain <= 0} onClick={moveToNewLand}>
            <Icon name="newland" />
            {eraId >= NEWLAND_ERA ? `知恵 +${gain} で新天地へ移る` : `${ERAS.find(e => e.id === NEWLAND_ERA).label}から`}
          </button>
        </section>
      </dialog>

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
          <h3>大きな数</h3>
          <div className="seg">
            {[
              ['sci', '1.23e7'],
              ['jp', '1230万'],
            ].map(([id, label]) => (
              <button type="button" key={id} aria-pressed={notation === id} onClick={() => chooseNotation(id)}>
                {label}
              </button>
            ))}
          </div>
        </section>
        <section>
          <h3>進み具合</h3>
          <div className="save-btns">
            <button type="button" className="plain-btn" onClick={exportFile}>
              <Icon name="download" /> ファイルに書き出す
            </button>
            <button type="button" className="plain-btn" onClick={copyCode}>
              <Icon name="copy" /> セーブコードをコピー
            </button>
          </div>
          <textarea
            className="import-text"
            rows={3}
            placeholder="セーブコードを貼り付け"
            value={importText}
            onChange={e => setImportText(e.target.value)}
          />
          <div className="save-btns">
            <button type="button" className="plain-btn" disabled={!importText.trim()} onClick={() => importFrom(importText)}>
              <Icon name="upload" /> コードを読み込む
            </button>
            <button type="button" className="plain-btn" onClick={() => fileRef.current?.click()}>
              <Icon name="upload" /> ファイルから読み込む
            </button>
            <input ref={fileRef} type="file" accept=".txt,text/plain,application/json" hidden onChange={importFile} />
          </div>
          <button type="button" className="danger-btn" onClick={resetGame}>
            <Icon name="restart" /> 最初からやり直す
          </button>
        </section>
      </dialog>
    </div>
  );
}

export default App;
