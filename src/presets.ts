import { sampleUniverse } from './sample';
import type { CelestialBody } from './types';

export const BODY_PRESETS: ReadonlyArray<Readonly<CelestialBody>> =
  sampleUniverse.bodies;
