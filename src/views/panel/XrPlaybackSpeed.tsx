import type { ThreeEvent } from '@react-three/fiber';
import { useRef } from 'react';
import { TIME_SCALES } from '../../config';
import { PanelText } from './PanelParts';

type TimeScale = (typeof TIME_SCALES)[number];

export function XrPlaybackSpeed({ scale, onChange, trackWidth = 0.36 }: {
  scale: TimeScale;
  onChange: (scale: TimeScale) => void;
  trackWidth?: number;
}) {
  const dragging = useRef<number | null>(null);
  const xAt = (index: number) => trackWidth * (index / (TIME_SCALES.length - 1) - 0.5);

  function select(event: ThreeEvent<MouseEvent>) {
    event.stopPropagation();
    const x = event.object.worldToLocal(event.point.clone()).x;
    const index = Math.round((x / trackWidth + 0.5) * (TIME_SCALES.length - 1));
    onChange(TIME_SCALES[Math.max(0, Math.min(TIME_SCALES.length - 1, index))]);
  }

  return <group name="再生速度">
    <PanelText position={[0, 0.045]} width={trackWidth} height={0.025} lines={['再生速度']} align="center" />
    <mesh position={[0, 0.009, 0.004]}>
      <planeGeometry args={[trackWidth, 0.007]} />
      <meshBasicMaterial color="#86caff" />
    </mesh>
    <mesh position={[xAt(TIME_SCALES.indexOf(scale)), 0.009, 0.005]}>
      <circleGeometry args={[0.012, 20]} />
      <meshBasicMaterial color="#fff1a6" />
    </mesh>
    <mesh position={[0, 0.009, 0.007]} onClick={select}
      onPointerDown={(event) => { dragging.current = event.pointerId; select(event); }}
      onPointerMove={(event) => { if (dragging.current === event.pointerId) select(event); }}
      onPointerUp={(event) => { if (dragging.current === event.pointerId) select(event); dragging.current = null; }}
      onPointerLeave={() => { dragging.current = null; }}>
      <planeGeometry args={[trackWidth + 0.05, 0.04]} />
      <meshBasicMaterial transparent opacity={0} depthWrite={false} />
    </mesh>
    {TIME_SCALES.map((value, index) => <PanelText key={value} position={[xAt(index), -0.02]}
      width={0.056} height={0.023} fontSize={0.013} lines={[`${value}倍`]} align="center" />)}
  </group>;
}
