import { OrbitControls } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import type { Vec3 } from '../types';
import { useDeviceOrientationCamera } from './pseudoAr';

const defaultOrigin: Vec3 = [0, 0, 0];
const initialCameraDistance = 4;

export function PseudoArView({ orientationEnabled, origin, recenterRequest, children }: {
  orientationEnabled: boolean;
  origin: Vec3 | null;
  recenterRequest: number;
  children: ReactNode;
}) {
  const camera = useThree((state) => state.camera);
  const handledRecenter = useRef(recenterRequest);
  const { tracking, recenter } = useDeviceOrientationCamera(camera, orientationEnabled);
  const target = origin ?? defaultOrigin;

  useLayoutEffect(() => {
    camera.position.set(0, 0, initialCameraDistance);
    camera.lookAt(0, 0, 0);
  }, [camera]);

  useLayoutEffect(() => {
    if (handledRecenter.current === recenterRequest) return;
    handledRecenter.current = recenterRequest;
    if (!tracking) camera.position.set(target[0], target[1], target[2] + initialCameraDistance);
    camera.lookAt(...target);
    recenter();
  }, [camera, recenter, recenterRequest, target, tracking]);

  return (
    <>
      {!tracking && <OrbitControls target={target} enablePan={false} enableDamping={false} />}
      <ambientLight intensity={0.5} />
      <directionalLight position={[3, 4, 5]} intensity={1.5} />
      {children}
    </>
  );
}

export function PseudoArCameraBackground({ dimmed, videoRef }: {
  dimmed: boolean;
  videoRef: RefObject<HTMLVideoElement | null>;
}) {
  const [error, setError] = useState('');

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (!window.isSecureContext) {
      setError('カメラを使うにはHTTPSで開いてください。');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('このブラウザではカメラを利用できません。');
      return;
    }

    let disposed = false;
    let stream: MediaStream | undefined;
    const release = () => {
      stream?.getTracks().forEach((track) => track.stop());
      stream = undefined;
      video.srcObject = null;
    };

    const start = async () => {
      try {
        const acquired = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
          audio: false,
        });
        if (disposed) {
          acquired.getTracks().forEach((track) => track.stop());
          return;
        }
        stream = acquired;
        video.srcObject = acquired;
        await video.play();
      } catch (cause) {
        if (disposed) return;
        release();
        const name = cause instanceof DOMException ? cause.name : '';
        setError(name === 'NotAllowedError'
          ? 'カメラを利用できませんでした。ブラウザのカメラ許可を確認してください。'
          : 'カメラを起動できませんでした。ほかのアプリでカメラを使っていないか確認してください。');
      }
    };

    void start();
    return () => {
      disposed = true;
      release();
    };
  }, [videoRef]);

  return (
    <>
      <video ref={videoRef} className={dimmed ? 'camera-feed camera-feed-dimmed' : 'camera-feed'}
        autoPlay muted playsInline aria-hidden="true" />
      {error && <p className="camera-feed-error" role="alert">{error}</p>}
    </>
  );
}
