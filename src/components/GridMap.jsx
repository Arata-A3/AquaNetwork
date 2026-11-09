import React, { useState, useEffect } from 'react';
import './GridMap.css';

const MAP_SIZE = 22;
const DISCOVER_COST = 30; // エリア開拓にかかるコスト

function generateInitialMap() {
  const mapData = [];
  for (let y = 0; y < MAP_SIZE; y++) {
    const row = [];
    for (let x = 0; x < MAP_SIZE; x++) {
      const distFromCenter = Math.sqrt(Math.pow(x - (MAP_SIZE/2), 2) + Math.pow(y - (MAP_SIZE/2), 2));
      let elevation = 4 - Math.floor(distFromCenter / 3.5);
      if (elevation < 0) elevation = 0;
      if (elevation > 4) elevation = 4;
      if (Math.random() > 0.8 && elevation > 0) {
        elevation -= 1;
      }
      
      // 中央付近は初期から開拓済み
      const isInitialSafeZone = (x >= 8 && x <= 13 && y >= 8 && y <= 13);
      
      row.push({
        x,
        y,
        elevation: elevation,
        waterLevel: 0,
        facility: null, // 'source', 'channel', 'city', 'rock'
        discovered: isInitialSafeZone,
      });
    }
    mapData.push(row);
  }
  // 中央に確定で1つ水源を置く（最初のチュートリアル用）
  mapData[10][10].facility = 'source';
  mapData[10][10].elevation = 4;
  
  return mapData;
}

