import { useFrame, useThree } from '@react-three/fiber';
import { useRef, type RefObject } from 'react';
import * as THREE from 'three';
import { POKE_INDEX_STRAIGHTNESS, POKE_MARGIN_METERS } from '../config';
import { indexPointing, type Handedness, type HandLockOwner, type HandState, type Hands } from '../input/hands';
import type { SimulationState } from '../physics/simulation';
import type { Universe } from '../types';
import { bodyCenterInRoom, bodyViewRadius, type ForegroundBodyTarget } from './bodyInRoom';
import { bodyEditPosition, type BodyEditPlacement } from './DraftBody';

// Quest ARで人差し指を立てて天体に触れると、その天体を選ぶ。
// 人差し指が伸びていれば、ほかの指が開いていてもよい（#137 きっちり指さなくても選べるように）。つまんでいる指では選ばない。
// L字（大きさを変える）の形のときと、ほかの操作が手を使っている間は反応しない。
// ただし手のひらを上に向けて待っている間（手のひらメニュー 'menu'）は選べる（もう片方の手が開いているだけで選べなくならないように）。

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

/** 天体に触れて選べる指の形か：人差し指を立てている、または人差し指が伸びていて、つまんでいない */
function touchFinger(hand: HandState): boolean {
  if (indexPointing(hand)) return true;
  const index = hand.straightness[0];
  return index != null && index > POKE_INDEX_STRAIGHTNESS && !hand.pinching;
}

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
      const free = !handLock.current || handLock.current === 'menu';
      const usable = editing && root && free && hand.visible && hand.indexTip && !hand.lCorner && touchFinger(hand);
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
