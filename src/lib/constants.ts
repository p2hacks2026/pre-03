// 共通ルールの数字（README「共通ルール」）。仮の値はここにまとめ、試してから書き換える。

/** 太陽と同じ重さの恒星の周りを距離1で回ったときの1周の秒数 */
export const BASE_PERIOD_SEC = 30;

/** 重力の定数 × 太陽の重さ。これで距離1・重さ1のとき1周がちょうど BASE_PERIOD_SEC になる */
export const GM_SUN = (4 * Math.PI ** 2) / BASE_PERIOD_SEC ** 2;

/** 距離1（地球と太陽の距離）を部屋の中で何mにするか（要決定 ⑬） */
export const METERS_PER_DISTANCE = 0.5;

/** 天体は合計何個まで */
export const MAX_BODIES = 10;

/** 恒星は何個まで（動作確認ができたら増やす ⑫） */
export const MAX_STARS = 2;

/** 地球の重さ（太陽 = 1）。惑星は地球を基準に入力し、この値で変換する */
export const EARTH_MASS_IN_SUN = 3.003e-6;
