import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';
import './App.css';
import { CoinFly, EraSplash } from './components/Celebrate.jsx';
import { EraRing } from './components/EraRing.jsx';
import { GridMap } from './components/GridMap';
import { ResearchDialog } from './components/ResearchDialog.jsx';
import { StatsDialog } from './components/StatsDialog.jsx';
import { SettingsDialog } from './components/SettingsDialog.jsx';
import { Toast } from './components/Toast.jsx';
import { Toolbar } from './components/Toolbar.jsx';
import { Icon } from './icons.jsx';
import {
  ERAS, MAX_CITY_LEVEL, RESEARCH_ERA, TICK_MS, TOOLS,
  EVENTS, blockReason, canClick, cityGain, currentGoal, discoverCost, eventOf, fundsPerSec, gameReducer, goalHint, landChoices, landOf, legacyGain, legacyMultiplier, popPerSec,
  toolCost, upgradeCost, visibleTools,
} from './game.js';
import { loadBackupFromDb, loadGame, requestPersist, saveGame } from './save.js';
import { applyAppearance, loadAppearance, saveAppearance } from './appearance.js';
import { fmt, getNotation, rateText, setNotation as saveNumberStyle, short } from './format.js';

const AUTOSAVE_MS = 10000;
const AWAY_NOTICE_MS = 60 * 1000; // 別のタブにこれより長くいたら、増えた人口をお知らせする

// 起動時に一度だけ読む（StrictMode で初期化が 2 回呼ばれても同じ結果にする）
// 閉じていた間は進めない（遊んでいる間と、別のタブにいる間だけ進む）
const loaded = loadGame();
const initialGame = loaded.game;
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

