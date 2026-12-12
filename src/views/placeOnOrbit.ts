import { minDistanceFrom } from '../core/bodyEdits';
import { calcCircularSpeed } from '../physics/orbit';
import type { SimBody, Vec3 } from '../types';

// 手で置いた天体（つまんで動かす #43・両手で作る #67）を、その場所から円を描いて回らせるための計算。

/** 惑星を置ける主星からの一番遠い距離（距離の単位）。遠すぎると手が届かない。一番近い距離は主星の大きさで決まる（minDistanceFrom） */
export const MAX_ORBIT_DISTANCE = 10;

export type OrbitPlacement = {
  /** 主星からの距離（範囲に収めたもの） */
  distance: number;
  /** 置く位置（y は主星と同じ高さ。惑星は水平な面を回る） */
  position: Vec3;
  /** その距離でちょうど円を描く速さ × speedRatio の速度（上から見て反時計回り） */
  velocity: Vec3;
};

/** 主星から見て (dx, dz) の向きに惑星（半径 radius）を置いたときの、位置と速度。主星に飲み込まれない距離より外に置く */
export function placeOnOrbit(primary: SimBody, primaryMass: number, dx: number, dz: number, speedRatio: number, radius: number): OrbitPlacement {
  const r = Math.hypot(dx, dz);
  const distance = Math.min(MAX_ORBIT_DISTANCE, Math.max(minDistanceFrom(primary.radius, radius), r));
  const ux = r > 0 ? dx / r : 1;
  const uz = r > 0 ? dz / r : 0;
  const speed = calcCircularSpeed(primaryMass, distance) * speedRatio;
  return {
    distance,
    position: [primary.position[0] + ux * distance, primary.position[1], primary.position[2] + uz * distance],
    velocity: [primary.velocity[0] + uz * speed, primary.velocity[1], primary.velocity[2] - ux * speed],
  };
}
