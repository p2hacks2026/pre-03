import { useEffect, useRef } from 'react';
import { BackSide, SRGBColorSpace, VideoTexture, type MeshBasicMaterial } from 'three';
import { playBigBang } from '../../bigBangVideo';
import { PanelButton } from './PanelParts';
import { usePanelPlacement } from './usePanelPlacement';
import type { XrPanelAction } from './XrFlowPanel';

const videoWidth = 0.9;
const videoHeight = videoWidth * 9 / 16;

export function XrBigBang({ modeAction, onComplete }: { modeAction: XrPanelAction; onComplete: () => void }) {
  const group = usePanelPlacement();
  const materialRef = useRef<MeshBasicMaterial>(null);

  useEffect(() => {
    const material = materialRef.current;
    if (!material) return;
    const video = document.createElement('video');
    const texture = new VideoTexture(video);
    texture.colorSpace = SRGBColorSpace;
    material.map = texture;
    material.needsUpdate = true;
    const stop = playBigBang(video, onComplete);

    return () => {
      material.map = null;
      texture.dispose();
      stop();
    };
  }, [onComplete]);

  return (
    <group ref={group} name="xr-big-bang">
      {/* 透過ARの背景を、演出中だけ視界全体で覆う。 */}
      <mesh frustumCulled={false} renderOrder={-1}>
        <sphereGeometry args={[4, 24, 16]} />
        <meshBasicMaterial color="#000" side={BackSide} depthTest={false} depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh position={[0, 0.07, 0]}>
        <planeGeometry args={[videoWidth, videoHeight]} />
        <meshBasicMaterial ref={materialRef} toneMapped={false} />
      </mesh>
      <PanelButton position={[-0.124, -0.23]} width={0.23} height={0.05}
        label={modeAction.label} onPress={modeAction.run} disabled={modeAction.disabled} active={modeAction.active} />
      <PanelButton position={[0.124, -0.23]} width={0.23} height={0.05} label="スキップ" onPress={onComplete} />
    </group>
  );
}
