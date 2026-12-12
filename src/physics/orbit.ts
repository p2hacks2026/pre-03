import { CelestialBody, SimBody } from '../types';
import { GM_SUN } from '../config';

/**
 * No.18: 公転の自動計算（ちょうど円を描く速さを計算）
 * 公式: v = √(GM / r)
 * @param totalMass 中心となる天体（または連星ペアの合計）の質量（太陽 = 1）
 * @param distance 主星からの距離（地球 = 1）
 * @returns ちょうど円軌道を描く速さ（距離の単位 / 秒）
 */
export function calcCircularSpeed(totalMass: number, distance: number): number {
  if (totalMass <= 0 || distance <= 0) {
    return 0;
  }
  return Math.sqrt((GM_SUN * totalMass) / distance);
}

/**
 * No.16: 周期の表示（1周にかかる秒数を計算）
 * 公式: T = 2πr / v
 * @param totalMass 中心となる天体（または連星ペアの合計）の質量（太陽 = 1）
 * @param distance 主星からの距離（地球 = 1）
 * @param speedRatio 自動の速さの何倍か（デフォルトは 1 = 自動）
 * @returns 1周にかかる秒数（秒）
 */
export function calcOrbitalPeriod(
  totalMass: number,
  distance: number,
  speedRatio: number = 1
): number {
  const baseSpeed = calcCircularSpeed(totalMass, distance);
  const actualSpeed = baseSpeed * speedRatio;

  if (actualSpeed <= 0 || distance <= 0) {
    return 0;
  }
  return (2 * Math.PI * distance) / actualSpeed;
}

/**
 * No.21 (#24): 運動方向を保ったまま、SimBody の速度の大きさ（速さ）を変更する
 * @param body 対象のシミュレーション天体
 * @param speed 新しい速さ（距離の単位 / 秒）
 * @param primaryPos 主星の現在位置（速度がほぼ0のときの接線方向算出用）
 */
export function setSpeed(
  body: SimBody,
  speed: number,
  primaryPos: [number, number, number] = [0, 0, 0]
): void {
  const safeSpeed = Math.max(0, speed);
  const [vx, vy, vz] = body.velocity;
  const currentSpeed = Math.hypot(vx, vy, vz);

  if (currentSpeed > 1e-8) {
    const scale = safeSpeed / currentSpeed;
    body.velocity = [vx * scale, vy * scale, vz * scale];
    return;
  }

  // 静止状態から速さを与える場合は、XZ平面上の主星からの接線方向（反時計回り）へ動かす
  const dx = body.position[0] - primaryPos[0];
  const dz = body.position[2] - primaryPos[2];
  const r = Math.hypot(dx, dz);
  if (r > 1e-8) {
    body.velocity = [(dz / r) * safeSpeed, 0, (-dx / r) * safeSpeed];
  } else {
    body.velocity = [0, 0, -safeSpeed];
  }
}

/**
 * No.21 (#24): 再生中の天体に対し、指定した速度倍率（speedRatio）を現在の軌道上に即座に反映する
 * 主星に対する相対速度の向きを保ったまま倍率を適用し、最後に主星の速度を足す
 * @param simBodies シミュレーション中の全天体
 * @param bodyId 対象天体の ID
 * @param speedRatio 新しい速度倍率
 * @returns 反映できた場合 true
 */
export function applyBodySpeedRatio(
  simBodies: SimBody[],
  bodyId: string,
  speedRatio: number
): boolean {
  if (simBodies.length < 2) return false;
  const primary = simBodies[0];
  const targetIndex = simBodies.findIndex((b) => b.id === bodyId);
  // 主星（index 0）自体は公転速度を持たないため対象外
  if (targetIndex <= 0) return false;

  const target = simBodies[targetIndex];
  if (!target.alive) return false;

  const dx = target.position[0] - primary.position[0];
  const dy = target.position[1] - primary.position[1];
  const dz = target.position[2] - primary.position[2];
  const currentDistance = Math.hypot(dx, dy, dz);

  // 2つ目の恒星など質量が大きい天体でも安定した相対円軌道になるよう、主星＋対象天体の合計質量を使用
  const circularSpeed = calcCircularSpeed(primary.mass + target.mass, currentDistance);
  const safeSpeed = Math.max(0, circularSpeed * speedRatio);

  // 主星から見た相対速度ベクトルを計算
  const relVx = target.velocity[0] - primary.velocity[0];
  const relVy = target.velocity[1] - primary.velocity[1];
  const relVz = target.velocity[2] - primary.velocity[2];
  const currentRelSpeed = Math.hypot(relVx, relVy, relVz);

  if (currentRelSpeed > 1e-8) {
    const scale = safeSpeed / currentRelSpeed;
    target.velocity = [
      primary.velocity[0] + relVx * scale,
      primary.velocity[1] + relVy * scale,
      primary.velocity[2] + relVz * scale,
    ];
    return true;
  }

  // 相対速度がほぼ0の場合は、XZ平面上の主星からの接線方向（反時計回り）へ動かす
  const r = Math.hypot(dx, dz);
  if (r > 1e-8) {
    target.velocity = [
      primary.velocity[0] + (dz / r) * safeSpeed,
      primary.velocity[1],
      primary.velocity[2] + (-dx / r) * safeSpeed,
    ];
  } else {
    target.velocity = [primary.velocity[0], primary.velocity[1], primary.velocity[2] - safeSpeed];
  }
  return true;
}

/**
 * 編集画面で作った天体リスト（CelestialBody[]）を、
 * 再生開始時の計算用データ（SimBody[]）に変換する
 * - 共通ルール：先頭の恒星（index 0）を主星として原点 [0, 0, 0] に置く
 * - 2番目以降の天体は distance だけX軸に離し、Z軸方向に初速を与えて水平（XZ平面）に公転させる
 */
export function createInitialSimBodies(bodies: CelestialBody[]): SimBody[] {
  if (bodies.length === 0) {
    return [];
  }

  const primaryStar = bodies[0];

  return bodies.map((body, index) => {
    // 先頭の主星は中心 [0, 0, 0] に初速ゼロで配置
    if (index === 0) {
      return {
        id: body.id,
        position: [0, 0, 0],
        velocity: [0, 0, 0],
        mass: body.mass,
        radius: body.radius,
        alive: true,
      };
    }

    // 2番目以降の天体は、2体問題（主星＋対象天体の合計質量）の円軌道速度 × speedRatio を初速としてセット
    const circularSpeed = calcCircularSpeed(primaryStar.mass + body.mass, body.distance);
    const initialSpeed = circularSpeed * body.speedRatio;

    return {
      id: body.id,
      position: [body.distance, 0, 0],
      velocity: [0, 0, -initialSpeed],
      mass: body.mass,
      radius: body.radius,
      alive: true,
    };
  });
}
