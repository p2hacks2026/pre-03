import { OrbitControls } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { Vec3 } from '../types';
import { useDeviceOrientationCamera } from './pseudoAr';

export function PseudoArView({ orientationEnabled, origin, children }: {
  orientationEnabled: boolean;
  origin: Vec3 | null;
  children: ReactNode;
}) {
  const camera = useThree((state) => state.camera);
  useLayoutEffect(() => {
    camera.position.set(0, 0, 4);
    camera.lookAt(0, 0, 0);
  }, [camera]);
  const tracking = useDeviceOrientationCamera(camera, orientationEnabled);

  return (
    <>
      {!tracking && <OrbitControls target={origin ?? undefined} enablePan={false} />}
      <ambientLight intensity={0.5} />
      <directionalLight position={[3, 4, 5]} intensity={1.5} />
      {children}
    </>
  );
}

export function PseudoArCameraBackground({ dimmed }: { dimmed: boolean }) {
  const videoRef = useRef<HTMLVideoElement>(null);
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
  }, []);

  return (
    <>
      <video ref={videoRef} className={dimmed ? 'camera-feed camera-feed-dimmed' : 'camera-feed'}
        autoPlay muted playsInline aria-hidden="true" />
      {error && <p className="camera-feed-error" role="alert">{error}</p>}
    </>
  );
}
