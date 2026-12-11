import { Canvas, useThree } from '@react-three/fiber';
import { BigBangEffect } from './scene/BigBangEffect';

function BrowserBigBangEffect({ onComplete }: { onComplete: () => void }) {
  const { width, height } = useThree((state) => state.viewport);
  return <BigBangEffect radius={Math.hypot(width, height) / 2} onComplete={onComplete} />;
}

export function BigBang({ onComplete, onSkip }: { onComplete: () => void; onSkip?: () => void }) {
  return (
    <main className="big-bang">
      <div className="big-bang-visual" aria-hidden="true">
        <Canvas camera={{ position: [0, 0, 5], fov: 50 }}>
          <BrowserBigBangEffect onComplete={onComplete} />
        </Canvas>
      </div>
      <p role="status">宇宙が広がっています</p>
      <button type="button" className="pc-bang-skip" onClick={onSkip ?? onComplete}>スキップ</button>
    </main>
  );
}
