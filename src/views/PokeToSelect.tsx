import { useFrame, useThree } from '@react-three/fiber';
import { useRef, type RefObject } from 'react';
import * as THREE from 'three';
import { POKE_MARGIN_METERS } from '../config';
import { indexPointing, type Handedness, type HandLockOwner, type Hands } from '../input/hands';
import type { SimulationState } from '../physics/simulation';
import type { Universe } from '../types';
import { bodyCenterInRoom, bodyViewRadius, type ForegroundBodyTarget } from './bodyInRoom';
import { bodyEditPosition, type BodyEditPlacement } from './DraftBody';

// 編集中、人差し指を立てて、指先で天体に触れると、その天体を選ぶ（パネルの「◀ ▶」と同じ）。Quest のモード（xr）で置く。
// L字（大きさを変える）の形のときと、ほかの操作が手を使っている間は反応しない。

type Props = {
  /** 編集中の天体の一覧（下書きを含む） */
  universe: Universe;
  hands: Hands;
  simRef: RefObject<SimulationState>;
  handLock: RefObject<HandLockOwner | null>;
  editing: boolean;
  draft: ForegroundBodyTarget | null;
  onSelect: (id: string, placement?: BodyEditPlacement) => void;
};

const SIDES: Handedness[] = ['left', 'right'];

export function PokeToSelect({ universe, hands, simRef, handLock, editing, draft, onSelect }: Props) {
  const anchor = useRef<THREE.Group>(null);
  const camera = useThree((state) => state.camera);
  /** 手ごとに、今触れている天体（触れたままでは何度も選ばない） */
  const touching = useRef<Record<Handedness, string | null>>({ left: null, right: null });
  const tip = useRef(new THREE.Vector3());

  useFrame(() => {
    const root = anchor.current;
    for (const side of SIDES) {
      const hand = hands[side];
      const usable = editing && root && !handLock.current && hand.visible && hand.indexTip && !hand.lCorner && indexPointing(hand);
      if (!usable || !hand.indexTip || !root) {
        touching.current[side] = null;
        continue;
      }
      root.updateWorldMatrix(true, false);
      const p = root.worldToLocal(tip.current.set(hand.indexTip.x, hand.indexTip.y, hand.indexTip.z));
      // 指先が表面に一番食い込んでいる天体
      let hit: string | null = null;
      let hitCenter: THREE.Vector3 | null = null;
      let best = Infinity;
      for (const body of universe.bodies) {
        const center = bodyCenterInRoom(body.id, draft, simRef);
        if (!center) continue;
        const gap = center.distanceTo(p) - bodyViewRadius(body, body.id === draft?.id);
        if (gap < POKE_MARGIN_METERS && gap < best) {
          best = gap;
          hit = body.id;
          hitCenter = center;
        }
      }
      if (hit && hitCenter && hit !== touching.current[side]) {
        onSelect(hit, hit === draft?.id ? undefined : {
          from: [hitCenter.x, hitCenter.y, hitCenter.z],
          position: bodyEditPosition(root, camera),
        });
      }
      touching.current[side] = hit;
    }
  });

  return <group ref={anchor} />;
}
