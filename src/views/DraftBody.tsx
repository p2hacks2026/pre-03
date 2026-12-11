import { useFrame } from '@react-three/fiber';
import { useRef, type RefObject } from 'react';
import * as THREE from 'three';
import { RADIUS_RANGE } from '../core/bodyEdits';
import type { Hands } from '../input/hands';
import type { CelestialBody, Vec3 } from '../types';
import { useSwipeSpin } from './swipeSpin';

// 両手で作ったばかりの天体（下書き）。編集の間は宇宙の一列には入れず、目の前に浮かべておく（#56）。
// できた場所（両手の間）から、編集しやすい場所（目の前の少し先）へすっと動かし、ゆっくり回す。指でなでると、その勢いで回る（useSwipeSpin）。

/** 見せる半径（m）の範囲。本当の大きさのままだと小さすぎ、大きくするとパネルや顔にかぶるので、この範囲に収める */
export const DRAFT_VIEW_RADIUS = { min: 0.03, max: 0.1 } as const;

/** できた場所から、目の前へ動くのにかける秒数 */
const MOVE_SECONDS = 0.6;

/** 1秒に回る角度（ラジアン） */
export const DRAFT_SPIN_SPEED = 0.6;

/** 天体の大きさ（距離の単位）を、見せる半径（m）に直す。大きさの範囲の中での割合を、見せる範囲に当てはめる */
export function draftViewRadius(radius: number): number {
  const t = (radius - RADIUS_RANGE.min) / (RADIUS_RANGE.max - RADIUS_RANGE.min);
  const clamped = Math.min(1, Math.max(0, t));
  return DRAFT_VIEW_RADIUS.min + clamped * (DRAFT_VIEW_RADIUS.max - DRAFT_VIEW_RADIUS.min);
}

type Props = {
  body: CelestialBody;
  /** できた場所（宇宙の置き場所の中の位置、m） */
  from: Vec3;
  /** 浮かべる場所（宇宙の置き場所の中の位置、m） */
  position: Vec3;
  /** 見せる大きさの倍率（両手で握るとき、手の幅に合わせて小さくする。PlaceDraftGesture が書く）。ないときは 1 */
  scaleRef?: RefObject<number>;
  /** 手の状態（指でなでて回すため）。ないときは、ゆっくり回すだけ */
  hands?: Hands;
};

export function DraftBody({ body, from, position, scaleRef, hands }: Props) {
  const mover = useRef<THREE.Group>(null);
  const spin = useRef<THREE.Group>(null);
  const elapsed = useRef(0);
  const start = useRef(new THREE.Vector3());
  const end = useRef(new THREE.Vector3());
  useSwipeSpin(spin, () => draftViewRadius(body.radius) * (scaleRef?.current ?? 1), hands ?? null, DRAFT_SPIN_SPEED);

  useFrame((_, delta) => {
    elapsed.current += delta;
    const t = Math.min(1, elapsed.current / MOVE_SECONDS);
    const eased = 1 - (1 - t) ** 3; // はじめ速く、最後はゆっくり止まる
    start.current.set(...from);
    end.current.set(...position);
    mover.current?.position.lerpVectors(start.current, end.current, eased);
    spin.current?.scale.setScalar(scaleRef?.current ?? 1);
  });

  return (
    <group ref={mover} position={from}>
      <group ref={spin}>
        <DraftLook body={body} />
      </group>
    </group>
  );
}

/** 下書きの天体の見た目（見せる大きさの球と、編集中の印の白い網）。指先に移したとき（PlaceDraftGesture）も同じものを使う */
export function DraftLook({ body }: { body: CelestialBody }) {
  const radius = draftViewRadius(body.radius);
  return (
    <>
      <mesh>
        <sphereGeometry args={[radius, 32, 16]} />
        {body.kind === 'star' ? (
          <meshBasicMaterial color={body.color} />
        ) : (
          <meshStandardMaterial color={body.color} emissive={body.color} emissiveIntensity={0.15} />
        )}
      </mesh>
      {/* 編集中の印（白い網） */}
      <mesh scale={1.2}>
        <sphereGeometry args={[radius, 16, 12]} />
        <meshBasicMaterial color="#ffffff" wireframe transparent opacity={0.35} />
      </mesh>
    </>
  );
}
