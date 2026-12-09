import { addBody } from './core/bodyEdits';
import { sampleUniverse } from './sample';
import type { CelestialBody } from './types';

export type BodyPreset = {
  body: CelestialBody;
  feature: string;
};

const [sun, earth, mars, jupiter] = sampleUniverse.bodies;

export const bodyPresets: readonly BodyPreset[] = [
  { body: sun, feature: '太陽系の中心にある恒星。自ら光を放ちます。' },
  { body: earth, feature: '表面の多くが海に覆われた青い岩石惑星です。' },
  { body: mars, feature: '表面の酸化鉄で赤く見える岩石惑星です。' },
  { body: jupiter, feature: '太陽系で最も大きな惑星。雲の縞模様が特徴です。' },
];

export function createPresetBody(preset: BodyPreset): CelestialBody {
  // 安全な接続でない検証環境でも、同じ候補を別の天体として追加できる。
  const id = crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(16)),
    (byte) => byte.toString(16).padStart(2, '0')).join('');
  return { ...preset.body, id };
}

export function appendPresetBody(bodies: CelestialBody[], presetBody: CelestialBody): CelestialBody[] {
  const updated = addBody(bodies, presetBody.kind, presetBody.id);
  const slot = updated[bodies.length];
  return slot ? [...bodies, { ...presetBody, distance: slot.distance }] : bodies;
}
