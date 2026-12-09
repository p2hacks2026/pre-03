import { createXRStore } from '@react-three/xr';

// WebXR（Quest 3）の入口。アプリ全体で1つだけ作る。
// PC で Quest のまねをして試したいときは、URL の最後に ?emulate を付けて開く（Quest 3 のエミュレーターが出る）。
/** PC で Quest 3 のエミュレーターを使っているか */
export const isXrEmulated = new URLSearchParams(window.location.search).has('emulate');

export const xrStore = createXRStore({
  emulate: isXrEmulated ? { type: 'metaQuest3', inject: true } : false,
  // 開始は準備画面のボタンからだけ要求する。
  offerSession: false,
  enterGrantedSession: false,
});

/** AR に入っていれば抜ける（ほかのモードに切り替えるとき） */
export function exitXr() {
  return xrStore.getState().session?.end();
}
