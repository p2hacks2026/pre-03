import { type CSSProperties, useEffect } from 'react';
import { BIG_BANG_DURATION_MS } from './config';

export function BigBang({ onComplete, onSkip }: { onComplete: () => void; onSkip?: () => void }) {
  useEffect(() => {
    const timeout = window.setTimeout(onComplete, BIG_BANG_DURATION_MS);
    return () => window.clearTimeout(timeout);
  }, [onComplete]);

  return (
    <main className="big-bang">
      <div
        className="big-bang-effects"
        style={{ animationDuration: `${BIG_BANG_DURATION_MS}ms` }}
        aria-hidden="true"
      >
        <div className="big-bang-light" />
        <div className="big-bang-ring" />
        {bigBangSparks.map(({ angle, distance }) => (
          <span
            key={angle}
            className="big-bang-spark"
            style={{ '--angle': `${angle}deg`, '--distance': `${distance}vmax` } as CSSProperties}
          />
        ))}
      </div>
      <p role="status">宇宙が広がっています</p>
      {onSkip && <button type="button" className="pc-bang-skip" onClick={onSkip}>スキップ</button>}
    </main>
  );
}

const bigBangSparks = Array.from({ length: 24 }, (_, index) => ({
  angle: index * 15,
  distance: 19 + ((index * 11) % 29),
}));
