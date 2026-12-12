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

type SessionSupport = 'supported' | 'unsupported' | 'unconfirmed';

/** 端末を調べた結果（うまく判定できないときに画面に出して確かめる） */
export type DeviceInfo = {
  userAgent: string;
  hasWebXr: boolean;
  immersiveAr: boolean;
  arSupport: SessionSupport;
  immersiveVr: boolean;
  mobileBrowser: boolean;
  phoneBrowser: boolean;
  /** ブラウザの名前に Quest・Oculus が入っているか */
  headset: boolean;
  touch: boolean;
};

/** WebXR でそのセッションに入れるか */
async function supportsSession(mode: XRSessionMode): Promise<SessionSupport> {
  if (!navigator.xr) return 'unsupported';
  try {
    return (await navigator.xr.isSessionSupported(mode)) ? 'supported' : 'unsupported';
  } catch {
    return 'unconfirmed';
  }
}

/**
 * スマホ・タブレットのブラウザか。
 * Android の Chrome も WebXR の AR に入れるので、「AR に入れるか」だけでは Quest とスマホを見分けられない。
 * ただし Quest のブラウザも名前に Android を含むことがあるので、Quest・Oculus の名前があればスマホではないとする。
 */
function isHeadset(ua: string): boolean {
  return /OculusBrowser|Quest|Oculus/i.test(ua);
}

function isMobileBrowser(ua: string): boolean {
  if (isHeadset(ua)) return false;
  if (/Android|iPhone|iPad|iPod/i.test(ua)) return true;
  // iPad は PC 向けの表示だと Mac を名乗るので、タッチできるかで見分ける
  return /Macintosh/i.test(ua) && navigator.maxTouchPoints > 1;
}

/** 端末を調べる */
export async function detectDevice(): Promise<DeviceInfo> {
  const userAgent = navigator.userAgent;
  const [arSupport, vrSupport] = await Promise.all([supportsSession('immersive-ar'), supportsSession('immersive-vr')]);
  return {
    userAgent,
    hasWebXr: Boolean(navigator.xr),
    immersiveAr: arSupport === 'supported',
    arSupport,
    immersiveVr: vrSupport === 'supported',
    mobileBrowser: isMobileBrowser(userAgent),
    phoneBrowser: !isHeadset(userAgent) && /iPhone|iPod|Android.*Mobile/i.test(userAgent),
    headset: isHeadset(userAgent),
    touch: window.matchMedia('(pointer: coarse)').matches && 'DeviceOrientationEvent' in window,
  };
}

/**
 * AR の開始を試せるか。
 * Quest Browser は起動直後の問い合わせが false を返すことがあるため、WebXR があれば開始を試せるようにする。
 * WebXR がない場合は準備画面で PC 表示へ案内する。
 */
function canEnterAr(d: DeviceInfo): boolean {
  return d.immersiveAr || (d.hasWebXr && d.headset);
}

/**
 * 使えるモードを決める。PC モードはどの端末でも使える。
 * Quest（AR）は、AR に入れる端末なら手動で選べる（Android の Chrome でも AR に入れる）。
 */
export function modeSupportOf(d: DeviceInfo): ModeSupport {
  return { pc: true, 'pseudo-ar': !d.headset && d.touch, xr: canEnterAr(d) };
}

/** XR に入れるかの答えが変わったとき（XR の機器がつながったときなど）に呼ぶ。止めるときは返り値を呼ぶ */
export function onXrDeviceChange(callback: () => void): () => void {
  navigator.xr?.addEventListener('devicechange', callback);
  return () => navigator.xr?.removeEventListener('devicechange', callback);
}

/** 最初のモードを決める（スマホではなく AR に入れる端末なら Quest、スマホなら疑似AR、それ以外は PC） */
export function pickInitialMode(d: DeviceInfo): ViewMode {
  if (d.headset || isXrEmulated) return 'xr';
  if (canEnterAr(d) && !d.mobileBrowser) return 'xr';
  if (d.touch) return 'pseudo-ar';
  return 'pc';
}
