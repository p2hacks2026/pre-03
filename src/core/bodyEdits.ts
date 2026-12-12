import { bodySize, EARTH_MASS, MAX_PLANETS, MAX_STARS } from '../config';
import { sampleUniverse } from '../sample';
import type { BodyKind, BodyPattern, CelestialBody } from '../types';

// 天体を足す・消す・変える処理。PC・スマホの編集パネル（#13〜#18）と Quest の3Dパネル（#56）で同じものを使い、
// どこで編集しても同じ結果になるようにする。どれも元の配列は変えずに、新しい配列を返す。

/** 編集で選べる色 */
export const BODY_COLORS = ['#ffffff', '#ff6b6b', '#ffcc33', '#5ad17a', '#4f8cff', '#b36bff'] as const;

/** 柄の名前 */
export const PATTERN_LABEL: Record<BodyPattern, string> = { none: 'なし', stripe: 'しま', spot: 'まだら' };

/** 大きさ（半径・距離の単位）の範囲 */
export const RADIUS_RANGE = { min: 0.02, max: 0.3 } as const;

/** 重さの範囲（太陽 = 1）。惑星は地球の 0.1〜1000 倍、恒星は太陽の 0.1〜10 倍 */
export const MASS_RANGE: Record<BodyKind, { min: number; max: number }> = {
  planet: { min: 0.1 * EARTH_MASS, max: 1000 * EARTH_MASS },
  star: { min: 0.1, max: 10 },
};

/** 主星からの距離の範囲（0.3〜10） */
export const DISTANCE_RANGE = { min: 0.3, max: 10 } as const;

/** 個別天体の速度倍率（speedRatio）の範囲（No.21 / #24） */
export const SPEED_RATIO_RANGE = { min: 0.1, max: 3.0 } as const;

/** 種類ごとの上限（惑星 MAX_PLANETS 個・恒星 MAX_STARS 個。合計では数えない） */
export const BODY_LIMIT: Record<BodyKind, number> = { planet: MAX_PLANETS, star: MAX_STARS };

/** この種類の天体を、まだ足せるか */
export function canAddBody(bodies: CelestialBody[], kind: BodyKind): boolean {
  return bodies.filter((b) => b.kind === kind).length < BODY_LIMIT[kind];
}

/** 既存天体と bodySize 基準で重ならない空き距離を厳密に探す。見つからなければ null */
export function findSafeDistance(bodies: CelestialBody[], newRadius: number): number | null {
  if (bodies.length === 0) return 0;

  const intervals = bodies.map((b) => {
    const margin = bodySize(b.radius) + bodySize(newRadius) + 0.05;
    return { start: b.distance - margin, end: b.distance + margin };
  });

  const isFree = (d: number) => {
    if (d < DISTANCE_RANGE.min - 1e-9 || d > DISTANCE_RANGE.max + 1e-9) return false;
    return !intervals.some((iv) => d > iv.start + 1e-6 && d < iv.end - 1e-6);
  };

  // まず最外周の外側（farthest + 地球距離）が空いていれば優先する
  const farthest = Math.max(0, ...bodies.map((b) => b.distance));
  const candidateOuter = Number((farthest + sampleUniverse.bodies[1].distance).toFixed(2));
  if (isFree(candidateOuter)) {
    return candidateOuter;
  }

  // 内側から順に、各禁止区間の境界（ちょうど安全な距離）を候補にして最小の空き距離を返す
  const candidates: number[] = [DISTANCE_RANGE.min, DISTANCE_RANGE.max];
  for (const iv of intervals) {
    candidates.push(iv.start, iv.end, iv.start - 1e-3, iv.end + 1e-3);
  }
  candidates.sort((a, b) => a - b);

  for (const raw of candidates) {
    const c = clamp(raw, DISTANCE_RANGE.min, DISTANCE_RANGE.max);
    if (isFree(c)) {
      const rounded = Number(c.toFixed(2));
      return isFree(rounded) ? rounded : Number(c.toFixed(4));
    }
  }
  return null;
}

/** 天体を1つ足す（プリセット等のテンプレートを指定した場合はその半径・パラメータで空き位置を探す） */
export function addBody(
  bodies: CelestialBody[],
  kind: BodyKind,
  id: string,
  override?: Partial<Omit<CelestialBody, 'id' | 'kind'>>
): CelestialBody[] {
  if (!canAddBody(bodies, kind)) return bodies;
  const template = kind === 'star' ? sampleUniverse.bodies[0] : sampleUniverse.bodies[1];
  const merged = { ...template, ...override };
  const distance = override?.distance ?? findSafeDistance(bodies, merged.radius);
  if (distance === null) return bodies;

  const count = bodies.filter((b) => b.kind === kind).length + 1;
  const body: CelestialBody = {
    ...merged,
    id,
    name: override?.name ?? `${kind === 'star' ? '恒星' : '惑星'}${count}`,
    distance,
  };
  return updateBody([...bodies, body], id, body);
}

/** 天体を消す。主星（先頭）は消せない */
export function removeBody(bodies: CelestialBody[], id: string): CelestialBody[] {
  if (bodies[0]?.id === id) return bodies;
  return bodies.filter((b) => b.id !== id);
}

/**
 * 天体の一部を変える。範囲の外の値は、範囲の中に収める。主星の距離は 0 のまま。
 * 色・柄・名前・速度倍率などの編集では距離を保持し、距離や半径を変更したときにだけ主星との最小安全距離を適用する。
 */
export function updateBody(bodies: CelestialBody[], id: string, patch: Partial<Omit<CelestialBody, 'id' | 'kind'>>): CelestialBody[] {
  const primaryRadius = bodies[0]?.radius ?? 0;
  return bodies.map((body, index) => {
    if (body.id !== id) return body;
    const next = { ...body, ...patch };
    next.radius = clamp(next.radius, RADIUS_RANGE.min, RADIUS_RANGE.max);
    next.mass = clamp(next.mass, MASS_RANGE[body.kind].min, MASS_RANGE[body.kind].max);

    if (index === 0) {
      next.distance = 0;
    } else if (patch.distance !== undefined || patch.radius !== undefined) {
      const safeMin = Math.max(DISTANCE_RANGE.min, bodySize(primaryRadius) + bodySize(next.radius) + 0.05);
      next.distance = clamp(next.distance, safeMin, DISTANCE_RANGE.max);
    }

    next.speedRatio = index === 0 ? 1 : Math.round(clamp(next.speedRatio, SPEED_RATIO_RANGE.min, SPEED_RATIO_RANGE.max) * 100) / 100;
    return next;
  });
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
