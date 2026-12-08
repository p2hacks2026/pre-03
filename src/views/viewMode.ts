import { isXrEmulated } from './xrStore';

// No.03（#6）モードの切り替え。
// どの端末で、どの見せ方を使うかを決める。見せ方の各 Issue（#36〜#41）は、この ViewMode を見て切り替える。

/**
 * 見せ方のモード
 * - pc：PC（マウスで視点を回す）
 * - pseudo-ar：スマホ（カメラ映像の上に宇宙を重ね、スマホの向きで見回す）
 * - xr：Meta Quest 3（WebXR で部屋に宇宙を重ね、手で触る）
 */
export type ViewMode = 'pc' | 'pseudo-ar' | 'xr';

export const VIEW_MODE_LABEL: Record<ViewMode, string> = {
  pc: 'PC',
  'pseudo-ar': 'スマホ（疑似AR）',
  xr: 'Quest（AR）',
};

/** この端末で使えるモード */
export type ModeSupport = Record<ViewMode, boolean>;

/** WebXR の AR に入れるか（Quest 3 のブラウザ、ARCore 対応の Android の Chrome なら true） */
async function supportsImmersiveAr(): Promise<boolean> {
  if (!navigator.xr) return false;
  try {
    return await navigator.xr.isSessionSupported('immersive-ar');
  } catch {
    return false;
  }
}

/**
 * スマホ・タブレットのブラウザか。
 * Android の Chrome も WebXR の AR に入れるので、「AR に入れるか」だけでは Quest とスマホを見分けられない。
 * Quest のブラウザは最初の設定で PC 向けの表示（名前に Quest が入らない）になっているので、
 * 「Quest かどうか」ではなく「スマホかどうか」を名前で見分ける。
 */
function isMobileBrowser(): boolean {
  if (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) return true;
  // iPad は PC 向けの表示だと Mac を名乗るので、タッチできるかで見分ける
  return /Macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1;
}

/** タッチで操作する端末で、向きセンサーがあるか（スマホなら true） */
function isPhone(): boolean {
  return window.matchMedia('(pointer: coarse)').matches && 'DeviceOrientationEvent' in window;
}

/** この端末で使えるモードを調べる。PC モードはどの端末でも使える */
export async function detectModeSupport(): Promise<ModeSupport> {
  // AR に入れて、スマホではない端末を Quest とみなす（PC の Chrome は AR に入れないので外れる）
  const xr = (await supportsImmersiveAr()) && (isXrEmulated || !isMobileBrowser());
  return { pc: true, 'pseudo-ar': !xr && isPhone(), xr };
}

/** 最初のモードを決める（Quest なら xr、スマホなら疑似AR、それ以外は PC） */
export function pickInitialMode(support: ModeSupport): ViewMode {
  if (support.xr) return 'xr';
  if (support['pseudo-ar']) return 'pseudo-ar';
  return 'pc';
}
