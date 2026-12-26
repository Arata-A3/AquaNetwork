// 下の道具の列。入りきらないときは端をぼかし、ホイールで横に送る。選んだ道具が見えるようにする
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Icon } from '../icons.jsx';
import { short } from '../format.js';

export function Toolbar({ tools, activeTool, funds, costOf, goalTool, onSelect }) {
  const ref = useRef(null);
  const [edge, setEdge] = useState({ left: false, right: false });
  const updateEdge = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const left = el.scrollLeft > 2;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
    setEdge(e => (e.left === left && e.right === right ? e : { left, right }));
  }, []);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    updateEdge();
    const ro = new ResizeObserver(updateEdge);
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
  }, [updateEdge, tools.length]);
  useEffect(() => {
    ref.current?.querySelector('.tool.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  }, [activeTool]);

  return (
    <div className={`toolbar glass${edge.left ? ' more-left' : ''}${edge.right ? ' more-right' : ''}`} ref={ref} onScroll={updateEdge}>
      {tools.map(tool => {
        const cost = costOf(tool);
        return (
          <button
            type="button"
            key={tool.id}
            className={`tool${activeTool === tool.id ? ' active' : ''}${cost > funds ? ' short' : ''}${goalTool === tool.id ? ' goal-tool' : ''}`}
            aria-pressed={activeTool === tool.id}
            onClick={() => onSelect(tool.id)}
          >
            <Icon name={tool.id} />
            <span className="tool-label">{tool.label}</span>
            <span className="tool-cost">{cost ? short(cost, 1e6) : ''}</span>
          </button>
        );
      })}
    </div>
  );
}
