import { useFrame } from '@react-three/fiber';
import { useMemo } from 'react';
import { DynamicDrawUsage, type BufferGeometry, type NormalOrGLBufferAttributes } from 'three';
import { toMeters } from '../config';
import { initSimulation, stepSimulation } from '../physics/simulation';
import type { CelestialBody, Vec3 } from '../types';

const sampleCount = 120;
const samplesPerFrame = 4;

type PreviewPath = {
  positions: Float32Array;
  count: number;
  geometry: BufferGeometry<NormalOrGLBufferAttributes> | null;
};

function appendPoint(path: PreviewPath, [x, y, z]: Vec3) {
  const offset = path.count++ * 3;
  path.positions[offset] = toMeters(x);
  path.positions[offset + 1] = toMeters(y);
  path.positions[offset + 2] = toMeters(z);
}

export function OrbitPreview({ bodies }: { bodies: CelestialBody[] }) {
  const preview = useMemo(() => {
    const state = initSimulation(bodies);
    const paths = new Map(state.bodies.map(({ id, position }) => {
      const path: PreviewPath = {
        positions: new Float32Array((sampleCount + 1) * 3),
        count: 0,
        geometry: null,
      };
      appendPoint(path, position);
      return [id, path] as const;
    }));
    return { state, paths, completedSamples: 0 };
  }, [bodies]);

  useFrame(() => {
    if (preview.completedSamples >= sampleCount || bodies.length < 2) return;
    const end = Math.min(sampleCount, preview.completedSamples + samplesPerFrame);
    // プレビュー専用の状態で、1回につき0.25秒進める。描画フレームに分けて計算する。
    while (preview.completedSamples < end) {
      preview.state = stepSimulation(preview.state, bodies, 0.05, 5).nextState;
      for (const body of preview.state.bodies) {
        const path = preview.paths.get(body.id);
        if (body.alive && path) appendPoint(path, body.position);
      }
      preview.completedSamples++;
    }

    for (const path of preview.paths.values()) {
      if (!path.geometry) continue;
      path.geometry.setDrawRange(0, path.count);
      path.geometry.getAttribute('position').needsUpdate = true;
    }
  });

  if (bodies.length < 2) return null;

  return bodies.map(({ id, color }) => {
    const path = preview.paths.get(id);
    if (!path) return null;
    return (
      <threeLine key={id} frustumCulled={false}>
        <bufferGeometry ref={(geometry) => {
          path.geometry = geometry;
          geometry?.setDrawRange(0, path.count);
        }}>
          <bufferAttribute attach="attributes-position" args={[path.positions, 3]} usage={DynamicDrawUsage} />
        </bufferGeometry>
        <lineBasicMaterial color={color} transparent opacity={0.55} depthWrite={false} toneMapped={false} />
      </threeLine>
    );
  });
}
