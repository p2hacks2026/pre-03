import { Canvas } from '@react-three/fiber';
import { XR } from '@react-three/xr';
import { useEffect, useRef, useState } from 'react';
import type { Camera } from 'three';
import { BodyEditor } from './BodyEditor';
import { UniverseNameDialog } from './UniverseNameDialog';
import { MAX_BODIES, MAX_STARS } from './config';
import { initSimulation, type SimulationState } from './physics/simulation';
import { sampleUniverse } from './sample';
import type { BodyKind, CelestialBody, Universe, Vec3 } from './types';
import { DeviceInfoView } from './views/DeviceInfoView';
import { ModeSwitcher } from './views/ModeSwitcher';
import { ModeView } from './views/ModeViews';
import { getArStarPosition, needsOrientationPermission, requestOrientation, useCameraFeed } from './views/pseudoAr';
import { UniverseScene } from './views/UniverseScene';
import { HandControls } from './views/HandControls';
import { detectDevice, modeSupportOf, onXrDeviceChange, pickInitialMode, type DeviceInfo, type ModeSupport, type ViewMode } from './views/viewMode';
import { exitXr, xrStore } from './views/xrStore';

// ビッグバンの後の編集・再生画面。
// 恒星の配置（#63）・天体の追加と削除（#64）と、モードの切り替え（#6）をまとめる。
// 宇宙のデータと再生の状態はここで持つので、モードを切り替えても消えない。

const primaryStar = sampleUniverse.bodies[0];
const planetTemplate = sampleUniverse.bodies[1];

type AppProps = {
  initialUniverse: Universe;
  /** 部屋の中での原点（メートル）。配置を解除したときは null。 */
  onStarOriginChange?: (position: Vec3 | null) => void;
};

export function App({ initialUniverse, onStarOriginChange }: AppProps) {
  const [universe, setUniverse] = useState(initialUniverse);
  const [editing, setEditing] = useState(true);
  const [naming, setNaming] = useState(false);
  const { bodies } = universe;
  const nextBodyNumber = useRef(1);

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
      // 許可のいらない端末（Android など）は、そのまま向きセンサーを使う。iPhone はボタンを押してから
      if (initial === 'pseudo-ar' && !needsOrientationPermission()) requestOrientation().then(setOrientationEnabled);
    });
    // あとから XR に入れるようになったら、使えるモードだけ取り直す（今のモードは変えない）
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

  /** 向きセンサーを使えるようにする（iPhone ではボタンを押したときに呼ぶ） */
  const enableOrientation = () => {
    setOrientationError('');
    requestOrientation().then((ok) => {
      setOrientationEnabled(ok);
      if (!ok) setOrientationError('端末の向きを取得できないため、正面に配置します。');
    });
  };

  // AR に入る。入れなかったときは理由を画面に出す（何も起きないと原因が分からないため）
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

  // ---- 天体の編集（#63・#64）----
  const updateBodies = (update: (bodies: CelestialBody[]) => CelestialBody[]) => {
    setUniverse((current) => {
      const updatedBodies = update(current.bodies);
      return updatedBodies === current.bodies ? current : { ...current, bodies: updatedBodies };
    });
  };

  const addPrimaryStarIfEmpty = () => {
    updateBodies((current) => (current.length === 0 ? [primaryStar] : current));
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
    setStarPosition(null);
    onStarOriginChange?.(null);
  };

  const addBody = (kind: BodyKind) => {
    const number = nextBodyNumber.current++;
    const template = kind === 'star' ? primaryStar : planetTemplate;
    const name = kind === 'star' ? '恒星' : '惑星';

    updateBodies((current) => {
      if (current.length >= MAX_BODIES) return current;
      if (kind === 'star' && current.filter((body) => body.kind === 'star').length >= MAX_STARS) {
        return current;
      }
      const lastDistance = Math.max(...current.map((body) => body.distance));
      const body = {
        ...template,
        id: `body-${number}`,
        name: `${name}${number}`,
        distance: lastDistance + planetTemplate.distance,
      };
      return [...current, body];
    });
  };

  const removeBody = (id: string) => {
    updateBodies((current) => current.filter((body) => body.id !== id));
  };

  const changeBodyDistance = (id: string, distance: number) => {
    updateBodies((current) => current.map((body) => (body.id === id ? { ...body, distance } : body)));
  };

  // 主星を置いたか（Quest は自動で置くので、天体があれば置いたことにする）
  const placed = mode === 'xr' ? bodies.length > 0 : starPosition !== null;

  const finishEditing = () => {
    if (!placed) return;
    if (!universe.name.trim()) {
      setNaming(true);
      return;
    }
    setEditing(false);
  };

  const nameUniverse = (name: string) => {
    setUniverse((current) => current.name.trim() ? current : { ...current, name });
    setNaming(false);
    setEditing(false);
  };

  const returnToEditing = () => {
    setPlaying(false);
    simRef.current = initSimulation(bodies);
    setEditing(true);
  };

  return (
    <main>
      <header className="app-bar">
        <h1>{universe.name || '宇宙をつくる'}</h1>
        <ModeSwitcher mode={mode} support={support} onChange={changeMode} />
      </header>
      <div className="app-bar">
        {placed && !editing && (
          <button type="button" onClick={() => setPlaying((p) => !p)}>
            {playing ? '一時停止' : '再生'}
          </button>
        )}
        {!editing && <button type="button" onClick={returnToEditing}>編集に戻る</button>}
        {editing && mode !== 'xr' && starPosition && (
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
      {(editing || !starPosition || mode === 'xr') && <p role="status">
        {mode === 'xr'
          ? '「ARで見る」で、部屋に宇宙が浮かびます'
          : !starPosition
            ? mode === 'pc'
              ? '床をクリックして、恒星を置いてください'
              : '画面中央の照準を押して、恒星を置いてください'
            : '恒星を配置しました。「位置をやり直す」で置き直せます。'}
      </p>}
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
              {mode === 'xr' && !editing && <HandControls playing={playing} onPlayingChange={setPlaying} />}
            </ModeView>
          </XR>
        </Canvas>
        {mode === 'pseudo-ar' && !starPosition && (
          <button type="button" className="crosshair" aria-label="画面中央の照準の先に恒星を置く" onClick={placeWithArCrosshair}>
            <span />
          </button>
        )}
      </div>
      {placed && editing && <>
        <BodyEditor bodies={bodies} onAdd={addBody} onRemove={removeBody} onDistanceChange={changeBodyDistance} />
        <button type="button" className="primary finish-editing" onClick={finishEditing}>完成</button>
      </>}
      {naming && <UniverseNameDialog onConfirm={nameUniverse} onCancel={() => setNaming(false)} />}
    </main>
  );
}
