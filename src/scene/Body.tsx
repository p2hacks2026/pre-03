import { Clone, useGLTF } from '@react-three/drei';
import type { ThreeEvent } from '@react-three/fiber';
import { Component, Suspense, type ReactNode, type Ref } from 'react';
import type { Group } from 'three';
import { BODY_MODELS, isBodyModelId, type BodyModelId } from '../bodyModels';
import { toMeters } from '../config';
import type { CelestialBody, SpecialEventType } from '../types';
import { TransformedBody } from './TransformedBody';

type BodyProps = {
  body: CelestialBody;
  ref?: Ref<Group>;
  onClick?: (event: ThreeEvent<MouseEvent>) => void;
  previewRadius?: number;
  transformation?: SpecialEventType;
  onModelError: (model: BodyModelId) => void;
};

class ModelErrorBoundary extends Component<
  { fallback: ReactNode; children: ReactNode; onError: () => void },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    this.props.onError();
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function BodyModel({ kind, color, preview }: Pick<CelestialBody, 'kind' | 'color'> & { preview: boolean }) {
  return (
    <mesh>
      <sphereGeometry args={[1, 32, 32]} />
      {kind === 'star' ? (
        <meshBasicMaterial color={color} />
      ) : (
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={preview ? 0.15 : 0} />
      )}
    </mesh>
  );
}

function ExternalBodyModel({ model }: { model: BodyModelId }) {
  const { scene } = useGLTF(`${import.meta.env.BASE_URL}models/${model}.glb`);
  return <Clone object={scene} scale={1 / BODY_MODELS[model].sourceRadius} />;
}

export function Body({ body, ref, onClick, previewRadius, transformation, onModelError }: BodyProps) {
  const model = body.model && isBodyModelId(body.model) ? body.model : undefined;
  const sphere = <BodyModel kind={body.kind} color={body.color} preview={previewRadius !== undefined} />;

  return (
    <group ref={ref} onClick={onClick}>
      <group scale={previewRadius ?? toMeters(body.radius)}>
        {transformation ? <TransformedBody transformation={transformation} /> : model ? (
          <ModelErrorBoundary key={model} fallback={sphere} onError={() => onModelError(model)}>
            <Suspense fallback={sphere}>
              <ExternalBodyModel model={model} />
            </Suspense>
          </ModelErrorBoundary>
        ) : (
          sphere
        )}
      </group>
      {previewRadius === undefined && (transformation === 'ignite' ? (
        <pointLight color="#ffbe65" intensity={1} distance={0} decay={0} />
      ) : body.kind === 'star' && transformation !== 'blackhole' && (
        <pointLight intensity={3} distance={0} decay={0} />
      ))}
    </group>
  );
}
