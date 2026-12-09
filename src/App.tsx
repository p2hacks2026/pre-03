import { Canvas } from '@react-three/fiber';
import { XR } from '@react-three/xr';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Camera } from 'three';
import { BodyEditor } from './BodyEditor';
import { MAX_BODIES, MAX_STARS } from './config';
import { createHands, type HandLockOwner } from './input/hands';
import { initSimulation, type SimulationState } from './physics/simulation';
import { sampleUniverse } from './sample';
import type { BodyKind, CelestialBody, Universe, Vec3 } from './types';
import { CreateBodyGesture } from './views/CreateBodyGesture';
import { FrameToResize } from './views/FrameToResize';
import { DeviceInfoView } from './views/DeviceInfoView';
import { ModeSwitcher } from './views/ModeSwitcher';
import { DraftBody } from './views/DraftBody';
import { ModeView, XR_DEFAULT_HEIGHT } from './views/ModeViews';
import { getArStarPosition, needsOrientationPermission, requestOrientation, useCameraFeed } from './views/pseudoAr';
import { UniverseScene } from './views/UniverseScene';
import { HandControls } from './views/HandControls';
import { PinchToMove } from './views/PinchToMove';
import { XrEditPanel } from './views/panel/XrEditPanel';
import { detectDevice, modeSupportOf, onXrDeviceChange, pickInitialMode, type DeviceInfo, type ModeSupport, type ViewMode } from './views/viewMode';
import { exitXr, xrStore } from './views/xrStore';

