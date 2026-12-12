import type { NormalizedLandmark, PoseLandmarker } from '@mediapipe/tasks-vision';
import { useEffect, useRef, useState, type RefObject } from 'react';

const wasmUrl = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.17/wasm';
const poseModelUrl = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
const detectionIntervalMs = 100;

export type PersonAnchor = { x: number; y: number; torsoPixels: number; width: number; height: number };

function isVisible(point: NormalizedLandmark | undefined): point is NormalizedLandmark {
  return Boolean(point && point.visibility >= 0.5 && Number.isFinite(point.x) && Number.isFinite(point.y));
}

export function personAnchor(landmarks: NormalizedLandmark[], width: number, height: number): PersonAnchor | null {
  const [leftShoulder, rightShoulder, leftHip, rightHip] = [11, 12, 23, 24].map((index) => landmarks[index]);
  if (![leftShoulder, rightShoulder, leftHip, rightHip].every(isVisible)) return null;

  const hipX = (leftHip.x + rightHip.x) / 2;
  const hipY = (leftHip.y + rightHip.y) / 2;
  const torsoX = hipX - (leftShoulder.x + rightShoulder.x) / 2;
  const torsoY = hipY - (leftShoulder.y + rightShoulder.y) / 2;
  const torsoPixels = Math.hypot(torsoX * width, torsoY * height);
  if (torsoPixels < 12) return null;
  const feet = [landmarks[27], landmarks[28]].filter(isVisible).filter(({ y }) => y >= hipY && y <= 1);
  if (feet.length > 0) {
    const y = Math.max(...feet.map((foot) => foot.y));
    return { x: hipX, y, torsoPixels, width, height };
  }
  return { x: hipX + torsoX * 0.65, y: hipY + torsoY * 0.65, torsoPixels, width, height };
}

export function usePersonTracking(videoRef: RefObject<HTMLVideoElement | null>, enabled: boolean) {
  const anchor = useRef<PersonAnchor | null>(null);
  const [status, setStatus] = useState('');

  useEffect(() => {
    if (!enabled) return;
    let stopped = false;
    let detector: PoseLandmarker | undefined;
    let frame = 0;
    let nextDetection = 0;
    let lastVideoTime = -1;
    let lastSeenAt = 0;
    let currentStatus = '';
    const report = (message: string) => {
      if (message === currentStatus) return;
      currentStatus = message;
      setStatus(message);
    };
    const stop = () => {
      stopped = true;
      cancelAnimationFrame(frame);
      detector?.close();
      detector = undefined;
      anchor.current = null;
    };
    const fail = () => {
      if (stopped) return;
      stop();
      report('人物検出を起動できませんでした。通信やカメラの状態を確認してください。');
    };

    const track = (now: number) => {
      const video = videoRef.current;
      if (video && video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0 &&
          video.currentTime !== lastVideoTime && now >= nextDetection && detector) {
        nextDetection = now + detectionIntervalMs;
        lastVideoTime = video.currentTime;
        try {
          const [person] = detector.detectForVideo(video, now).landmarks;
          const detected = person && personAnchor(person, video.videoWidth, video.videoHeight);
          if (detected) {
            anchor.current = detected;
            lastSeenAt = now;
            report('人物を追従中');
          }
        } catch {
          fail();
          return;
        }
      }
      if (now - lastSeenAt > 400) {
        anchor.current = null;
        report(video && video.readyState >= 2 ? '肩と腰が映るようにしてください。' : 'カメラ映像を待っています。');
      }
      frame = requestAnimationFrame(track);
    };

    report('人物検出を準備しています。');
    void (async () => {
      const { FilesetResolver, PoseLandmarker } = await import('@mediapipe/tasks-vision');
      const files = await FilesetResolver.forVisionTasks(wasmUrl);
      if (stopped) return;
      const instance = await PoseLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath: poseModelUrl },
        runningMode: 'VIDEO',
        numPoses: 1,
      });
      if (stopped) {
        instance.close();
        return;
      }
      detector = instance;
      frame = requestAnimationFrame(track);
    })().catch(fail);

    return stop;
  }, [enabled, videoRef]);

  return { anchor, status: enabled ? status : '' };
}
