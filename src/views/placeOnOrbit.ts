import { bodySize } from '../config';
import { DISTANCE_RANGE } from '../core/bodyEdits';
import { calcCircularSpeed } from '../physics/orbit';
import type { SimBody, Vec3 } from '../types';

export const MIN_ORBIT_DISTANCE = DISTANCE_RANGE.min;
export const MAX_ORBIT_DISTANCE = DISTANCE_RANGE.max;

export type OrbitObstacle = {
  distance: number;
  radius: number;
};

export type OrbitPlacement = {
  distance: number;
  position: Vec3;
  velocity: Vec3;
};

/**
 * 各天体の「置けない距離の区間 [min, max]」を求め、desired に最も近い空き距離を厳密に返す。
 * 置ける場所が1つもない場合は null を返す。
 */
export function resolveNonOverlappingDistance(
  desired: number,
  safeMin: number,
  bodyRadius: number,
  obstacles: OrbitObstacle[]
): number | null {
  if (safeMin > MAX_ORBIT_DISTANCE) return null;
  const clamped = Math.min(MAX_ORBIT_DISTANCE, Math.max(safeMin, desired));

  const intervals = obstacles
    .map((o) => {
      const margin = bodySize(o.radius) + bodySize(bodyRadius) + 0.05;
      return { start: o.distance - margin, end: o.distance + margin };
    })
    .filter((iv) => iv.end > safeMin && iv.start < MAX_ORBIT_DISTANCE)
    .sort((a, b) => a.start - b.start);

  const isFree = (d: number) => {
    if (d < safeMin - 1e-9 || d > MAX_ORBIT_DISTANCE + 1e-9) return false;
    return !intervals.some((iv) => d > iv.start + 1e-6 && d < iv.end - 1e-6);
  };

  // そのまま置ける場合は2桁丸めが安全なら丸め、ダメなら正確な値を使う
  if (isFree(clamped)) {
    const rounded = Number(clamped.toFixed(2));
    return isFree(rounded) ? rounded : Number(clamped.toFixed(4));
  }

  // 候補点：安全下限・上限と、各禁止区間の境界（ちょうど margin 分離れた位置）およびわずかに外側の点
  const candidates: number[] = [safeMin, MAX_ORBIT_DISTANCE];
  for (const iv of intervals) {
    candidates.push(iv.start, iv.end, iv.start - 1e-3, iv.end + 1e-3);
  }

  let best: number | null = null;
  let bestDiff = Infinity;

  for (const raw of candidates) {
    const c = Math.min(MAX_ORBIT_DISTANCE, Math.max(safeMin, raw));
    if (isFree(c)) {
      const diff = Math.abs(c - clamped);
      if (diff < bestDiff) {
        bestDiff = diff;
        const rounded = Number(c.toFixed(2));
        best = isFree(rounded) ? rounded : Number(c.toFixed(4));
      }
    }
  }

  return best;
}

/** 主星から見て (dx, dz) の向きに天体を置いたときの位置と速度。空き位置がなければ null を返す */
export function placeOnOrbit(
  primary: SimBody,
  primaryMass: number,
  dx: number,
  dz: number,
  speedRatio: number,
  bodyMass: number = 0,
  bodyRadius: number = 0,
  obstacles: OrbitObstacle[] = []
): OrbitPlacement | null {
  const r = Math.hypot(dx, dz);
  const safeMin = Math.max(MIN_ORBIT_DISTANCE, bodySize(primary.radius) + bodySize(bodyRadius) + 0.05);
  const distance = resolveNonOverlappingDistance(r, safeMin, bodyRadius, obstacles);
  if (distance === null) return null;

  const ux = r > 0 ? dx / r : 1;
  const uz = r > 0 ? dz / r : 0;
  const speed = calcCircularSpeed(primaryMass + bodyMass, distance) * speedRatio;
  return {
    distance,
    position: [primary.position[0] + ux * distance, primary.position[1], primary.position[2] + uz * distance],
    velocity: [primary.velocity[0] + uz * speed, primary.velocity[1], primary.velocity[2] - ux * speed],
  };
}
