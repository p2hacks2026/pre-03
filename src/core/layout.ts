import type { CelestialBody, Vec3 } from '../types';

/** 編集中の天体を、主星を原点とする x 軸上に並べる。 */
export function lineLayout(bodies: CelestialBody[]): Record<string, Vec3> {
  return Object.fromEntries(
    bodies.map((body) => [body.id, [body.distance, 0, 0] satisfies Vec3]),
  );
}
