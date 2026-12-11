import { BackSide } from 'three';
import { BigBangEffect } from '../../scene/BigBangEffect';
import { PanelButton } from './PanelParts';
import { usePanelPlacement } from './usePanelPlacement';
import type { XrPanelAction } from './XrFlowPanel';

export function XrBigBang({ modeAction, onComplete }: { modeAction: XrPanelAction; onComplete: () => void }) {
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
      <PanelButton position={[-0.124, -0.23]} width={0.23} height={0.05}
        label={modeAction.label} onPress={modeAction.run} disabled={modeAction.disabled} active={modeAction.active} />
      <PanelButton position={[0.124, -0.23]} width={0.23} height={0.05} label="スキップ" onPress={onComplete} />
    </group>
  );
}
