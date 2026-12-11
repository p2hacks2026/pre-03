import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import { AdditiveBlending, type Mesh, type MeshBasicMaterial } from 'three';
import { toMeters } from '../config';
import type { Vec3 } from '../types';

const DURATION_SECONDS = 1.5;
const START_RADIUS = toMeters(0.04);
const END_RADIUS = toMeters(0.5);

type ExplosionProps = {
  position: Vec3;
  onComplete: () => void;
};

export function Explosion({ position: [x, y, z], onComplete }: ExplosionProps) {
  const meshRef = useRef<Mesh>(null);
  const materialRef = useRef<MeshBasicMaterial>(null);
  const elapsed = useRef(0);

  useFrame((_, delta) => {
    const mesh = meshRef.current;
    const material = materialRef.current;
    if (!mesh || !material || elapsed.current >= DURATION_SECONDS) return;

    elapsed.current += delta;
    const progress = Math.min(elapsed.current / DURATION_SECONDS, 1);
    const expansion = 1 - (1 - progress) ** 3;
    mesh.scale.setScalar(START_RADIUS + (END_RADIUS - START_RADIUS) * expansion);
    material.opacity = 0.9 * (1 - progress) ** 2;

    if (progress === 1) onComplete();
  });

  return (
    <mesh ref={meshRef} position={[toMeters(x), toMeters(y), toMeters(z)]} scale={START_RADIUS}>
      <sphereGeometry args={[1, 16, 12]} />
      <meshBasicMaterial
        ref={materialRef}
        color="#ffac48"
        transparent
        opacity={0.9}
        blending={AdditiveBlending}
        depthWrite={false}
        toneMapped={false}
      />
    </mesh>
  );
}
