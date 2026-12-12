import { useFrame, useThree } from '@react-three/fiber';
import { isXRInputSourceState } from '@react-three/xr';
import { useRef, useState, type RefObject } from 'react';
import type { Group } from 'three';
import type { BodyModelId } from '../bodyModels';
import { toMeters } from '../config';
import { hasBlackHoleSwallowedAll } from '../endingCredits';
import { stepSimulation, type SimulationState } from '../physics/simulation';
import { Body } from '../scene/Body';
import { Explosion } from '../scene/Explosion';
import type { SimEvent, Universe } from '../types';
import { bodyEditPosition, type BodyEditPlacement } from './DraftBody';

// 再生の状態（simRef・playing）は App が持つので、モードを切り替えても消えない。

type Props = {
  universe: Universe;
  simRef: RefObject<SimulationState>;
  playing: boolean;
  timeScale?: number;
  onEvents?: (events: SimEvent[]) => void;
  onEnding?: () => void;
  onSelectBody?: (id: string, placement: BodyEditPlacement) => void;
  onModelError: (model: BodyModelId) => void;
};

function transformationsOf(state: SimulationState) {
  return new Map(state.bodies.map(({ id, transformation }) => [id, transformation]));
}

export function UniverseScene({ universe, simRef, playing, timeScale = 1, onEvents, onEnding, onModelError, onSelectBody }: Props) {
  const bodyGroups = useRef<Record<string, Group | null>>({});
  const camera = useThree((state) => state.camera);
  const nextExplosionId = useRef(0);
  const lastElapsed = useRef(simRef.current.elapsedTime);
  const lastSimulation = useRef(simRef.current);
  const endingNotified = useRef(false);
  const [transformations, setTransformations] = useState(() => transformationsOf(simRef.current));
  const [explosions, setExplosions] = useState<{ id: number; position: SimEvent['position'] }[]>([]);

  useFrame((_, delta) => {
    let refreshTransformations = lastSimulation.current !== simRef.current;
    if (simRef.current.elapsedTime < lastElapsed.current || refreshTransformations) {
      endingNotified.current = false;
    }
    if (simRef.current.elapsedTime < lastElapsed.current && explosions.length > 0) {
      setExplosions([]);
    }
    lastElapsed.current = simRef.current.elapsedTime;

    // ②の stepSimulation で進める（重力・衝突・飲み込み・飛び出し・早送り倍率）
    if (playing) {
      const { nextState, newEvents } = stepSimulation(simRef.current, universe.bodies, delta, timeScale);
      simRef.current = nextState;
      lastElapsed.current = nextState.elapsedTime;
      refreshTransformations ||= newEvents.some(({ type }) => type === 'ignite' || type === 'blackhole');
      const collisions = newEvents
        .filter((event) => event.type === 'collision')
        .map(({ position }) => ({ id: nextExplosionId.current++, position }));
      if (collisions.length > 0) {
        setExplosions((current) => [...current, ...collisions]);
      }
      if (newEvents.length > 0) {
        onEvents?.(newEvents);
      }
      if (!endingNotified.current && hasBlackHoleSwallowedAll(nextState)) {
        endingNotified.current = true;
        onEnding?.();
      }
    }
    if (refreshTransformations) setTransformations(transformationsOf(simRef.current));
    lastSimulation.current = simRef.current;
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
          transformation={transformations.get(body.id)}
          ref={(group) => void (bodyGroups.current[body.id] = group)}
          onModelError={onModelError}
          onClick={onSelectBody && ((event) => {
            // XRのつまみとコントローラーは同じclickを発生させる。手の選択はPokeToSelectに任せる。
            const source = 'pointerState' in event ? event.pointerState : undefined;
            const native = event.nativeEvent;
            const canSelect = isXRInputSourceState(source)
              ? source.type === 'controller'
              : native instanceof MouseEvent && (!('pointerType' in native) || native.pointerType === 'mouse');
            if (!canSelect) return;
            const group = bodyGroups.current[body.id];
            if (!group?.parent || !group.visible || event.delta > 4) return;
            event.stopPropagation();
            onSelectBody(body.id, {
              from: [group.position.x, group.position.y, group.position.z],
              position: bodyEditPosition(group.parent, camera),
            });
          })}
        />
      ))}
    </>
  );
}
