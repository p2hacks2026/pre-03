import { useFrame } from '@react-three/fiber';
import { DefaultXRHand, XRHandModel, useXRInputSourceStateContext } from '@react-three/xr';
import { Suspense, useRef } from 'react';
import * as THREE from 'three';
import { PUSH_STOP_MAX_DEPTH_METERS } from '../config';
import type { Handedness } from '../input/hands';

// パネルのボタンを指で押すとき、見えている手（@react-three/xr の手のモデル）をボタンの面で止める。
// Quest のキーボードと同じように、指がボタンを突き抜けず、押しているように見せる。
// 手のモデルを丸ごと面の手前にずらすだけで、手の判定（hands）が使う本当の指の位置は変えない。

/** このフレームで、それぞれの手をどれだけ戻すか（部屋の中の向き、m）。ボタンが知らせ、手の表示が読んで消す */
const pending: Record<Handedness, THREE.Vector3> = { left: new THREE.Vector3(), right: new THREE.Vector3() };

/**
 * 指先がボタンの面より奥に入っているとき、ボタンが呼ぶ。offset は指先から面までの向きと長さ（部屋の中、m）。
 * いくつものボタンに入っていたら、一番大きく戻すものを使う
 */
export function reportFingerPush(side: Handedness, offset: THREE.Vector3) {
  if (offset.length() > PUSH_STOP_MAX_DEPTH_METERS) return;
  if (offset.lengthSq() > pending[side].lengthSq()) pending[side].copy(offset);
}

/** 手の表示（xrStore の hand に渡す）。手のモデルのほかは、@react-three/xr の標準の手（指・つまむ・光線のポインター）のまま */
export function PushStopHand() {
  const state = useXRInputSourceStateContext('hand');
  const side = state.inputSource.handedness;
  const group = useRef<THREE.Group>(null);
  const parentRotation = useRef(new THREE.Quaternion());

  useFrame(() => {
    const g = group.current;
    if (!g || (side !== 'left' && side !== 'right')) return;
    const offset = pending[side];
    // 部屋の中の向きを、親の向きに直してずらす
    g.position.copy(offset);
    if (g.parent) g.position.applyQuaternion(g.parent.getWorldQuaternion(parentRotation.current).invert());
    offset.set(0, 0, 0);
  });

  return (
    <>
      <group ref={group}>
        <Suspense fallback={null}>
          <XRHandModel />
        </Suspense>
      </group>
      <DefaultXRHand model={false} />
    </>
  );
}
