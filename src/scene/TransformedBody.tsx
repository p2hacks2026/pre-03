import { useGLTF } from '@react-three/drei';
import { Component, Suspense, useMemo, type ReactNode } from 'react';
import { AdditiveBlending, DoubleSide, Mesh, MeshBasicMaterial, ShaderMaterial } from 'three';
import type { SpecialEventType } from '../types';

const BLACK_HOLE_MODEL_URL = `${import.meta.env.BASE_URL}models/blackhole.glb`;
const ignoreRaycast = () => {};

const horizonMaterial = new MeshBasicMaterial({ color: '#050309', toneMapped: false });

const thermalMaterial = new ShaderMaterial({
  vertexShader: `
    attribute vec4 color_1;
    varying vec3 vThermalColor;

    void main() {
      vThermalColor = color_1.rgb;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    varying vec3 vThermalColor;

    void main() {
      vec3 emission = vThermalColor * 2.6;
      float peak = max(emission.r, max(emission.g, emission.b));
      float alpha = smoothstep(0.0, 0.08, peak);
      if (alpha <= 0.001) discard;
      gl_FragColor = vec4(emission, alpha);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `,
  transparent: true,
  blending: AdditiveBlending,
  depthWrite: false,
  side: DoubleSide,
});

function FallbackBlackHole() {
  return (
    <group>
      <mesh>
        <sphereGeometry args={[1, 32, 24]} />
        <meshBasicMaterial color="#050309" toneMapped={false} />
      </mesh>
      <mesh rotation={[-Math.PI / 3, 0, 0.25]} raycast={ignoreRaycast}>
        <ringGeometry args={[1.08, 1.7, 48]} />
        <meshBasicMaterial color="#fa883d" side={DoubleSide} toneMapped={false} />
      </mesh>
    </group>
  );
}

class BlackHoleModelBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    useGLTF.clear(BLACK_HOLE_MODEL_URL);
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function BlackHoleModel() {
  const { scene } = useGLTF(BLACK_HOLE_MODEL_URL);
  const root = useMemo(() => {
    const cloned = scene.clone(true);
    cloned.traverse((object) => {
      const normalizedName = object.name.replace(/_/g, ' ');
      if (normalizedName === 'Distant stars') {
        object.visible = false;
        if (object instanceof Mesh) object.raycast = ignoreRaycast;
        return;
      }
      if (!(object instanceof Mesh)) return;
      if (normalizedName === 'Event horizon') {
        object.material = horizonMaterial;
        return;
      }
      if (object.geometry.getAttribute('color_1')) {
        object.material = thermalMaterial;
      }
      object.raycast = ignoreRaycast;
    });
    return cloned;
  }, [scene]);

  return <primitive object={root} />;
}

export function TransformedBody({ transformation }: { transformation: SpecialEventType }) {
  if (transformation === 'ignite') {
    return (
      <group>
        <mesh>
          <sphereGeometry args={[1, 32, 24]} />
          <meshBasicMaterial color="#ffbe65" toneMapped={false} />
        </mesh>
        <mesh scale={1.14} raycast={ignoreRaycast}>
          <sphereGeometry args={[1, 24, 16]} />
          <meshBasicMaterial color="#ff862e" transparent opacity={0.32} depthWrite={false}
            blending={AdditiveBlending} toneMapped={false} />
        </mesh>
      </group>
    );
  }

  const fallback = <FallbackBlackHole />;
  return (
    <BlackHoleModelBoundary fallback={fallback}>
      <Suspense fallback={fallback}>
        <BlackHoleModel />
      </Suspense>
    </BlackHoleModelBoundary>
  );
}
