import { useFrame } from '@react-three/fiber';
import { useRef, type RefObject } from 'react';
import * as THREE from 'three';
import { PALM_TO_EDIT_HOLD_SECONDS, PALM_TO_EDIT_OPEN_STRAIGHTNESS, PALM_TO_EDIT_UP } from '../config';
import type { HandInfo, Handedness, HandLockOwner, Hands } from '../input/hands';

// #56 手を開いて手のひらを上に向けたまま PALM_TO_EDIT_HOLD_SECONDS（2秒）続けると、編集画面が開き、パネルがその手の上（手のひらから10cmほど上）に出る。
// パネルの場所は出たときに決めて、そのあと手を動かしても変えない。編集中にもう一度すると、パネルをその手の上に移す。
// 手のひらを開くと「パー＝再生」（HandControls）にも当てはまるので、上に向けている間は手の操作を 'menu' で持ち、パー・グーを止める。

type Props = {
  hands: Hands;
  handLock: RefObject<HandLockOwner | null>;
  /** 編集画面を開く。手のひらの場所（ワールド座標、m）と、どちらの手かを渡す。パネルはその上に出る */
  onOpen: (palm: THREE.Vector3, side: Handedness) => void;
};

const SIDES: Handedness[] = ['left', 'right'];

export function PalmToEdit({ hands, handLock, onOpen }: Props) {
  const held = useRef(0);
  /** 開いたあと、手のひらを上からそらすまでは、もう一度開かない */
  const waitAway = useRef(false);

  useFrame((_, delta) => {
    const side = SIDES.find((s) => palmFacesUp(hands[s], s));
    const free = !handLock.current || handLock.current === 'menu';

    if (!side) {
      held.current = 0;
      waitAway.current = false;
    } else if (!waitAway.current && free) {
      held.current += delta;
      const palm = hands[side].palmCenter;
      if (held.current >= PALM_TO_EDIT_HOLD_SECONDS && palm) {
        held.current = 0;
        waitAway.current = true;
        onOpen(new THREE.Vector3(palm.x, palm.y, palm.z), side);
      }
    }

    // 上に向けている間は、パー・グーなどほかの手の操作を止める（自分が持っていたときだけ外す）
    const using = !!side && !waitAway.current && free;
    if (using) handLock.current = 'menu';
    else if (handLock.current === 'menu') handLock.current = null;
  });

  return null;
}

/** 手を開いて、手のひらを上に向けているか */
function palmFacesUp(hand: HandInfo, side: Handedness): boolean {
  if (!hand.visible || !hand.palmCenter || !hand.palmNormal) return false;
  // 開いている：取れた指が3本以上あり、どれも伸びている
  const known = hand.straightness.filter((v): v is number => v !== null);
  if (known.length < 3 || !known.every((v) => v > PALM_TO_EDIT_OPEN_STRAIGHTNESS)) return false;
  // palmNormal は右手では手のひら側、左手では手の甲側を向く（hands.ts の外積の向き）。上向き (0,1,0) とのそろい具合
  const sign = side === 'right' ? 1 : -1;
  return sign * hand.palmNormal.y > PALM_TO_EDIT_UP;
}
