// 演出の共通の決まり

// 動きを減らす設定の端末では、一度きりの演出を出さない
export const calm = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

// 開いた直後に描いた施設は跳ねさせない（読み込んだ地図の全部が跳ねないように）
let ready = false;
export const fxReady = () => ready;
export const markFxReady = () => {
  ready = true;
};
