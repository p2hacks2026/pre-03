import { BODY_MODELS, type BodyModelId } from './bodyModels';
import { EARTH_MASS } from './config';
import { canAddBody, findSafeDistance, updateBody } from './core/bodyEdits';
import { sampleUniverse } from './sample';
import type { CelestialBody } from './types';

export type BodyPreset = {
  body: CelestialBody;
  feature: string;
};

const [sun, earth, mars, jupiter] = sampleUniverse.bodies;

function modelPreset(
  model: BodyModelId,
  settings: Pick<CelestialBody, 'color' | 'radius' | 'mass' | 'pattern'>,
  feature: string,
): BodyPreset {
  const { name, kind } = BODY_MODELS[model];
  return { body: { ...settings, id: model, model, name, kind, distance: 1, speedRatio: 1 }, feature };
}

// 水星・金星・地球〜木星・土星・海王星は、PC と Quest の両方の候補（bodyPresets・planetPresets）で同じものを使う。
// 水星の本当の質量は地球の0.055倍だが、惑星の質量の下限（MASS_RANGE）に合わせる（PC で追加したときと同じ値にする）
const mercury = modelPreset('mercury', { color: '#a29c91', radius: 0.024, mass: 0.1 * EARTH_MASS, pattern: 'none' }, '太陽にいちばん近い、\nクレーターだらけの\n小さな惑星です。');
const venus = modelPreset('venus', { color: '#e5bd77', radius: 0.047, mass: 0.815 * EARTH_MASS, pattern: 'none' }, '厚い雲に覆われた、\n地球とほぼ同じ\n大きさの惑星です。');
const earthToJupiter = [
  modelPreset('earth', earth, '表面の多くが海に覆われた\n青い岩石惑星です。'),
  modelPreset('mars', mars, '表面の酸化鉄で赤く\n見える岩石惑星です。'),
  modelPreset('jupiter', jupiter, '太陽系で最も大きな惑星。\n雲の縞模様が特徴です。'),
];
const saturn = modelPreset('saturn', { color: '#e6c88a', radius: 0.09, mass: 95.2 * EARTH_MASS, pattern: 'stripe' }, '氷や岩の粒からなる\n大きな環を持つ\nガス惑星です。');
const neptune = modelPreset('neptune', { color: '#3b66e2', radius: 0.06, mass: 17.1 * EARTH_MASS, pattern: 'spot' }, '太陽系のいちばん外側を\n回る氷惑星です。');

export const bodyPresets: readonly BodyPreset[] = [
  modelPreset('sun', sun, '太陽系の中心にある恒星。\n自ら光を放ちます。'),
  mercury,
  venus,
  ...earthToJupiter,
  saturn,
  neptune,
  modelPreset('antares', { color: '#ff6b6b', radius: 0.22, mass: 10, pattern: 'none' }, 'さそり座で赤く輝く\n赤色超巨星です。'),
  modelPreset('rigel', { color: '#a8c9ff', radius: 0.2, mass: 10, pattern: 'none' }, 'オリオン座で青白く輝く\n超巨星です。'),
  modelPreset('polaris', { color: '#fff2cf', radius: 0.17, mass: 5, pattern: 'none' }, '北の空の目印になる\n恒星です。'),
  modelPreset('sirius', { color: '#cfe0ff', radius: 0.17, mass: 2, pattern: 'none' }, '夜空でいちばん明るく見える\n青白い恒星です。'),
  modelPreset('betelgeuse', { color: '#ff8a4c', radius: 0.24, mass: 10, pattern: 'none' }, 'オリオン座の肩で\n赤く輝く\n赤色超巨星です。'),
  modelPreset('vega', { color: '#e3ecff', radius: 0.17, mass: 2, pattern: 'none' }, 'こと座の白い一等星。\n織姫星とも呼ばれます。'),
  // 準惑星の質量は編集範囲の下限に合わせる。
  modelPreset('ceres', { color: '#a7a29a', radius: 0.03, mass: 0.1 * EARTH_MASS, pattern: 'none' }, '火星と木星の間の小惑星帯にある準惑星です。'),
  modelPreset('pluto', { color: '#c5a78b', radius: 0.03, mass: 0.1 * EARTH_MASS, pattern: 'none' }, '表面にハート形の明るい地形がある準惑星です。'),
  modelPreset('eris', { color: '#c7c6bf', radius: 0.03, mass: 0.1 * EARTH_MASS, pattern: 'none' }, '太陽から遠く離れた軌道を回る準惑星です。'),
  modelPreset('haumea', { color: '#bfc4cc', radius: 0.03, mass: 0.1 * EARTH_MASS, pattern: 'none' }, '自転が速く、細長い形をした準惑星です。'),
  modelPreset('makemake', { color: '#c59a80', radius: 0.03, mass: 0.1 * EARTH_MASS, pattern: 'none' }, '海王星の外側を回る赤みがかった準惑星です。'),
];

/** 主星にできる恒星（Quest で最初に作った天体を、この中から選ぶ） */
export const starPresets: readonly BodyPreset[] = bodyPresets.filter(({ body }) => body.kind === 'star');

export const planetPresets: readonly BodyPreset[] = [
  mercury,
  venus,
  ...earthToJupiter,
  saturn,
  { body: { ...earth, id: 'uranus', name: '天王星', color: '#8ed5d9', radius: 0.07, mass: 14.5 * EARTH_MASS }, feature: '自転軸が\n大きく傾いています。' },
  neptune,
];

export function createPresetBody(preset: BodyPreset): CelestialBody {
  // 安全な接続でない検証環境でも、同じ候補を別の天体として追加できる。
  const id = crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(16)),
    (byte) => byte.toString(16).padStart(2, '0')).join('');
  return { ...preset.body, id };
}

export function appendPresetBody(bodies: CelestialBody[], presetBody: CelestialBody): CelestialBody[] {
  if (!canAddBody(bodies, presetBody.kind)) return bodies;
  const distance = findSafeDistance(bodies, presetBody.radius);
  if (distance === null) return bodies;
  const nextBody: CelestialBody = { ...presetBody, distance };
  return updateBody([...bodies, nextBody], nextBody.id, nextBody);
}
