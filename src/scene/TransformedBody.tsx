import { AdditiveBlending, DoubleSide } from 'three';
import type { SpecialEventType } from '../types';

export function TransformedBody({ transformation }: { transformation: SpecialEventType }) {
  if (transformation === 'ignite') {
    return (
      <group>
        <mesh>
          <sphereGeometry args={[1, 32, 24]} />
          <meshBasicMaterial color="#ffbe65" toneMapped={false} />
        </mesh>
        <mesh scale={1.14} raycast={() => {}}>
          <sphereGeometry args={[1, 24, 16]} />
          <meshBasicMaterial color="#ff862e" transparent opacity={0.32} depthWrite={false}
            blending={AdditiveBlending} toneMapped={false} />
        </mesh>
      </group>
    );
  }

  return (
    <group>
      <mesh>
        <sphereGeometry args={[1, 32, 24]} />
        <meshBasicMaterial color="#050309" toneMapped={false} />
      </mesh>
      <mesh rotation={[-Math.PI / 3, 0, 0.25]} raycast={() => {}}>
        <ringGeometry args={[1.08, 1.7, 48]} />
        <meshBasicMaterial color="#fa883d" side={DoubleSide} toneMapped={false} />
      </mesh>
    </group>
  );
}
