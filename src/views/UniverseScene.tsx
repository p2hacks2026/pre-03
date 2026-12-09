import { useFrame } from '@react-three/fiber';
import { useRef, type RefObject } from 'react';
import type { Mesh } from 'three';
import { toMeters } from '../config';
import { lineLayout } from '../core/layout';
import { stepSimulation, type SimulationState } from '../physics/simulation';
import type { Universe, Vec3 } from '../types';

// 宇宙を動かして描く（仮）。
// 天体の見た目は①の #28（恒星と惑星の描画）ができたら置き換える。
// 再生の状態（simRef・playing）は App が持つので、モードを切り替えても消えない。

type Props = {
  universe: Universe;
  simRef: RefObject<SimulationState>;
  editing: boolean;
  playing: boolean;
};

function positionInMeters([x, y, z]: Vec3): Vec3 {
  return [toMeters(x), toMeters(y), toMeters(z)];
}

export function UniverseScene({ universe, simRef, editing, playing }: Props) {
  const meshes = useRef<Record<string, Mesh | null>>({});
  const editPositions = editing ? lineLayout(universe.bodies) : null;

  useFrame((_, delta) => {
    if (editing) return;

    // ②の stepSimulation で進める（重力・衝突・飲み込み・飛び出し。1フレームの上限もこの中で決めている）
    if (playing) simRef.current = stepSimulation(simRef.current, universe.bodies, delta).nextState;
    for (const body of simRef.current.bodies) {
      const mesh = meshes.current[body.id];
      if (!mesh) continue;
      mesh.visible = body.alive;
      mesh.position.set(...positionInMeters(body.position));
    }
  });

  return (
    <>
      <ambientLight intensity={0.2} />
      {universe.bodies.map((body) => (
        <mesh
          key={body.id}
          ref={(m) => void (meshes.current[body.id] = m)}
          position={editPositions ? positionInMeters(editPositions[body.id]) : undefined}
          visible={editing ? true : undefined}
        >
          <sphereGeometry args={[toMeters(body.radius), 32, 32]} />
          {body.kind === 'star' ? (
            <meshBasicMaterial color={body.color} />
          ) : (
            <meshStandardMaterial color={body.color} />
          )}
          {body.kind === 'star' && <pointLight intensity={3} distance={0} decay={0} />}
        </mesh>
      ))}
    </>
  );
}
