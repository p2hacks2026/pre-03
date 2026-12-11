import { EARTH_MASS } from './config';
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

export const planetPresets: readonly BodyPreset[] = [
  { body: { ...earth, id: 'mercury', name: '水星', color: '#a29c91', radius: 0.024, mass: 0.1 * EARTH_MASS }, feature: '太陽に最も近い惑星です。' },
  { body: { ...earth, id: 'venus', name: '金星', color: '#e5bd77', radius: 0.047, mass: 0.815 * EARTH_MASS }, feature: '厚い雲に覆われています。' },
  ...bodyPresets.filter(({ body }) => body.kind === 'planet'),
  { body: { ...jupiter, id: 'saturn', name: '土星', color: '#eed39a', radius: 0.085, mass: 95.2 * EARTH_MASS }, feature: '大きな環を持つ惑星です。' },
  { body: { ...earth, id: 'uranus', name: '天王星', color: '#8ed5d9', radius: 0.07, mass: 14.5 * EARTH_MASS }, feature: '自転軸が大きく傾いています。' },
  { body: { ...earth, id: 'neptune', name: '海王星', color: '#5276ce', radius: 0.067, mass: 17.1 * EARTH_MASS }, feature: '太陽系の最も外側を回る惑星です。' },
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
