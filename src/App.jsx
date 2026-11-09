import { useState, useEffect } from 'react'
import './App.css'
import { GridMap } from './components/GridMap'

const ERAS = [
  { id: 1, name: '第一紀: 石器の泉水', req: 0, desc: '自然の地形に沿って水を流す時代。' },
  { id: 2, name: '第二紀: ローマ水道橋', req: 1000, desc: '高い場所から水を引く技術が生まれた。' },
  { id: 3, name: '第三紀: 蒸気ポンプ', req: 10000, desc: '重力に逆らい、下から上へ水を押し上げる。' },
  { id: 4, name: '第四紀: 惑星テラフォーム', req: 100000, desc: '星の地形を変え、惑星規模のネットワークを構築する。' }
];

function App() {
  const [population, setPopulation] = useState(150); // 初期資金150からスタート
  const [activeTool, setActiveTool] = useState('channel');
  const [currentEraIndex, setCurrentEraIndex] = useState(0);
  const [popPerSec, setPopPerSec] = useState(0);

  const currentEra = ERAS[currentEraIndex];
  const nextEra = ERAS[currentEraIndex + 1];
  const canEvolve = nextEra && Math.floor(population) >= nextEra.req;

  useEffect(() => {
    let lastPop = population;
    const interval = setInterval(() => {
      setPopPerSec(Math.max(0, population - lastPop)); 
      lastPop = population; 
    }, 1000);
    return () => clearInterval(interval);
  }, [population]);

  const evolveEra = () => {
    if (canEvolve) {
      setCurrentEraIndex(i => i + 1);
    }
  };

  // 各ツールのコストを設定
  const tools = [
    { id: 'source', label: '水源', cost: 100, reqEra: 1 },
    { id: 'channel', label: '水路', cost: 10, reqEra: 1 },
    { id: 'city', label: '都市', cost: 50, reqEra: 1 },
    { id: 'pump', label: 'ポンプ', cost: 500, reqEra: 3 },
    { id: 'remove', label: '撤去', cost: 5, reqEra: 1 }
  ];

  const visibleTools = tools.filter(t => t.reqEra <= currentEra.id);

  useEffect(() => {
    const selectedTool = tools.find(t => t.id === activeTool);
    if (selectedTool && selectedTool.reqEra > currentEra.id) {
      setActiveTool('channel');
    }
  }, [currentEraIndex, activeTool]);

  const selectedToolObj = tools.find(t => t.id === activeTool);

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="header-left">
          <div className="title">Aqua Network</div>
          <div className="era-badge">{currentEra.name}</div>
        </div>
        
        <div className="stats">
          <div className="stat-item">
            <span className="label">人口増加率</span>
            <span className="value pop-sec">+{Math.floor(popPerSec)}/s</span>
          </div>
          <div className="stat-item">
            <span className="label">総人口 (資金)</span>
            <span className="value total-pop">{Math.floor(population).toLocaleString()}</span>
          </div>
          
          {nextEra && (
            <div className="evolution-container">
              <span className="next-req">次代まで: {nextEra.req.toLocaleString()}</span>
              {canEvolve ? (
                <button className="evolve-btn ready" onClick={evolveEra}>時代を進める ⇧</button>
              ) : (
                <div className="evolve-progress-bar">
                  <div 
                    className="progress-fill" 
                    style={{ width: `${Math.min(100, (Math.floor(population) / nextEra.req) * 100)}%` }}
                  ></div>
                </div>
              )}
            </div>
          )}
        </div>
      </header>
      
      <main className="app-main">
        <GridMap 
          activeTool={selectedToolObj} 
          currentEraId={currentEra.id}
          population={population}
          onSpendPopulation={(amount) => setPopulation(p => p - amount)}
          onAddPopulation={(amount) => setPopulation(p => p + amount)} 
        />
      </main>

      <footer className="app-footer">
        <div className="palette">
          {visibleTools.map(tool => {
            const isAffordable = true; // ボタン自体の暗転はせずクリック時に判定
            return (
              <div 
                key={tool.id}
                className={`palette-item ${activeTool === tool.id ? 'active' : ''}`}
                onClick={() => setActiveTool(tool.id)}
              >
                <div className="tool-label">{tool.label}</div>
                <div className="tool-cost">-{tool.cost}</div>
              </div>
            )
          })}
          <div className="info-box">
            未開拓エリア(黒塗りのマス)の開拓コスト: <b>-30</b>
          </div>
        </div>
      </footer>
    </div>
  )
}

export default App
