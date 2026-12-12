import { Canvas } from '@react-three/fiber';
import { XR } from '@react-three/xr';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { Camera, Group } from 'three';
import { BodyEditorPanel } from './components/BodyEditorPanel';
import { EndingCredits } from './components/EndingCredits';
import { BODY_MODELS, type BodyModelId } from './bodyModels';
import { bodySize, TIME_SCALES } from './config';
import { canAddBody, DISTANCE_RANGE, SPEED_RATIO_RANGE, updateBody } from './core/bodyEdits';
import { hintFor } from './core/hints';
import { GalaxyNameForm } from './GalaxyNameForm';
import { createHands, type Handedness, type HandLockOwner, type RoomPoint } from './input/hands';
import { PcDialog } from './PcDialog';
import { PcSessionControls, type PcSession } from './PcSessionControls';
import { applyBodySpeedRatio } from './physics/orbit';
import { initSimulation, type SimulationState } from './physics/simulation';
import { sampleUniverse } from './sample';
import { starPresets } from './presets';
import type { BodyKind, CelestialBody, SimEvent, Universe, Vec3 } from './types';
import { createDraftUniverse } from './universeRepository';
import { UsageHelp } from './UsageNotice';
import { CreateBodyGesture } from './views/CreateBodyGesture';
import { CutToDelete } from './views/CutToDelete';
import { DeviceInfoView } from './views/DeviceInfoView';
import { DialToSpeed } from './views/DialToSpeed';
import { DraftBody, type BodyEditPlacement } from './views/DraftBody';
import { FrameToResize } from './views/FrameToResize';
import { HandControls } from './views/HandControls';
import { ModeSwitcher } from './views/ModeSwitcher';
import { type HorizontalOffset, ModeView, XR_DEFAULT_HEIGHT } from './views/ModeViews';
import { OffscreenAlert } from './views/OffscreenAlert';
import { PinchToMove } from './views/PinchToMove';
import { PlaceDraftGesture } from './views/PlaceDraftGesture';
import { PokeToSelect } from './views/PokeToSelect';
import { getArStarPosition, needsOrientationPermission, requestOrientation } from './views/pseudoAr';
import { PseudoArCameraBackground } from './views/PseudoArView';
import { AlienFollower, alienModelPath } from './scene/AlienFollower';
import { usePersonTracking } from './views/personTracking';
import { UniverseScene } from './views/UniverseScene';
import { FingerTouchContext } from './views/panel/PanelParts';
import { XrEditPanel } from './views/panel/XrEditPanel';
import { PalmToEdit } from './views/PalmToEdit';
import { PanelAppearanceProvider } from './views/panel/PanelAppearance';
import type { BrowserNameRequest } from './views/panel/XrNamePanel';
import { XrUniverseFlow } from './views/panel/XrUniverseFlow';
import { XrEndingCredits } from './views/panel/XrEndingCredits';
import { XrFlowPanel } from './views/panel/XrFlowPanel';
import { detectDevice, modeSupportOf, onXrDeviceChange, pickInitialMode, type DeviceInfo, type ModeSupport, type ViewMode } from './views/viewMode';
import { exitXr, xrStore } from './views/xrStore';
import { resolveNonOverlappingDistance } from './views/placeOnOrbit';

// 宇宙の編集画面（銀河の名前とビッグバン #66 のあと）。
// 恒星の配置（#63）・天体の編集（#64 + #68）と、モードの切り替え（#6）をまとめる。
// 宇宙のデータと再生の状態はここで持つので、モードを切り替えても消えない。

const primaryStar = sampleUniverse.bodies[0];
const getXrSession = () => xrStore.getState().session;
type TimeScale = (typeof TIME_SCALES)[number];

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
  browserMode?: Exclude<ViewMode, 'xr'>;
  pcSession?: PcSession;
  xrWorkflow?: boolean;
  onPcHome?: () => void;
  onPcLibrary?: () => void;
  /** 部屋の中での原点（メートル）。配置を解除したときは null。 */
  onStarOriginChange?: (position: Vec3 | null) => void;
};

