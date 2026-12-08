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

/** 端末を調べた結果（うまく判定できないときに画面に出して確かめる） */
export type DeviceInfo = {
  userAgent: string;
  hasWebXr: boolean;
  immersiveAr: boolean;
  immersiveVr: boolean;
  mobileBrowser: boolean;
  touch: boolean;
};

/** WebXR でそのセッションに入れるか */
async function supportsSession(mode: XRSessionMode): Promise<boolean> {
  if (!navigator.xr) return false;
  try {
    return await navigator.xr.isSessionSupported(mode);
  } catch {
    return false;
  }
}

/**
 * スマホ・タブレットのブラウザか。
 * Android の Chrome も WebXR の AR に入れるので、「AR に入れるか」だけでは Quest とスマホを見分けられない。
 * ただし Quest のブラウザも名前に Android を含むことがあるので、Quest・Oculus の名前があればスマホではないとする。
 */
function isMobileBrowser(ua: string): boolean {
  if (/OculusBrowser|Quest|Oculus/i.test(ua)) return false;
  if (/Android|iPhone|iPad|iPod/i.test(ua)) return true;
  // iPad は PC 向けの表示だと Mac を名乗るので、タッチできるかで見分ける
  return /Macintosh/i.test(ua) && navigator.maxTouchPoints > 1;
}

/** 端末を調べる */
export async function detectDevice(): Promise<DeviceInfo> {
  const userAgent = navigator.userAgent;
  const [immersiveAr, immersiveVr] = await Promise.all([supportsSession('immersive-ar'), supportsSession('immersive-vr')]);
  return {
    userAgent,
    hasWebXr: Boolean(navigator.xr),
    immersiveAr,
    immersiveVr,
    mobileBrowser: isMobileBrowser(userAgent),
    touch: window.matchMedia('(pointer: coarse)').matches && 'DeviceOrientationEvent' in window,
  };
}

/**
 * 使えるモードを決める。PC モードはどの端末でも使える。
 * Quest（AR）は、AR か VR に入れる端末なら手動で選べる（Android の Chrome でも AR に入れる）。
 */
export function modeSupportOf(d: DeviceInfo): ModeSupport {
  return { pc: true, 'pseudo-ar': d.touch, xr: d.immersiveAr || d.immersiveVr };
}

/** 最初のモードを決める（スマホではなく XR に入れる端末なら Quest、スマホなら疑似AR、それ以外は PC） */
export function pickInitialMode(d: DeviceInfo): ViewMode {
  if ((d.immersiveAr || d.immersiveVr) && (isXrEmulated || !d.mobileBrowser)) return 'xr';
  if (d.touch) return 'pseudo-ar';
  return 'pc';
}
