import { Clone, useGLTF } from '@react-three/drei';
import type { ThreeEvent } from '@react-three/fiber';
import { Component, Suspense, type ReactNode, type Ref } from 'react';
import type { Group } from 'three';
import { BODY_MODELS, isBodyModelId, type BodyModelId } from '../bodyModels';
import { bodySize, toMeters } from '../config';
import type { CelestialBody, SpecialEventType } from '../types';
import { patternTurn, usePatternTextures } from './patternTexture';
import { StarGlow } from './StarGlow';
import { StarSurfaceMaterial } from './StarSurfaceMaterial';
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

function BodyModel({ id, kind, color, pattern, preview }: Pick<CelestialBody, 'id' | 'kind' | 'color' | 'pattern'> & { preview: boolean }) {
  // 柄（#14）があるときは、色を塗った柄のテクスチャを貼る。色はテクスチャに入っているので、材質の色は白にする
  const textures = usePatternTextures(pattern, color);
  const map = textures?.map ?? null;
  const bump = textures?.bump ?? null;
  const surfaceColor = map ? '#ffffff' : color;
  // 貼るテクスチャの有無が変わったら、材質を作り直す（three.js は材質を作り直さないと反映しない）
  const look = `${map ? 'pattern' : 'plain'}${bump ? '-bump' : ''}`;
  return (
    <mesh rotation={map ? patternTurn(id) : undefined}>
      <sphereGeometry args={map ? [1, 64, 48] : [1, 32, 32]} />
      {kind === 'star' ? (
        <StarSurfaceMaterial color={color} map={map} />
      ) : (
        <meshStandardMaterial key={look} color={surfaceColor} map={map}
          bumpMap={bump} bumpScale={bump ? 2 : 1}
          emissive={surfaceColor} emissiveMap={map} emissiveIntensity={preview ? 0.15 : 0} />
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
  const sphere = <BodyModel id={body.id} kind={body.kind} color={body.color} pattern={body.pattern} preview={previewRadius !== undefined} />;

  return (
    <group ref={ref} onClick={onClick}>
      <group scale={previewRadius ?? toMeters(bodySize(body.radius))}>
        {!transformation && body.kind === 'star' && <StarGlow color={body.color} />}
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
