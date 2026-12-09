import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import type { Group } from 'three';
import { toMeters } from '../config';
import type { CelestialBody, Vec3 } from '../types';

// 両手で作ったばかりの天体（下書き）。編集の間は宇宙の一列には入れず、作った場所（目の前）に浮かべておく（#56）。
// 小さいと色や柄が見づらいので、DRAFT_ZOOM 倍の大きさで見せ、ゆっくり回す。

/** 下書きを見せる倍率 */
export const DRAFT_ZOOM = 3;

/** 1秒に回る角度（ラジアン） */
const SPIN_SPEED = 0.6;

type Props = {
  body: CelestialBody;
  /** 浮かべる場所（宇宙の置き場所の中の位置、m） */
  position: Vec3;
};

export function DraftBody({ body, position }: Props) {
  const spin = useRef<Group>(null);
  useFrame((_, delta) => {
    if (spin.current) spin.current.rotation.y += delta * SPIN_SPEED;
  });
  const radius = toMeters(body.radius) * DRAFT_ZOOM;

  return (
    <group position={position}>
      <group ref={spin}>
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
      </group>
    </group>
  );
}
