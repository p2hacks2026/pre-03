import { useFrame } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { type Camera, Euler, MathUtils, Quaternion, Vector3 } from 'three';
import { PLACE_STAR_AR_DISTANCE_METERS } from '../config';
import type { Vec3 } from '../types';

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
  const tracking = useRef({
    ready: false,
    target: new Quaternion(),
  });

  useEffect(() => {
    if (!enabled) return;

    const deviceAngles = new Euler();
    const screenRotation = new Quaternion();
    const devicePose = new Quaternion();
    const worldOffset = new Quaternion();
    let lastAngles: { alpha: number; beta: number; gamma: number } | undefined;
    const updateTarget = () => {
      if (!lastAngles) return;
      const { alpha, beta, gamma } = lastAngles;
      const screenAngle = window.screen.orientation?.angle ?? window.orientation ?? 0;
      deviceAngles.set(MathUtils.degToRad(beta), MathUtils.degToRad(alpha), MathUtils.degToRad(-gamma), 'YXZ');
      devicePose
        .setFromEuler(deviceAngles)
        .multiply(uprightCamera)
        .multiply(screenRotation.setFromAxisAngle(cameraAxis, MathUtils.degToRad(-screenAngle)));

      // 最初に届いた姿勢を基準にして、センサーの許可直後も配置済みの天体が跳ねないようにする。
      if (!tracking.current.ready) {
        worldOffset.copy(devicePose).invert().premultiply(camera.quaternion);
        tracking.current.ready = true;
      }
      tracking.current.target.copy(worldOffset).multiply(devicePose);
    };
    const readOrientation = ({ alpha, beta, gamma }: DeviceOrientationEvent) => {
      if (beta == null || gamma == null || !Number.isFinite(beta) || !Number.isFinite(gamma)) return;
      lastAngles = { alpha: alpha != null && Number.isFinite(alpha) ? alpha : lastAngles?.alpha ?? 0, beta, gamma };
      updateTarget();
    };

    window.addEventListener('deviceorientation', readOrientation);
    const screenOrientation = window.screen.orientation;
    screenOrientation?.addEventListener('change', updateTarget);
    window.addEventListener('orientationchange', updateTarget);
    return () => {
      tracking.current.ready = false;
      window.removeEventListener('deviceorientation', readOrientation);
      screenOrientation?.removeEventListener('change', updateTarget);
      window.removeEventListener('orientationchange', updateTarget);
    };
  }, [camera, enabled]);

  useFrame((_, delta) => {
    if (enabled && tracking.current.ready) {
      camera.quaternion.slerp(tracking.current.target, 1 - Math.exp(-delta / 0.045));
    }
  });
}
