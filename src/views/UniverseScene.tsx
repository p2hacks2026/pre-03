import { useFrame } from '@react-three/fiber';
import { useRef, type RefObject } from 'react';
import type { Group } from 'three';
import type { BodyModelId } from '../bodyModels';
import { toMeters } from '../config';
import { lineLayout } from '../core/layout';
import { stepSimulation, type SimulationState } from '../physics/simulation';
import { Body } from '../scene/Body';
import type { Universe, Vec3 } from '../types';

// 再生の状態（simRef・playing）は App が持つので、モードを切り替えても消えない。

type Props = {
  universe: Universe;
  simRef: RefObject<SimulationState>;
  editing: boolean;
  playing: boolean;
  onModelError: (model: BodyModelId) => void;
};

function positionInMeters([x, y, z]: Vec3): Vec3 {
  return [toMeters(x), toMeters(y), toMeters(z)];
}

export function UniverseScene({ universe, simRef, editing, playing, onModelError }: Props) {
  const bodyGroups = useRef<Record<string, Group | null>>({});
  const editPositions = editing ? lineLayout(universe.bodies) : null;

  useFrame((_, delta) => {
    if (editing) return;

    // ②の stepSimulation で進める（重力・衝突・飲み込み・飛び出し。1フレームの上限もこの中で決めている）
    if (playing) simRef.current = stepSimulation(simRef.current, universe.bodies, delta).nextState;
    for (const body of simRef.current.bodies) {
      const group = bodyGroups.current[body.id];
      if (!group) continue;
      group.visible = body.alive;
      group.position.set(...positionInMeters(body.position));
    }
  });

  return (
    <>
      <ambientLight intensity={0.2} />
      {universe.bodies.map((body) => (
        <Body
          key={body.id}
          body={body}
          onModelError={onModelError}
          ref={(group) => void (bodyGroups.current[body.id] = group)}
          position={editPositions ? positionInMeters(editPositions[body.id]) : undefined}
          visible={editing ? true : undefined}
        />
      ))}
    </>
  );
}
