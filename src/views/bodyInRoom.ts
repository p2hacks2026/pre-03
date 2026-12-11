import type { RefObject } from 'react';
import * as THREE from 'three';
import { bodySize, toMeters } from '../config';
import type { SimulationState } from '../physics/simulation';
import type { CelestialBody, Vec3 } from '../types';
import { draftViewRadius } from './DraftBody';

// 手の操作で使う、天体の見えている位置と大きさ（宇宙の置き場所の中の m）。
// 下書きは浮かべている場所と見せる大きさ（DraftBody）、ほかは一列（または再生中）の場所と本当の大きさ。

/** 天体の見えている真ん中。見えていない（飲み込まれた・飛び出した）ときは null */
export function bodyCenterInRoom(
  id: string,
  draft: { id: string; position: Vec3 } | null,
  simRef: RefObject<SimulationState>,
): THREE.Vector3 | null {
  if (id === draft?.id) return new THREE.Vector3(...draft.position);
  const sim = simRef.current.bodies.find((s) => s.id === id);
  if (!sim || !sim.alive) return null;
  return new THREE.Vector3(toMeters(sim.position[0]), toMeters(sim.position[1]), toMeters(sim.position[2]));
}

/** 天体の見えている半径（m） */
export function bodyViewRadius(body: CelestialBody, isDraft: boolean): number {
  return isDraft ? draftViewRadius(body.radius) : toMeters(bodySize(body.radius));
}
