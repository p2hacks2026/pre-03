import { CelestialBody, SimBody } from '../types';
import { GM_SUN } from '../config';

/**
 * No.18: 公転の自動計算（ちょうど円を描く速さを計算）
 * 公式: v = √(GM / r)
 * @param primaryMass 主星（中心の恒星）の質量（太陽 = 1）
 * @param distance 主星からの距離（地球 = 1）
 * @returns ちょうど円軌道を描く速さ（距離の単位 / 秒）
 */
export function calcCircularSpeed(primaryMass: number, distance: number): number {
  if (primaryMass <= 0 || distance <= 0) {
    return 0;
  }
  return Math.sqrt((GM_SUN * primaryMass) / distance);
}

/**
 * No.16: 周期の表示（1周にかかる秒数を計算）
 * 公式: T = 2πr / v
 * @param primaryMass 主星の質量（太陽 = 1）
 * @param distance 主星からの距離（地球 = 1）
 * @param speedRatio 自動の速さの何倍か（デフォルトは 1 = 自動）
 * @returns 1周にかかる秒数（秒）
 */
export function calcOrbitalPeriod(
  primaryMass: number,
  distance: number,
  speedRatio: number = 1
): number {
  const baseSpeed = calcCircularSpeed(primaryMass, distance);
  const actualSpeed = baseSpeed * speedRatio;

  if (actualSpeed <= 0 || distance <= 0) {
    return 0;
  }
  return (2 * Math.PI * distance) / actualSpeed;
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

    // 2番目以降の天体は、円軌道速度 × speedRatio を初速としてセット
    const circularSpeed = calcCircularSpeed(primaryStar.mass, body.distance);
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
