import { Canvas } from '@react-three/fiber';
import { XR } from '@react-three/xr';
import { useEffect, useRef, useState } from 'react';
import type { Camera } from 'three';
import { BodyEditorPanel } from './components/BodyEditorPanel';
import { initSimulation, type SimulationState } from './physics/simulation';
import { sampleUniverse } from './sample';
import type { CelestialBody, Universe, Vec3 } from './types';
import { DeviceInfoView } from './views/DeviceInfoView';
import { ModeSwitcher } from './views/ModeSwitcher';
import { ModeView } from './views/ModeViews';
import { getArStarPosition, needsOrientationPermission, requestOrientation, useCameraFeed } from './views/pseudoAr';
import { UniverseScene } from './views/UniverseScene';
import { detectDevice, modeSupportOf, onXrDeviceChange, pickInitialMode, type DeviceInfo, type ModeSupport, type ViewMode } from './views/viewMode';
import { exitXr, xrStore } from './views/xrStore';

// 宇宙の編集画面（銀河の名前とビッグバン #66 のあと）。
// 恒星の配置（#63）・天体の編集（#64 + #68）と、モードの切り替え（#6）をまとめる。
// 宇宙のデータと再生の状態はここで持つので、モードを切り替えても消えない。

const defaultPrimaryStar: CelestialBody = {
  ...sampleUniverse.bodies[0],
  id: 'primary-star',
  distance: 0,
  speedRatio: 1,
};

type AppProps = {
  initialUniverse: Universe;
  /** 部屋の中での原点（メートル）。配置を解除したときは null。 */
  onStarOriginChange?: (position: Vec3 | null) => void;
};

