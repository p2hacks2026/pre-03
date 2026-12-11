import { Clone, useGLTF } from '@react-three/drei';
import { Suspense, type Ref } from 'react';
import type { Group } from 'three';
import { toMeters } from '../config';
import type { CelestialBody, Vec3 } from '../types';

type BodyProps = {
  body: CelestialBody;
  position?: Vec3;
  visible?: boolean;
  ref?: Ref<Group>;
};

/** 外部モデルに差し替える場合も、中心を原点に置き、半径を 1 にそろえる。 */
function BodyModel({ kind, color }: Pick<CelestialBody, 'kind' | 'color'>) {
  return (
    <mesh>
      <sphereGeometry args={[1, 32, 32]} />
      {kind === 'star' ? (
        <meshBasicMaterial color={color} toneMapped={false} />
      ) : (
        <meshStandardMaterial color={color} />
      )}
    </mesh>
  );
}

function MoonModel() {
  const { scene } = useGLTF(`${import.meta.env.BASE_URL}models/moos.glb`);
  return <Clone object={scene} />;
}

/** position はシーン内のメートル座標。 */
export function Body({ body, position, visible, ref }: BodyProps) {
  return (
    <group ref={ref} position={position} visible={visible}>
      <group scale={toMeters(body.radius)}>
        {body.model === 'moon' ? (
          <Suspense fallback={<BodyModel kind={body.kind} color={body.color} />}>
            <MoonModel />
          </Suspense>
        ) : (
          <BodyModel kind={body.kind} color={body.color} />
        )}
      </group>
      {body.kind === 'star' && <pointLight intensity={3} distance={0} decay={0} />}
    </group>
  );
}
