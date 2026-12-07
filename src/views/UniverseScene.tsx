import { useFrame } from '@react-three/fiber';
import { useRef, type RefObject } from 'react';
import type { Mesh } from 'three';
import { toMeters } from '../config';
import { stepGravity } from '../physics/gravity';
import type { SimBody, Universe } from '../types';

// 宇宙を動かして描く（仮）。
// 天体の見た目は①の #28（恒星と惑星の描画）ができたら置き換える。
// 再生の状態（simRef・playing）は App が持つので、モードを切り替えても消えない。

/** 1フレームで進める時間の上限（秒）。タブを切り替えて戻ったときに一気に進まないように */
const MAX_FRAME_SECONDS = 0.1;

type Props = {
  universe: Universe;
  simRef: RefObject<SimBody[]>;
  playing: boolean;
};

export function UniverseScene({ universe, simRef, playing }: Props) {
  const meshes = useRef<Record<string, Mesh | null>>({});

  useFrame((_, delta) => {
    if (playing) simRef.current = stepGravity(simRef.current, Math.min(delta, MAX_FRAME_SECONDS));
    for (const body of simRef.current) {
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
