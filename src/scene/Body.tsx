import { Clone, useGLTF } from '@react-three/drei';
import { Suspense, type Ref } from 'react';
import type { Group } from 'three';
import { isBodyModelId, type BodyModelId } from '../bodyModels';
import { toMeters } from '../config';
import type { CelestialBody, Vec3 } from '../types';

type BodyProps = {
  body: CelestialBody;
  position?: Vec3;
  visible?: boolean;
  ref?: Ref<Group>;
};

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

function ExternalBodyModel({ model }: { model: BodyModelId }) {
  const { scene } = useGLTF(`${import.meta.env.BASE_URL}models/${model}.glb`);
  // 書き出したモデルの本体は直径 1。半径 1 にそろえてから天体の半径で拡大する。
  return <Clone object={scene} scale={2} />;
}

/** position はシーン内のメートル座標。 */
export function Body({ body, position, visible, ref }: BodyProps) {
  const model = body.model && isBodyModelId(body.model) ? body.model : undefined;
  const sphere = <BodyModel kind={body.kind} color={body.color} />;

  return (
    <group ref={ref} position={position} visible={visible}>
      <group scale={toMeters(body.radius)}>
        {model ? (
          <Suspense fallback={sphere}>
            <ExternalBodyModel model={model} />
          </Suspense>
        ) : (
          sphere
        )}
      </group>
      {body.kind === 'star' && <pointLight intensity={3} distance={0} decay={0} />}
    </group>
  );
}
