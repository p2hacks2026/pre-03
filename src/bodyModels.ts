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
  // Aさん担当（#91）。本体が半径1で書き出してある
  sun: { name: '太陽', kind: 'star', sourceRadius: 1 },
  mercury: { name: '水星', kind: 'planet', sourceRadius: 1 },
  venus: { name: '金星', kind: 'planet', sourceRadius: 1 },
  // 地表が半径1（雲はその少し外側）で書き出してある
  earth: { name: '地球', kind: 'planet', sourceRadius: 1 },
  mars: { name: '火星', kind: 'planet', sourceRadius: 1 },
  jupiter: { name: '木星', kind: 'planet', sourceRadius: 1 },
  ceres: { name: 'ケレス', kind: 'planet', sourceRadius: 1 },
  sirius: { name: 'シリウス', kind: 'star', sourceRadius: 1 },
  betelgeuse: { name: 'ベテルギウス', kind: 'star', sourceRadius: 1 },
  vega: { name: 'ベガ', kind: 'star', sourceRadius: 1 },
} as const satisfies Record<string, { name: string; kind: BodyKind; sourceRadius: number }>;

export type BodyModelId = keyof typeof BODY_MODELS;

export function isBodyModelId(value: unknown): value is BodyModelId {
  return typeof value === 'string' && Object.hasOwn(BODY_MODELS, value);
}

/** 3Dモデルで見せる天体か。モデルは模様が描き込まれているので、柄（#14）は貼らない */
export function hasBodyModel(body: { model?: string }): boolean {
  return isBodyModelId(body.model);
}

/** 3Dモデルの天体で柄を選べないときに見せる理由 */
export const MODEL_PATTERN_NOTE = '3Dモデルの天体は柄を変えられません';
