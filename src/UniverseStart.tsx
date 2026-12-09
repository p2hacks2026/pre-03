import { type CSSProperties, type FormEvent, type ReactNode, useCallback, useEffect, useState } from 'react';
import { BIG_BANG_DURATION_MS, MAX_UNIVERSE_NAME_LENGTH } from './config';
import type { Universe } from './types';

type StartScreen =
  | { stage: 'name' }
  | { stage: 'big-bang' | 'edit'; universe: Universe };

export function UniverseStart({ renderEditor }: { renderEditor: (universe: Universe) => ReactNode }) {
  const [screen, setScreen] = useState<StartScreen>({ stage: 'name' });
  const finishBigBang = useCallback(() => {
    setScreen((current) => current.stage === 'big-bang'
      ? { stage: 'edit', universe: current.universe }
      : current);
  }, []);

  const startUniverse = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get('galaxyName') ?? '').trim();
    // 入力欄の maxLength に加えて、ここでも確かめる（絵文字などは maxLength では2文字に数えられることがあるため、見た目の文字数で数える）
    if (!name || Array.from(name).length > MAX_UNIVERSE_NAME_LENGTH) return;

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
        <form onSubmit={startUniverse}>
          <label htmlFor="galaxy-name">銀河の名前</label>
          <input
            id="galaxy-name"
            name="galaxyName"
            required
            pattern=".*\S.*"
            maxLength={MAX_UNIVERSE_NAME_LENGTH}
            aria-describedby="galaxy-name-hint"
          />
          <small id="galaxy-name-hint">{MAX_UNIVERSE_NAME_LENGTH}文字まで</small>
          <button type="submit">宇宙をつくる</button>
        </form>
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
