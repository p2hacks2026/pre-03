import { useFrame } from '@react-three/fiber';
import { useRef, type RefObject } from 'react';
import * as THREE from 'three';
import type { BodyModelId } from '../bodyModels';
import { RADIUS_RANGE } from '../core/bodyEdits';
import type { Hands } from '../input/hands';
import { Body } from '../scene/Body';
import type { BodyKind, CelestialBody, Vec3 } from '../types';
import { useSwipeSpin } from './swipeSpin';
import { EDITOR_PANEL_WIDTH } from './panel/usePanelPlacement';

// 両手で作ったばかりの天体（下書き）。編集の間は宇宙の一列には入れず、目の前に浮かべておく（#56）。
// できた場所（両手の間）から、編集しやすい場所（目の前の少し先）へすっと動かし、ゆっくり回す。指でなでると、その勢いで回る（useSwipeSpin）。

/** 見せる半径（m）の範囲。本当の大きさのままだと小さすぎ、大きくするとパネルや顔にかぶるので、この範囲に収める */
export const DRAFT_VIEW_RADIUS = { min: 0.03, max: 0.1 } as const;

/** できた場所から、目の前へ動くのにかける秒数 */
const MOVE_SECONDS = 0.6;

/** 1秒に回る角度（ラジアン） */
export const DRAFT_SPIN_SPEED = 0.6;

/** 天体の大きさ（距離の単位）を、見せる半径（m）に直す。大きさの範囲の中での割合を、見せる範囲に当てはめる */
export function draftViewRadius(radius: number, kind: BodyKind): number {
  const range = RADIUS_RANGE[kind];
  const t = (radius - range.min) / (range.max - range.min);
  const clamped = Math.min(1, Math.max(0, t));
  return DRAFT_VIEW_RADIUS.min + clamped * (DRAFT_VIEW_RADIUS.max - DRAFT_VIEW_RADIUS.min);
}

export function bodyEditPosition(space: THREE.Object3D, camera: THREE.Camera): Vec3 {
  const eye = space.worldToLocal(camera.getWorldPosition(new THREE.Vector3()));
  const look = camera.getWorldDirection(new THREE.Vector3());
  const forward = new THREE.Vector2(look.x, look.z);
  if (forward.lengthSq() < 1e-6) forward.set(0, -1);
  forward.normalize();
  return [
    eye.x + forward.x * 0.55 - forward.y * 0.15,
    eye.y - 0.12,
    eye.z + forward.y * 0.55 + forward.x * 0.15,
  ];
}

export type BodyEditPlacement = {
  /** できた場所（宇宙の置き場所の中の位置、m） */
  from: Vec3;
  /** 浮かべる場所（宇宙の置き場所の中の位置、m） */
  position: Vec3;
};

type Props = BodyEditPlacement & {
  body: CelestialBody;
  onModelError: (model: BodyModelId) => void;
  groupRef?: RefObject<THREE.Group | null>;
  besideEditor?: RefObject<THREE.Group | null>;
  displayedPositionRef?: RefObject<Vec3>;
  visible?: boolean;
  /** 見せる大きさの倍率（両手で握るとき、手の幅に合わせて小さくする。PlaceDraftGesture が書く）。ないときは 1 */
  scaleRef?: RefObject<number>;
  /** 手の状態（指でなでて回すため）。ないときは、ゆっくり回すだけ */
  hands?: Hands;
};

export function DraftBody({ body, from, position, onModelError, groupRef, besideEditor, displayedPositionRef, visible = true, scaleRef, hands }: Props) {
  const localGroup = useRef<THREE.Group>(null);
  const mover = groupRef ?? localGroup;
  const spin = useRef<THREE.Group>(null);
  const elapsed = useRef(0);
  const start = useRef(new THREE.Vector3());
  const end = useRef(new THREE.Vector3());
  useSwipeSpin(spin, () => draftViewRadius(body.radius, body.kind) * (scaleRef?.current ?? 1), visible ? hands ?? null : null, DRAFT_SPIN_SPEED);

  useFrame((_, delta) => {
    const group = mover.current;
    if (!group?.parent) return;
    elapsed.current += delta;
    const t = Math.min(1, elapsed.current / MOVE_SECONDS);
    const eased = 1 - (1 - t) ** 3; // はじめ速く、最後はゆっくり止まる
    start.current.set(...from);
    end.current.set(...position);
    if (besideEditor?.current) {
      const offset = EDITOR_PANEL_WIDTH / 2 + 0.025 + draftViewRadius(body.radius, body.kind) * 1.2;
      besideEditor.current.localToWorld(end.current.set(offset, 0, 0));
      group.parent.worldToLocal(end.current);
    }
    group.position.lerpVectors(start.current, end.current, eased);
    if (displayedPositionRef) group.position.toArray(displayedPositionRef.current);
    spin.current?.scale.setScalar(scaleRef?.current ?? 1);
  });

  return (
    <group ref={mover} position={from} visible={visible} name="天体の編集プレビュー">
      <group ref={spin}>
        <DraftLook body={body} onModelError={onModelError} />
      </group>
    </group>
  );
}

/** 下書きの天体の見た目（見せる大きさの球と、編集中の印の白い網）。指先に移したとき（PlaceDraftGesture）も同じものを使う */
export function DraftLook({ body, onModelError = () => {} }: {
  body: CelestialBody;
  onModelError?: (model: BodyModelId) => void;
}) {
  const radius = draftViewRadius(body.radius, body.kind);
  return (
    <>
      <Body body={body} previewRadius={radius} onModelError={onModelError} />
      {/* 編集中の印（白い網） */}
      <mesh scale={1.2}>
        <sphereGeometry args={[radius, 16, 12]} />
        <meshBasicMaterial color="#ffffff" wireframe transparent opacity={0.35} />
      </mesh>
    </>
  );
}
