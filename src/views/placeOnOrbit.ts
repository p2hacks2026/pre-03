import { bodySize } from '../config';
import { DISTANCE_RANGE } from '../core/bodyEdits';
import { calcCircularSpeed } from '../physics/orbit';
import type { SimBody, Vec3 } from '../types';

// 手で置いた天体（つまんで動かす #43・両手で作る #67）を、その場所から円を描いて回らせるための計算。

/** 天体を置ける主星からの距離の基本範囲（実際の衝突回避は主星・対象・他天体の bodySize で決める） */
export const MIN_ORBIT_DISTANCE = DISTANCE_RANGE.min;
export const MAX_ORBIT_DISTANCE = DISTANCE_RANGE.max;

export type OrbitObstacle = {
  distance: number;
  radius: number;
};

export type OrbitPlacement = {
  /** 主星からの距離（範囲に収め、他の天体とも重ならない距離） */
  distance: number;
  /** 置く位置（y は主星と同じ高さ。惑星は水平な面を回る） */
  position: Vec3;
  /** その距離でちょうど円を描く速さ × speedRatio の速度（上から見て反時計回り） */
  velocity: Vec3;
};

/** 他の天体と bodySize 基準で重ならない最も近い距離へ補正する */
function resolveNonOverlappingDistance(
  desired: number,
  safeMin: number,
  bodyRadius: number,
  obstacles: OrbitObstacle[]
): number {
  const clamped = Math.min(MAX_ORBIT_DISTANCE, Math.max(safeMin, desired));
  if (obstacles.length === 0) return clamped;

  const overlaps = (d: number) =>
    obstacles.some((o) => Math.abs(o.distance - d) < bodySize(o.radius) + bodySize(bodyRadius) + 0.05);

  if (!overlaps(clamped)) return clamped;

  // 希望距離に近い方から外側・内側へ探索して重ならない距離を選ぶ
  for (let step = 0.05; step <= MAX_ORBIT_DISTANCE; step += 0.05) {
    const outer = Number((clamped + step).toFixed(2));
    if (outer <= MAX_ORBIT_DISTANCE && !overlaps(outer)) return outer;
    const inner = Number((clamped - step).toFixed(2));
    if (inner >= safeMin && !overlaps(inner)) return inner;
  }
  return clamped;
}

/** 主星から見て (dx, dz) の向きに天体を置いたときの、位置と速度（合計質量と bodySize・他天体回避を反映） */
export function placeOnOrbit(
  primary: SimBody,
  primaryMass: number,
  dx: number,
  dz: number,
  speedRatio: number,
  bodyMass: number = 0,
  bodyRadius: number = 0,
  obstacles: OrbitObstacle[] = []
): OrbitPlacement {
  const r = Math.hypot(dx, dz);
  const safeMin = Math.max(MIN_ORBIT_DISTANCE, bodySize(primary.radius) + bodySize(bodyRadius) + 0.05);
  const distance = resolveNonOverlappingDistance(r, safeMin, bodyRadius, obstacles);
  const ux = r > 0 ? dx / r : 1;
  const uz = r > 0 ? dz / r : 0;
  const speed = calcCircularSpeed(primaryMass + bodyMass, distance) * speedRatio;
  return {
    distance,
    position: [primary.position[0] + ux * distance, primary.position[1], primary.position[2] + uz * distance],
    velocity: [primary.velocity[0] + uz * speed, primary.velocity[1], primary.velocity[2] - ux * speed],
  };
}
