import { useFrame } from '@react-three/fiber';
import { useRef, useState, type RefObject } from 'react';
import type { Mesh } from 'three';
import { toMeters } from '../config';
import { stepSimulation, type SimulationState } from '../physics/simulation';
import { Explosion } from '../scene/Explosion';
import type { SimEvent, Universe } from '../types';

// 宇宙を動かして描く（仮）。
// 天体の見た目は①の #28（恒星と惑星の描画）ができたら置き換える。
// 再生の状態（simRef・playing）は App が持つので、モードを切り替えても消えない。

type Props = {
  universe: Universe;
  simRef: RefObject<SimulationState>;
  playing: boolean;
  timeScale?: number;
  onEvents?: (events: SimEvent[]) => void;
};

export function UniverseScene({ universe, simRef, playing, timeScale = 1, onEvents }: Props) {
  const meshes = useRef<Record<string, Mesh | null>>({});
  const nextExplosionId = useRef(0);
  const [explosions, setExplosions] = useState<{ id: number; position: SimEvent['position'] }[]>([]);

  useFrame((_, delta) => {
    if (simRef.current.elapsedTime === 0 && explosions.length > 0) {
      setExplosions([]);
    }

    // ②の stepSimulation で進める（重力・衝突・飲み込み・飛び出し・早送り倍率）
    if (playing) {
      const { nextState, newEvents } = stepSimulation(simRef.current, universe.bodies, delta, timeScale);
      simRef.current = nextState;
      const collisions = newEvents
        .filter((event) => event.type === 'collision')
        .map(({ position }) => ({ id: nextExplosionId.current++, position }));
      if (collisions.length > 0) {
        setExplosions((current) => [...current, ...collisions]);
      }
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
      {explosions.map(({ id, position }) => (
        <Explosion
          key={id}
          position={position}
          onComplete={() => setExplosions((current) => current.filter((effect) => effect.id !== id))}
        />
      ))}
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
