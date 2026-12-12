import { useFrame } from '@react-three/fiber';
import { useContext, useEffect, useRef } from 'react';
import * as THREE from 'three';
import type { CelestialBody, Vec3 } from '../types';
import { DRAFT_SPIN_SPEED, DraftLook, draftViewRadius } from './DraftBody';
import { FingerTouchContext } from './panel/PanelParts';
import { useSwipeSpin } from './swipeSpin';

// 編集中に選んでいる天体（下書きではないもの）を、パネルの横に見本として浮かべる。
// 作ったばかりの天体（下書き）と同じ場所・同じ見た目にして、一列の中で小さく見える天体も、手元で大きさや色を確かめられるようにする。
// パネルの中に置くので、パネルと一緒に動く。大きさを変える（FrameToResize）と、見本の大きさも変わる。
// 見本を光線で切ると、その天体が消える（CutToDelete が selectedPreviewNow を読む）。指でなでると、その勢いで回る（useSwipeSpin）。

type Props = {
  body: CelestialBody;
  /** パネルの中での場所（m） */
  position: Vec3;
};

/** 今出ている見本（部屋の中の位置と半径、m）。出ていないときは id が null */
const current = { id: null as string | null, center: new THREE.Vector3(), radius: 0 };

/** 今出ている見本。出ていなければ null（光線で切る操作が使う） */
export function selectedPreviewNow(): { id: string; center: THREE.Vector3; radius: number } | null {
  return current.id ? { id: current.id, center: current.center, radius: current.radius } : null;
}

export function SelectedPreview({ body, position }: Props) {
  const spin = useRef<THREE.Group>(null);
  const scale = useRef(new THREE.Vector3());
  const hands = useContext(FingerTouchContext);
  useSwipeSpin(spin, () => draftViewRadius(body.radius, body.kind), hands, DRAFT_SPIN_SPEED);

  useEffect(
    () => () => {
      if (current.id === body.id) current.id = null;
    },
    [body.id],
  );

  useFrame(() => {
    const s = spin.current;
    if (!s) return;
    // 部屋の中の位置と半径を知らせる
    s.getWorldPosition(current.center);
    s.getWorldScale(scale.current);
    current.radius = draftViewRadius(body.radius, body.kind) * scale.current.x;
    current.id = body.id;
  });

  return (
    <group position={position}>
      <group ref={spin}>
        <DraftLook body={body} />
      </group>
    </group>
  );
}
