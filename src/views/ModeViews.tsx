import { OrbitControls } from '@react-three/drei';
import { type ThreeEvent, useFrame, useThree } from '@react-three/fiber';
import { useXR } from '@react-three/xr';
import { type ComponentRef, type ReactNode, type RefObject, useLayoutEffect, useMemo, useRef } from 'react';
import type { Camera, Group } from 'three';
import type { Vec3 } from '../types';
import { useDeviceOrientationCamera } from './pseudoAr';
import type { ViewMode } from './viewMode';

// モードごとの見せ方。宇宙そのもの（children）はどのモードでも同じものを使い、
// ここでは視点の動かし方・背景・宇宙を置く場所（主星の位置）だけを切り替える。
// PC・スマホの恒星の置き方は、こうすけの #63（恒星の配置）から移した。

/** Quest で宇宙を置く場所（床から 1.2m、正面に 0.8m）。単位は m。Quest では恒星をここに自動で置く。
 *  主星をつまんで、上下（xrHeight）と左右（xrSide）に動かせる */
const XR_UNIVERSE_POSITION: Vec3 = [0, 1.2, -0.8];

/** Quest で宇宙を置く、はじめの高さ（m） */
export const XR_DEFAULT_HEIGHT = XR_UNIVERSE_POSITION[1];

/** 宇宙をはじめの場所から水平にずらす量（m） */
export type HorizontalOffset = { x: number; z: number };

const SPACE_COLOR = '#05060f';

/** PC でまだ主星を置いていないときの原点 */
const DEFAULT_ORIGIN: Vec3 = [0, 0, 0];
/** PC の初期視点（主星からの相対位置、m） */
const PC_CAMERA_OFFSET: Vec3 = [0, 3, 6];
/** PC で主星に近づける最小距離（m）。最大半径の恒星（0.15m）の内側に入らず、内側の惑星も拡大できる */
const PC_MIN_DISTANCE = 0.4;
/** PC で主星から離れられる最大距離（m）。飛び出し距離（10m）まで見渡せる */
const PC_MAX_DISTANCE = 24;

type ModeViewProps = {
  mode: ViewMode;
  /** Quest で宇宙を置く高さ（m）。主星をつまんで動かすと変わる（PinchToMove） */
  xrHeight: RefObject<number>;
  /** Quest で宇宙をはじめの場所から水平にずらす量（m）。主星をつまんで左右に動かすと変わる（PinchToMove） */
  xrSide: RefObject<HorizontalOffset>;
  /** PC・スマホで主星を置いた場所（m）。まだ置いていなければ null（宇宙は描かない） */
  origin: Vec3 | null;
  /** PC で床をクリックしたとき、その場所に主星を置く */
  onPlace: (position: Vec3) => void;
  /** スマホで向きセンサーを使えるか */
  orientationEnabled: boolean;
  children: ReactNode;
};

export function ModeView({ mode, xrHeight, xrSide, origin, onPlace, orientationEnabled, children }: ModeViewProps) {
  if (mode === 'xr') return <XrView height={xrHeight} side={xrSide}>{children}</XrView>;
  if (mode === 'pseudo-ar') {
    return (
      <PseudoArView origin={origin} orientationEnabled={orientationEnabled}>
        {children}
      </PseudoArView>
    );
  }
  return (
    <PcView origin={origin} onPlace={onPlace}>
      {children}
    </PcView>
  );
}

/** 主星を置いた場所に宇宙を置く。まだ置いていなければ何も描かない */
function AtOrigin({ origin, children }: { origin: Vec3 | null; children: ReactNode }) {
  return origin ? <group position={origin}>{children}</group> : null;
}

/** PC：床をクリックして主星を置き、主星（原点）を中心にマウスで回転・拡大縮小する（#36） */
function PcView({ origin, onPlace, children }: { origin: Vec3 | null; onPlace: (p: Vec3) => void; children: ReactNode }) {
  const camera = useThree((s) => s.camera);
  const controlsRef = useRef<ComponentRef<typeof OrbitControls>>(null);
  const previousView = useRef<{ camera: Camera; target: Vec3 } | null>(null);
  const [targetX, targetY, targetZ] = origin ?? DEFAULT_ORIGIN;
  const target = useMemo<Vec3>(() => [targetX, targetY, targetZ], [targetX, targetY, targetZ]);

  useLayoutEffect(() => {
    const prev = previousView.current;
    if (!prev || prev.camera !== camera) {
      camera.up.set(0, 1, 0);
      camera.position.set(
        targetX + PC_CAMERA_OFFSET[0],
        targetY + PC_CAMERA_OFFSET[1],
        targetZ + PC_CAMERA_OFFSET[2],
      );
    } else {
      camera.position.x += targetX - prev.target[0];
      camera.position.y += targetY - prev.target[1];
      camera.position.z += targetZ - prev.target[2];
    }
    previousView.current = { camera, target: [targetX, targetY, targetZ] };

    if (controlsRef.current) {
      controlsRef.current.target.set(targetX, targetY, targetZ);
      controlsRef.current.update();
    } else {
      camera.lookAt(targetX, targetY, targetZ);
    }
  }, [camera, targetX, targetY, targetZ]);

  const placeFromClick = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    if (event.delta > 2) return; // 視点を回すためのドラッグでは置かない
    onPlace([event.point.x, 0, event.point.z]);
  };

  return (
    <>
      <ambientLight intensity={0.5} />
      <directionalLight position={[3, 4, 5]} intensity={1.5} />
      <OrbitControls
        ref={controlsRef}
        makeDefault
        target={target}
        enableRotate
        enableZoom
        enablePan={false}
        enableDamping
        minDistance={PC_MIN_DISTANCE}
        maxDistance={PC_MAX_DISTANCE}
      />
      {!origin && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} onClick={placeFromClick}>
          <planeGeometry args={[20, 20]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      )}
      <gridHelper args={[10, 20, '#52698e', '#263755']} position={[0, -0.02, 0]} />
      <AtOrigin origin={origin}>{children}</AtOrigin>
    </>
  );
}

/**
 * スマホ（疑似AR）：背景は透明にして、後ろのカメラ映像（App の video）を見せる。
 * 端末の向きでカメラを回す。主星は画面中央の照準（App のボタン）で置く
 */
function PseudoArView({ origin, orientationEnabled, children }: { origin: Vec3 | null; orientationEnabled: boolean; children: ReactNode }) {
  const camera = useThree((s) => s.camera);
  useLayoutEffect(() => {
    camera.position.set(0, 0, 4);
    camera.lookAt(0, 0, 0);
  }, [camera]);
  useDeviceOrientationCamera(camera, orientationEnabled);

  return (
    <>
      <ambientLight intensity={0.5} />
      <directionalLight position={[3, 4, 5]} intensity={1.5} />
      <AtOrigin origin={origin}>{children}</AtOrigin>
    </>
  );
}

/** Quest（AR）：AR に入ったら背景を描かず、部屋に宇宙を重ねる（#40） */
function XrView({ height, side, children }: { height: RefObject<number>; side: RefObject<HorizontalOffset>; children: ReactNode }) {
  const session = useXR((s) => s.session);
  const inAr = useXR((s) => s.mode) === 'immersive-ar';
  const group = useRef<Group>(null);
  // 高さと左右のずれは毎フレーム ref から読む（つまんで動かしている間、画面を作り直さずに済むように）
  useFrame(() => {
    if (!group.current) return;
    group.current.position.y = height.current;
    group.current.position.x = XR_UNIVERSE_POSITION[0] + side.current.x;
    group.current.position.z = XR_UNIVERSE_POSITION[2] + side.current.z;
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
