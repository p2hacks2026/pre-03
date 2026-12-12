import { useFrame } from '@react-three/fiber';
import { useCallback, useEffect, useRef, useState } from 'react';
import { type Camera, Euler, MathUtils, Quaternion, Vector3 } from 'three';
import { PLACE_STAR_AR_DISTANCE_METERS } from '../config';
import type { Vec3 } from '../types';

type OrientationEventWithPermission = typeof DeviceOrientationEvent & {
  requestPermission?: () => Promise<'granted' | 'denied'>;
};

const uprightCamera = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2);
const cameraAxis = new Vector3(0, 0, 1);
const screenAngle = () => window.screen.orientation?.angle ?? window.orientation ?? 0;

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
  const [hasPose, setHasPose] = useState(false);
  const tracking = useRef({
    ready: false,
    devicePose: new Quaternion(),
    worldOffset: new Quaternion(),
    screenRotation: new Quaternion(),
    target: new Quaternion(),
  });
  const recenter = useCallback(() => {
    const pose = tracking.current;
    if (!pose.ready) return;
    pose.screenRotation.setFromAxisAngle(cameraAxis, MathUtils.degToRad(-screenAngle()));
    pose.worldOffset.copy(pose.devicePose).multiply(pose.screenRotation).invert().premultiply(camera.quaternion);
  }, [camera]);

  useEffect(() => {
    setHasPose(false);
    if (!enabled) return;

    const deviceAngles = new Euler();
    const pose = tracking.current;
    let heading = 0;
    const readOrientation = ({ alpha, beta, gamma }: DeviceOrientationEvent) => {
      if (beta == null || gamma == null || !Number.isFinite(beta) || !Number.isFinite(gamma)) return;
      if (alpha != null && Number.isFinite(alpha)) heading = alpha;
      deviceAngles.set(MathUtils.degToRad(beta), MathUtils.degToRad(heading), MathUtils.degToRad(-gamma), 'YXZ');
      pose.devicePose.setFromEuler(deviceAngles).multiply(uprightCamera);

      // 最初に届いた姿勢を基準にして、センサーの許可直後も配置済みの天体が跳ねないようにする。
      if (!pose.ready) {
        pose.ready = true;
        recenter();
        setHasPose(true);
      }
    };

    window.addEventListener('deviceorientation', readOrientation);
    return () => {
      pose.ready = false;
      window.removeEventListener('deviceorientation', readOrientation);
    };
  }, [enabled, recenter]);

  useFrame((_, delta) => {
    const pose = tracking.current;
    if (!enabled || !pose.ready) return;
    // センサーと画面回転のイベント順に依存せず、描画時の画面の向きで補正する。
    pose.screenRotation.setFromAxisAngle(cameraAxis, MathUtils.degToRad(-screenAngle()));
    pose.target.copy(pose.worldOffset).multiply(pose.devicePose).multiply(pose.screenRotation);
    camera.quaternion.slerp(pose.target, 1 - Math.exp(-delta / 0.045));
  });

  return { tracking: enabled && hasPose, recenter };
}