// 宇宙の編集画面（銀河の名前とビッグバン #66 のあと）。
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
  const { bodies } = universe;
  const nextBodyNumber = useRef(1);

  // 再生の状態。止まっている間は、天体を主星から一列に並べる（initSimulation は distance だけ x 軸に置く。lineLayout と同じ並び）。
  // 天体を足したり変えたりしたら、一列に並べ直す
  const simRef = useRef<SimulationState>(initSimulation(bodies));
  const [playing, setPlaying] = useState(false);
  // ただし、つまんで距離を変えたとき（PinchToMove）は、動いている宇宙をそのまま続けたいので並べ直さない
  const keepSimulationOnce = useRef(false);
  useEffect(() => {
    if (keepSimulationOnce.current) {
      keepSimulationOnce.current = false;
      return;
    }
    simRef.current = initSimulation(bodies);
  }, [bodies]);

  // 両手の状態。パー・グー（HandControls）とつまむ操作（PinchToMove）で同じものを使う
  const hands = useMemo(createHands, []);
  // 手の操作を今使っているもの（両手で作る・つまんで動かす・枠で大きさを変える）。使っている間は、ほかの手の操作を止める
  const handLock = useRef<HandLockOwner | null>(null);

  // つまんで動かした惑星の距離を、宇宙のデータにも書き戻す（モードを切り替えても残るように）
  // 再生中は動いている宇宙をそのまま続ける。止まっている（編集中）ときは、一列に並べ直す
  const changeDistance = (id: string, distance: number) => {
    keepSimulationOnce.current = playing;
    setUniverse((u) => ({ ...u, bodies: u.bodies.map((b) => (b.id === id ? { ...b, distance } : b)) }));
  };

  // 編集の間（3Dパネル #56）は再生を止めて、天体を一列に並べる。編集で何か変えたら、並べ直す
  const [editing, setEditing] = useState(false);
  // 3Dパネルで選んでいる天体
  const [selectedId, setSelectedId] = useState<string | null>(null);
  useEffect(() => {
    if (editing) simRef.current = initSimulation(universe.bodies);
  }, [editing, universe]);

  // 両手で作ったばかりの天体（下書き）。編集の間は一列に入れず、作った場所（目の前）に浮かべる
  // from：できた場所（両手の間）。position：編集しやすい場所（目の前の少し先）
  const [draft, setDraft] = useState<{ body: CelestialBody; from: Vec3; position: Vec3 } | null>(null);
  // 3Dパネルと両手の操作には、下書きも含めた一覧を見せる（数の上限も下書きを含めて数える）
  const editUniverse = useMemo<Universe>(
    () => (draft ? { ...universe, bodies: [...universe.bodies, draft.body] } : universe),
    [universe, draft],
  );
  /** 下書きを宇宙（一列の、決めた距離の場所）に入れる */
  const commitDraft = () => {
    if (!draft) return;
    const bodies = [...universe.bodies, draft.body];
    setUniverse({ ...universe, bodies });
    simRef.current = initSimulation(bodies);
    setDraft(null);
  };

  const changeEditing = (next: boolean) => {
    if (!next) commitDraft();
    setEditing(next);
    setPlaying(!next);
  };
  // 上の「再生」ボタン（PC・スマホ）で再生を始めたら、編集は終わり
  const changePlaying = (next: boolean) => {
    if (next) {
      commitDraft();
      setEditing(false);
    }
    setPlaying(next);
  };
  // パー・グー：編集の間は反応しない（編集を終えるのは3Dパネルの「▶ 再生」だけ）
  const changePlayingByHand = (next: boolean) => {
    if (!editing) setPlaying(next);
  };

  // 両手で天体を作ったら、下書きとして目の前に浮かべ、その天体を選んで編集を始める。
  // 前の下書きが残っていたら、先に宇宙に入れる
  const createDraft = (body: CelestialBody, from: Vec3, position: Vec3) => {
    commitDraft();
    setDraft({ body, from, position });
    setSelectedId(body.id);
    setEditing(true);
    setPlaying(false);
  };

  // Quest で宇宙を置く高さ（m）。主星をつまんで上下に動かすと変わる。モードを切り替えても残す
  const universeHeight = useRef(XR_DEFAULT_HEIGHT);

  // 3Dパネルでの変更。下書きへの変更は下書きに、それ以外は宇宙に振り分ける
  const changeBodies = (change: (bodies: CelestialBody[]) => CelestialBody[]) => {
    const next = change(editUniverse.bodies);
    if (draft) {
      const body = next.find((b) => b.id === draft.body.id);
      setDraft(body ? { ...draft, body } : null); // 一覧から消えたら、下書きを取り消す
    }
    setUniverse((u) => ({ ...u, bodies: next.filter((b) => b.id !== draft?.body.id) }));
  };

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
    if (mode === 'xr' && next !== 'xr') {
      commitDraft(); // 下書きは Quest の中でしか見えないので、出るときに宇宙に入れる
      exitXr();
    }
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

  return (
    <main>
      <header className="app-bar">
        <h1>{universe.name}</h1>
        <ModeSwitcher mode={mode} support={support} onChange={changeMode} />
      </header>
      <div className="app-bar">
        {placed && (
          <button type="button" onClick={() => changePlaying(!playing)}>
            {playing ? '一時停止' : '再生'}
          </button>
        )}
        {mode !== 'xr' && starPosition && (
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
            : '恒星を配置しました。「位置をやり直す」で置き直せます。'}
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
            <ModeView
              mode={mode}
              xrHeight={universeHeight}
              origin={starPosition}
              onPlace={placeStar}
              orientationEnabled={orientationEnabled}
            >
              <UniverseScene universe={universe} simRef={simRef} playing={playing} />
              {mode === 'xr' && (
                <>
                  <HandControls hands={hands} playing={playing} onPlayingChange={changePlayingByHand} handLock={handLock} />
                  {draft && <DraftBody key={draft.body.id} body={draft.body} from={draft.from} position={draft.position} />}
                  <XrEditPanel
                    universe={editUniverse}
                    simRef={simRef}
                    editing={editing}
                    selectedId={selectedId}
                    onSelect={setSelectedId}
                    onEditingChange={changeEditing}
                    onBodiesChange={changeBodies}
                    draft={draft && { id: draft.body.id, position: draft.position }}
                    onCommitDraft={commitDraft}
                  />
                  <CreateBodyGesture universe={editUniverse} hands={hands} simRef={simRef} handLock={handLock} onCreate={createDraft} />
                  <FrameToResize
                    universe={editUniverse}
                    hands={hands}
                    simRef={simRef}
                    handLock={handLock}
                    editing={editing}
                    draft={draft && { id: draft.body.id, position: draft.position }}
                    onSelect={setSelectedId}
                    onBodiesChange={changeBodies}
                  />
                  <PinchToMove
                    universe={universe}
                    hands={hands}
                    simRef={simRef}
                    keepOnLine={!playing}
                    onDistanceChange={changeDistance}
                    handLock={handLock}
                    universeHeight={universeHeight}
                  />
                </>
              )}
            </ModeView>
          </XR>
        </Canvas>
        {mode === 'pseudo-ar' && !starPosition && (
          <button type="button" className="crosshair" aria-label="画面中央の照準の先に恒星を置く" onClick={placeWithArCrosshair}>
            <span />
          </button>
        )}
      </div>
      {placed && (
        <BodyEditor bodies={bodies} onAdd={addBody} onRemove={removeBody} onDistanceChange={changeBodyDistance} />
      )}
    </main>
  );
}
