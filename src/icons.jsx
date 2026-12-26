// アイコンの形はここにまとめる（viewBox 0 0 24 24、線は currentColor）
const ICON_PATHS = {
  // 道具
  move: 'M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3',
  source: 'M12 3c3 4 6 7 6 11a6 6 0 0 1-12 0c0-4 3-7 6-11zM9.5 14.5a2.5 2.5 0 0 0 2.5 2.5',
  channel: 'M3 9c3-2 6 2 9 0s6-2 9 0M3 15c3-2 6 2 9 0s6-2 9 0',
  city: 'M3 21V11l5-3v13M8 21V6l6-3v18M14 21V10l7 3v8M3 21h18M11 9v.01M11 13v.01M17 15v.01',
  aqueduct: 'M2 7h20M2 11h20M4 11v10M20 11v10M8 21v-4a4 4 0 0 1 8 0v4',
  reservoir: 'M3 8v9a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8M7 13c2-1.5 3 1.5 5 0s3-1.5 5 0',
  pump: 'M5 21V9h8v12M3 21h18M9 9V5h6M15 5v4M13 13h5a2 2 0 0 1 2 2v2',
  raise: 'M3 20h18M6 20l4-7 3 4 2-3 3 6M12 9V3M9 6l3-3 3 3',
  lower: 'M3 20h18M6 20l4-5 3 3 2-2 3 4M12 3v7M9 7l3 3 3-3',
  rain: 'M7 14h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.1 5.1 4.5 4.5 0 0 0 7 14zM8 17l-1 3M12 17l-1 3M16 17l-1 3',
  explore: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  plant: 'M3 21V11l5 3v-3l5 3V7h4v14M3 21h18M19 4c1 1.5 2 2.6 2 3.8a2 2 0 0 1-4 0c0-1.2 1-2.3 2-3.8z',
  hub: 'M9 21l1.5-11h3L15 21M7 21h10M6 4h12v6H6zM12 13v8',
  upgrade: 'M4 21h16M6 21V11h4v10M14 21V7h4v14M12 3l-3 3M12 3l3 3M12 3v5',
  stats: 'M4 4v16h16M8 15l4-5 3 3 5-6',
  research: 'M9 3h6M10 3v6L4.5 18.5A1.6 1.6 0 0 0 6 21h12a1.6 1.6 0 0 0 1.5-2.5L14 9V3M7 15h10',
  newland: 'M5 21V4M5 4h11l-2 4 2 4H5',
  remove: 'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6',
  // 画面
  people: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M17 11a3 3 0 1 0 0-6M22 21a6 6 0 0 0-5-6',
  coin: 'M4 7c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 7v5c0 1.7 3.6 3 8 3s8-1.3 8-3V7M4 12v5c0 1.7 3.6 3 8 3s8-1.3 8-3v-5',
  drop: 'M12 3c3 4 6 7 6 11a6 6 0 0 1-12 0c0-4 3-7 6-11z',
  download: 'M12 4v11M7 10l5 5 5-5M4 20h16',
  upload: 'M12 15V4M7 9l5-5 5 5M4 20h16',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  goal: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 12h.01',
  check: 'M5 12l5 5L20 7',
  settings: 'M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0M16 4v4M10 10v4M18 16v4',
  close: 'M6 6l12 12M18 6L6 18',
  cloud: 'M7 18h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.1 9.1 4.5 4.5 0 0 0 7 18z',
  arrowUp: 'M12 19V5M5 12l7-7 7 7',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  undo: 'M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
  center: 'M12 3v4M12 17v4M3 12h4M17 12h4M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  restart: 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5',
  sun: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  moon: 'M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z',
  auto: 'M4 5h16v11H4zM9 20h6M12 16v4',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
  forest: 'M12 3l5 8h-3l4 6H6l4-6H7zM12 17v4',
  wheat: 'M12 22V9M12 9c-3 0-4-3-4-6 3 0 4 3 4 6zM12 9c3 0 4-3 4-6-3 0-4 3-4 6zM12 15c-3 0-4-3-4-5 3 0 4 2 4 5zM12 15c3 0 4-3 4-5-3 0-4 2-4 5z',
  snow: 'M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7M9 3.5l3 2.5 3-2.5M9 20.5l3-2.5 3 2.5',
};

export function Icon({ name, className = 'icon' }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={ICON_PATHS[name]} />
    </svg>
  );
}
