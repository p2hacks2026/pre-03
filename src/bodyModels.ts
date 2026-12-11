export const BODY_MODELS = {
  saturn: { name: '土星', kind: 'planet' },
  neptune: { name: '海王星', kind: 'planet' },
  moon: { name: '月', kind: 'planet' },
  antares: { name: 'アンタレス', kind: 'star' },
  rigel: { name: 'リゲル', kind: 'star' },
  polaris: { name: '北極星', kind: 'star' },
  pluto: { name: '冥王星', kind: 'planet' },
  eris: { name: 'エリス', kind: 'planet' },
  haumea: { name: 'ハウメア', kind: 'planet' },
  makemake: { name: 'マケマケ', kind: 'planet' },
} as const;

export type BodyModelId = keyof typeof BODY_MODELS;

export function isBodyModelId(value: string): value is BodyModelId {
  return Object.hasOwn(BODY_MODELS, value);
}
