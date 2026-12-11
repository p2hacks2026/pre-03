import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import { DynamicDrawUsage, type BufferAttribute, type BufferGeometry } from 'three';
import { toMeters } from '../config';
import type { SimulationState } from '../physics/simulation';
import type { Vec3 } from '../types';

const sampleInterval = 0.125;
const maxSamples = 240;
const maxSampleGap = 0.5 + sampleInterval;

function writePosition(buffer: Float32Array, index: number, from: Vec3, to: Vec3, progress: number) {
  const offset = index * 3;
  buffer[offset] = toMeters(from[0] + (to[0] - from[0]) * progress);
  buffer[offset + 1] = toMeters(from[1] + (to[1] - from[1]) * progress);
  buffer[offset + 2] = toMeters(from[2] + (to[2] - from[2]) * progress);
}

export function OrbitTrail({ id, color, simRef }: {
  id: string;
  color: string;
  simRef: RefObject<SimulationState>;
}) {
  // 定期記録とは別に、線の先端を最新の天体位置につなぐための頂点を1つ持つ。
  const positions = useMemo(() => new Float32Array((maxSamples + 1) * 3), []);
  const geometry = useRef<BufferGeometry>(null);
  const attribute = useRef<BufferAttribute>(null);
  const history = useRef({
    count: 0,
    nextSampleTime: 0,
    previousTime: simRef.current.elapsedTime,
    previousPosition: undefined as Vec3 | undefined,
  });

  useLayoutEffect(() => {
    geometry.current?.setDrawRange(0, 0);
  }, []);

  useFrame(() => {
    if (!geometry.current || !attribute.current) return;
    const { bodies, elapsedTime, heldIds } = simRef.current;
    const body = bodies.find((candidate) => candidate.id === id);
    const trail = history.current;
    const previousTime = trail.previousTime;
    trail.previousTime = elapsedTime;

    const step = elapsedTime - previousTime;
    // 巻き戻しや保存した状態への切り替えで、別の再生位置まで線を引かない。
    if (!body?.alive || heldIds?.includes(id) || elapsedTime <= 0 || step < 0 || step > maxSampleGap) {
      if (trail.count > 0) geometry.current.setDrawRange(0, 0);
      trail.count = 0;
      trail.previousPosition = body?.position;
      return;
    }
    if (elapsedTime === previousTime) return;

    const from = trail.previousPosition ?? body.position;
    trail.previousPosition = body.position;
    if (trail.count === 0) {
      writePosition(positions, 0, from, from, 0);
      trail.count = 1;
      trail.nextSampleTime = previousTime + sampleInterval;
    }

    // 早送りで1フレームが記録間隔を超えた場合も、通過した位置を補間して記録する。
    while (trail.nextSampleTime <= elapsedTime) {
      if (trail.count === maxSamples) {
        positions.copyWithin(0, 3, maxSamples * 3);
        trail.count--;
      }
      const progress = (trail.nextSampleTime - previousTime) / step;
      writePosition(positions, trail.count++, from, body.position, progress);
      trail.nextSampleTime += sampleInterval;
    }

    writePosition(positions, trail.count, body.position, body.position, 0);
    geometry.current.setDrawRange(0, trail.count + 1);
    attribute.current.needsUpdate = true;
  });

  return (
    <threeLine frustumCulled={false}>
      <bufferGeometry ref={geometry}>
        <bufferAttribute ref={attribute} attach="attributes-position" args={[positions, 3]} usage={DynamicDrawUsage} />
      </bufferGeometry>
      <lineBasicMaterial color={color} transparent opacity={0.55} depthWrite={false} toneMapped={false} />
    </threeLine>
  );
}
