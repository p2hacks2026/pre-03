import { useEffect, useRef } from 'react';
import { playBigBang } from './bigBangVideo';

export function BigBang({ onComplete, onSkip }: { onComplete: () => void; onSkip?: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (videoRef.current) return playBigBang(videoRef.current, onComplete);
  }, [onComplete]);

  return (
    <main className="big-bang">
      <video ref={videoRef} className="big-bang-video" muted playsInline aria-hidden="true" />
      <p role="status">宇宙が広がっています</p>
      {onSkip && <button type="button" className="pc-bang-skip" onClick={onSkip}>スキップ</button>}
    </main>
  );
}
