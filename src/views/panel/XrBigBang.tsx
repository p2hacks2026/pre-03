import { useEffect, useRef } from 'react';
import { BackSide, SRGBColorSpace, VideoTexture, type MeshBasicMaterial } from 'three';
import { playBigBang } from '../../bigBangVideo';
import { usePanelPlacement } from './usePanelPlacement';

const videoWidth = 0.9;
const videoHeight = videoWidth * 9 / 16;

export function XrBigBang({ onComplete }: { onComplete: () => void }) {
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
    </group>
  );
}
