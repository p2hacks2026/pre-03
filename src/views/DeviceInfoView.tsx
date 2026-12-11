import type { DeviceInfo, ViewMode } from './viewMode';

/** 端末の判定結果を出す（開発中だけ。判定がずれたときに原因を確かめるため） */
export function DeviceInfoView({ info, mode }: { info: DeviceInfo | null; mode: ViewMode }) {
  if (!import.meta.env.DEV || !info) return null;
  const yn = (b: boolean) => (b ? '○' : '×');
  const ar = info.arSupport === 'unconfirmed' ? '?' : yn(info.immersiveAr);
  return (
    <p className="device-info">
      判定：{mode}　WebXR {yn(info.hasWebXr)}・AR {ar}・VR {yn(info.immersiveVr)}・Questの名前 {yn(info.headset)}・スマホの名前{' '}
      {yn(info.mobileBrowser)}・タッチ {yn(info.touch)}
      <br />
      {info.userAgent}
    </p>
  );
}
