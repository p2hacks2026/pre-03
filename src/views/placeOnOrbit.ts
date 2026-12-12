import { bodySize } from '../config';
import { RADIUS_RANGE } from '../core/bodyEdits';
import { calcCircularSpeed } from '../physics/orbit';
import type { SimBody, Vec3 } from '../types';

// 手で置いた天体（つまんで動かす #43・両手で作る #67）を、その場所から円を描いて回らせるための計算。

/** 天体を置ける主星からの距離の範囲（衝突判定と同じ bodySize で最大半径同士でも重ならない距離） */
export const MIN_ORBIT_DISTANCE = bodySize(RADIUS_RANGE.max) * 2 + 0.05;
export const MAX_ORBIT_DISTANCE = 10;

export type OrbitPlacement = {
  /** 主星からの距離（範囲に収めたもの） */
  distance: number;
  /** 置く位置（y は主星と同じ高さ。惑星は水平な面を回る） */
  position: Vec3;
  /** その距離でちょうど円を描く速さ × speedRatio の速度（上から見て反時計回り） */
  velocity: Vec3;
};

/** 主星から見て (dx, dz) の向きに天体を置いたときの、位置と速度（合計質量と bodySize を反映） */
export function placeOnOrbit(
  primary: SimBody,
  primaryMass: number,
  dx: number,
  dz: number,
  speedRatio: number,
  bodyMass: number = 0,
  bodyRadius: number = 0
): OrbitPlacement {
  const r = Math.hypot(dx, dz);
  const safeMin = Math.max(MIN_ORBIT_DISTANCE, bodySize(primary.radius) + bodySize(bodyRadius) + 0.05);
  const distance = Math.min(MAX_ORBIT_DISTANCE, Math.max(safeMin, r));
  const ux = r > 0 ? dx / r : 1;
  const uz = r > 0 ? dz / r : 0;
  const speed = calcCircularSpeed(primaryMass + bodyMass, distance) * speedRatio;
  return {
    distance,
    position: [primary.position[0] + ux * distance, primary.position[1], primary.position[2] + uz * distance],
    velocity: [primary.velocity[0] + uz * speed, primary.velocity[1], primary.velocity[2] - ux * speed],
  };
}
