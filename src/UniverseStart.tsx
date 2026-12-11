import { type CSSProperties, type ReactNode, useCallback, useEffect, useState } from 'react';
import { BIG_BANG_DURATION_MS } from './config';
import { GalaxyNameForm } from './GalaxyNameForm';
import type { Universe } from './types';
import { UsageHelp } from './UsageNotice';

type StartScreen =
  | { stage: 'name' }
  | { stage: 'big-bang' | 'edit'; universe: Universe };

export function UniverseStart({ renderEditor }: { renderEditor: (universe: Universe) => ReactNode }) {
  const [screen, setScreen] = useState<StartScreen>({ stage: 'name' });
  const [helpOpen, setHelpOpen] = useState(false);
  const finishBigBang = useCallback(() => {
    setScreen((current) => current.stage === 'big-bang'
      ? { stage: 'edit', universe: current.universe }
      : current);
  }, []);

  const startUniverse = (name: string) => {
    const universe: Universe = {
      id: Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
        byte.toString(16).padStart(2, '0'),
      ).join(''),
      name,
      ownerId: '',
      ownerName: '',
      bodies: [],
      isPublic: false,
      createdAt: new Date().toISOString(),
    };
    setScreen((current) => current.stage === 'name' ? { stage: 'big-bang', universe } : current);
  };

  if (screen.stage === 'name') {
    return (
      <main className="universe-start">
        <GalaxyNameForm action="宇宙をつくる" onConfirm={startUniverse} />
        <button type="button" aria-label="操作説明" onClick={() => setHelpOpen(true)}>？</button>
        {helpOpen && <UsageHelp onClose={() => setHelpOpen(false)}>
          <p>疑似ARでは、画面中央の照準で恒星を配置できます。</p>
        </UsageHelp>}
      </main>
    );
  }

  if (screen.stage === 'big-bang') {
    return <BigBang onComplete={finishBigBang} />;
  }

  return renderEditor(screen.universe);
}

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
