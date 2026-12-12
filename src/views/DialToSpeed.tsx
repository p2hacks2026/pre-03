import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type RefObject } from 'react';
import * as THREE from 'three';
import { DIAL_DIRECTION, DIAL_STEP_DEGREES, TIME_SCALES, SHOW_XR_GUIDES } from '../config';
import type { Handedness, HandInfo, HandLockOwner, Hands } from '../input/hands';
import { createLabel } from './HandControls';

// 再生画面で、宇宙全体の速さ（TIME_SCALES：×1・×2・×5・×10）を、ダイヤルをつまんでひねるようにして変える。Quest のモード（xr）で置く。
// 1. 天体のない所で、親指と人差し指をつまむ（天体の近くでつまむと、今まで通り天体をつかむ：PinchToMove が先に手を持つ）
// 2. つまんだまま手首をひねる。DIAL_STEP_DEGREES ひねるごとに1段変わる（自分から見て時計回りで速く）
// 3. 離すと、その速さのまま
// 天体ひとつひとつの速さは変えない。編集中は反応しない。

type Props = {
  hands: Hands;
  handLock: RefObject<HandLockOwner | null>;
  editing: boolean;
  /** 宇宙全体の速さの倍率（App の state。上のボタンや Quest のパネルでも変わる） */
  timeScale: number;
  /** ひねって1段変えたときに呼ぶ */
  onTimeScaleChange: (scale: (typeof TIME_SCALES)[number]) => void;
};

const SIDES: Handedness[] = ['left', 'right'];
const LABEL_INTERVAL = 0.1;

export function DialToSpeed({ hands, handLock, editing, timeScale, onTimeScaleChange }: Props) {
  // 1フレームに何度も読むので、いちばん新しい倍率を手元にも持つ（ひねって変えたら、描き直しを待たずに使う）
  const scale = useRef(timeScale);
  scale.current = timeScale;
  const changeScale = (next: (typeof TIME_SCALES)[number]) => {
    if (next === scale.current) return;
    scale.current = next;
    onTimeScaleChange(next);
  };
  const anchor = useRef<THREE.Group>(null);
  const label = useMemo(() => {
    const l = createLabel();
    l.mesh.visible = false;
    l.mesh.scale.setScalar(0.5);
    return l;
  }, []);
  const camera = useThree((s) => s.camera);

  /** ひねっている手 */
  const side = useRef<Handedness | null>(null);
  const wasPinching = useRef<Record<Handedness, boolean>>({ left: true, right: true });
  /** 前のフレームの手のひらの向き（ひねる軸に垂直な面に映したもの） */
  const lastNormal = useRef<THREE.Vector3 | null>(null);
  /** まだ段に使っていない、ひねった角度（度） */
  const turned = useRef(0);
  const labelTimer = useRef(0);

  useEffect(() => () => label.dispose(), [label]);

  const stop = () => {
    side.current = null;
    lastNormal.current = null;
    turned.current = 0;
    if (handLock.current === 'dial') handLock.current = null;
  };

  useFrame((_, delta) => {
    if (editing) {
      if (side.current) stop();
    } else if (!side.current) {
      // つまみ始めた手（ほかの操作が手を持っていない＝天体をつかんでいない）
      if (!handLock.current) {
        const found = SIDES.find((s) => hands[s].visible && hands[s].pinching && !wasPinching.current[s]);
        if (found) {
          side.current = found;
          lastNormal.current = projectedNormal(hands[found]);
          turned.current = 0;
          handLock.current = 'dial';
        }
      }
    } else {
      const hand = hands[side.current];
      if (!hand.visible || !hand.pinching) {
        stop(); // 離した：その速さのまま
      } else {
        // 手の伸びている向きを軸に、手のひらの向きがどれだけ回ったか（度）
        const normal = projectedNormal(hand);
        const axis = hand.palmForward;
        if (normal && lastNormal.current && axis) {
          const angle = lastNormal.current.angleTo(normal);
          const sign = Math.sign(new THREE.Vector3().crossVectors(lastNormal.current, normal).dot(new THREE.Vector3(axis.x, axis.y, axis.z)));
          turned.current += THREE.MathUtils.radToDeg(angle) * sign * DIAL_DIRECTION;
        }
        if (normal) lastNormal.current = normal;
        // 1段ぶんひねったら、速さを1段変える（端では止める）
        const index = nearestIndex(scale.current);
        if (turned.current >= DIAL_STEP_DEGREES) {
          turned.current -= DIAL_STEP_DEGREES;
          changeScale(TIME_SCALES[Math.min(TIME_SCALES.length - 1, index + 1)]);
          if (index === TIME_SCALES.length - 1) turned.current = 0;
        } else if (turned.current <= -DIAL_STEP_DEGREES) {
          turned.current += DIAL_STEP_DEGREES;
          changeScale(TIME_SCALES[Math.max(0, index - 1)]);
          if (index === 0) turned.current = 0;
        }
      }
    }
    for (const s of SIDES) wasPinching.current[s] = hands[s].pinching;

    // 表示：ひねっている間、手の上に今の速さを出す
    labelTimer.current += delta;
    if (!side.current) label.mesh.visible = false; // 離したら、すぐ消す
    if (labelTimer.current >= LABEL_INTERVAL) {
      labelTimer.current = 0;
      const point = side.current ? hands[side.current].pinchPoint : null;
      label.mesh.visible = SHOW_XR_GUIDES && !!point && !!anchor.current;
      // 案内を出さない設定なら、文字も描かない（出さないときは描かない。見えない板の描き直しで、Quest の処理を重くしないように）
      if (SHOW_XR_GUIDES && point && anchor.current) {
        anchor.current.updateWorldMatrix(true, false);
        label.mesh.position.copy(anchor.current.worldToLocal(new THREE.Vector3(point.x, point.y + 0.08, point.z)));
        label.mesh.quaternion.copy(camera.quaternion);
        const marks = TIME_SCALES.map((s) => (s === scale.current ? `［×${s}］` : `×${s}`)).join(' ');
        label.draw([`宇宙の速さ ${marks}`, 'ひねって変える・離すと決まる']);
      }
    }
  });

  return (
    <group ref={anchor}>
      <primitive object={label.mesh} />
    </group>
  );
}

/** 手のひらの向きを、手の伸びている向き（ひねる軸）に垂直な面に映したもの（長さ 1）。取れないときは null */
function projectedNormal(hand: HandInfo): THREE.Vector3 | null {
  if (!hand.palmNormal || !hand.palmForward) return null;
  const axis = new THREE.Vector3(hand.palmForward.x, hand.palmForward.y, hand.palmForward.z);
  const n = new THREE.Vector3(hand.palmNormal.x, hand.palmNormal.y, hand.palmNormal.z);
  n.addScaledVector(axis, -n.dot(axis));
  return n.lengthSq() > 1e-6 ? n.normalize() : null;
}

/** 倍率に一番近い TIME_SCALES の番号 */
function nearestIndex(scale: number): number {
  let best = 0;
  TIME_SCALES.forEach((s, i) => {
    if (Math.abs(s - scale) < Math.abs(TIME_SCALES[best] - scale)) best = i;
  });
  return best;
}
