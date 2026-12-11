import { useFrame } from '@react-three/fiber';
import { useRef, type RefObject } from 'react';
import * as THREE from 'three';
import { SWIPE_SPIN_DAMPING, SWIPE_SPIN_GRIP, SWIPE_SPIN_MAX, SWIPE_SPIN_REACH_METERS } from '../config';
import type { Handedness, Hands } from '../input/hands';

// 手元に浮かべた天体（パネルの横の見本・作ったばかりの下書き）を、指でなでる（スワイプする）と、その勢いで回す。
// 指先が表面に触れている間は、指の動きに合わせて回り、離すと勢いのまま回り続けて、だんだん元のゆっくりした回転に戻る。

const SIDES: Handedness[] = ['left', 'right'];

/**
 * group を回す。radius は見せている半径（m）、baseSpeed は触れていないときの回転（y 軸まわり、ラジアン/秒）。
 * hands がないとき（指の状態を受け取れないところ）は、ゆっくり回すだけ
 */
export function useSwipeSpin(group: RefObject<THREE.Object3D | null>, radius: () => number, hands: Hands | null, baseSpeed: number) {
  /** 回る速さと向き（親の向きで、ラジアン/秒） */
  const spin = useRef(new THREE.Vector3(0, baseSpeed, 0));
  const lastTip = useRef<Record<Handedness, THREE.Vector3 | null>>({ left: null, right: null });
  const center = useRef(new THREE.Vector3());
  const parentRotation = useRef(new THREE.Quaternion());

  useFrame((_, delta) => {
    const g = group.current;
    if (!g || delta <= 0) return;
    g.getWorldPosition(center.current);
    if (g.parent) g.parent.getWorldQuaternion(parentRotation.current).invert();
    else parentRotation.current.identity();

    // 表面に触れている指先の動きから、回したい速さを求める（部屋の中 → 親の向きに直す）
    let touched: THREE.Vector3 | null = null;
    for (const side of SIDES) {
      const tip = hands?.[side].visible ? hands[side].indexTip : null;
      const now = tip ? new THREE.Vector3(tip.x, tip.y, tip.z) : null;
      const before = lastTip.current[side];
      lastTip.current[side] = now;
      if (!now || !before) continue;
      const r = now.clone().sub(center.current);
      if (r.length() > radius() + SWIPE_SPIN_REACH_METERS) continue;
      // 指の速さ v のうち、表面に沿う向きの分を回転にする：ω = r × v / |r|²
      const v = now.clone().sub(before).divideScalar(delta);
      const omega = r.clone().cross(v).divideScalar(Math.max(r.lengthSq(), 1e-4));
      touched = (touched ?? new THREE.Vector3()).add(omega.applyQuaternion(parentRotation.current));
    }

    if (touched) {
      // 触れている間は、指の動きに引っぱられる
      spin.current.lerp(touched, Math.min(1, delta * SWIPE_SPIN_GRIP));
    } else {
      // 離したあとは、だんだん元のゆっくりした回転に戻る
      spin.current.lerp(new THREE.Vector3(0, baseSpeed, 0), Math.min(1, delta * SWIPE_SPIN_DAMPING));
    }
    spin.current.clampLength(0, SWIPE_SPIN_MAX);

    // 親の向きのまま、少しずつ回す
    const angle = spin.current.length() * delta;
    if (angle > 0) {
      const step = new THREE.Quaternion().setFromAxisAngle(spin.current.clone().normalize(), angle);
      g.quaternion.premultiply(step);
    }
  });
}