export function App({ initialUniverse, onStarOriginChange }: AppProps) {
  // ④ 新規作成時は見本惑星を自動で入れず、空の宇宙からスタートする
  const [universe, setUniverse] = useState<Universe>(() => ({
    ...initialUniverse,
    bodies: initialUniverse.bodies.length > 0 ? [initialUniverse.bodies[0]] : [],
  }));
  const { bodies } = universe;

  // 再生の状態。止まっている間は、天体を主星から一列に並べる（initSimulation は distance だけ x 軸に置く。lineLayout と同じ並び）。
  // 天体を足したり変えたりしたら、一列に並べ直す
  const simRef = useRef<SimulationState>(initSimulation(bodies));
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    simRef.current = initSimulation(bodies);
  }, [bodies]);

  // ---- モード ----
  const [support, setSupport] = useState<ModeSupport>({ pc: true, 'pseudo-ar': false, xr: false });
  const [mode, setMode] = useState<ViewMode>('pc');
  const [device, setDevice] = useState<DeviceInfo | null>(null);
  const [xrError, setXrError] = useState<string | null>(null);

  // ---- 恒星の配置（PC・スマホ）----
  const [starPosition, setStarPosition] = useState<Vec3 | null>(null);
  const [cameraError, setCameraError] = useState('');
  const [orientationEnabled, setOrientationEnabled] = useState(false);
  const [orientationError, setOrientationError] = useState('');
  const sceneCamera = useRef<Camera | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  useCameraFeed(videoRef, mode === 'pseudo-ar', setCameraError);

  // 最初に端末を調べて、モードを自動で決める
  useEffect(() => {
    let cancelled = false;
    detectDevice().then((d) => {
      if (cancelled) return;
      const initial = pickInitialMode(d);
      setDevice(d);
      setSupport(modeSupportOf(d));
      setMode(initial);
      if (initial === 'pseudo-ar' && !needsOrientationPermission()) requestOrientation().then(setOrientationEnabled);
    });
    const stop = onXrDeviceChange(() => {
      detectDevice().then((d) => {
        if (cancelled) return;
        setDevice(d);
        setSupport(modeSupportOf(d));
      });
    });
    return () => {
      cancelled = true;
      stop();
    };
  }, []);

  // Quest では恒星を決まった場所（ModeViews の XR_UNIVERSE_POSITION）に自動で置く
  useEffect(() => {
    if (mode === 'xr') addPrimaryStarIfEmpty();
  }, [mode]);

  const changeMode = (next: ViewMode) => {
    if (mode === 'xr' && next !== 'xr') exitXr();
    if (next === 'pseudo-ar' && mode !== 'pseudo-ar') enableOrientation();
    setMode(next);
  };

  const enableOrientation = () => {
    setOrientationError('');
    requestOrientation().then((ok) => {
      setOrientationEnabled(ok);
      if (!ok) setOrientationError('端末の向きを取得できないため、正面に配置します。');
    });
  };

  const enterAr = async () => {
    setXrError(null);
    try {
      const session = await xrStore.enterAR();
      if (!session) setXrError('ARに入れませんでした（ブラウザがARのセッションを返しませんでした）');
    } catch (err) {
      const reason = err instanceof Error ? `${err.name} ${err.message}` : String(err);
      setXrError(`ARに入れませんでした：${reason}`);
    }
  };

  // ---- 天体の編集（#63・#64・#68統合）----
  const setBodies = (nextBodies: CelestialBody[]) => {
    setUniverse((current) => ({ ...current, bodies: nextBodies }));
  };

  const addPrimaryStarIfEmpty = () => {
    setUniverse((current) =>
      current.bodies.length === 0 ? { ...current, bodies: [defaultPrimaryStar] } : current,
    );
  };

  const placeStar = (position: Vec3) => {
    addPrimaryStarIfEmpty();
    setStarPosition(position);
    onStarOriginChange?.(position);
  };

  const placeWithArCrosshair = () => {
    if (sceneCamera.current && !starPosition) placeStar(getArStarPosition(sceneCamera.current));
  };

  const resetPlacement = () => {
    setPlaying(false);
    setStarPosition(null);
    onStarOriginChange?.(null);
  };

  // ② 再生中に個別天体の速度倍率（speedRatio）を変更する
  const handleSpeedRatioChange = (id: string, speedRatio: number) => {
    setBodies(bodies.map((b) => (b.id === id ? { ...b, speedRatio } : b)));
  };

  // 主星を置いたか（Quest は自動で置くので、天体があれば置いたことにする）
  const placed = mode === 'xr' ? bodies.length > 0 : starPosition !== null;

  return (
    <main>
      <header className="app-bar">
        <h1>{universe.name}</h1>
        <ModeSwitcher mode={mode} support={support} onChange={changeMode} />
      </header>
      <div className="app-bar">
        {placed && (
          <button type="button" onClick={() => setPlaying((p) => !p)}>
            {playing ? '一時停止（編集に戻る）' : '再生'}
          </button>
        )}
        {mode !== 'xr' && starPosition && !playing && (
          <button type="button" onClick={resetPlacement}>
            位置をやり直す
          </button>
        )}
        {mode === 'pseudo-ar' && !orientationEnabled && (
          <button type="button" onClick={enableOrientation}>
            向きセンサーを使う
          </button>
        )}
        {mode === 'xr' && (
          <button type="button" className="primary" onClick={enterAr}>
            ARで見る
          </button>
        )}
      </div>
      <p role="status">
        {mode === 'xr'
          ? '「ARで見る」で、部屋に宇宙が浮かびます'
          : !starPosition
            ? mode === 'pc'
              ? '床をクリックして、恒星を置いてください'
              : '画面中央の照準を押して、恒星を置いてください'
            : playing
              ? '再生中です。「一時停止（編集に戻る）」で天体の編集に戻れます。'
              : '恒星を配置しました。下のパネルから天体を追加・編集できます。'}
      </p>
      {cameraError && <p role="alert">{cameraError}</p>}
      {mode === 'pseudo-ar' && orientationError && <p role="status">{orientationError}</p>}
      {xrError && (
        <p className="xr-error" role="alert">
          {xrError}
        </p>
      )}
      <DeviceInfoView info={device} mode={mode} />
      <div className={`scene ${mode === 'pseudo-ar' ? 'ar-mode' : ''}`} role="region" aria-label="宇宙の3D表示">
        {mode === 'pseudo-ar' && <video ref={videoRef} className="camera-feed" autoPlay muted playsInline />}
        <Canvas
          camera={{ fov: 55 }}
          onCreated={({ camera }) => {
            sceneCamera.current = camera;
          }}
          fallback={<p>3D表示にはWebGL対応のブラウザが必要です。</p>}
        >
          <XR store={xrStore}>
            <ModeView mode={mode} origin={starPosition} onPlace={placeStar} orientationEnabled={orientationEnabled}>
              <UniverseScene universe={universe} simRef={simRef} playing={playing} />
            </ModeView>
          </XR>
        </Canvas>
        {mode === 'pseudo-ar' && !starPosition && (
          <button type="button" className="crosshair" aria-label="画面中央の照準の先に恒星を置く" onClick={placeWithArCrosshair}>
            <span />
          </button>
        )}
      </div>

      {/* ② 再生画面（playing 中）に個別天体の速度倍率を変更できるコントロールを表示 */}
      {placed && playing && bodies.length > 1 && (
        <section
          aria-label="再生中の速度調整"
          style={{
            marginTop: '16px',
            padding: '16px',
            borderRadius: '12px',
            background: '#131c31',
            color: '#f0f4ff',
            display: 'grid',
            gap: '12px',
          }}
        >
          <h2 style={{ margin: 0, fontSize: '1.05rem' }}>再生中の速度調整（公転スピード）</h2>
          {bodies.slice(1).map((body) => (
            <label key={body.id} style={{ display: 'grid', gap: '4px', fontSize: '0.9rem' }}>
              <span>
                {body.name} の速さ倍率: {body.speedRatio.toFixed(2)} 倍
              </span>
              <input
                type="range"
                min={0.1}
                max={2.0}
                step={0.05}
                value={body.speedRatio}
                onChange={(e) => handleSpeedRatioChange(body.id, Number(e.target.value))}
              />
            </label>
          ))}
        </section>
      )}

      {/* ④ 主星配置後にのみ編集パネルを表示し、#64の仮パネルと統合 */}
      {placed && !playing && (
        <BodyEditorPanel bodies={bodies} onChangeBodies={setBodies} />
      )}
    </main>
  );
}
