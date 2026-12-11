import { Canvas } from '@react-three/fiber';
import { XR } from '@react-three/xr';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { Camera, Vector3 } from 'three';
import { BodyEditor } from './BodyEditor';
import { MAX_BODIES, MAX_STARS } from './config';
import { createHands, type Handedness, type HandLockOwner } from './input/hands';
import { initSimulation, type SimulationState } from './physics/simulation';
import { sampleUniverse } from './sample';
import type { BodyKind, CelestialBody, Universe, Vec3 } from './types';
import { CreateBodyGesture } from './views/CreateBodyGesture';
import { CutToDelete } from './views/CutToDelete';
import { DialToSpeed } from './views/DialToSpeed';
import { FrameToResize } from './views/FrameToResize';
import { PokeToSelect } from './views/PokeToSelect';
import { DeviceInfoView } from './views/DeviceInfoView';
import { ModeSwitcher } from './views/ModeSwitcher';
import { DraftBody } from './views/DraftBody';
import { PalmToEdit } from './views/PalmToEdit';
import { PlaceDraftGesture } from './views/PlaceDraftGesture';
import { FingerTouchContext } from './views/panel/PanelParts';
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
const getXrSession = () => xrStore.getState().session;

function getArError(error: unknown): string {
  const name = error instanceof Error ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'ARの利用が許可されませんでした。Quest ブラウザーで開き、許可を確認して再試行できます。';
  }
  if (name === 'NotSupportedError') {
    return 'このブラウザーではARを開始できませんでした。Quest ブラウザーで開き直すか、PC表示で続けてください。';
  }
  return 'ARを開始できませんでした。ほかのAR体験を閉じて再試行するか、PC表示で続けてください。';
}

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
  // 手の操作を今使っているもの（両手で作る・つまんで動かす・L字で大きさを変える）。使っている間は、ほかの手の操作を止める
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
  /** 下書きを宇宙（一列の、決めた距離の場所）に入れる。distance を渡すと、その距離に入れる（手で置いたとき） */
  const commitDraft = (distance?: number) => {
    if (!draft) return;
    const body = distance === undefined ? draft.body : { ...draft.body, distance };
    const bodies = [...universe.bodies, body];
    setUniverse({ ...universe, bodies });
    simRef.current = initSimulation(bodies);
    setDraft(null);
    setDraftInHand(false);
  };
  // 下書きを両手で握って、手の中に移している間は true（浮かべている下書きを隠す。PlaceDraftGesture）
  const [draftInHand, setDraftInHand] = useState(false);
  // 浮かべている下書きを見せる大きさの倍率（両手で握るとき、手の幅に合わせて小さくなる）
  const draftScale = useRef(1);

  // 手で置いた（左手でつまんだ）とき：その距離で宇宙に入れて、そのまま編集を終えて再生する
  // （changeEditing(false) は中で下書きをもう一度入れてしまうので使わない）
  const placeDraftByHand = (distance: number) => {
    commitDraft(distance);
    setEditing(false);
    setPlaying(true);
  };

  // 手のひらを上に向けて開いたときの、パネルの場所（ワールド座標）。null ならいつもの場所。編集を終えたら戻す
  const [panelAnchor, setPanelAnchor] = useState<Vector3 | null>(null);
  // パネルを出した手（手のひらを上に向けた手）。光線で切る操作（CutToDelete）は、もう片方の手だけで使う
  const [panelSide, setPanelSide] = useState<Handedness | null>(null);
  useEffect(() => {
    if (!editing) {
      setPanelAnchor(null);
      setPanelSide(null);
    }
  }, [editing]);
  const openEditingAt = (position: Vector3, side: Handedness) => {
    setPanelAnchor(position);
    setPanelSide(side);
    if (!editing) changeEditing(true);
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
  // 宇宙全体の速さの倍率（TIME_SCALES）。Quest でつまんでひねると変わる（DialToSpeed）。モードを切り替えても残す
  const timeScale = useRef(1);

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
  const [xrEnded, setXrEnded] = useState(false);
  const [xrBusy, setXrBusy] = useState<'starting' | 'ending' | null>(null);
  const xrPending = useRef(false);
  const xrSession = useSyncExternalStore(xrStore.subscribe, getXrSession);

  useEffect(() => xrStore.subscribe((current, previous) => {
    if (previous.session && !current.session) setXrEnded(true);
  }), []);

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
    const refreshSupport = () => {
      detectDevice().then((d) => {
        if (cancelled) return;
        setDevice(d);
        setSupport(modeSupportOf(d));
      });
    };
    const stop = onXrDeviceChange(refreshSupport);
    const stopEmulator = xrStore.subscribe((current, previous) => {
      if (current.emulator !== previous.emulator) refreshSupport();
    });
    return () => {
      cancelled = true;
      stop();
      stopEmulator();
    };
  }, []);

  // Quest では恒星を決まった場所（ModeViews の XR_UNIVERSE_POSITION）に自動で置く
  useEffect(() => {
    if (mode === 'xr') addPrimaryStarIfEmpty();
  }, [mode]);

  const endAr = async (): Promise<boolean> => {
    if (xrPending.current) return false;
    if (!getXrSession()) return true;
    xrPending.current = true;
    setXrBusy('ending');
    setXrError(null);
    try {
      await exitXr();
      return true;
    } catch {
      if (!getXrSession()) return true;
      setXrError('ARを終了できませんでした。もう一度試すか、Quest のメニューから終了してください。');
      return false;
    } finally {
      xrPending.current = false;
      setXrBusy(null);
    }
  };

  const changeMode = async (next: ViewMode) => {
    if (xrPending.current || mode === next) return;
    // ARの終了に失敗したら、モードも下書きもそのまま
    if (mode === 'xr' && getXrSession() && !(await endAr())) return;
    // 下書きは Quest の中でしか見えないので、Quest のモードから出るときに宇宙に入れる
    if (mode === 'xr' && next !== 'xr') commitDraft();
    if (next === 'pseudo-ar' && mode !== 'pseudo-ar') enableOrientation();
    setXrEnded(false);
    setXrError(null);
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

  // WebXR の開始は準備パネルのボタン操作から直接呼ぶ。
  const enterAr = async () => {
    if (xrPending.current || getXrSession() || !support.xr) return;
    xrPending.current = true;
    setXrBusy('starting');
    setXrEnded(false);
    setXrError(null);
    try {
      const session = await xrStore.enterAR();
      if (!session) setXrError('ARセッションを開始できませんでした。再試行するか、PC表示で続けてください。');
    } catch (err) {
      setXrError(getArError(err));
    } finally {
      xrPending.current = false;
      setXrBusy(null);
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
        <ModeSwitcher mode={mode} support={support} busy={xrBusy !== null} onChange={changeMode} />
      </header>
      {mode === 'xr' && (
        <section className="ar-preparation" aria-labelledby="ar-preparation-title">
          <h2 id="ar-preparation-title">Quest ARの準備</h2>
          <p role="status">
            {xrBusy === 'starting' ? 'ARを開始しています…' : xrBusy === 'ending' ? 'ARを終了しています…' :
              xrSession ? 'ARを利用中です。' : xrEnded ? 'ARを終了しました。もう一度ARを開始するか、PC表示で続けられます。' :
              !support.xr ? 'このブラウザーではARを利用できません。Quest のブラウザーで開き直すか、PC表示で続けてください。' :
              device?.immersiveAr ? 'ARを利用できます。「ARをはじめる」でブラウザーの案内に従ってください。' :
              'ARの対応を確認できませんでした。Quest のブラウザーでARの開始を試せます。'}
          </p>
          {xrError && <p className="xr-error" role="alert">{xrError}</p>}
          <div className="app-bar">
            {xrSession ? (
              <button type="button" disabled={xrBusy !== null} onClick={endAr}>ARを終了</button>
            ) : (
              <button type="button" className="primary" disabled={xrBusy !== null || !support.xr} onClick={enterAr}>
                {xrError ? 'ARを再試行' : 'ARをはじめる'}
              </button>
            )}
            <button type="button" disabled={xrBusy !== null} onClick={() => changeMode('pc')}>PC表示で続ける</button>
          </div>
        </section>
      )}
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
      </div>
      {mode !== 'xr' && <p role="status">
        {!starPosition
          ? mode === 'pc'
            ? '床をクリックして、恒星を置いてください'
            : '画面中央の照準を押して、恒星を置いてください'
          : '恒星を配置しました。「位置をやり直す」で置き直せます。'}
      </p>}
      {cameraError && <p role="alert">{cameraError}</p>}
      {mode === 'pseudo-ar' && orientationError && <p role="status">{orientationError}</p>}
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
              <UniverseScene universe={universe} simRef={simRef} playing={playing} timeScale={timeScale} />
              {mode === 'xr' && (
                <>
                  <HandControls hands={hands} playing={playing} onPlayingChange={changePlayingByHand} handLock={handLock} />
                  <PalmToEdit hands={hands} handLock={handLock} onOpen={openEditingAt} />
                  {draft && !draftInHand && <DraftBody key={draft.body.id} body={draft.body} from={draft.from} position={draft.position} scaleRef={draftScale} />}
                  <PlaceDraftGesture
                    hands={hands}
                    simRef={simRef}
                    handLock={handLock}
                    draft={draft && { body: draft.body, position: draft.position }}
                    onHoldChange={setDraftInHand}
                    onPlace={placeDraftByHand}
                    draftScale={draftScale}
                  />
                  {/* 3Dパネルのボタンを、人差し指で触れて押せるようにする（PanelButton が手の状態を読む） */}
                  <FingerTouchContext.Provider value={hands}>
                    <XrEditPanel
                      universe={editUniverse}
                      simRef={simRef}
                      editing={editing}
                      selectedId={selectedId}
                      onSelect={setSelectedId}
                      onEditingChange={changeEditing}
                      onBodiesChange={changeBodies}
                      draft={draft && { id: draft.body.id, position: draft.position }}
                      onCommitDraft={() => commitDraft()}
                      anchor={panelAnchor}
                    />
                  </FingerTouchContext.Provider>
                  <CreateBodyGesture
                    universe={editUniverse}
                    hands={hands}
                    simRef={simRef}
                    handLock={handLock}
                    onCreate={createDraft}
                    enabled={!editing}
                  />
                  <FrameToResize
                    universe={editUniverse}
                    hands={hands}
                    simRef={simRef}
                    handLock={handLock}
                    editing={editing}
                    draft={draft && { id: draft.body.id, position: draft.position }}
                    selectedId={selectedId}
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
                  {/* 手の操作：指でつついて選ぶ・光線で切って消す（編集中）、つまんでひねって宇宙の速さを変える（再生画面）。
                      つまんで動かす（PinchToMove）より後に置き、先に手を持った操作を優先する */}
                  <PokeToSelect
                    universe={editUniverse}
                    hands={hands}
                    simRef={simRef}
                    handLock={handLock}
                    editing={editing}
                    draft={draft && { id: draft.body.id, position: draft.position }}
                    onSelect={setSelectedId}
                  />
                  <CutToDelete
                    universe={editUniverse}
                    hands={hands}
                    simRef={simRef}
                    handLock={handLock}
                    editing={editing}
                    draft={draft && { id: draft.body.id, position: draft.position }}
                    selectedId={selectedId}
                    onSelect={setSelectedId}
                    onBodiesChange={changeBodies}
                    panelSide={panelSide}
                  />
                  <DialToSpeed hands={hands} handLock={handLock} editing={editing} timeScale={timeScale} />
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
