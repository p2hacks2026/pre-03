import { Canvas, type ThreeEvent, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { StrictMode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { type Camera, Euler, MathUtils, Quaternion, Vector3 } from 'three';
import { BodyEditor } from './BodyEditor';
import { UniverseStart } from './UniverseStart';
import { MAX_BODIES, MAX_STARS, PLACE_STAR_AR_DISTANCE_METERS, toMeters } from './config';
import { lineLayout } from './core/layout';
import { sampleUniverse } from './sample';
import type { BodyKind, CelestialBody, Universe, Vec3 } from './types';
import './style.css';

type PlacementMode = 'pc' | 'ar';

const primaryStar = sampleUniverse.bodies[0];
const planetTemplate = sampleUniverse.bodies[1];

/** 描画側へ渡す、部屋の中での原点（メートル）。 */
export type StarPlacementHandler = (position: Vec3) => void;

export function getArStarPosition(camera: Camera): Vec3 {
  const direction = camera.getWorldDirection(new Vector3());
  return camera.getWorldPosition(new Vector3())
    .addScaledVector(direction, PLACE_STAR_AR_DISTANCE_METERS)
    .toArray();
}

type OrientationEventWithPermission = typeof DeviceOrientationEvent & {
  requestPermission?: () => Promise<'granted' | 'denied'>;
};

const uprightCamera = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2);
const cameraAxis = new Vector3(0, 0, 1);

type PlacementSceneProps = {
  mode: PlacementMode;
  starPosition: Vec3 | null;
  bodies: CelestialBody[];
  onPlace: StarPlacementHandler;
  orientationEnabled: boolean;
};

function PlacementScene({ mode, starPosition, bodies, onPlace, orientationEnabled }: PlacementSceneProps) {
  const { camera, invalidate } = useThree();

  useLayoutEffect(() => {
    if (mode === 'pc') {
      camera.position.set(0, 3, 6);
    } else {
      camera.position.set(0, 0, 4);
    }
    camera.lookAt(0, 0, 0);
  }, [camera, mode]);

  useEffect(() => {
    if (mode !== 'ar' || !orientationEnabled) return;

    const deviceAngles = new Euler();
    const screenRotation = new Quaternion();
    const updateCamera = ({ alpha, beta, gamma }: DeviceOrientationEvent) => {
      if (alpha == null || beta == null || gamma == null) return;

      const screenAngle = window.screen.orientation?.angle ?? window.orientation ?? 0;
      deviceAngles.set(
        MathUtils.degToRad(beta),
        MathUtils.degToRad(alpha),
        MathUtils.degToRad(-gamma),
        'YXZ',
      );
      // 端末の座標から背面カメラの向きに変換し、画面の回転も補正する。
      camera.quaternion.setFromEuler(deviceAngles)
        .multiply(uprightCamera)
        .multiply(screenRotation.setFromAxisAngle(cameraAxis, MathUtils.degToRad(-screenAngle)));
      invalidate();
    };

    window.addEventListener('deviceorientation', updateCamera);
    return () => window.removeEventListener('deviceorientation', updateCamera);
  }, [camera, invalidate, mode, orientationEnabled]);

  const placeFromPcClick = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    if (event.delta > 2) return;
    onPlace([event.point.x, 0, event.point.z]);
  };

  return (
    <>
      <ambientLight intensity={0.7} />
      <directionalLight position={[3, 4, 5]} intensity={2} />
      {mode === 'pc' && !starPosition && (
        <mesh
          rotation={[-Math.PI / 2, 0, 0]}
          onClick={placeFromPcClick}
        >
          <planeGeometry args={[20, 20]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      )}
      {starPosition && (
        <EditingBodies origin={starPosition} bodies={bodies} />
      )}
      {mode === 'pc' && (
        <gridHelper args={[10, 20, '#52698e', '#263755']} position={[0, -0.02, 0]} />
      )}
    </>
  );
}

function EditingBodies({ origin, bodies }: { origin: Vec3; bodies: CelestialBody[] }) {
  const positions = lineLayout(bodies);

  return (
    <group position={origin}>
      {bodies.map((body) => {
        const [x, y, z] = positions[body.id];
        return (
          <mesh key={body.id} position={[toMeters(x), toMeters(y), toMeters(z)]}>
            <sphereGeometry args={[toMeters(body.radius), 32, 24]} />
            <meshStandardMaterial color={body.color} roughness={0.55} />
          </mesh>
        );
      })}
    </group>
  );
}

type AppProps = {
  initialUniverse: Universe;
  /** 部屋の中での原点（メートル）。配置を解除したときは null。 */
  onStarOriginChange?: (position: Vec3 | null) => void;
};

export function App({ initialUniverse, onStarOriginChange }: AppProps) {
  const [mode, setMode] = useState<PlacementMode>('pc');
  const [starPosition, setStarPosition] = useState<Vec3 | null>(null);
  const [universe, setUniverse] = useState(initialUniverse);
  const { bodies } = universe;
  const nextBodyNumber = useRef(1);
  const [cameraError, setCameraError] = useState('');
  const [orientationEnabled, setOrientationEnabled] = useState(false);
  const [orientationError, setOrientationError] = useState('');
  const sceneCamera = useRef<Camera | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    if (mode !== 'ar') {
      setCameraError('');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('このブラウザではカメラを利用できません。');
      return;
    }

    let cancelled = false;
    setCameraError('');
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        console.error('カメラを起動できませんでした。', error);
        setCameraError('カメラを起動できませんでした。カメラの許可とHTTPS接続を確認してください。');
      });

    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    };
  }, [mode]);

  const placeStar = (position: Vec3) => {
    setUniverse((current) => current.bodies.length === 0
      ? { ...current, bodies: [primaryStar] }
      : current);
    setStarPosition(position);
    onStarOriginChange?.(position);
  };

  const enterArMode = () => {
    if (mode === 'ar') return;
    setMode('ar');
    setOrientationError('');
    const orientation = window.DeviceOrientationEvent as OrientationEventWithPermission | undefined;
    if (!orientation?.requestPermission) {
      setOrientationEnabled(Boolean(orientation));
      return;
    }

    orientation.requestPermission()
      .then((permission) => {
        setOrientationEnabled(permission === 'granted');
        if (permission === 'denied') {
          setOrientationError('端末の向きを取得できないため、正面に配置します。');
        }
      })
      .catch(() => {
        setOrientationEnabled(false);
        setOrientationError('端末の向きを取得できないため、正面に配置します。');
      });
  };

  const placeWithArCrosshair = () => {
    if (sceneCamera.current && !starPosition) {
      placeStar(getArStarPosition(sceneCamera.current));
    }
  };

  const resetPlacement = () => {
    setStarPosition(null);
    onStarOriginChange?.(null);
  };

  const addBody = (kind: BodyKind) => {
    const number = nextBodyNumber.current++;
    const template = kind === 'star' ? primaryStar : planetTemplate;
    const name = kind === 'star' ? '恒星' : '惑星';

    updateBodies((current) => {
      if (current.length >= MAX_BODIES) return current;
      if (kind === 'star' && current.filter((body) => body.kind === 'star').length >= MAX_STARS) {
        return current;
      }
      const lastDistance = Math.max(...current.map((body) => body.distance));
      const body = {
        ...template,
        id: `body-${number}`,
        name: `${name}${number}`,
        distance: lastDistance + planetTemplate.distance,
      };
      return [...current, body];
    });
  };

  const updateBodies = (update: (bodies: CelestialBody[]) => CelestialBody[]) => {
    setUniverse((current) => {
      const updatedBodies = update(current.bodies);
      return updatedBodies === current.bodies ? current : { ...current, bodies: updatedBodies };
    });
  };

  const removeBody = (id: string) => {
    updateBodies((current) => current.filter((body) => body.id !== id));
  };

  const changeBodyDistance = (id: string, distance: number) => {
    updateBodies((current) => current.map((body) => body.id === id ? { ...body, distance } : body));
  };

  return (
    <main>
      <h1>{universe.name}</h1>
      <p role="status">
        {!starPosition
          ? '恒星を置いてください'
          : '恒星を配置しました。「位置をやり直す」で置き直せます。'}
      </p>
      {cameraError && <p role="alert">{cameraError}</p>}
      {mode === 'ar' && orientationError && <p role="status">{orientationError}</p>}
      <div className="mode-switch" aria-label="配置モード">
        <button type="button" className={mode === 'pc' ? 'active' : ''} onClick={() => setMode('pc')}>
          PC
        </button>
        <button type="button" className={mode === 'ar' ? 'active' : ''} onClick={enterArMode}>
          疑似AR
        </button>
        {starPosition && (
          <button type="button" onClick={resetPlacement}>
            位置をやり直す
          </button>
        )}
      </div>
      <div className={`scene ${mode === 'ar' ? 'ar-mode' : ''}`} role="region" aria-label="主星の配置画面">
        {mode === 'ar' && <video ref={videoRef} className="camera-feed" autoPlay muted playsInline />}
        <Canvas
          camera={{ fov: 55 }}
          onCreated={({ camera }) => { sceneCamera.current = camera; }}
          fallback={<p>3D表示にはWebGL対応のブラウザが必要です。</p>}
        >
          <PlacementScene
            mode={mode}
            starPosition={starPosition}
            bodies={bodies}
            onPlace={placeStar}
            orientationEnabled={orientationEnabled}
          />
          {mode === 'pc' && (
            <OrbitControls enablePan={false} minDistance={2} maxDistance={12} />
          )}
        </Canvas>
        {mode === 'ar' && !starPosition && (
          <button
            type="button"
            className="crosshair"
            aria-label="画面中央の照準の先に恒星を置く"
            onClick={placeWithArCrosshair}
          >
            <span />
          </button>
        )}
      </div>
      {starPosition && (
        <BodyEditor
          bodies={bodies}
          onAdd={addBody}
          onRemove={removeBody}
          onDistanceChange={changeBodyDistance}
        />
      )}
    </main>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <UniverseStart renderEditor={(universe) => <App initialUniverse={universe} />} />
  </StrictMode>,
);
