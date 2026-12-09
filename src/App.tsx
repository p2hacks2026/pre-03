import { Canvas } from '@react-three/fiber';
import { XR } from '@react-three/xr';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createHands } from './input/hands';
import { initSimulation, type SimulationState } from './physics/simulation';
import { sampleUniverse } from './sample';
import type { CelestialBody, Universe, Vec3 } from './types';
import { CreateBodyGesture } from './views/CreateBodyGesture';
import { ModeSwitcher } from './views/ModeSwitcher';
import { ModeView, XR_DEFAULT_HEIGHT } from './views/ModeViews';
import { UniverseScene } from './views/UniverseScene';
import { DeviceInfoView } from './views/DeviceInfoView';
import { DraftBody } from './views/DraftBody';
import { HandControls } from './views/HandControls';
import { PinchToMove } from './views/PinchToMove';
import { XrEditPanel } from './views/panel/XrEditPanel';
import { detectDevice, modeSupportOf, onXrDeviceChange, pickInitialMode, type DeviceInfo, type ModeSupport, type ViewMode } from './views/viewMode';
import { exitXr, xrStore } from './views/xrStore';

export function App() {
  // 宇宙のデータと再生の状態は、モードより上（ここ）で持つ。モードを切り替えても消えない
  const [universe, setUniverse] = useState<Universe>(sampleUniverse);
  const simRef = useRef<SimulationState>(initSimulation(universe.bodies));
  const [playing, setPlaying] = useState(true);
  // 両手の状態。パー・グー（HandControls）とつまむ操作（PinchToMove）で同じものを使う
  const hands = useMemo(createHands, []);
  // 両手で天体を作っている間は true。ほかの手の操作を止める
  const handLock = useRef(false);

  // つまんで動かした惑星の距離を、宇宙のデータにも書き戻す（モードを切り替えても残るように）
  const changeDistance = (id: string, distance: number) => {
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

  const [support, setSupport] = useState<ModeSupport>({ pc: true, 'pseudo-ar': false, xr: false });
  const [mode, setMode] = useState<ViewMode>('pc');
  const [device, setDevice] = useState<DeviceInfo | null>(null);
  const [xrError, setXrError] = useState<string | null>(null);

  // 最初に端末を調べて、モードを自動で決める
  useEffect(() => {
    let cancelled = false;
    detectDevice().then((d) => {
      if (cancelled) return;
      setDevice(d);
      setSupport(modeSupportOf(d));
      setMode(pickInitialMode(d));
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

  const changeMode = (next: ViewMode) => {
    if (mode === 'xr' && next !== 'xr') {
      commitDraft(); // 下書きは Quest の中でしか見えないので、出るときに宇宙に入れる
      exitXr();
    }
    setMode(next);
  };

  return (
    <div className="app">
      <header className="app-bar">
        <h1>{universe.name}</h1>
        <ModeSwitcher mode={mode} support={support} onChange={changeMode} />
        <button type="button" onClick={() => changePlaying(!playing)}>
          {playing ? '一時停止' : '再生'}
        </button>
        {mode === 'xr' && (
          <button type="button" className="primary" onClick={enterAr}>
            ARで見る
          </button>
        )}
      </header>
      {xrError && (
        <p className="xr-error" role="alert">
          {xrError}
        </p>
      )}
      <DeviceInfoView info={device} mode={mode} />
      <div className="scene" role="region" aria-label="宇宙の3D表示">
        <Canvas
          camera={{ position: [0, 1.5, 3], fov: 60 }}
          fallback={<p>3D表示にはWebGL対応のブラウザが必要です。</p>}
        >
          <XR store={xrStore}>
            <ModeView mode={mode} xrHeight={universeHeight}>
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
                  <PinchToMove
                    universe={universe}
                    hands={hands}
                    simRef={simRef}
                    onDistanceChange={changeDistance}
                    handLock={handLock}
                    universeHeight={universeHeight}
                  />
                </>
              )}
            </ModeView>
          </XR>
        </Canvas>
      </div>
    </div>
  );
}
