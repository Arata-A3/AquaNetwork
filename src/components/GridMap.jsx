import { Icon } from '../icons.jsx';
import './GridMap.css';

// 地図の表示だけを受け持つ（状態と計算は game.js）
export function GridMap({ map, onCellClick }) {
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
                  onClick={() => onCellClick(x, y)}
                >
                  {isDiscovered && cell.waterLevel > 0 && (
                    <div className="water-layer" style={{ opacity: waterOpacity }} />
                  )}
                  {isDiscovered && cell.facility && (
                    <div className={`facility-icon fac-${cell.facility}`} />
                  )}
                  {!isDiscovered && <Icon name="cloud" className="fog-icon" />}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
