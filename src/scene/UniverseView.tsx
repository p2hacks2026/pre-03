import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, Stars } from '@react-three/drei';
import * as THREE from 'three';
import type { ComponentRef } from 'react';
import type { CelestialBody, SimBody, Vec3 } from '../types';
import { GM_SUN, toMeters } from '../config';
import { Body } from './Body';
import { OrbitLine } from './OrbitLine';
import { SpaceEffects } from './SpaceEffects';

type UniverseViewProps = {
  bodies: CelestialBody[];
  /** 計算担当（②）からリアルタイム座標を受け取る場合に渡す */
  simBodies?: SimBody[];
  /** true = 編集時の一列表示（No.13）、false = 公転再生 */
  lineupMode?: boolean;
  isPlaying?: boolean;
  timeScale?: number;
  showOrbits?: boolean;
  showLabels?: boolean;
  selectedBodyId?: string | null;
  cameraResetTrigger?: number;
  onSelectBody?: (body: CelestialBody | null) => void;
};

const DEFAULT_CAMERA_POS = new THREE.Vector3(0, 1.55, 2.35);

export function UniverseView({
  bodies,
  simBodies,
  lineupMode = false,
  isPlaying = true,
  timeScale = 1,
  showOrbits = true,
  showLabels = true,
  selectedBodyId = null,
  cameraResetTrigger = 0,
  onSelectBody,
}: UniverseViewProps) {
  const controlsRef = useRef<ComponentRef<typeof OrbitControls>>(null);
  const { camera } = useThree();

  // 各天体の現在角度（ラジアン）を保持
  const anglesRef = useRef<Record<string, number>>({});
  const positionsRef = useRef<Record<string, Vec3>>({});

  // 主星（先頭の恒星）の質量を取得
  const primaryStarMass = useMemo(() => {
    const star = bodies.find((b) => b.kind === 'star');
    return star ? star.mass : 1;
  }, [bodies]);

  // 天体リスト初期化時に初期角度を散らす（太陽系らしく立体的に見せる）
  useEffect(() => {
    bodies.forEach((b, idx) => {
      if (anglesRef.current[b.id] === undefined) {
        anglesRef.current[b.id] = idx === 0 ? 0 : idx * 0.85;
      }
    });
  }, [bodies]);

  // カメラ全体リセット
  useEffect(() => {
    if (cameraResetTrigger === 0) return;
    camera.position.copy(DEFAULT_CAMERA_POS);
    if (controlsRef.current) {
      controlsRef.current.target.set(0, 0, 0);
      controlsRef.current.update();
    }
  }, [cameraResetTrigger, camera]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05) * (isPlaying ? timeScale : 0);

    bodies.forEach((body) => {
      if (body.distance <= 0) {
        positionsRef.current[body.id] = [0, 0, 0];
        return;
      }

      if (lineupMode) {
        // 一列表示（No.13）：+X方向に並ぶ
        anglesRef.current[body.id] = 0;
        positionsRef.current[body.id] = [body.distance, 0, 0];
        return;
      }

      // ケプラーの第3法則に基づく角速度 ω = sqrt(GM / r^3) * speedRatio
      const omega =
        Math.sqrt((GM_SUN * primaryStarMass) / Math.pow(body.distance, 3)) *
        body.speedRatio;
      const nextAngle = (anglesRef.current[body.id] ?? 0) + omega * dt;
      anglesRef.current[body.id] = nextAngle;

      // 上から見て反時計回り（[r cosθ, 0, -r sinθ]）
      positionsRef.current[body.id] = [
        body.distance * Math.cos(nextAngle),
        0,
        -body.distance * Math.sin(nextAngle),
      ];
    });

    // 選択中の天体があればカメラの注視点を滑らかに追従させる
    if (selectedBodyId && controlsRef.current) {
      const simMatch = simBodies?.find((s) => s.id === selectedBodyId);
      const pos = simMatch
        ? simMatch.position
        : positionsRef.current[selectedBodyId];
      if (pos) {
        const targetMeters = new THREE.Vector3(
          toMeters(pos[0]),
          toMeters(pos[1]),
          toMeters(pos[2])
        );
        controlsRef.current.target.lerp(targetMeters, 0.12);
        controlsRef.current.update();
      }
    }
  });

  // 外部計算結果（SimBody）があればそちらを優先、なければ自律公転座標を使用
  const resolvedBodies = bodies
    .map((body) => {
      if (simBodies) {
        const sim = simBodies.find((s) => s.id === body.id);
        if (!sim || !sim.alive) return null;
        return { body, position: sim.position };
      }
      const fallbackPos: Vec3 = lineupMode
        ? [body.distance, 0, 0]
        : positionsRef.current[body.id] ?? [body.distance, 0, 0];
      return { body, position: fallbackPos };
    })
    .filter((item): item is { body: CelestialBody; position: Vec3 } => item !== null);

  return (
    <>
      <color attach="background" args={['#03050a']} />
      <ambientLight intensity={0.14} />
      <Stars radius={40} depth={50} count={3500} factor={3} fade speed={0.4} />

      {/* 公転軌道リング */}
      {showOrbits &&
        !lineupMode &&
        bodies.map((body) => (
          <OrbitLine
            key={`orbit-${body.id}`}
            distance={body.distance}
            color={body.color}
            highlighted={selectedBodyId === body.id}
          />
        ))}

      {/* 各天体の描画 */}
      {resolvedBodies.map(({ body, position }) => (
        <BodyWithLiveRef
          key={body.id}
          body={body}
          staticPosition={position}
          positionsRef={simBodies ? undefined : positionsRef}
          selected={selectedBodyId === body.id}
          showLabel={showLabels}
          onSelect={(b) =>
            onSelectBody?.(selectedBodyId === b.id ? null : b)
          }
        />
      ))}

      <OrbitControls
        ref={controlsRef}
        makeDefault
        enableDamping
        dampingFactor={0.07}
        minDistance={0.12}
        maxDistance={12}
      />

      <SpaceEffects />
    </>
  );
}

/** 60fpsの公転座標をReact再レンダリングなしで毎フレーム反映するラッパー */
function BodyWithLiveRef({
  body,
  staticPosition,
  positionsRef,
  selected,
  showLabel,
  onSelect,
}: {
  body: CelestialBody;
  staticPosition: Vec3;
  positionsRef?: React.MutableRefObject<Record<string, Vec3>>;
  selected: boolean;
  showLabel: boolean;
  onSelect: (body: CelestialBody) => void;
}) {
  const wrapperRef = useRef<THREE.Group>(null);

  useFrame(() => {
    if (!positionsRef || !wrapperRef.current) return;
    const live = positionsRef.current[body.id];
    if (live) {
      wrapperRef.current.position.set(
        toMeters(live[0]),
        toMeters(live[1]),
        toMeters(live[2])
      );
    }
  });

  // positionsRefを使う場合は二重移動を防ぐためBodyには[0,0,0]を渡す
  if (positionsRef) {
    return (
      <group
        ref={wrapperRef}
        position={[
          toMeters(staticPosition[0]),
          toMeters(staticPosition[1]),
          toMeters(staticPosition[2]),
        ]}
      >
        <Body
          body={body}
          position={[0, 0, 0]}
          selected={selected}
          showLabel={showLabel}
          onSelect={onSelect}
        />
      </group>
    );
  }

  return (
    <Body
      body={body}
      position={staticPosition}
      selected={selected}
      showLabel={showLabel}
      onSelect={onSelect}
    />
  );
}
