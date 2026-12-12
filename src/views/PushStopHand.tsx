import { useFrame } from '@react-three/fiber';
import { DefaultXRHand, XRHandModel, useXRInputSourceStateContext, useXRSpace } from '@react-three/xr';
import { Component, Suspense, useRef, type ReactNode } from 'react';
import * as THREE from 'three';
import { PUSH_STOP_MAX_DEPTH_METERS } from '../config';
import type { Handedness } from '../input/hands';

// パネルのボタンを指で押すとき、見えている手（@react-three/xr の手のモデル）をボタンの面で止める。
// Quest のキーボードと同じように、指がボタンを突き抜けず、押しているように見せる。
// 手のモデルを丸ごと面の手前にずらすだけで、手の判定（hands）が使う本当の指の位置は変えない。

/**
 * 手のモデルの置き場所。標準の cdn.jsdelivr.net ではなく、アプリと同じ場所（public/xr/hands/）から読む。
 * 外から読むと、通信が遅いときに手が表示されるまで時間がかかり、読めないと手が表示されないため
 */
const HAND_ASSET_PATH = new URL(`${import.meta.env.BASE_URL}xr/hands/generic-hand/`, window.location.href).href;

/** 手のモデルを読めなかったときは、モデルなしで続ける（手の判定と光線・指で押す操作は、モデルがなくても動く） */
class HandModelBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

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
  // 手のモデルを読む場所（XRHandModel は state.assetPath から読む）。xrStore の baseAssetPath はコントローラーの
  // モデルにも効いてしまうので、手だけここで差し替える
  if (side === 'left' || side === 'right') state.assetPath = `${HAND_ASSET_PATH}${side}.glb`;
  const group = useRef<THREE.Group>(null);
  const pointers = useRef<THREE.Group>(null);
  const parentRotation = useRef(new THREE.Quaternion());
  const space = useXRSpace();

  useFrame((_state, _delta, frame) => {
    // 手を見失っている（関節の位置が取れない）間は、手のモデルと光線を隠す。
    // 隠さないと、最後に見えた形のまま、その場に灰色の手や光線の一部が残像のように残るため
    const wrist = state.inputSource.hand?.get('wrist');
    const tracked = !!frame && !!wrist && frame.getJointPose?.(wrist, space) != null;
    if (group.current) group.current.visible = tracked;
    if (pointers.current) pointers.current.visible = tracked;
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
        <HandModelBoundary>
          <Suspense fallback={null}>
            <XRHandModel />
          </Suspense>
        </HandModelBoundary>
      </group>
      <group ref={pointers}>
        <DefaultXRHand model={false} />
      </group>
    </>
  );
}
