import { OrbitControls } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useXR } from '@react-three/xr';
import { useRef, type ReactNode, type RefObject } from 'react';
import type { Group } from 'three';
import type { ViewMode } from './viewMode';

// モードごとの見せ方。宇宙そのもの（children）はどのモードでも同じものを使い、
// ここでは視点の動かし方・背景・置く場所だけを切り替える。

/** Quest で宇宙を置く場所（床から 1.2m、正面に 0.8m）。単位は m。高さは主星をつまんで上下に動かせる（xrHeight） */
const XR_UNIVERSE_POSITION: [number, number, number] = [0, 1.2, -0.8];

/** Quest で宇宙を置く、はじめの高さ（m） */
export const XR_DEFAULT_HEIGHT = XR_UNIVERSE_POSITION[1];

const SPACE_COLOR = '#05060f';

type ModeViewProps = {
  mode: ViewMode;
  /** Quest で宇宙を置く高さ（m）。主星をつまんで動かすと変わる（PinchToMove） */
  xrHeight: RefObject<number>;
  children: ReactNode;
};

export function ModeView({ mode, xrHeight, children }: ModeViewProps) {
  if (mode === 'xr') return <XrView height={xrHeight}>{children}</XrView>;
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
function XrView({ height, children }: { height: RefObject<number>; children: ReactNode }) {
  const session = useXR((s) => s.session);
  const inAr = useXR((s) => s.mode) === 'immersive-ar';
  const group = useRef<Group>(null);
  // 高さは毎フレーム ref から読む（つまんで動かしている間、画面を作り直さずに済むように）
  useFrame(() => {
    if (group.current) group.current.position.y = height.current;
  });
  return (
    <>
      {!inAr && <color attach="background" args={[SPACE_COLOR]} />}
      {!session && <OrbitControls makeDefault enablePan={false} target={XR_UNIVERSE_POSITION} />}
      <group ref={group} position={XR_UNIVERSE_POSITION}>
        {children}
      </group>
    </>
  );
}
