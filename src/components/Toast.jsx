// お知らせ。ダイアログより手前に出すため、ポップオーバーにする。しばらくすると消える
import { useEffect, useRef } from 'react';
import { Icon } from '../icons.jsx';
import { short } from '../format.js';

const SHOW_MS = 4500;

export function Toast({ notice, onDone }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!notice || !el) return;
    if (el.showPopover) {
      try {
        el.hidePopover();
      } catch {
        // 出ていないときは何もしない
      }
      el.showPopover();
    }
    const id = setTimeout(onDone, SHOW_MS);
    return () => clearTimeout(id);
  }, [notice, onDone]);

  return (
    <div ref={ref} className={`toast${notice?.warn ? ' warn' : ''}`} popover="manual" role="status" aria-live="polite">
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
  );
}
