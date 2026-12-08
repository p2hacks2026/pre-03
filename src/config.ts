// 試しながら決める数字はここにまとめる。ほかのファイルに同じ数字を直接書かない。

/** 太陽と同じ重さの恒星の周りを距離1で回るときの、1周の秒数 */
export const ORBIT_SECONDS = 30;

/** 重力の定数 × 太陽の重さ。距離1・重さ1のとき1周がちょうど ORBIT_SECONDS 秒になる */
export const GM_SUN = (4 * Math.PI ** 2) / ORBIT_SECONDS ** 2;

/** 部屋の中での大きさ：距離1 が何メートルか（仮の値。⑬で調整） */
export const METERS_PER_DISTANCE = 0.5;

/** 疑似ARで画面中央の照準が示す主星の距離（メートル） */
export const PLACE_STAR_AR_DISTANCE_METERS = 2;

/** 天体の数の上限（恒星と惑星の合計） */
export const MAX_BODIES = 10;

/** 恒星の数の上限（仮の値。動作確認ができたら増やす。⑫） */
export const MAX_STARS = 2;

/** 主星からこの距離より遠く離れたら「飛び出し」とする */
export const ESCAPE_DISTANCE = 20;

/** 編集時の正の距離の暫定下限。衝突用に距離 0 も許可する。 */
export const MIN_POSITIVE_EDIT_DISTANCE = 0.01;

/** 地球の重さ（太陽 = 1）。惑星の重さを「地球の何倍か」から直すときに使う */
export const EARTH_MASS = 3.003e-6;

/** 早送りの倍率 */
export const TIME_SCALES = [1, 2, 5, 10] as const;

/** 距離の単位をメートルに直す。3D表示で描く直前の1か所だけで使う */
export function toMeters(distance: number): number {
  return distance * METERS_PER_DISTANCE;
}
