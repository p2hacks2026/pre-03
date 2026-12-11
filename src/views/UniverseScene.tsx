import { useFrame } from '@react-three/fiber';
import { useRef, type RefObject } from 'react';
import type { Mesh } from 'three';
import { toMeters } from '../config';
import { stepSimulation, type SimulationState } from '../physics/simulation';
import type { SimEvent, Universe } from '../types';

// 宇宙を動かして描く（仮）。
// 天体の見た目は①の #28（恒星と惑星の描画）ができたら置き換える。
// 再生の状態（simRef・playing）は App が持つので、モードを切り替えても消えない。

type Props = {
  universe: Universe;
  simRef: RefObject<SimulationState>;
  playing: boolean;
  /** 宇宙全体の速さの倍率（Quest でつまんでひねると変わる。DialToSpeed）。ないときは 1 */
  timeScale?: RefObject<number>;
  onEvents?: (events: SimEvent[]) => void;
};

export function UniverseScene({ universe, simRef, playing, timeScale, onEvents }: Props) {
  const meshes = useRef<Record<string, Mesh | null>>({});

  useFrame((_, delta) => {
    // ②の stepSimulation で進める（重力・衝突・飲み込み・飛び出し。1フレームの上限もこの中で決めている）
    if (playing) {
      const { nextState, newEvents } = stepSimulation(simRef.current, universe.bodies, delta, timeScale?.current ?? 1);
      simRef.current = nextState;
      if (newEvents.length > 0) {
        onEvents?.(newEvents);
      }
    }
    for (const body of simRef.current.bodies) {
      const mesh = meshes.current[body.id];
      if (!mesh) continue;
      mesh.visible = body.alive;
      mesh.position.set(toMeters(body.position[0]), toMeters(body.position[1]), toMeters(body.position[2]));
    }
  });

  return (
    <>
      <ambientLight intensity={0.2} />
      {universe.bodies.map((body) => (
        <mesh key={body.id} ref={(m) => void (meshes.current[body.id] = m)}>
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
