import type { BodyKind } from './types';

// 既存の書き出しは本体が直径1。半径1の素材を追加するときは sourceRadius: 1 を指定する。
export const BODY_MODELS = {
  saturn: { name: '土星', kind: 'planet', sourceRadius: 0.5 },
  neptune: { name: '海王星', kind: 'planet', sourceRadius: 0.5 },
  antares: { name: 'アンタレス', kind: 'star', sourceRadius: 0.5 },
  rigel: { name: 'リゲル', kind: 'star', sourceRadius: 0.5 },
  polaris: { name: '北極星', kind: 'star', sourceRadius: 0.5 },
  pluto: { name: '冥王星', kind: 'planet', sourceRadius: 0.5 },
  eris: { name: 'エリス', kind: 'planet', sourceRadius: 0.5 },
  haumea: { name: 'ハウメア', kind: 'planet', sourceRadius: 0.5 },
  makemake: { name: 'マケマケ', kind: 'planet', sourceRadius: 0.5 },
} as const satisfies Record<string, { name: string; kind: BodyKind; sourceRadius: number }>;

export type BodyModelId = keyof typeof BODY_MODELS;

export function isBodyModelId(value: unknown): value is BodyModelId {
  return typeof value === 'string' && Object.hasOwn(BODY_MODELS, value);
}
