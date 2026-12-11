import { BackSide } from 'three';
import { BigBangEffect } from '../../scene/BigBangEffect';
import { usePanelPlacement } from './usePanelPlacement';

export function XrBigBang({ onComplete }: { onComplete: () => void }) {
  const group = usePanelPlacement();

  return (
    <group ref={group} name="xr-big-bang">
      {/* 透過ARの背景を、演出中だけ視界全体で覆う。 */}
      <mesh frustumCulled={false} renderOrder={-1}>
        <sphereGeometry args={[4, 24, 16]} />
        <meshBasicMaterial color="#000" side={BackSide} depthTest={false} depthWrite={false} toneMapped={false} />
      </mesh>
      <group position={[0, 0.07, 0]}>
        <BigBangEffect radius={0.74} onComplete={onComplete} />
      </group>
    </group>
  );
}
