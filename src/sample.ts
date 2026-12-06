// 見本の宇宙。相手の担当ができる前は、これを使って確かめる。
import { EARTH_MASS } from './config';
import type { Universe } from './types';

/** 恒星1つと惑星3つの、安定して回る宇宙 */
export const sampleUniverse: Universe = {
  id: 'sample-solar',
  name: '見本の銀河',
  ownerId: 'sample',
  ownerName: 'うおーず',
  isPublic: true,
  createdAt: '2026-12-06T00:00:00.000Z',
  bodies: [
    { id: 'sun', kind: 'star', name: '太陽', color: '#ffcc33', radius: 0.15, mass: 1, pattern: 'none', distance: 0, speedRatio: 1 },
    { id: 'earth', kind: 'planet', name: '地球', color: '#4f8cff', radius: 0.05, mass: EARTH_MASS, pattern: 'none', distance: 1, speedRatio: 1 },
    { id: 'mars', kind: 'planet', name: '火星', color: '#e2603b', radius: 0.04, mass: 0.107 * EARTH_MASS, pattern: 'none', distance: 1.5, speedRatio: 1 },
    { id: 'jupiter', kind: 'planet', name: '木星', color: '#d9a066', radius: 0.1, mass: 317.8 * EARTH_MASS, pattern: 'stripe', distance: 5.2, speedRatio: 1 },
  ],
};

/** 「！」が起きる見本：遅すぎる惑星が恒星に落ちて飲み込まれる */
export const sampleSwallowUniverse: Universe = {
  ...sampleUniverse,
  id: 'sample-swallow',
  name: '見本：飲み込み',
  bodies: [
    sampleUniverse.bodies[0],
    { id: 'slow', kind: 'planet', name: '遅い惑星', color: '#9ad0ff', radius: 0.05, mass: EARTH_MASS, pattern: 'none', distance: 1, speedRatio: 0.2 },
  ],
};
