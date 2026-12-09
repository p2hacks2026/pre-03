import { useEffect, useRef, useState } from 'react';

export type Device = 'quest' | 'phone' | 'pc';
export const deviceNames: Record<Device, string> = { quest: 'Quest 3', phone: 'スマホ', pc: 'PC' };

type OrientationWithPermission = typeof DeviceOrientationEvent & {
  requestPermission?: () => Promise<'granted' | 'denied'>;
};

export function useAr() {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [orientationEnabled, setOrientationEnabled] = useState(false);
  const streamRef = useRef<MediaStream | null>(null);
  const request = useRef(0);

  function release() {
    request.current += 1;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }

  useEffect(() => release, []);

  function stop() {
    release();
    setStream(null);
    setOrientationEnabled(false);
  }

  async function start() {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('この接続ではカメラを利用できません。HTTPS 接続とブラウザの設定を確認してください。');
    }

    const attempt = ++request.current;
    const orientation = window.DeviceOrientationEvent as OrientationWithPermission | undefined;
    const permission = (async () => orientation?.requestPermission?.() ?? (orientation ? 'granted' : 'denied'))();
    const cameraRequest = (async () => navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false }))();
    const [camera, sensor] = await Promise.allSettled([cameraRequest, permission]);
    if (attempt !== request.current) {
      if (camera.status === 'fulfilled') camera.value.getTracks().forEach((track) => track.stop());
      return false;
    }
    if (camera.status === 'rejected') throw new Error('カメラを起動できませんでした。ブラウザのカメラ許可を確認してください。');
    if (sensor.status === 'rejected' || sensor.value !== 'granted') {
      camera.value.getTracks().forEach((track) => track.stop());
      throw new Error('端末の向きセンサーを利用できませんでした。ブラウザのセンサー設定を確認してください。');
    }
    streamRef.current = camera.value;
    setStream(camera.value);
    setOrientationEnabled(true);
    return true;
  }

  return { stream, orientationEnabled, start, stop };
}
