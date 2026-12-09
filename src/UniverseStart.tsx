import { type CSSProperties, type ReactNode, useCallback, useEffect, useState } from 'react';
import { BIG_BANG_DURATION_MS } from './config';
import type { Universe } from './types';

type StartScreen =
  | { stage: 'start' }
  | { stage: 'big-bang' | 'edit'; universe: Universe };

export function UniverseStart({ renderEditor }: { renderEditor: (universe: Universe) => ReactNode }) {
  const [screen, setScreen] = useState<StartScreen>({ stage: 'start' });
  const finishBigBang = useCallback(() => {
    setScreen((current) => current.stage === 'big-bang'
      ? { stage: 'edit', universe: current.universe }
      : current);
  }, []);

  const startUniverse = () => {
    const draftId = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
      byte.toString(16).padStart(2, '0'),
    ).join('');
    const universe: Universe = {
      id: `draft-${draftId}`,
      name: '',
      ownerId: '',
      ownerName: '',
      bodies: [],
      isPublic: false,
      createdAt: new Date().toISOString(),
    };
    setScreen((current) => current.stage === 'start' ? { stage: 'big-bang', universe } : current);
  };

  if (screen.stage === 'start') {
    return (
      <main className="universe-start">
        <div>
          <h1>My宇宙</h1>
          <button type="button" onClick={startUniverse}>宇宙をつくる</button>
        </div>
      </main>
    );
  }

  if (screen.stage === 'big-bang') {
    return <BigBang onComplete={finishBigBang} />;
  }

  return renderEditor(screen.universe);
}

export function BigBang({ onComplete }: { onComplete: () => void }) {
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
    </main>
  );
}

const bigBangSparks = Array.from({ length: 24 }, (_, index) => ({
  angle: index * 15,
  distance: 19 + ((index * 11) % 29),
}));
