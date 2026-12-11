import { useFrame } from '@react-three/fiber';
import { useRef, useState, type RefObject } from 'react';
import type { Group } from 'three';
import type { BodyModelId } from '../bodyModels';
import { toMeters } from '../config';
import { stepSimulation, type SimulationState } from '../physics/simulation';
import { Body } from '../scene/Body';
import { Explosion } from '../scene/Explosion';
import type { SimEvent, Universe } from '../types';

// 再生の状態（simRef・playing）は App が持つので、モードを切り替えても消えない。

type Props = {
  universe: Universe;
  simRef: RefObject<SimulationState>;
  playing: boolean;
  timeScale?: number;
  onEvents?: (events: SimEvent[]) => void;
  onModelError: (model: BodyModelId) => void;
};

export function UniverseScene({ universe, simRef, playing, timeScale = 1, onEvents, onModelError }: Props) {
  const bodyGroups = useRef<Record<string, Group | null>>({});
  const nextExplosionId = useRef(0);
  const lastElapsed = useRef(simRef.current.elapsedTime);
  const [explosions, setExplosions] = useState<{ id: number; position: SimEvent['position'] }[]>([]);

  useFrame((_, delta) => {
    if (simRef.current.elapsedTime < lastElapsed.current && explosions.length > 0) {
      setExplosions([]);
    }
    lastElapsed.current = simRef.current.elapsedTime;

    // ②の stepSimulation で進める（重力・衝突・飲み込み・飛び出し・早送り倍率）
    if (playing) {
      const { nextState, newEvents } = stepSimulation(simRef.current, universe.bodies, delta, timeScale);
      simRef.current = nextState;
      lastElapsed.current = nextState.elapsedTime;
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
      const group = bodyGroups.current[body.id];
      if (!group) continue;
      group.visible = body.alive;
      group.position.set(toMeters(body.position[0]), toMeters(body.position[1]), toMeters(body.position[2]));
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
        <Body
          key={body.id}
          body={body}
          ref={(group) => void (bodyGroups.current[body.id] = group)}
          onModelError={onModelError}
        />
      ))}
    </>
  );
}