function App() {
  const [game, dispatch] = useReducer(gameReducer, initialGame);
  const [notice, setNotice] = useState(initialNotice);
  const [appearance, setAppearance] = useState(loadAppearance);
  const [notation, setNotation] = useState(getNotation);
  const versionRef = useRef(null);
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

  // 目標を達成したらお知らせし、報酬の硬貨を資金の欄へ飛ばす
  const goalSeq = game.goalDone?.seq;
  const [coinReq, setCoinReq] = useState(null);
  useEffect(() => {
    const done = gameRef.current.goalDone;
    if (!goalSeq || !done) return;
    setNotice({ icon: 'check', title: '目標を達成', text: done.label, reward: done.reward });
    setCoinReq({ from: '.toast-reward', to: '.funds-card .icon', seq: goalSeq });
  }, [goalSeq]);
  const [eraFx, setEraFx] = useState(null);

  // 出来事が起きたらお知らせする
  const eventSeq = game.eventSeq;
  useEffect(() => {
    const news = gameRef.current.eventNews;
    if (!eventSeq || !news) return;
    const e = EVENTS.find(v => v.id === news.id);
    if (!e) return;
    setNotice({
      icon: e.icon, title: e.label, warn: !e.good,
      text: news.funds ? `${e.text}。資金 +${short(news.funds, 1e6)}` : e.text,
    });
  }, [eventSeq]);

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

  const clearNotice = useCallback(() => setNotice(null), []);

  // 明るさ
  useEffect(() => {
    applyAppearance(appearance);
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applyAppearance(appearance);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [appearance]);

  const chooseNotation = n => {
    saveNumberStyle(n);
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
  const focusCells = useCallback(cells => setFocusReq({ cells, seq: performance.now() }), []);

  // 統計の画面（開いている間だけ中身を作る）
  const statsRef = useRef(null);
  const [statsOpen, setStatsOpen] = useState(false);
  const openStats = () => {
    setStatsOpen(true);
    statsRef.current?.showModal();
  };

  const currentEra = ERAS[game.eraIndex];
  const nextEra = ERAS[game.eraIndex + 1];
  const population = Math.floor(game.population);
  const funds = Math.floor(game.funds);
  const canEvolve = Boolean(nextEra && population >= nextEra.req);
  const progress = nextEra ? Math.min(1, population / nextEra.req) : 1;
  const activeTool = TOOLS.find(t => t.id === game.activeTool);
  const goal = currentGoal(game);
  const goalProgress = goal?.progress?.(game);
  const hint = useMemo(() => goalHint(game), [game]);
  const hintOnMap = hint.tool === null || hint.tool === game.activeTool;
  // 初めて遊ぶ人への案内（新天地へ移ったあとは出さない）
  const guiding = (game.runs ?? 0) === 0 && game.legacy === 0 && Boolean(goal?.guide);
  const guide = guiding && hintOnMap ? { text: goal.guide, trace: goal.trace } : null;

  const eraId = currentEra.id;
  const showResearch = eraId >= RESEARCH_ERA || game.legacy > 0;
  const gain = legacyGain(game);
  // 強化の道具を持っているときは、いちばん安い強化の値段を出す
  const cheapestUpgrade = useMemo(() => {
    if (game.activeTool !== 'upgrade') return null;
    const levels = game.map.flat().filter(c => c.discovered && c.facility === 'city' && c.level < MAX_CITY_LEVEL).map(c => c.level);
    return levels.length ? upgradeCost(game, Math.min(...levels)) : null;
  }, [game]);

  const land = landOf(game);
  const lands = landChoices(game);
  const event = eventOf(game);
  const moveToNewLand = to => {
    if (gain <= 0) return;
    if (!window.confirm(`${to.label}へ移りますか？ 地図・人口・資金・時代・研究は最初からになり、知恵 +${gain} を持っていきます`)) return;
    const before = gameRef.current;
    dispatch({ type: 'newland', land: to.id });
    researchRef.current?.close();
    setNotice({ icon: 'newland', title: `新天地の${to.label}へ`, text: `知恵 ${before.legacy + gain}・人口の増え方 ×${legacyMultiplier(before.legacy + gain).toFixed(1)}` });
  };

  const evolve = () => {
    if (!canEvolve) return;
    dispatch({ type: 'evolve' });
    setEraFx({ label: nextEra.label, name: nextEra.name, seq: performance.now() });
    const added = TOOLS.filter(t => t.reqEra === nextEra.id).map(t => t.label);
    setNotice({
      icon: 'arrowUp',
      title: `${nextEra.label} ${nextEra.name}`,
      text: added.length ? `${added.join('・')}が使えるようになりました` : '新しい時代に入りました',
    });
  };

  const costOf = tool => toolCost(game, tool);
  const selectTool = useCallback(id => dispatch({ type: 'selectTool', tool: id }), []);
  const getGame = useCallback(() => gameRef.current, []);
  const gainOf = useCallback(c => cityGain(gameRef.current, c), []);
  const loadInto = useCallback(next => dispatch({ type: 'load', game: next }), []);

  const canApply = useCallback((x, y) => canClick(gameRef.current, x, y), []);
  const apply = useCallback((x, y, group) => dispatch({ type: 'click', x, y, group }), []);
  const tap = useCallback((x, y) => {
    const g = gameRef.current;
    if (canClick(g, x, y)) {
      dispatch({ type: 'click', x, y, group: performance.now() });
      return;
    }
    const reason = blockReason(g, x, y, n => short(n, 1e6));
    if (reason) setNotice({ text: reason, warn: true });
  }, []);

  return (
    <div className="app" ref={appRef} data-land={land.id} data-event={event?.id}>
      {event && <div className="weather" aria-hidden="true" />}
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
        goalSeq={goalSeq}
        gainOf={gainOf}
        guide={guide}
      />

      <header className="hud-top">
        <EraRing eraIndex={game.eraIndex} progress={progress} ready={canEvolve} onEvolve={evolve} />
        <div className="hud-cards">
          <button type="button" className="card pop-card glass" aria-label="統計を開く" onClick={openStats}>
            <Icon name="people" />
            <span className="pop-num">{short(population, 1e7)}</span>
            <span className="pop-unit">人</span>
            <span className="pop-rate">+{rateText(popPerSec(game))} 人/秒</span>
          </button>
          <button type="button" className="card pop-card funds-card glass" aria-label="統計を開く" onClick={openStats}>
            <Icon name="coin" />
            <span className="pop-num">{short(funds)}</span>
            <span className="pop-rate">+{rateText(fundsPerSec(game))} /秒</span>
          </button>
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
                if (hint.tool) selectTool(hint.tool);
                else if (goal.era) evolve();
                else if (goal.research) researchRef.current?.showModal();
                if (hint.cells.length) focusCells(hint.cells);
              }}
            >
              <Icon name="goal" />
              <span className="goal-text">
                {goal.land && <span className="goal-land">{land.label}</span>}
                {goal.label}
              </span>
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
          {event && (
            <div className={`card event-card glass${event.good ? '' : ' bad'}`}>
              <Icon name={event.icon} />
              <b>{event.label}</b>
              <span className="event-text">{event.effect}</span>
              <span className="event-left">あと {Math.ceil((game.event.left * TICK_MS) / 1000)} 秒</span>
            </div>
          )}
        </div>
        <div className="hud-right">
          <button type="button" className="icon-btn glass" aria-label="設定" onClick={() => settingsRef.current?.showModal()}>
            <Icon name="settings" />
          </button>
          <button type="button" className="icon-btn glass" aria-label="統計" onClick={openStats}>
            <Icon name="stats" />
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
        {guiding && !hintOnMap && (
          <div className="dock-guide" role="note">
            下の光っている道具を選びましょう
          </div>
        )}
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
              霧の開拓 <Icon name="coin" /> {discoverCost(game)}
            </span>
          )}
        </div>
        <Toolbar
          tools={visibleTools(game)}
          activeTool={game.activeTool}
          funds={funds}
          costOf={costOf}
          goalTool={hintOnMap ? null : hint.tool}
          onSelect={selectTool}
        />
      </footer>

      <Toast notice={notice} onDone={clearNotice} />
      <EraSplash era={eraFx} />
      <CoinFly req={coinReq} />

      <StatsDialog dialogRef={statsRef} open={statsOpen} onClose={() => setStatsOpen(false)} game={game} onFocus={focusCells} />

      <ResearchDialog
        dialogRef={researchRef}
        eraId={eraId}
        research={game.research}
        legacy={game.legacy}
        funds={funds}
        gain={gain}
        land={land}
        lands={lands}
        onResearch={id => dispatch({ type: 'research', id })}
        onNewland={moveToNewLand}
      />

      <SettingsDialog
        dialogRef={settingsRef}
        appearance={appearance}
        onAppearance={chooseAppearance}
        notation={notation}
        onNotation={chooseNotation}
        getGame={getGame}
        onLoad={loadInto}
        notify={setNotice}
      />
    </div>
  );
}

export default App;
