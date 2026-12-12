import { Clone, useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { Component, Suspense, useMemo, useRef, type ReactNode, type RefObject } from 'react';
import { Box3, MathUtils, PerspectiveCamera, Vector3, type Group } from 'three';
import type { PersonAnchor } from '../views/personTracking';

export const alienModelPath = 'models/alien_character.glb';
const modelUrl = `${import.meta.env.BASE_URL}${alienModelPath}`;
const alienHeight = 0.8;
const estimatedTorsoMeters = 0.48;
const frontOffset = 0.35;

class AlienModelBoundary extends Component<{ children: ReactNode; onError: () => void }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    useGLTF.clear(modelUrl);
    this.props.onError();
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

function AlienModel() {
  const { scene } = useGLTF(modelUrl);
  const { offset, scale } = useMemo(() => {
    const bounds = new Box3().setFromObject(scene);
    const center = bounds.getCenter(new Vector3());
    const height = bounds.max.y - bounds.min.y;
    if (!Number.isFinite(height) || height <= 0) throw new Error('Invalid alien model dimensions');
    return { offset: new Vector3(-center.x, -bounds.min.y, -center.z), scale: alienHeight / height };
  }, [scene]);

  return (
    <group scale={scale}>
      <group position={offset}>
        <Clone object={scene} />
      </group>
    </group>
  );
}

export function AlienFollower({ anchor, onModelError }: {
  anchor: RefObject<PersonAnchor | null>;
  onModelError: () => void;
}) {
  const group = useRef<Group>(null);
  const point = useMemo(() => new Vector3(), []);
  const cameraPosition = useMemo(() => new Vector3(), []);

  useFrame(({ camera, size }, delta) => {
    const avatar = group.current;
    if (!avatar) return;
    const person = anchor.current;
    if (!person || !(camera instanceof PerspectiveCamera) || size.width <= 0 || size.height <= 0) {
      avatar.visible = false;
      return;
    }

    // video の object-fit: cover と同じ拡大率と中央トリミングを使う。
    const cover = Math.max(size.width / person.width, size.height / person.height);
    const x = (person.x - 0.5) * person.width * cover * 2 / size.width;
    const y = (0.5 - person.y) * person.height * cover * 2 / size.height;
    const projectionX = camera.projectionMatrix.elements[0];
    const projectionY = camera.projectionMatrix.elements[5];
    const focalPixels = projectionY * size.height / 2;
    const depth = MathUtils.clamp(
      estimatedTorsoMeters * focalPixels / (person.torsoPixels * cover) - frontOffset,
      0.55,
      10,
    );
    camera.updateWorldMatrix(true, false);
    point.set(x * depth / projectionX, y * depth / projectionY, -depth).applyMatrix4(camera.matrixWorld);
    avatar.parent?.worldToLocal(point);
    if (avatar.visible) avatar.position.lerp(point, 1 - Math.exp(-delta / 0.09));
    else avatar.position.copy(point);
    camera.getWorldPosition(cameraPosition);
    avatar.parent?.worldToLocal(cameraPosition);
    avatar.rotation.y = Math.atan2(cameraPosition.x - avatar.position.x, cameraPosition.z - avatar.position.z);
    avatar.visible = true;
  });

  return (
    <group ref={group} visible={false}>
      <AlienModelBoundary onError={onModelError}>
        <Suspense fallback={null}>
          <AlienModel />
        </Suspense>
      </AlienModelBoundary>
    </group>
  );
}
