import { Canvas, type ThreeEvent, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { StrictMode, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { PLACE_STAR_AR_DISTANCE_METERS, toMeters } from './config';
import { sampleUniverse } from './sample';
import type { Vec3 } from './types';
import './style.css';

type PlacementMode = 'pc' | 'ar';

export type StarPlacementHandler = (position: Vec3) => void;

export function getArStarPosition(): Vec3 {
  return [0, 0, 4 - PLACE_STAR_AR_DISTANCE_METERS];
}

type PlacementSceneProps = {
  mode: PlacementMode;
  starPosition: Vec3 | null;
  onPlace: StarPlacementHandler;
};

function PlacementScene({ mode, starPosition, onPlace }: PlacementSceneProps) {
  const { camera } = useThree();

  useEffect(() => {
    if (mode === 'pc') {
      camera.position.set(0, 3, 6);
    } else {
      camera.position.set(0, 0, 4);
    }
    camera.lookAt(0, 0, 0);
  }, [camera, mode]);

  const placeFromPcClick = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation();
    const position: Vec3 = [
      event.point.x,
      Math.max(0, event.point.y),
      event.point.z,
    ];
    onPlace(position);
  };

  return (
    <>
      <ambientLight intensity={0.7} />
      <directionalLight position={[3, 4, 5]} intensity={2} />
      {mode === 'pc' && (
        <mesh
          position={[0, -0.01, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          onClick={placeFromPcClick}
        >
          <planeGeometry args={[20, 20]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      )}
      {starPosition ? (
        <group position={starPosition}>
          {sampleUniverse.bodies.map((body) => {
            const distance = toMeters(body.distance);
            return (
              <mesh
                key={body.id}
                position={[distance, 0, 0]}
                onClick={(event) => event.stopPropagation()}
              >
                <sphereGeometry args={[toMeters(body.radius), 32, 24]} />
                <meshStandardMaterial
                  color={body.color}
                  roughness={0.55}
                />
              </mesh>
            );
          })}
        </group>
      ) : null}
      {mode === 'pc' && (
        <gridHelper args={[10, 20, '#52698e', '#263755']} position={[0, -0.02, 0]} />
      )}
      {mode === 'ar' && !starPosition ? (
        <mesh position={getArStarPosition()}>
          <sphereGeometry args={[toMeters(sampleUniverse.bodies[0].radius), 32, 24]} />
          <meshStandardMaterial color={sampleUniverse.bodies[0].color} />
        </mesh>
      ) : null}
    </>
  );
}

type AppProps = {
  onStarOriginChange?: StarPlacementHandler;
};

export function App({ onStarOriginChange }: AppProps = {}) {
  const [mode, setMode] = useState<PlacementMode>('pc');
  const [starPosition, setStarPosition] = useState<Vec3 | null>(null);
  const [cameraError, setCameraError] = useState('');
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
    setStarPosition(position);
    onStarOriginChange?.(position);
  };

  const placeWithArCrosshair = () => {
    const position = getArStarPosition();
    placeStar(position);
  };

  const resetPlacement = () => {
    setStarPosition(null);
  };

  return (
    <main>
      <h1>宇宙アプリ</h1>
      <p role="status">
        {!starPosition
          ? '恒星を置いてください'
          : mode === 'pc'
            ? '恒星を配置しました。「位置をやり直す」で置き直せます。'
            : '照準の位置に恒星を配置しました。「位置をやり直す」で置き直せます。'}
      </p>
      {cameraError && <p role="alert">{cameraError}</p>}
      <div className="mode-switch" aria-label="配置モード">
        <button type="button" className={mode === 'pc' ? 'active' : ''} onClick={() => setMode('pc')}>
          PC
        </button>
        <button type="button" className={mode === 'ar' ? 'active' : ''} onClick={() => setMode('ar')}>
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
          camera={{ position: mode === 'pc' ? [0, 3, 6] : [0, 0, 4], fov: 55 }}
          fallback={<p>3D表示にはWebGL対応のブラウザが必要です。</p>}
        >
          <PlacementScene mode={mode} starPosition={starPosition} onPlace={placeStar} />
          {mode === 'pc' && (
            <OrbitControls enablePan={false} minDistance={2} maxDistance={12} />
          )}
        </Canvas>
        {mode === 'ar' && (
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
    </main>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
