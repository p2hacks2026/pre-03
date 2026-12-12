import { EARTH_MASS, MAX_PLANETS, MAX_STARS } from '../config';
import { sampleUniverse } from '../sample';
import type { BodyKind, BodyPattern, CelestialBody } from '../types';

// 天体を足す・消す・変える処理。PC・スマホの編集パネル（#13〜#18）と Quest の3Dパネル（#56）で同じものを使い、
// どこで編集しても同じ結果になるようにする。どれも元の配列は変えずに、新しい配列を返す。
// 足し方（見本の天体を元にして、一番遠い天体の外側に置く）は、こうすけの BodyEditor（#64）と同じ決め方にした。

/** 編集で選べる色 */
export const BODY_COLORS = ['#ffffff', '#ff6b6b', '#ffcc33', '#5ad17a', '#4f8cff', '#b36bff'] as const;

/** 柄の名前（並べる順も、この順） */
export const PATTERN_LABEL: Record<BodyPattern, string> = {
  none: 'なし', stripe: 'しま', spot: 'まだら', cloud: 'くも', swirl: 'うず', land: '大陸',
  crater: 'クレーター', crack: 'ひび', groove: 'すじ', volcano: '火山',
};

/** 選べる柄。編集パネルの並びと、保存データの確かめに使う */
export const BODY_PATTERNS = Object.keys(PATTERN_LABEL) as BodyPattern[];

/** 大きさ（半径・距離の単位）の範囲 */
export const RADIUS_RANGE = { min: 0.02, max: 0.3 } as const;

/** 重さの範囲（太陽 = 1）。惑星は地球の 0.1〜1000 倍、恒星は太陽の 0.1〜10 倍 */
export const MASS_RANGE: Record<BodyKind, { min: number; max: number }> = {
  planet: { min: 0.1 * EARTH_MASS, max: 1000 * EARTH_MASS },
  star: { min: 0.1, max: 10 },
};

/** 主星からの距離の範囲 */
/** 主星からの距離の範囲。最小は、天体を大きく見せる倍率（BODY_SIZE_SCALE）で主星に飲み込まれない距離 */
export const DISTANCE_RANGE = { min: 0.6, max: 10 } as const;

/** 個別天体の速度倍率（speedRatio）の範囲（No.21 / #24） */
export const SPEED_RATIO_RANGE = { min: 0.1, max: 3.0 } as const;

/** 種類ごとの上限（惑星 MAX_PLANETS 個・恒星 MAX_STARS 個。合計では数えない） */
export const BODY_LIMIT: Record<BodyKind, number> = { planet: MAX_PLANETS, star: MAX_STARS };

/** この種類の天体を、まだ足せるか */
export function canAddBody(bodies: CelestialBody[], kind: BodyKind): boolean {
  return bodies.filter((b) => b.kind === kind).length < BODY_LIMIT[kind];
}

/** 天体を1つ足す。上限に達していたら、そのまま返す */
export function addBody(bodies: CelestialBody[], kind: BodyKind, id: string): CelestialBody[] {
  if (!canAddBody(bodies, kind)) return bodies;
  const template = kind === 'star' ? sampleUniverse.bodies[0] : sampleUniverse.bodies[1];
  const count = bodies.filter((b) => b.kind === kind).length + 1;
  const farthest = Math.max(0, ...bodies.map((b) => b.distance));
  const body: CelestialBody = {
    ...template,
    id,
    name: `${kind === 'star' ? '恒星' : '惑星'}${count}`,
    distance: Math.min(DISTANCE_RANGE.max, farthest + sampleUniverse.bodies[1].distance),
  };
  return [...bodies, body];
}

/** 天体を消す。主星（先頭）は消せない */
export function removeBody(bodies: CelestialBody[], id: string): CelestialBody[] {
  if (bodies[0]?.id === id) return bodies;
  return bodies.filter((b) => b.id !== id);
}

/** 天体の一部を変える。範囲の外の値は、範囲の中に収める。主星の距離は 0 のまま */
export function updateBody(bodies: CelestialBody[], id: string, patch: Partial<Omit<CelestialBody, 'id' | 'kind'>>): CelestialBody[] {
  return bodies.map((body, index) => {
    if (body.id !== id) return body;
    const next = { ...body, ...patch };
    next.radius = clamp(next.radius, RADIUS_RANGE.min, RADIUS_RANGE.max);
    next.mass = clamp(next.mass, MASS_RANGE[body.kind].min, MASS_RANGE[body.kind].max);
    next.distance = index === 0 ? 0 : clamp(next.distance, DISTANCE_RANGE.min, DISTANCE_RANGE.max);
    next.speedRatio = index === 0 ? 1 : Math.round(clamp(next.speedRatio, SPEED_RATIO_RANGE.min, SPEED_RATIO_RANGE.max) * 100) / 100;
    return next;
  });
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
