// 試しながら決める数字はここにまとめる。ほかのファイルに同じ数字を直接書かない。

/** 太陽と同じ重さの恒星の周りを距離1で回るときの、1周の秒数 */
export const ORBIT_SECONDS = 30;

/** 重力の定数 × 太陽の重さ。距離1・重さ1のとき1周がちょうど ORBIT_SECONDS 秒になる */
export const GM_SUN = (4 * Math.PI ** 2) / ORBIT_SECONDS ** 2;

/** 部屋の中での大きさ：距離1 が何メートルか（仮の値。⑬で調整） */
export const METERS_PER_DISTANCE = 0.5;

/** 疑似ARで画面中央の照準が示す主星の距離（メートル） */
export const PLACE_STAR_AR_DISTANCE_METERS = 2;

/** 操作検証プロトタイプの天体数の上限 */
export const MAX_PLANETS = 10;
export const MAX_STARS = 2;
export const MAX_BODIES = MAX_PLANETS + MAX_STARS;

/** 操作検証用の入力範囲。質量は恒星が太陽、惑星が地球を基準にする。 */
export const BODY_LIMITS = {
  radius: { min: 0.01, max: 1, step: 0.01 },
  starMass: { min: 0.1, max: 10, step: 0.1 },
  planetMass: { min: 0.01, max: 500, step: 0.01 },
  distance: { min: 0.1, max: 10, step: 0.01 },
  speed: { min: 0, max: 3, step: 0.05 },
} as const;

/** 主星からこの距離より遠く離れたら「飛び出し」とする */
export const ESCAPE_DISTANCE = 20;

/** 地球の重さ（太陽 = 1）。惑星の重さを「地球の何倍か」から直すときに使う */
export const EARTH_MASS = 3.003e-6;

/** 早送りの倍率 */
export const TIME_SCALES = [1, 2, 5, 10] as const;

/** 距離の単位をメートルに直す。3D表示で描く直前の1か所だけで使う */
export function toMeters(distance: number): number {
  return distance * METERS_PER_DISTANCE;
}