export function App({ initialUniverse, browserMode = 'pc', pcSession, xrWorkflow = false, onPcHome, onPcLibrary, onStarOriginChange }: AppProps) {
  const [universe, setUniverse] = useState(initialUniverse);
  const [pcStage, setPcStage] = useState(pcSession?.startAt ?? 'place');
  const [xrWorkspaceOpen, setXrWorkspaceOpen] = useState(false);
  const [savedXrUniverse, setSavedXrUniverse] = useState<Universe>();
  const [xrDialogOpen, setXrDialogOpen] = useState(false);
  const [browserName, setBrowserName] = useState<BrowserNameRequest | null>(null);
  const [browserNameError, setBrowserNameError] = useState('');
  const [helpOpen, setHelpOpen] = useState(false);
  const [browserNameSaving, setBrowserNameSaving] = useState(false);
  const { bodies } = universe;

  // 再生の状態。止まっている間は、天体を主星から一列に並べる（initSimulation は distance だけ x 軸に置く。lineLayout と同じ並び）。
  // 天体を足したり変えたりしたら、一列に並べ直す
  const simRef = useRef<SimulationState>(initSimulation(bodies));
  const editPlaybackSim = useRef<SimulationState>(initSimulation([]));
  const [editPlayback, setEditPlayback] = useState<'ready' | 'playing' | 'paused'>('ready');
  const [playing, setPlaying] = useState(false);
  const [timeScale, setTimeScale] = useState<TimeScale>(1);
  const [hints, setHints] = useState<string[]>([]);
  const [inactiveBodyIds, setInactiveBodyIds] = useState<string[]>([]);
  const offscreenAlertRef = useRef<HTMLAnchorElement>(null);
  const [pcRewindTrigger, setPcRewindTrigger] = useState(0);
  const [pcSaveRequested, setPcSaveRequested] = useState(false);
  const [xrRewindTrigger, setXrRewindTrigger] = useState(0);
  const [showEnding, setShowEnding] = useState(false);
  const endingTimerRef = useRef<number | null>(null);

  const clearEnding = useCallback(() => {
    if (endingTimerRef.current !== null) {
      window.clearTimeout(endingTimerRef.current);
      endingTimerRef.current = null;
    }
    setShowEnding(false);
  }, []);

  const handleEnding = useCallback(() => {
    if (endingTimerRef.current !== null) {
      window.clearTimeout(endingTimerRef.current);
    }
    endingTimerRef.current = window.setTimeout(() => {
      endingTimerRef.current = null;
      setShowEnding(true);
    }, 900);
  }, []);

  useEffect(() => () => {
    if (endingTimerRef.current !== null) {
      window.clearTimeout(endingTimerRef.current);
    }
  }, []);

  const handleSimEvents = (newEvents: SimEvent[]) => {
    setInactiveBodyIds(simRef.current.bodies.filter((body) => !body.alive).map((body) => body.id));
    const newHints = newEvents.map((event) => hintFor(event, universe.bodies));
    setHints((previous) => [...previous, ...newHints]);
  };

  const resetSimulation = useCallback((nextBodies: CelestialBody[]) => {
    clearEnding();
    setEditPlayback('ready');
    simRef.current = initSimulation(nextBodies);
    setInactiveBodyIds((ids) => ids.length ? [] : ids);
    setHints([]);
  }, [clearEnding]);

  /** 再生画面から「編集に戻る」：初期配置に戻し、ユーザー変更速度(speedRatio)のみ保持し、衝突結果を破棄する */
  const returnToEdit = () => {
    clearEnding();
    setPlaying(false);
    setTimeScale(1);
    setEditing(mode === 'xr');
    resetSimulation(universe.bodies);
    if (pcSession) setPcStage('edit');
  };

  /** ヒント欄の「編集に戻る」ボタン：既存の確認ダイアログがあればそれを開く */
  const requestReturnFromHint = () => {
    if (inPcFlow) {
      setPcRewindTrigger((n) => n + 1);
      return;
    }
    if (inXrFlow) {
      setXrRewindTrigger((n) => n + 1);
      return;
    }
    returnToEdit();
  };

  // ただし、つまんで距離を変えたとき（PinchToMove）や再生中の速度変更時は、動いている宇宙をそのまま続けたいので並べ直さない
  const keepSimulationOnce = useRef(false);
  useEffect(() => {
    if (keepSimulationOnce.current) {
      keepSimulationOnce.current = false;
      return;
    }
    resetSimulation(bodies);
  }, [bodies, resetSimulation]);

  // 両手の状態。パー・グー（HandControls）とつまむ操作（PinchToMove）で同じものを使う
  const hands = useMemo(createHands, []);
  // 手の操作を今使っているもの（両手で作る・つまんで動かす・枠で大きさを変える）。使っている間は、ほかの手の操作を止める
  const handLock = useRef<HandLockOwner | null>(null);

  // つまんで動かした惑星の距離を、宇宙のデータにも書き戻す（モードを切り替えても残るように）
  // 再生中は動いている宇宙をそのまま続ける。止まっている（編集中）ときは、一列に並べ直す
  const changeDistance = (id: string, distance: number) => {
    const current = latestEdit.current;
    const body = current.bodies.find((item) => item.id === id);
    if (!body || body.distance === distance) return;
    recordXrEdit();
    const nextBodies = current.bodies.map((item) => (item.id === id ? { ...item, distance } : item));
    latestEdit.current = { ...current, bodies: nextBodies };
    keepSimulationOnce.current = playing;
    setUniverse((u) => ({ ...u, bodies: nextBodies }));
  };

  // No.21 (#24): 再生中に選択した天体の速度倍率（speedRatio）を変更する
  // 現在の軌道上の速度の大きさを即座に書き換え、初期設定（universe.bodies）にも引き継ぐ
  const changeSpeedRatio = (id: string, nextRatio: number) => {
    const updated = updateBody(universe.bodies, id, { speedRatio: nextRatio });
    const target = updated.find((b) => b.id === id);
    if (!target) return;

    applyBodySpeedRatio(simRef.current.bodies, id, target.speedRatio);
    keepSimulationOnce.current = true;
    setUniverse((u) => ({ ...u, bodies: updated }));
  };

  // 編集の間（3Dパネル #56）は再生を止めて、天体を一列に並べる。編集で何か変えたら、並べ直す
  const [editing, setEditing] = useState(false);
  // 3Dパネル・再生中速度調整で選んでいる天体
  const [selectedId, setSelectedId] = useState<string | null>(null);
  useEffect(() => {
    if (editing) resetSimulation(universe.bodies);
  }, [editing, universe, resetSimulation]);

  // 両手で作ったばかりの天体（下書き）。編集の間は一列に入れず、作った場所（目の前）に浮かべる
  // from：できた場所（両手の間）。position：編集しやすい場所（目の前の少し先）
  const [draft, setDraft] = useState<(BodyEditPlacement & { body: CelestialBody; choosingKind?: boolean }) | null>(null);
  const draftGroup = useRef<Group>(null);
  const placedPreviewGroup = useRef<Group>(null);
  const [placedPreview, setPlacedPreview] = useState<(BodyEditPlacement & { id: string }) | null>(null);
  const [xrActionsPalm, setXrActionsPalm] = useState<RoomPoint | null>(null);
  const [legacyHomeConfirm, setLegacyHomeConfirm] = useState(false);
  const [xrFinishRequested, setXrFinishRequested] = useState(false);
  const snapshot = { bodies, draft, selectedId, placedPreview };
  const latestEdit = useRef(snapshot);
  latestEdit.current = snapshot;
  const editHistory = useRef<Array<typeof snapshot>>([]);
  const [canUndoEdit, setCanUndoEdit] = useState(false);
  const recordedGesture = useRef<HandLockOwner | null>(null);

  function clearXrEditHistory() {
    editHistory.current = [];
    recordedGesture.current = null;
    setCanUndoEdit(false);
  }

  function recordXrEdit() {
    if (mode !== 'xr') return;
    const gesture = handLock.current === 'move' || handLock.current === 'resize' ? handLock.current : null;
    if (gesture && recordedGesture.current === gesture) return;
    recordedGesture.current = gesture;
    editHistory.current = [...editHistory.current.slice(-29), latestEdit.current];
    setCanUndoEdit(true);
  }

  function undoXrEdit() {
    if (handLock.current) return;
    const previous = editHistory.current.pop();
    if (!previous) return;
    setEditPlayback('ready');
    // 両手で作った天体を「一つ戻す」で取り消したときも、作る前の再生の状態に戻す（restoreBeforeDraft）
    const restored = latestEdit.current.draft !== null && previous.draft === null && restoreBeforeDraft(previous.bodies);
    latestEdit.current = previous;
    keepSimulationOnce.current = false;
    if (!restored) setUniverse((current) => ({ ...current, bodies: previous.bodies }));
    setDraft(previous.draft);
    setSelectedId(previous.selectedId);
    setPlacedPreview(previous.placedPreview);
    setCanUndoEdit(editHistory.current.length > 0);
  }
  // 3Dパネルと両手の操作には、下書きも含めた一覧を見せる（数の上限も下書きを含めて数える）
  const editUniverse = useMemo<Universe>(
    () => (draft ? { ...universe, bodies: [...universe.bodies, draft.body] } : universe),
    [universe, draft],
  );
  const placedBody = placedPreview?.id === selectedId ? bodies.find((body) => body.id === selectedId) : undefined;
  const activeDraft = draft?.body.id === selectedId ? draft : null;
  const foreground = activeDraft ?? (placedPreview && placedBody ? { ...placedPreview, body: placedBody } : null);

  function selectBodyForEdit(id: string, placement?: BodyEditPlacement) {
    if (latestEdit.current.draft?.choosingKind) return;
    if (!editing) returnToEdit();
    else if (editPlaybackPlaying) setEditPlayback('ready');
    closePalmActions();
    setSelectedId(id);
    if (placement) {
      setPlacedPreview((previous) => {
        if (previous?.id === id && editorPanelOpen) return previous;
        displayedPreviewPosition.current = [...placement.from];
        return { ...placement, id };
      });
    }
  }

  /** 下書きを宇宙（一列の、決めた距離の場所）に入れる。distance を渡すと、その距離に入れる（手で置いたとき） */
  const commitDraft = (distance?: number) => {
    const current = latestEdit.current;
    if (!current.draft) return;
    beforeDraft.current = null;
    if (current.draft.choosingKind) {
      latestEdit.current = { ...current, draft: null, selectedId: null };
      setDraft(null);
      setSelectedId(null);
      return;
    }
    const targetDistance = distance ?? current.draft.body.distance;
    const baseBody = keepSecondaryStarClear(current.bodies, {
      ...current.draft.body,
      distance: targetDistance,
    });
    // 主星（bodies.length === 0）以外の保存時は、確定した半径で既存天体すべてとの空き位置を再確認・補正する
    const primary = current.bodies[0];
    const resolvedDistance = !primary
      ? baseBody.distance
      : resolveNonOverlappingDistance(
          baseBody.distance,
          Math.max(DISTANCE_RANGE.min, bodySize(primary.radius) + bodySize(baseBody.radius) + 0.05),
          baseBody.radius,
          current.bodies.slice(1).map((b) => ({ distance: b.distance, radius: b.radius })),
        );
    if (resolvedDistance === null) return;
    const body = { ...baseBody, distance: resolvedDistance };
    const nextBodies = [...current.bodies, body];
    latestEdit.current = { ...current, bodies: nextBodies, draft: null };
    setUniverse((u) => ({ ...u, bodies: nextBodies }));
    resetSimulation(nextBodies);
    setDraft(null);
    setDraftInHand(false);
  };

  function keepSecondaryStarClear(bodies: CelestialBody[], body: CelestialBody) {
    const primary = bodies[0];
    if (!primary || body.kind !== 'star') return body;
    // 合計質量で円軌道速度を計算するため、配置マーカーと同じく実際の半径と bodySize の合計＋余裕を最小距離とする
    const minimumDistance = Math.min(DISTANCE_RANGE.max, bodySize(primary.radius) + bodySize(body.radius) + 0.05);
    return body.distance < minimumDistance ? { ...body, distance: minimumDistance } : body;
  }

  // まっさらな宇宙で、最初に作った天体（主星）を編集している間（3Dパネルに主星の候補を出す。手で置く操作は使わない）
  const choosingPrimary = draft !== null && universe.bodies.length === 0;
  /** 主星を決める：宇宙の中心に入れ、パネルを閉じる（編集は続ける。次に両手を合わせると惑星ができる） */
  const confirmPrimary = () => {
    commitDraft(0);
    closePalmActions();
    setPlacedPreview(null);
  };
  // 下書きを両手で握って、手の中に移している間は true（浮かべている下書きを隠す。PlaceDraftGesture）
  const [draftInHand, setDraftInHand] = useState(false);
  /** パネル右隣に浮かべている天体（下書き・既存の天体）の今の位置（DraftBody が毎フレーム更新する。体についてくるため） */
  const displayedPreviewPosition = useRef<Vec3>([0, 0, 0]);
  useEffect(() => {
    if (placedPreview) displayedPreviewPosition.current = [...placedPreview.from];
  }, [placedPreview]);
  const activeDraftFrom = activeDraft?.from;
  useEffect(() => {
    if (activeDraftFrom) displayedPreviewPosition.current = [...activeDraftFrom];
  }, [activeDraftFrom]);
  // 浮かべている下書きを見せる大きさの倍率（両手で握るとき、手の幅に合わせて小さくなる）
  const draftScale = useRef(1);

  // 手で置いた（左手でつまんだ）とき：その距離で宇宙に入れて、そのまま編集を終えて再生する。
  const placeDraftByHand = (distance: number) => {
    if (!latestEdit.current.draft) return;
    commitDraft(distance);
    changeEditing(false);
  };

  // #137 配置済みの天体の編集を決める。色・柄などの変更は、変えたときにもう宇宙のデータに入っているので、
  // 手元に浮かべた天体とパネルを閉じて、一列の天体に戻す（編集は続ける）
  const confirmPlacedEdit = () => {
    latestEdit.current = { ...latestEdit.current, placedPreview: null, selectedId: null };
    setPlacedPreview(null);
    setSelectedId(null);
    setDraftInHand(false);
  };
  // 配置済みの天体を、新しい天体と同じように両手で握って運び、つまんで置いたとき：その距離に移して決め、編集を終えて再生する
  const placePlacedByHand = (id: string, distance: number) => {
    const body = latestEdit.current.bodies.find((item) => item.id === id);
    if (!body) return;
    // 2つ目の恒星は、新しく置くときと同じく主星から離す（keepSecondaryStarClear）
    changeDistance(id, keepSecondaryStarClear(latestEdit.current.bodies, { ...body, distance }).distance);
    confirmPlacedEdit();
    changeEditing(false);
  };

  // パネルを出した手（手のひらを上に向けた手）。光線で切る操作（CutToDelete）は、もう片方の手だけで使う
  const [panelSide, setPanelSide] = useState<Handedness | null>(null);
  function closePalmActions() {
    setXrActionsPalm(null);
    setPanelSide(null);
    setLegacyHomeConfirm(false);
  }

  function togglePalmActions(palm: RoomPoint, side: Handedness) {
    if (xrActionsPalm) closePalmActions();
    else {
      setXrActionsPalm(palm);
      setPanelSide(side);
    }
  }

  // 天体を作る前の状態（作った天体だけを消したとき、ここに戻す。restoreBeforeDraft）
  const beforeDraft = useRef<{
    editing: boolean;
    playing: boolean;
    timeScale: TimeScale;
    hints: string[];
    /** 作る前の宇宙の天体。前の下書きを入れたときは天体が変わるので null（再生の続きには戻さない） */
    bodies: CelestialBody[] | null;
    sim: SimulationState;
  } | null>(null);
  /**
   * 作りかけの天体だけがなくなったとき（光線で切った・一つ戻す）、作る前の再生・編集の状態と倍率に戻す。
   * 宇宙の天体（restBodies）が作る前と同じなら、再生の位置・経過時間・ヒントまで戻して続きから再生する（true を返す。宇宙は書き換えない）。
   * 下書きの間にほかの天体も変えていたら、その変更は残し、初期配置から始める（false）
   */
  function restoreBeforeDraft(restBodies: CelestialBody[]): boolean {
    const before = beforeDraft.current;
    beforeDraft.current = null;
    setDraftInHand(false);
    if (!before) return false;
    setEditing(before.editing);
    setPlaying(before.playing);
    setTimeScale(before.timeScale);
    if (!before.editing) {
      closePalmActions();
      setPlacedPreview(null);
    }
    const kept = before.bodies;
    if (!kept || restBodies.length !== kept.length || !restBodies.every((b, i) => b === kept[i])) return false;
    simRef.current = before.sim;
    setInactiveBodyIds(before.sim.bodies.filter((b) => !b.alive).map((b) => b.id));
    setHints(before.hints);
    return true;
  }

  const changeEditing = (next: boolean) => {
    setEditPlayback('ready');
    if (!next) {
      commitDraft();
      closePalmActions();
      setPlacedPreview(null);
    } else setTimeScale(1);
    setEditing(next);
    setPlaying(!next);
  };
  // Quest の「編集を終える」：作成中の天体は宇宙に入れない（置いた位置で他の天体とぶつかることがあるため）。
  // 作成中の天体があれば、消してよいか先に確かめる
  function finishEditing() {
    if (latestEdit.current.draft) setXrFinishRequested(true);
    else changeEditing(false);
  }
  function discardDraftAndFinish() {
    beforeDraft.current = null;
    latestEdit.current = { ...latestEdit.current, draft: null, selectedId: null };
    setDraft(null);
    setDraftInHand(false);
    setSelectedId(null);
    changeEditing(false);
  }
  // 上の「再生」ボタン（PC・スマホ）で再生を始めたら、編集は終わり（一時停止→再開時はヒントを維持する）
  const changePlaying = (next: boolean) => {
    if (next) {
      setEditPlayback('ready');
      commitDraft();
      setPlacedPreview(null);
      setEditing(false);
    }
    setPlaying(next);
  };
  // 編集中のパー・グーは試し再生を操作する。天体の設定は保存用のデータに残す。
  const changePlayingByHand = (next: boolean) => {
    if (!editing) {
      setPlaying(next);
      return;
    }
    if (next && editPlayback === 'ready') {
      clearEnding();
      editPlaybackSim.current = initSimulation(editUniverse.bodies);
    }
    setEditPlayback(next ? 'playing' : 'paused');
  };

  // 両手で天体を作ったら、下書きとして目の前に浮かべ、その天体を選んで編集を始める。
  // 前の下書きが残っていたら、先に宇宙に入れる
  const createDraft = (body: CelestialBody, from: Vec3, position: Vec3) => {
    recordXrEdit();
    const previousDraft = latestEdit.current.draft;
    const snapshotBefore = {
      editing,
      playing,
      timeScale,
      hints,
      bodies: previousDraft ? null : latestEdit.current.bodies,
      sim: structuredClone(simRef.current),
    };
    commitDraft();
    beforeDraft.current = snapshotBefore;
    const nextDraft = { body, from, position, choosingKind: latestEdit.current.bodies.length > 0 };
    latestEdit.current = { ...latestEdit.current, draft: nextDraft, selectedId: body.id, placedPreview: null };
    setDraft(nextDraft);
    closePalmActions();
    setPlacedPreview(null);
    setSelectedId(body.id);
    setEditing(true);
    setPlaying(false);
    setTimeScale(1);
  };

  function chooseDraftKind(kind: BodyKind) {
    const current = latestEdit.current;
    if (!current.draft?.choosingKind || !canAddBody(current.bodies, kind)) return;
    const body = kind === 'planet' ? current.draft.body : {
      ...current.draft.body, ...starPresets[0].body, id: current.draft.body.id, distance: current.draft.body.distance,
    };
    const nextDraft = { ...current.draft, body: keepSecondaryStarClear(current.bodies, body), choosingKind: false };
    latestEdit.current = { ...current, draft: nextDraft };
    setDraft(nextDraft);
  }

  // Quest で宇宙を置く高さ（m）。主星をつまんで上下に動かすと変わる。モードを切り替えても残す
  const universeHeight = useRef(XR_DEFAULT_HEIGHT);
  /** Quest で宇宙をはじめの場所から水平にずらす量（m）。主星をつまんで左右に動かす */
  const universeSide = useRef<HorizontalOffset>({ x: 0, z: 0 });

  // 3Dパネルでの変更。下書きへの変更は下書きに、それ以外は宇宙に振り分ける
  const changeBodies = (change: (bodies: CelestialBody[]) => CelestialBody[]) => {
    const previous = latestEdit.current;
    const current = previous.draft ? [...previous.bodies, previous.draft.body] : previous.bodies;
    const next = change(current);
    if (next.length === current.length && next.every((body, index) => body === current[index])) return;
    setEditPlayback('ready');
    recordXrEdit();
    const draftId = previous.draft?.body.id;
    const nextBodies = draftId ? next.filter((body) => body.id !== draftId) : next;
    const nextDraftBody = draftId ? next.find((body) => body.id === draftId) : undefined;
    const nextDraft = previous.draft && nextDraftBody
      ? { ...previous.draft, body: keepSecondaryStarClear(nextBodies, nextDraftBody) } : null;
    latestEdit.current = { ...previous, bodies: nextBodies, draft: nextDraft };
    if (draftId) {
      setDraft(nextDraft);
      // 作りかけの天体が一覧から消えた（光線で切ったなど）：作る前の状態に戻す。宇宙の天体が同じなら書き換えない（再生の続きから）
      if (!nextDraft && restoreBeforeDraft(nextBodies)) return;
    }
    setUniverse((u) => ({ ...u, bodies: nextBodies }));
  };

  // ---- モード ----
  const [support, setSupport] = useState<ModeSupport>({ pc: true, 'pseudo-ar': false, xr: false });
  const [mode, setMode] = useState<ViewMode>(xrWorkflow ? 'xr' : browserMode);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [alienEnabled, setAlienEnabled] = useState(false);
  const [alienModelFailed, setAlienModelFailed] = useState(false);
  const alienActive = mode === 'pseudo-ar' && alienEnabled;
  const { anchor: personAnchor, status: personTrackingStatus } = usePersonTracking(videoRef, alienActive);
  const [device, setDevice] = useState<DeviceInfo | null>(null);
  const [xrError, setXrError] = useState<string | null>(null);
  const [failedModels, setFailedModels] = useState<BodyModelId[]>([]);
  const handleModelError = (model: BodyModelId) => setFailedModels((current) =>
    current.includes(model) ? current : [...current, model]);
  const [xrEnded, setXrEnded] = useState(false);
  const [xrCanvasReady, setXrCanvasReady] = useState(false);
  const [xrBusy, setXrBusy] = useState<'starting' | 'ending' | null>(null);
  const xrPending = useRef(false);
  const xrSession = useSyncExternalStore(xrStore.subscribe, getXrSession);

  useEffect(() => xrStore.subscribe((current, previous) => {
    if (previous.session && !current.session) {
      setXrEnded(true);
      setEditPlayback('ready');
    }
  }), []);

  // ---- 恒星の配置（PC・スマホ）----
  const [starPosition, setStarPosition] = useState<Vec3 | null>(pcSession && pcSession.startAt !== 'place' ? [0, 0, 0] : null);
  const [orientationEnabled, setOrientationEnabled] = useState(false);
  const [recenterRequest, setRecenterRequest] = useState(0);
  const [orientationError, setOrientationError] = useState('');
  const sceneCamera = useRef<Camera | null>(null);

  // 最初に端末を調べて、モードを自動で決める
  useEffect(() => {
    let cancelled = false;
    detectDevice().then((d) => {
      if (cancelled) return;
      const available = modeSupportOf(d);
      const initial = xrWorkflow ? 'xr' : pcSession ? browserMode : pickInitialMode(d);
      setDevice(d);
      setSupport(available);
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
    if (mode === 'xr' && !xrWorkflow) addPrimaryStarIfEmpty();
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

  const changeMode = async (next: ViewMode, openPcSave = false) => {
    if (xrPending.current || mode === next) return;
    // ARの終了に失敗したら、モードも下書きもそのまま
    if (mode === 'xr' && getXrSession() && !(await endAr())) return;
    if (xrWorkflow && mode === 'xr' && next === 'pc' && !xrWorkspaceOpen && onPcHome) {
      onPcHome();
      return;
    }
    // 下書きは Quest の中でしか見えないので、Quest のモードから出るときに宇宙に入れる
    if (mode === 'xr' && next !== 'xr') {
      commitDraft();
      if (browserSession && latestEdit.current.bodies.length) {
        setStarPosition((position) => position ?? [0, 0, 0]);
        setPcStage(editing ? 'edit' : 'play');
        if (editing) setPlaying(false);
        if (next === 'pc' && openPcSave) setPcSaveRequested(true);
      }
      setEditPlayback('ready');
      setEditing(false);
      // PC で編集したあとに、古い AR の履歴で天体の設定を巻き戻さない。
      clearXrEditHistory();
      closePalmActions();
      setPlacedPreview(null);
    }
    if (next === 'xr' && browserSession) {
      setEditing(pcStage !== 'play');
    }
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
      if (!ok) setOrientationError('端末の向きを取得できません。画面をドラッグして見回せます。');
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

  // ---- 天体の編集（#63・#64・#68統合）----
  const updateBodies = (update: (bodies: CelestialBody[]) => CelestialBody[]) => {
    setUniverse((current) => {
      const updatedBodies = update(current.bodies);
      return updatedBodies === current.bodies ? current : { ...current, bodies: updatedBodies };
    });
  };

  const setBodies = (nextBodies: CelestialBody[]) => {
    setUniverse((current) => ({ ...current, bodies: nextBodies }));
  };

  const addPrimaryStarIfEmpty = () => {
    updateBodies((current) => (current.length === 0 ? [primaryStar] : current));
  };

  const placeStar = (position: Vec3) => {
    addPrimaryStarIfEmpty();
    setStarPosition(position);
    if (pcSession && pcStage === 'place') setPcStage('edit');
    onStarOriginChange?.(position);
  };

  const placeWithArCrosshair = () => {
    if (!orientationEnabled && needsOrientationPermission()) enableOrientation();
    if (sceneCamera.current && !starPosition) placeStar(getArStarPosition(sceneCamera.current));
  };

  const resetPlacement = () => {
    setPlaying(false);
    setTimeScale(1);
    setHints([]);
    setStarPosition(null);
    if (pcSession) setPcStage('place');
    onStarOriginChange?.(null);
  };

  // 主星を置いたか（Quest は自動で置くので、天体があれば置いたことにする）
  const placed = mode === 'xr' ? bodies.length > 0 : starPosition !== null;
  const browserSession = pcSession ?? (xrWorkflow && xrWorkspaceOpen && onPcHome && onPcLibrary ? {
    startAt: pcStage,
    savedId: savedXrUniverse?.id,
    initialSavedUniverse: savedXrUniverse ?? null,
    onHome: onPcHome,
    onLibrary: onPcLibrary,
  } : undefined);
  const inPcFlow = Boolean(browserSession && mode !== 'xr');
  const inXrFlow = xrWorkflow && mode === 'xr';
  const showWorkspace = !inXrFlow || xrWorkspaceOpen;
  const xrGesturesEnabled = !xrFinishRequested && !legacyHomeConfirm &&
    !(inXrFlow && xrDialogOpen) && !browserName && !helpOpen && !xrBusy;
  const editPanelAnchor = editing && xrGesturesEnabled && !xrActionsPalm && !draftInHand && foreground
    ? { group: activeDraft ? draftGroup : placedPreviewGroup, radius: foreground.body.radius, kind: foreground.body.kind } : undefined;
  const editorPanelOpen = Boolean(editPanelAnchor);
  const editPlaybackActive = mode === 'xr' && editing && editPlayback !== 'ready';
  const editPlaybackPlaying = editPlaybackActive && editPlayback === 'playing' && !editorPanelOpen;
  useEffect(() => {
    if (editorPanelOpen) setEditPlayback((current) => current === 'playing' ? 'paused' : current);
  }, [editorPanelOpen]);
  const sceneSimRef = editPlaybackActive ? editPlaybackSim : simRef;
  const canEditWithHands = xrGesturesEnabled && !editPlaybackPlaying;
  const canSelectXrBody = xrGesturesEnabled && !draftInHand;
  const foregroundTarget = foreground && (activeDraft ? !draftInHand : editorPanelOpen)
    ? { id: foreground.body.id, position: displayedPreviewPosition } : null;
  const hasHints = hints.length > 0;
  const showTimeControls = placed && showWorkspace && (inPcFlow ? pcStage === 'play' : !editing);
  const showArPlayback = mode === 'pseudo-ar' && placed && showWorkspace;

  // PC/スマホ再生中の個別速度調整用：選択中の天体（未選択なら2番目の天体）
  const activeSpeedBody = useMemo(() => {
    if (bodies.length <= 1) return null;
    const found = bodies.find((b) => b.id === selectedId);
    if (found && found.id !== bodies[0].id) return found;
    return bodies[1];
  }, [bodies, selectedId]);

  /** 宇宙を開き直す・離れる・保存したときに、作成途中の手の操作とメニューを閉じる */
  function forgetHandDraftState() {
    beforeDraft.current = null;
    setDraftInHand(false);
    closePalmActions();
  }

  function loadXrWorkspace(next: Universe, forEditing: boolean, isSaved = false) {
    setSavedXrUniverse(isSaved ? next : undefined);
    forgetHandDraftState();
    setXrFinishRequested(false);
    clearXrEditHistory();
    setUniverse(next);
    setDraft(null);
    setPlacedPreview(null);
    setSelectedId(null);
    setPlaying(false);
    setTimeScale(1);
    setEditing(forEditing);
    resetSimulation(next.bodies);
    handLock.current = null;
    keepSimulationOnce.current = false;
    universeHeight.current = XR_DEFAULT_HEIGHT;
    universeSide.current = { x: 0, z: 0 };
    setXrWorkspaceOpen(true);
  }

  function leaveXrWorkspace() {
    setSavedXrUniverse(undefined);
    forgetHandDraftState();
    setEditPlayback('ready');
    setXrFinishRequested(false);
    clearXrEditHistory();
    setPlaying(false);
    setTimeScale(1);
    setDraft(null);
    setPlacedPreview(null);
    setSelectedId(null);
    setHints([]);
    setXrWorkspaceOpen(false);
    setUniverse(createDraftUniverse());
  }

  /** ARを終えて、ブラウザーの画面で宇宙名を入力する。フックではない普通の関数（#95） */
  async function openBrowserNameInput(request: BrowserNameRequest) {
    if (!(await endAr())) return false;
    setBrowserName(request);
    return true;
  }

  function cancelBrowserName() {
    if (browserNameSaving) return;
    browserName?.onCancel();
    setBrowserNameError('');
    setBrowserName(null);
  }

  function confirmBrowserName(name: string) {
    if (!browserName || browserNameSaving) return;
    const finish = (error: string | void) => {
      setBrowserNameSaving(false);
      setBrowserNameError(error ?? '');
      if (!error) setBrowserName(null);
    };
    const result = browserName.onConfirm(name);
    if (result instanceof Promise) {
      setBrowserNameError('');
      setBrowserNameSaving(true);
      void result.then(finish);
    } else finish(result);
  }

  function playSavedUniverse(saved: Universe, startPlaying = true) {
    if (xrWorkflow) setSavedXrUniverse(saved);
    closePalmActions();
    const wasEditing = editing || (inPcFlow && pcStage === 'edit');
    if (wasEditing) {
      forgetHandDraftState();
      setDraft(null);
      setPlacedPreview(null);
      setEditing(false);
      resetSimulation(saved.bodies);
    }
    setUniverse(saved);
    setPlaying(startPlaying);
    if (inPcFlow) setPcStage('play');
  }

  const askToStartAr = xrWorkflow && mode === 'xr' && !xrSession && !xrEnded && !xrWorkspaceOpen;
  return (
    <main className={mode !== 'xr' ? 'pc-space-backdrop pc-workspace' : undefined}>
      {askToStartAr && <section className="launch-screen ar-start-question pc-space-backdrop" aria-labelledby="ar-start-question">
        <h1 id="ar-start-question">モードを選択してください</h1>
        {xrError && <p role="alert">{xrError}</p>}
        {xrBusy === 'starting' && <p role="status">ARを開始しています…</p>}
        {device && !support.xr && <p role="status">このブラウザではARを開始できません。</p>}
        <div className="pc-flow-actions">
          <button type="button" disabled={xrBusy !== null} onClick={() => void changeMode('pc')}>PC</button>
          <button type="button" disabled={xrBusy !== null || !support.xr || !xrCanvasReady} onClick={enterAr}>AR</button>
        </div>
      </section>}
      <div inert={askToStartAr}>
      <header className="app-bar">
        <h1>{universe.name || (inXrFlow ? 'My宇宙' : pcStage === 'place' ? '恒星を配置する' : '宇宙をつくる')}</h1>
        <ModeSwitcher mode={mode} support={support} busy={xrBusy !== null} onChange={changeMode} />
        {!inPcFlow && <button type="button" aria-label="操作説明" onClick={() => setHelpOpen(true)}>？</button>}
      </header>
      {helpOpen && <UsageHelp onClose={() => setHelpOpen(false)}>
        <p>{mode === 'xr' ? '「ARをはじめる」を押すと、空間内に操作パネルが表示されます。' :
          mode === 'pseudo-ar' ? '画面中央の照準で恒星を配置できます。' :
          'クリックで恒星を配置し、ドラッグで回転・スクロールで拡大縮小できます。'}</p>
      </UsageHelp>}
      {mode === 'xr' && !askToStartAr && (
        <section className="ar-preparation" aria-labelledby="ar-preparation-title">
          <h2 id="ar-preparation-title">Quest ARの準備</h2>
          <p role="status">
            {xrBusy === 'starting' ? 'ARを開始しています…' : xrBusy === 'ending' ? 'ARを終了しています…' :
              xrSession ? 'ARを利用中です。' : !device ? 'ARの対応状況を確認しています…' :
              !support.xr ? 'このブラウザーではARを利用できません。Quest のブラウザーで開き直すか、PC表示で続けてください。' :
              xrEnded ? 'ARを終了しました。もう一度ARを開始するか、PC表示で続けられます。' :
              device.immersiveAr ? 'ARを利用できます。「ARをはじめる」でブラウザーの案内に従ってください。' :
              'ARの対応を確認できませんでした。Quest のブラウザーでARの開始を試せます。'}
          </p>
          {pcSession && <p>ARでは手のひらを上に向けると「PCに戻って保存」が表示されます。ここからPC表示で続けて「保存」を押すこともできます。</p>}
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
        {showTimeControls && (
          <>
            {mode !== 'pseudo-ar' && (
              <button type="button" onClick={() => changePlaying(!playing)}>
                {playing ? '一時停止' : '再生'}
              </button>
            )}
            {inPcFlow ? <label className="pc-speed-control">
              再生速度 {timeScale}倍
              <input type="range" min={0} max={TIME_SCALES.length - 1} step={1}
                value={TIME_SCALES.indexOf(timeScale)} aria-valuetext={`${timeScale}倍`}
                onChange={(event) => setTimeScale(TIME_SCALES[event.currentTarget.valueAsNumber])} />
              <span aria-hidden="true">{TIME_SCALES.map((scale) => <span key={scale}>{scale}倍</span>)}</span>
            </label> : <div role="group" aria-label="早送り倍率">
              {TIME_SCALES.map((scale) => (
                <button
                  key={scale}
                  type="button"
                  className={timeScale === scale ? 'primary' : undefined}
                  aria-pressed={timeScale === scale}
                  onClick={() => setTimeScale(scale)}
                >
                  ×{scale}
                </button>
              ))}
            </div>}
          </>
        )}
        {placed && showWorkspace && !inPcFlow && mode !== 'xr' && !hasHints && playing && (
          <button type="button" onClick={returnToEdit}>
            編集に戻る
          </button>
        )}
        {mode !== 'xr' && starPosition && !playing && (!inPcFlow || pcStage !== 'play') && (
          <button type="button" onClick={resetPlacement}>
            位置をやり直す
          </button>
        )}
        {mode === 'pseudo-ar' && !orientationEnabled && (
          <button type="button" onClick={enableOrientation}>
            向きセンサーを使う
          </button>
        )}
        {mode === 'pseudo-ar' && (
          <button type="button" onClick={() => setRecenterRequest((current) => current + 1)}>
            正面に戻す
          </button>
        )}
        {mode === 'pseudo-ar' && (
          <button type="button" aria-pressed={alienEnabled} onClick={() => {
            setAlienModelFailed(false);
            setAlienEnabled(!alienEnabled);
          }}>
            {alienEnabled ? '宇宙人の追従を止める' : '宇宙人を追従させる'}
          </button>
        )}
      </div>
      {/* PC・スマホ再生中の個別天体の速さ変更（No.21 / #24） */}
      {placed && showWorkspace && mode !== 'xr' && (playing || (inPcFlow && pcStage === 'play')) && activeSpeedBody && (
        <div className="app-bar" role="group" aria-label="天体の速さ調整">
          <label>
            対象天体：
            <select
              value={activeSpeedBody.id}
              onChange={(e) => setSelectedId(e.target.value)}
            >
              {bodies.slice(1).map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
          <span>速さ倍率: ×{activeSpeedBody.speedRatio.toFixed(1)}</span>
          <button
            type="button"
            disabled={activeSpeedBody.speedRatio <= SPEED_RATIO_RANGE.min}
            onClick={() => changeSpeedRatio(activeSpeedBody.id, activeSpeedBody.speedRatio - 0.1)}
          >
            －遅く
          </button>
          <button
            type="button"
            disabled={Math.abs(activeSpeedBody.speedRatio - 1) < 1e-6}
            onClick={() => changeSpeedRatio(activeSpeedBody.id, 1)}
          >
            ×1.0戻す
          </button>
          <button
            type="button"
            disabled={activeSpeedBody.speedRatio >= SPEED_RATIO_RANGE.max}
            onClick={() => changeSpeedRatio(activeSpeedBody.id, activeSpeedBody.speedRatio + 0.1)}
          >
            ＋速く
          </button>
        </div>
      )}
      {hasHints && showWorkspace && mode !== 'xr' && (
        <div id="simulation-hints" className="sim-hint" role="status" aria-live="polite" tabIndex={-1}>
          <div>
            <strong>ヒント：</strong>
            {hints.length === 1 ? (
              <span>{hints[0]}</span>
            ) : (
              <ul>
                {hints.map((text, index) => (
                  <li key={index}>{text}</li>
                ))}
              </ul>
            )}
          </div>
          {placed && (
            <button type="button" onClick={requestReturnFromHint}>
              編集に戻る
            </button>
          )}
        </div>
      )}
      {mode !== 'xr' && (!inPcFlow || pcStage !== 'play' || !placed) && (
        <p role="status">
          {!starPosition
            ? mode === 'pc'
              ? '床をクリックして、恒星を置いてください'
              : '画面中央の照準を押して、恒星を置いてください'
            : playing ? '恒星を配置しました。' : '恒星を配置しました。「位置をやり直す」で置き直せます。'}
        </p>
      )}
      {mode === 'pseudo-ar' && orientationError && <p role="status">{orientationError}</p>}
      {alienActive && personTrackingStatus && <p role="status">{personTrackingStatus}</p>}
      {alienActive && alienModelFailed && <p role="alert">宇宙人のモデルを読み込めませんでした。public/{alienModelPath} を確認してください。</p>}
      <DeviceInfoView info={device} mode={mode} />
      {failedModels.filter((model) => universe.bodies.some((body) => body.model === model)).map((model) => (
        <p key={model} role="alert">
          {BODY_MODELS[model].name}の3Dモデル（{model}.glb）を読み込めなかったため、球体で表示しています。
        </p>
      ))}
      <div className={`scene ${mode === 'pseudo-ar' ? 'ar-mode' : mode === 'pc' ? 'pc-space-scene' : ''}`} role="region" aria-label="宇宙の3D表示">
        {mode === 'pseudo-ar' && <PseudoArCameraBackground dimmed={device?.phoneBrowser ?? false} videoRef={videoRef} />}
        <Canvas
          className="scene-canvas"
          gl={{ alpha: true }}
          camera={{ fov: 55 }}
          onCreated={({ camera, gl }) => {
            sceneCamera.current = camera;
            if (xrWorkflow) {
              xrStore.setWebXRManager(gl.xr);
              setXrCanvasReady(true);
            }
          }}
          fallback={<p>3D表示にはWebGL対応のブラウザが必要です。</p>}
        >
          <PanelAppearanceProvider>
          <XR store={xrStore}>
            <ModeView
              mode={mode}
              xrHeight={universeHeight}
              xrSide={universeSide}
              origin={starPosition}
              onPlace={placeStar}
              orientationEnabled={orientationEnabled}
              recenterRequest={recenterRequest}
            >
              {alienActive && <AlienFollower anchor={personAnchor} onModelError={() => setAlienModelFailed(true)} />}
              {showWorkspace && (
                <UniverseScene
                  universe={editPlaybackPlaying ? editUniverse : universe}
                  simRef={sceneSimRef}
                  playing={editPlaybackActive ? editPlaybackPlaying && xrGesturesEnabled : playing}
                  timeScale={timeScale}
                  onEvents={editPlaybackActive ? undefined : handleSimEvents}
                  onEnding={handleEnding}
                  onModelError={handleModelError}
                  onSelectBody={mode === 'xr' && canSelectXrBody
                    ? selectBodyForEdit : undefined}
                />
              )}
              {showWorkspace && <group visible={mode !== 'xr' || !(playing || editPlaybackPlaying)}>
                <OffscreenAlert simRef={simRef} overlayRef={offscreenAlertRef} />
              </group>}
              {mode === 'xr' && showWorkspace && (
                <>
                  <HandControls hands={hands} playing={editing ? editPlaybackPlaying : playing}
                    onPlayingChange={changePlayingByHand} handLock={handLock}
                    palmMenuOpen={Boolean(xrActionsPalm)}
                    enabled={xrGesturesEnabled && !editorPanelOpen} />
                  <PalmToEdit hands={hands} handLock={handLock} enabled={xrGesturesEnabled}
                    onOpen={togglePalmActions}
                    onIdle={() => { recordedGesture.current = null; }} />
                  {/* 既存の天体のプレビューは、編集パネルが実際に出ているときだけ見せる（保存の確認などでパネルが隠れたら一緒に隠す） */}
                  {editing && foreground && !draftInHand && (activeDraft || editorPanelOpen) && <DraftBody key={foreground.body.id} body={foreground.body}
                    from={foreground.from} position={foreground.position} visible={!editPlaybackPlaying}
                    groupRef={activeDraft ? draftGroup : placedPreviewGroup} scaleRef={activeDraft ? draftScale : undefined}
                    displayedPositionRef={displayedPreviewPosition} follow
                    hands={hands} onModelError={handleModelError} />}
                  {editing && draft && !activeDraft && !draftInHand && <DraftBody key={draft.body.id} body={draft.body}
                    from={draft.from} position={draft.position} groupRef={draftGroup} visible={false} onModelError={handleModelError} />}
                  {/* 両手で握って、右人差し指に載せ、左手でつまんで置く（ダイアログを出している間などは止める） */}
                  <PlaceDraftGesture
                    hands={hands}
                    simRef={sceneSimRef}
                    handLock={handLock}
                    draft={canEditWithHands && foreground && !choosingPrimary && !activeDraft?.choosingKind
                      && (activeDraft || ((editorPanelOpen || draftInHand) && foreground.body.id !== bodies[0]?.id))
                      ? { body: foreground.body, position: displayedPreviewPosition } : null}
                    onModelError={handleModelError}
                    onHoldChange={setDraftInHand}
                    onPlace={(distance) => {
                      // 新しい天体は宇宙に入れ、配置済みの天体（#137）はその距離に移して決める
                      if (activeDraft) placeDraftByHand(distance);
                      else if (foreground) placePlacedByHand(foreground.body.id, distance);
                    }}
                    draftScale={draftScale}
                  />
                  {/* 3Dパネルのボタンを、人差し指で触れて押せるようにする（PanelButton が手の状態を読む） */}
                  <FingerTouchContext.Provider value={hands}>
                  <XrEditPanel
                    universe={editUniverse}
                    simRef={sceneSimRef}
                    besideBody={editPanelAnchor}
                    selectedId={foreground?.body.id ?? selectedId}
                    onResumeDraft={draft && draft.body.id !== selectedId ? () => setSelectedId(draft.body.id) : undefined}
                    onBodiesChange={changeBodies}
                    canUndo={canUndoEdit}
                    onUndo={undoXrEdit}
                    onFinishEditing={inXrFlow && placed ? finishEditing : undefined}
                    onConfirmBody={foreground && !activeDraft ? confirmPlacedEdit : undefined}
                    onConfirmPrimary={choosingPrimary ? confirmPrimary : undefined}
                    onChooseKind={activeDraft?.choosingKind ? chooseDraftKind : undefined}
                    canChooseStar={canAddBody(bodies, 'star')}
                    canChoosePlanet={canAddBody(bodies, 'planet')}
                  />
                  </FingerTouchContext.Provider>
                  {/* 編集中でも作れる（新しい宇宙は編集から始まるので）。作りかけの天体があるときと、
                      配置済みの天体を手元に出しているとき（両手で握って置くのと重ならないように。#137）は作らない */}
                  <CreateBodyGesture universe={editUniverse} hands={hands} simRef={sceneSimRef} handLock={handLock}
                    enabled={canEditWithHands && !draft && !(foreground && (editorPanelOpen || draftInHand))} onCreate={createDraft} />
                  <FrameToResize
                    universe={editUniverse}
                    hands={hands}
                    simRef={sceneSimRef}
                    handLock={handLock}
                    editing={editing}
                    enabled={canEditWithHands}
                    draft={foregroundTarget}
                    selectedId={foreground?.body.id ?? selectedId}
                    onBodiesChange={changeBodies}
                  />
                  <PinchToMove
                    universe={universe}
                    hands={hands}
                    simRef={sceneSimRef}
                    keepOnLine={!playing}
                    enabled={canEditWithHands}
                    onDistanceChange={changeDistance}
                    handLock={handLock}
                    universeHeight={universeHeight}
                    universeSide={universeSide}
                  />
                  {/* 手の操作：指でつついて選ぶ・光線で切って消す（編集中）、つまんでひねって宇宙の速さを変える（再生画面）。
                      つまんで動かす（PinchToMove）より後に置き、先に手を持った操作を優先する。ダイアログを出している間などは止める */}
                  <PokeToSelect
                    universe={editUniverse}
                    hands={hands}
                    simRef={sceneSimRef}
                    handLock={handLock}
                    editing={canSelectXrBody}
                    draft={foregroundTarget}
                    onSelect={selectBodyForEdit}
                  />
                  <CutToDelete
                    universe={editUniverse}
                    hands={hands}
                    simRef={sceneSimRef}
                    handLock={handLock}
                    editing={editing && canEditWithHands}
                    draft={foregroundTarget}
                    selectedId={selectedId}
                    onSelect={setSelectedId}
                    onBodiesChange={changeBodies}
                    panelSide={panelSide}
                  />
                  <DialToSpeed hands={hands} handLock={handLock} editing={editing || !xrGesturesEnabled} timeScale={timeScale} onTimeScaleChange={setTimeScale} />
                </>
              )}
            </ModeView>
            <FingerTouchContext.Provider value={hands}>
            {!inXrFlow && mode === 'xr' && pcSession && xrActionsPalm && (legacyHomeConfirm || xrGesturesEnabled) &&
              (legacyHomeConfirm ? <XrFlowPanel key="home-confirm" title="変更を破棄しますか？"
                lines={['保存していない変更は失われます。']} actions={[
                  { label: 'キャンセル', disabled: Boolean(xrBusy), run: () => setLegacyHomeConfirm(false) },
                  { label: '変更を破棄', disabled: Boolean(xrBusy), run: () => {
                    void endAr().then((ended) => { if (ended) pcSession.onHome(); });
                  } },
                ]} /> : <XrFlowPanel key="palm" title="メニュー" palm={xrActionsPalm} onClose={closePalmActions} actions={[
                { label: 'ホームに戻る', icon: 'home', run: () => setLegacyHomeConfirm(true) },
                { label: 'PCに戻って保存', disabled: !placed || draft?.choosingKind, run: () => void changeMode('pc', true) },
              ]} />)}
            {xrWorkflow && <XrUniverseFlow session={inXrFlow ? xrSession : undefined} universe={universe}
              editableBodies={editUniverse.bodies}
              canSave={placed && !draft?.choosingKind}
              palm={xrActionsPalm}
              onClosePalm={closePalmActions}
              rewindTrigger={xrRewindTrigger}
              finishRequested={xrFinishRequested}
              onFinishRequestDone={() => setXrFinishRequested(false)}
              onDialogOpenChange={setXrDialogOpen}
              onFinishEditing={discardDraftAndFinish}
              onLoad={loadXrWorkspace} savedUniverse={savedXrUniverse}
              onSaved={(saved) => playSavedUniverse(saved, false)} onLeave={leaveXrWorkspace}
              onPlay={() => setPlaying(true)}
              onEdit={returnToEdit}
              onBrowserInput={openBrowserNameInput} />}
            {mode === 'xr' && showEnding && <XrEndingCredits onClose={() => setShowEnding(false)} />}
            </FingerTouchContext.Provider>
          </XR>
          </PanelAppearanceProvider>
        </Canvas>
        {mode !== 'xr' && (
          <a
            ref={offscreenAlertRef}
            className="offscreen-alert"
            href="#simulation-hints"
            aria-label="視界外で起きた出来事の調整ヒントを見る"
            hidden
          >
            <span className="offscreen-alert-arrow" aria-hidden="true">➜</span>
            <span aria-hidden="true">!</span>
          </a>
        )}
        {mode === 'pseudo-ar' && !starPosition && (
          <button type="button" className="crosshair" aria-label="画面中央の照準の先に恒星を置く" onClick={placeWithArCrosshair}>
            <span />
          </button>
        )}
        {showArPlayback && (
          <button
            type="button"
            className="ar-playback-button primary"
            onClick={() => {
              if (!playing && inPcFlow && pcStage === 'edit') setPcStage('play');
              changePlaying(!playing);
            }}
          >
            {playing ? '一時停止' : inPcFlow && pcStage === 'play' ? '再開' : '再生'}
          </button>
        )}
      </div>

      {/* 主星配置後にのみ編集パネルを表示（#64の仮パネルを統合） */}
      {placed && showWorkspace && !playing && (!inPcFlow || pcStage === 'edit') && (
        <BodyEditorPanel bodies={bodies} onChangeBodies={setBodies} />
      )}
      {browserSession && (pcSession || inPcFlow) && (
        <div hidden={!inPcFlow}>
          <PcSessionControls session={browserSession} stage={pcStage} universe={universe} onRestoreSaved={playSavedUniverse}
            saveRequested={inPcFlow && pcSaveRequested}
            onSaveRequestHandled={() => setPcSaveRequested(false)}
            hideRewind={hasHints}
            rewindTrigger={pcRewindTrigger}
            onEdit={() => {
              changePlaying(false);
              setTimeScale(1);
              resetSimulation(bodies);
              setPcStage('edit');
            }} />
        </div>
      )}
      {browserName && <PcDialog title={browserName.title} onClose={cancelBrowserName}>
        {browserNameSaving && <p role="status">宇宙の名前を変更しています…</p>}
        {browserNameError && <p role="alert">{browserNameError}</p>}
        <GalaxyNameForm initialName={browserName.initialName} action="決定" busy={browserNameSaving}
          onConfirm={confirmBrowserName}
          onCancel={cancelBrowserName} />
      </PcDialog>}
      </div>
      {mode !== 'xr' && showEnding && <EndingCredits onClose={() => setShowEnding(false)} />}
    </main>
  );
}
