import { SimBody, Vec3 } from '../types';
import { BLACK_HOLE_SUCTION_DRAG, BLACK_HOLE_SUCTION_PULL, GM_SUN } from '../config';

// 天体同士が近づきすぎたときに計算が無限大に発散するのを防ぐ値
const SOFTENING = 0.001;

/**
 * No.17: 重力の計算
 * 万有引力の法則により、経過時間 dt（秒）後の全天体の速度と位置を計算して返す
 * @param bodies 現在の天体配列（SimBody[]）
 * @param dt 経過時間（秒）
 */
export function stepGravity(bodies: SimBody[], dt: number): SimBody[] {
  // 1フレームを細かく分割して計算する（早送りしても軌道が狂わないための対策）
  const SUB_STEPS = 8;
  const subDt = dt / SUB_STEPS;

  // 元の配列を直接書き換えないようにコピーを作成
  const current: SimBody[] = bodies.map((body) => ({
    ...body,
    position: [...body.position] as Vec3,
    velocity: [...body.velocity] as Vec3,
  }));

  for (let step = 0; step < SUB_STEPS; step++) {
    const count = current.length;
    // 各天体にかかる加速度 [ax, ay, az] を 0 で初期化
    const accelerations: Vec3[] = Array.from({ length: count }, () => [0, 0, 0]);

    // すべての天体ペア（i と j）の間で引き合う力を計算
    for (let i = 0; i < count; i++) {
      if (!current[i].alive) continue;

      for (let j = i + 1; j < count; j++) {
        if (!current[j].alive) continue;

        const dx = current[j].position[0] - current[i].position[0];
        const dy = current[j].position[1] - current[i].position[1];
        const dz = current[j].position[2] - current[i].position[2];

        const distSq = dx * dx + dy * dy + dz * dz + SOFTENING;
        const dist = Math.sqrt(distSq);

        // 加速度 a = GM_SUN * mass / r^2 に方向ベクトル (dx/dist) を掛けるため r^3 で割る
        const invDist3 = 1 / (distSq * dist);

        // ブラックホールはその場に固定し、他天体からの重力で動かないようにする
        const isBlackHoleI = current[i].transformation === 'blackhole';
        const isBlackHoleJ = current[j].transformation === 'blackhole';

        // config.ts の GM_SUN を使用（太陽質量=1 のためそのまま掛けられる）
        if (!isBlackHoleI) {
          const accelI = GM_SUN * current[j].mass * invDist3;
          // 天体 i は j の方向へ引っ張られる
          accelerations[i][0] += dx * accelI;
          accelerations[i][1] += dy * accelI;
          accelerations[i][2] += dz * accelI;
        }

        if (!isBlackHoleJ) {
          const accelJ = GM_SUN * current[i].mass * invDist3;
          // 天体 j は i の方向へ引っ張られる（作用・反作用）
          accelerations[j][0] -= dx * accelJ;
          accelerations[j][1] -= dy * accelJ;
          accelerations[j][2] -= dz * accelJ;
        }

        // ブラックホールは周囲の天体（非ブラックホール）を渦巻き状に引き寄せる
        if (isBlackHoleI !== isBlackHoleJ) {
          const bhIndex = isBlackHoleI ? i : j;
          const targetIndex = isBlackHoleI ? j : i;
          const toBhX = (current[bhIndex].position[0] - current[targetIndex].position[0]) / dist;
          const toBhY = (current[bhIndex].position[1] - current[targetIndex].position[1]) / dist;
          const toBhZ = (current[bhIndex].position[2] - current[targetIndex].position[2]) / dist;

          const relVx = current[targetIndex].velocity[0] - current[bhIndex].velocity[0];
          const relVy = current[targetIndex].velocity[1] - current[bhIndex].velocity[1];
          const relVz = current[targetIndex].velocity[2] - current[bhIndex].velocity[2];
          const radialSpeed = relVx * toBhX + relVy * toBhY + relVz * toBhZ;
          const tanVx = relVx - radialSpeed * toBhX;
          const tanVy = relVy - radialSpeed * toBhY;
          const tanVz = relVz - radialSpeed * toBhZ;

          const inwardAccel = BLACK_HOLE_SUCTION_PULL * (1 + 1 / (dist + 0.5))
            + (radialSpeed < 0 ? -radialSpeed * BLACK_HOLE_SUCTION_DRAG : 0);
          accelerations[targetIndex][0] += -tanVx * BLACK_HOLE_SUCTION_DRAG + toBhX * inwardAccel;
          accelerations[targetIndex][1] += -tanVy * BLACK_HOLE_SUCTION_DRAG + toBhY * inwardAccel;
          accelerations[targetIndex][2] += -tanVz * BLACK_HOLE_SUCTION_DRAG + toBhZ * inwardAccel;
        }
      }
    }

    // 計算した加速度で「速度」を更新し、新しい速度で「位置」を更新する
    for (let i = 0; i < count; i++) {
      if (!current[i].alive) continue;

      current[i].velocity[0] += accelerations[i][0] * subDt;
      current[i].velocity[1] += accelerations[i][1] * subDt;
      current[i].velocity[2] += accelerations[i][2] * subDt;

      current[i].position[0] += current[i].velocity[0] * subDt;
      current[i].position[1] += current[i].velocity[1] * subDt;
      current[i].position[2] += current[i].velocity[2] * subDt;
    }
  }

  return current;
}