export function GridMap({ activeTool, currentEraId, population, onSpendPopulation, onAddPopulation }) {
  const [map, setMap] = useState(() => generateInitialMap());

  const handleCellClick = (x, y) => {
    setMap(prevMap => {
      const cell = prevMap[y][x];
      
      // 未開拓の場合
      if (!cell.discovered) {
        // 隣接が開拓済みかチェック
        const isAdjacentDiscovered = [
          {dx:1,dy:0},{dx:-1,dy:0},{dx:0,dy:1},{dx:0,dy:-1}
        ].some(({dx,dy}) => {
          const nx = x+dx, ny = y+dy;
          return nx>=0 && nx<MAP_SIZE && ny>=0 && ny<MAP_SIZE && prevMap[ny][nx].discovered;
        });

        if (isAdjacentDiscovered && population >= DISCOVER_COST) {
          const newMap = prevMap.map(r => r.map(c => ({...c})));
          newMap[y][x].discovered = true;
          // 開拓時に15%の確率で「岩山（障害物）」になる
          if (Math.random() < 0.15) {
            newMap[y][x].facility = 'rock';
            newMap[y][x].elevation = 4; // 岩は常に高い
          }
          onSpendPopulation(DISCOVER_COST);
          return newMap;
        }
        return prevMap; // コスト不足、または隣接していない
      }

      // 開拓済みの場合
      if (cell.facility === 'rock') {
        return prevMap; // 岩山には何もできない（撤去不可の障害物）
      }

      const cost = activeTool.cost;
      if (activeTool.id === 'remove') {
        if (cell.facility && population >= cost) {
          const newMap = prevMap.map(r => r.map(c => ({...c})));
          newMap[y][x].facility = null;
          newMap[y][x].waterLevel = 0;
          onSpendPopulation(cost);
          return newMap;
        }
      } else {
        if (!cell.facility && population >= cost) {
          const newMap = prevMap.map(r => r.map(c => ({...c})));
          newMap[y][x].facility = activeTool.id;
          if (activeTool.id === 'source') newMap[y][x].waterLevel = 10;
          onSpendPopulation(cost);
          return newMap;
        }
      }
      return prevMap;
    });
  };

  useEffect(() => {
    const interval = setInterval(() => {
      setMap(prevMap => {
        const nextMap = prevMap.map(row => row.map(cell => ({ ...cell })));
        let populationGained = 0;

        for (let y = 0; y < MAP_SIZE; y++) {
          for (let x = 0; x < MAP_SIZE; x++) {
            if (nextMap[y][x].facility === 'source') {
              nextMap[y][x].waterLevel = Math.min(10, nextMap[y][x].waterLevel + 3);
            }
          }
        }

        const changes = Array(MAP_SIZE).fill(0).map(() => Array(MAP_SIZE).fill(0));

        for (let y = 0; y < MAP_SIZE; y++) {
          for (let x = 0; x < MAP_SIZE; x++) {
            const cell = prevMap[y][x];
            if (cell.waterLevel <= 0 || !cell.discovered) continue;

            const neighbors = [
              { dx: 0, dy: -1 }, { dx: 0, dy: 1 }, { dx: -1, dy: 0 }, { dx: 1, dy: 0 }
            ];

            const validTargets = [];
            for (const { dx, dy } of neighbors) {
              const nx = x + dx;
              const ny = y + dy;
              if (nx >= 0 && nx < MAP_SIZE && ny >= 0 && ny < MAP_SIZE) {
                const neighbor = prevMap[ny][nx];
                if (!neighbor.discovered) continue;
                
                const isCurrentFlowable = ['channel', 'source', 'pump'].includes(cell.facility);
                const isTargetFacility = ['channel', 'city', 'pump'].includes(neighbor.facility);
                
                // 重力による流れ。ポンプは標高を無視して上に送れる（隣が水路のみ）
                if (isCurrentFlowable && isTargetFacility && neighbor.waterLevel < 10) {
                   if (cell.facility === 'pump' || neighbor.elevation <= cell.elevation) {
                     validTargets.push({ nx, ny, neighbor });
                   }
                }
              }
            }

            if (validTargets.length > 0) {
              const amountToFlow = Math.min(cell.waterLevel, 2); 
              const amountPerTarget = amountToFlow / validTargets.length;
              for (const target of validTargets) {
                changes[target.ny][target.nx] += amountPerTarget;
                changes[y][x] -= amountPerTarget;
              }
            }
          }
        }

        for (let y = 0; y < MAP_SIZE; y++) {
          for (let x = 0; x < MAP_SIZE; x++) {
            nextMap[y][x].waterLevel += changes[y][x];
            
            if (nextMap[y][x].facility !== 'source') {
              nextMap[y][x].waterLevel -= 0.1; // 蒸発
            }
            if (nextMap[y][x].waterLevel < 0) nextMap[y][x].waterLevel = 0;
            if (nextMap[y][x].waterLevel > 10) nextMap[y][x].waterLevel = 10;

            if (nextMap[y][x].facility === 'city' && nextMap[y][x].waterLevel >= 1) {
              // 都市で人口加算。高台にある都市ほど倍率が高いボーナスを追加
              populationGained += (1 + nextMap[y][x].elevation * 0.5);
              nextMap[y][x].waterLevel -= 1;
            }
          }
        }

        if (populationGained > 0) {
          onAddPopulation(populationGained);
        }

        return nextMap;
      });
    }, 300); 

    return () => clearInterval(interval);
  }, [onAddPopulation]);

  return (
    <div className="map-wrapper">
      <div className="grid-container">
        {map.map((row, y) => (
          <div key={y} className="grid-row">
            {row.map((cell, x) => {
              const waterOpacity = cell.waterLevel > 0 ? Math.min((cell.waterLevel / 10) * 0.8 + 0.2, 0.9) : 0;
              const isDiscovered = cell.discovered;

              return (
                <div 
                  key={`${x}-${y}`} 
                  className={`grid-cell ${isDiscovered ? `elev-${cell.elevation}` : 'undiscovered'} ${cell.facility ? 'has-facility' : ''}`}
                  onClick={() => handleCellClick(x, y)}
                >
                  {isDiscovered && cell.waterLevel > 0 && (
                    <div className="water-layer" style={{ opacity: waterOpacity }} />
                  )}
                  {isDiscovered && cell.facility && (
                    <div className={`facility-icon fac-${cell.facility}`} />
                  )}
                  {!isDiscovered && (
                    <div className="fog-icon">☁️</div>
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
