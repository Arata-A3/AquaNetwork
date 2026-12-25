// 明るさ（端末に合わせる / ライト / ダーク）。設定はゲームのセーブとは別のキーに置く
export const SETTINGS_KEY = 'aquanetwork_settings';
const CHOICES = ['auto', 'light', 'dark'];

export function loadAppearance() {
  try {
    const a = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}').appearance;
    return CHOICES.includes(a) ? a : 'auto';
  } catch {
    return 'auto';
  }
}

export function saveAppearance(appearance) {
  try {
    const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...s, appearance }));
  } catch {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify({ appearance }));
    } catch {
      // 保存できなくても今の画面には当てる
    }
  }
}

// <html data-theme> を当て、ブラウザの上の帯の色を背景に合わせる
export function applyAppearance(appearance) {
  const root = document.documentElement;
  if (appearance === 'light' || appearance === 'dark') root.dataset.theme = appearance;
  else delete root.dataset.theme;
  const color = getComputedStyle(root).getPropertyValue('--sky-top').trim();
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta && color) meta.setAttribute('content', color);
}
