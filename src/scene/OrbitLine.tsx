import { useMemo } from 'react';
import { Line } from '@react-three/drei';
import { toMeters } from '../config';

type OrbitLineProps = {
  distance: number;
  color?: string;
  highlighted?: boolean;
};

export function OrbitLine({
  distance,
  color = '#64748b',
  highlighted = false,
}: OrbitLineProps) {
  const points = useMemo(() => {
    const r = toMeters(distance);
    const segments = 128;
    const pts: [number, number, number][] = [];
    for (let i = 0; i <= segments; i++) {
      const theta = (i / segments) * Math.PI * 2;
      pts.push([r * Math.cos(theta), 0, -r * Math.sin(theta)]);
    }
    return pts;
  }, [distance]);

  if (distance <= 0) return null;

  return (
    <Line
      points={points}
      color={highlighted ? '#38bdf8' : color}
      lineWidth={highlighted ? 1.6 : 0.8}
      transparent
      opacity={highlighted ? 0.65 : 0.24}
    />
  );
}