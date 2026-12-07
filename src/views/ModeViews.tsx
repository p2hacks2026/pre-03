import { OrbitControls } from '@react-three/drei';
import { useXR } from '@react-three/xr';
import type { ReactNode } from 'react';
import type { ViewMode } from './viewMode';

// モードごとの見せ方。宇宙そのもの（children）はどのモードでも同じものを使い、
// ここでは視点の動かし方・背景・置く場所だけを切り替える。

/** Quest で宇宙を置く場所（床から 1.2m、正面に 0.8m）。単位は m */
const XR_UNIVERSE_POSITION: [number, number, number] = [0, 1.2, -0.8];

const SPACE_COLOR = '#05060f';

export function ModeView({ mode, children }: { mode: ViewMode; children: ReactNode }) {
  if (mode === 'xr') return <XrView>{children}</XrView>;
  if (mode === 'pseudo-ar') return <PseudoArView>{children}</PseudoArView>;
  return <PcView>{children}</PcView>;
}

/** PC：マウスで視点を回す（視点の操作は #36 で作り込む） */
function PcView({ children }: { children: ReactNode }) {
  return (
    <>
      <color attach="background" args={[SPACE_COLOR]} />
      <OrbitControls makeDefault enablePan={false} minDistance={0.5} maxDistance={8} />
      {children}
    </>
  );
}

/**
 * スマホ（疑似AR）：今は仮。①が #37（カメラ映像の背景）・#38（見回し）・#39（正面に戻す）をここに入れる
 */
function PseudoArView({ children }: { children: ReactNode }) {
  return (
    <>
      <color attach="background" args={[SPACE_COLOR]} />
      <OrbitControls makeDefault enablePan={false} minDistance={0.5} maxDistance={8} />
      {children}
    </>
  );
}

/** Quest（AR）：AR に入ったら背景を描かず、部屋に宇宙を重ねる（#40） */
function XrView({ children }: { children: ReactNode }) {
  const session = useXR((s) => s.session);
  const inAr = useXR((s) => s.mode) === 'immersive-ar';
  return (
    <>
      {!inAr && <color attach="background" args={[SPACE_COLOR]} />}
      {!session && <OrbitControls makeDefault enablePan={false} target={XR_UNIVERSE_POSITION} />}
      <group position={XR_UNIVERSE_POSITION}>{children}</group>
    </>
  );
}
