import { useEffect } from 'react';
import { type Camera, Euler, MathUtils, Quaternion, Vector3 } from 'three';
import { PLACE_STAR_AR_DISTANCE_METERS } from '../config';
import type { Vec3 } from '../types';

// スマホ（疑似AR）の部品。こうすけの #63（恒星の配置）の main.tsx から、モードの切り替え（#6）に合わせて移した。
// 中身は変えていない。

type OrientationEventWithPermission = typeof DeviceOrientationEvent & {
  requestPermission?: () => Promise<'granted' | 'denied'>;
};

const uprightCamera = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2);
const cameraAxis = new Vector3(0, 0, 1);

/** 画面中央の照準が示す場所（カメラの正面 PLACE_STAR_AR_DISTANCE_METERS 先、m） */
export function getArStarPosition(camera: Camera): Vec3 {
  const direction = camera.getWorldDirection(new Vector3());
  return camera.getWorldPosition(new Vector3()).addScaledVector(direction, PLACE_STAR_AR_DISTANCE_METERS).toArray();
}

/** 向きセンサーを使う前に、ブラウザに許可を求める必要があるか（iPhone の Safari） */
export function needsOrientationPermission(): boolean {
  const orientation = window.DeviceOrientationEvent as OrientationEventWithPermission | undefined;
  return typeof orientation?.requestPermission === 'function';
}

/**
 * 向きセンサーを使えるようにする。iPhone ではボタンを押したとき（ユーザーの操作の中）に呼ぶ必要がある。
 * 使えるようになったら true、だめなら false を返す
 */
export async function requestOrientation(): Promise<boolean> {
  const orientation = window.DeviceOrientationEvent as OrientationEventWithPermission | undefined;
  if (!orientation) return false;
  if (!orientation.requestPermission) return true;
  try {
    return (await orientation.requestPermission()) === 'granted';
  } catch {
    return false;
  }
}

/** 端末の向きに合わせて、カメラを回す（enabled の間だけ） */
export function useDeviceOrientationCamera(camera: Camera, enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;

    const deviceAngles = new Euler();
    const screenRotation = new Quaternion();
    const updateCamera = ({ alpha, beta, gamma }: DeviceOrientationEvent) => {
      if (alpha == null || beta == null || gamma == null) return;

      const screenAngle = window.screen.orientation?.angle ?? window.orientation ?? 0;
      deviceAngles.set(MathUtils.degToRad(beta), MathUtils.degToRad(alpha), MathUtils.degToRad(-gamma), 'YXZ');
      // 端末の座標から背面カメラの向きに変換し、画面の回転も補正する。
      camera.quaternion
        .setFromEuler(deviceAngles)
        .multiply(uprightCamera)
        .multiply(screenRotation.setFromAxisAngle(cameraAxis, MathUtils.degToRad(-screenAngle)));
    };

    window.addEventListener('deviceorientation', updateCamera);
    return () => window.removeEventListener('deviceorientation', updateCamera);
  }, [camera, enabled]);
}

/** 背面カメラの映像を video に流す（enabled の間だけ）。失敗したら onError に理由を渡す */
export function useCameraFeed(video: React.RefObject<HTMLVideoElement | null>, enabled: boolean, onError: (message: string) => void) {
  useEffect(() => {
    if (!enabled) {
      onError('');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      onError('このブラウザではカメラを利用できません。');
      return;
    }

    let cancelled = false;
    let stream: MediaStream | null = null;
    onError('');
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
      .then((s) => {
        if (cancelled) {
          s.getTracks().forEach((track) => track.stop());
          return;
        }
        stream = s;
        if (video.current) video.current.srcObject = s;
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        console.error('カメラを起動できませんでした。', error);
        onError('カメラを起動できませんでした。カメラの許可とHTTPS接続を確認してください。');
      });

    return () => {
      cancelled = true;
      stream?.getTracks().forEach((track) => track.stop());
      if (video.current) video.current.srcObject = null;
    };
    // onError は毎回作り直されても、カメラを付け直さない
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, video]);
}
