import { useFrame } from '@react-three/fiber';
import { memo, useLayoutEffect, useMemo, useRef } from 'react';
import { AdditiveBlending, SphereGeometry, type Mesh, type MeshBasicMaterial } from 'three';
import { toMeters } from '../config';
import type { Vec3 } from '../types';

const DURATION_SECONDS = 1.5;
const START_RADIUS = toMeters(0.04);
const END_RADIUS = toMeters(0.5);
const INITIAL_OPACITY = 0.9;
const EXPLOSION_GEOMETRY = new SphereGeometry(1, 16, 12);

type ExplosionProps = {
  position: Vec3;
  onComplete: () => void;
};

/** 衝突地点にオレンジ色の光球を広げて 1.5 秒で消すエフェクト */
export const Explosion = memo(function Explosion({ position: [x, y, z], onComplete }: ExplosionProps) {
  const meshRef = useRef<Mesh>(null);
  const materialRef = useRef<MeshBasicMaterial>(null);
  const elapsed = useRef(0);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const metersPosition = useMemo<[number, number, number]>(
    () => [toMeters(x), toMeters(y), toMeters(z)],
    [x, y, z],
  );

  useLayoutEffect(() => {
    meshRef.current?.scale.setScalar(START_RADIUS);
    if (materialRef.current) materialRef.current.opacity = INITIAL_OPACITY;
  }, []);

  useFrame((_, delta) => {
    const mesh = meshRef.current;
    const material = materialRef.current;
    if (!mesh || !material || elapsed.current >= DURATION_SECONDS) return;

    elapsed.current += delta;
    const progress = Math.min(elapsed.current / DURATION_SECONDS, 1);
    const expansion = 1 - (1 - progress) ** 3;
    mesh.scale.setScalar(START_RADIUS + (END_RADIUS - START_RADIUS) * expansion);
    material.opacity = INITIAL_OPACITY * (1 - progress) ** 2;

    if (progress >= 1) {
      mesh.visible = false;
      onCompleteRef.current();
    }
  });

  return (
    <mesh ref={meshRef} geometry={EXPLOSION_GEOMETRY} position={metersPosition}>
      <meshBasicMaterial
        ref={materialRef}
        color="#ffac48"
        transparent
        blending={AdditiveBlending}
        depthWrite={false}
        toneMapped={false}
      />
    </mesh>
  );
});
