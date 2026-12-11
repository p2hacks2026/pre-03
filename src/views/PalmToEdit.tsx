import { useFrame } from '@react-three/fiber';
import { useEffect, useRef, type RefObject } from 'react';
import type { HandInfo, Handedness, HandLockOwner, Hands, RoomPoint } from '../input/hands';

const sides: Handedness[] = ['left', 'right'];
const holdSeconds = 2;

export function palmFacesUp(hand: HandInfo, side: Handedness): boolean {
  if (!hand.visible || !hand.palmCenter || !hand.palmNormal) return false;
  const known = hand.straightness.filter((value): value is number => value !== null);
  if (known.length < 3 || !known.every((value) => value > 0.8)) return false;
  // 手のひら側を向く法線の符号は左右で逆になる。
  return (side === 'right' ? 1 : -1) * hand.palmNormal.y > 0.7;
}

export function PalmToEdit({ hands, handLock, enabled, onOpen, onIdle }: {
  hands: Hands;
  handLock: RefObject<HandLockOwner | null>;
  enabled: boolean;
  /** 手のひらの場所と、どちらの手か（光線で切る操作 CutToDelete は、もう片方の手だけで使う。③） */
  onOpen: (palm: RoomPoint, side: Handedness) => void;
  onIdle: () => void;
}) {
  const hold = useRef<{ side?: Handedness; seconds: number; opened: boolean }>({ seconds: 0, opened: false });
  useEffect(() => () => {
    if (handLock.current === 'menu') handLock.current = null;
  }, [handLock]);

  useFrame((_, delta, frame) => {
    if (!handLock.current || handLock.current === 'menu') onIdle();
    const side = frame ? sides.find((value) => palmFacesUp(hands[value], value)) : undefined;
    const current = hold.current;
    if (!side) current.opened = false;
    if (!enabled || !side || current.opened || (handLock.current && handLock.current !== 'menu')) {
      current.seconds = 0;
      current.side = undefined;
      if (handLock.current === 'menu') handLock.current = null;
      return;
    }
    if (current.side !== side) current.seconds = 0;
    current.side = side;
    handLock.current = 'menu';
    current.seconds += delta;
    const palm = hands[side].palmCenter;
    if (current.seconds >= holdSeconds && palm) {
      current.opened = true;
      onOpen({ ...palm }, side);
    }
  });
  return null;
}
