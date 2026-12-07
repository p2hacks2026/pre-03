import { useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { SOLAR_SYSTEM_UNIVERSE } from './data/solarSystem';
import { UniverseView } from './scene/UniverseView';
import { MAX_BODIES, MAX_STARS, TIME_SCALES } from './config';
import { BODY_PRESETS } from './presets';
import type { CelestialBody } from './types';

export default function App() {
  const [universe, setUniverse] = useState(SOLAR_SYSTEM_UNIVERSE);
  const presetDialog = useRef<HTMLDialogElement>(null);
  const [isPlaying, setIsPlaying] = useState(true);
  const [timeScale, setTimeScale] = useState<number>(1);
  const [lineupMode, setLineupMode] = useState(false);
  const [showOrbits, setShowOrbits] = useState(true);
  const [showLabels, setShowLabels] = useState(true);
  const [selectedBody, setSelectedBody] = useState<CelestialBody | null>(null);
  const [cameraResetTrigger, setCameraResetTrigger] = useState(0);
  const bodyLimitReached = universe.bodies.length >= MAX_BODIES;
  const starCount = universe.bodies.filter((body) => body.kind === 'star').length;
  const starLimitReached = starCount >= MAX_STARS;

  function addPreset(preset: Readonly<CelestialBody>) {
    if (bodyLimitReached || (preset.kind === 'star' && starLimitReached)) return;

    const body: CelestialBody = {
      ...preset,
      id: crypto.randomUUID(),
      // 主星と重ならない位置に2つ目の恒星を置く。
      distance: preset.kind === 'star' && starCount > 0 ? 0.5 : preset.distance,
    };
    setUniverse((current) => ({ ...current, bodies: [...current.bodies, body] }));
    setSelectedBody(body);
    presetDialog.current?.close();
  }

  return (
    <div
      style={{
        position: 'relative',
        width: '100vw',
        height: '100vh',
        background: '#03050a',
        overflow: 'hidden',
        fontFamily: 'system-ui, -apple-system, sans-serif',
      }}
    >
      <Canvas camera={{ position: [0, 1.55, 2.35], fov: 48 }}>
        <UniverseView
          bodies={universe.bodies}
          lineupMode={lineupMode}
          isPlaying={isPlaying}
          timeScale={timeScale}
          showOrbits={showOrbits}
          showLabels={showLabels}
          selectedBodyId={selectedBody?.id ?? null}
          cameraResetTrigger={cameraResetTrigger}
          onSelectBody={setSelectedBody}
        />
      </Canvas>

      <dialog
        ref={presetDialog}
        className="preset-dialog"
        aria-labelledby="preset-dialog-title"
      >
        <h2 id="preset-dialog-title">既存の天体を追加</h2>
        {bodyLimitReached && <p>天体は合計{MAX_BODIES}個まで追加できます。</p>}
        {starLimitReached && <p>恒星は{MAX_STARS}個まで追加できます。</p>}
        <ul>
          {BODY_PRESETS.map((preset) => (
            <li key={preset.id}>
              <button
                type="button"
                disabled={bodyLimitReached || (preset.kind === 'star' && starLimitReached)}
                onClick={() => addPreset(preset)}
              >
                <span aria-hidden="true" style={{ backgroundColor: preset.color }} />
                {preset.name}
              </button>
            </li>
          ))}
        </ul>
        <button type="button" style={btnStyle(false)} onClick={() => presetDialog.current?.close()}>
          キャンセル
        </button>
      </dialog>

      {/* 選択中の天体ステータスカード */}
      {selectedBody && (
        <div
          style={{
            position: 'absolute',
            top: 16,
            right: 16,
            width: 230,
            padding: '14px 16px',
            borderRadius: 12,
            background: 'rgba(15, 23, 42, 0.82)',
            border: '1px solid rgba(255, 255, 255, 0.16)',
            color: '#f8fafc',
            backdropFilter: 'blur(8px)',
            fontSize: 13,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong style={{ fontSize: 16 }}>{selectedBody.name}</strong>
            <button
              onClick={() => setSelectedBody(null)}
              style={{
                background: 'none',
                border: 'none',
                color: '#94a3b8',
                cursor: 'pointer',
                fontSize: 16,
              }}
            >
              ×
            </button>
          </div>
          <div style={{ marginTop: 8, color: '#cbd5e1', lineHeight: 1.7 }}>
            <div>種別: {selectedBody.kind === 'star' ? '恒星' : '惑星'}</div>
            <div>主星からの距離: {selectedBody.distance} AU</div>
            <div>見た目半径: {selectedBody.radius}</div>
            <div>質量比（太陽=1）: {selectedBody.mass.toExponential(2)}</div>
          </div>
        </div>
      )}

      {/* 下部コントロールバー */}
      <div
        style={{
          position: 'absolute',
          bottom: 20,
          left: '50%',
          transform: 'translateX(-50%)',
          display: 'flex',
          flexWrap: 'wrap',
          gap: 8,
          padding: '10px 14px',
          borderRadius: 999,
          background: 'rgba(15, 23, 42, 0.82)',
          border: '1px solid rgba(255, 255, 255, 0.16)',
          backdropFilter: 'blur(8px)',
        }}
      >
        <button
          onClick={() => setIsPlaying((prev) => !prev)}
          style={btnStyle(isPlaying)}
        >
          {isPlaying ? '一時停止' : '再生'}
        </button>

        <button
          type="button"
          aria-label="天体を追加"
          aria-haspopup="dialog"
          onClick={() => presetDialog.current?.showModal()}
          style={btnStyle(false)}
        >
          ＋
        </button>

        {TIME_SCALES.map((scale) => (
          <button
            key={scale}
            onClick={() => {
              setTimeScale(scale);
              setIsPlaying(true);
            }}
            style={btnStyle(isPlaying && timeScale === scale)}
          >
            {scale}x
          </button>
        ))}

        <button
          onClick={() => setLineupMode((prev) => !prev)}
          style={btnStyle(lineupMode)}
        >
          {lineupMode ? '公転表示に戻す' : '一列表示'}
        </button>

        <button
          onClick={() => setShowOrbits((prev) => !prev)}
          style={btnStyle(showOrbits)}
        >
          軌道線
        </button>

        <button
          onClick={() => setShowLabels((prev) => !prev)}
          style={btnStyle(showLabels)}
        >
          ラベル
        </button>

        <button
          onClick={() => {
            setSelectedBody(null);
            setCameraResetTrigger((c) => c + 1);
          }}
          style={btnStyle(false)}
        >
          全体視点
        </button>
      </div>
    </div>
  );
}

function btnStyle(active: boolean): React.CSSProperties {
  return {
    padding: '6px 12px',
    borderRadius: 999,
    border: '1px solid rgba(255, 255, 255, 0.2)',
    background: active ? '#0284c7' : 'rgba(30, 41, 59, 0.9)',
    color: '#f8fafc',
    fontSize: 12,
    fontWeight: 600,
    cursor: 'pointer',
  };
}
