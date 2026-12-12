import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useRef, useState, type RefObject } from 'react';
import * as THREE from 'three';
import { bodySize, EARTH_MASS, TIME_SCALES, toMeters } from '../../config';
import { BODY_PATTERNS, MASS_RANGE, PATTERN_LABEL, SPEED_RATIO_RANGE, updateBody } from '../../core/bodyEdits';
import type { RoomPoint } from '../../input/hands';
import { planetPresets, starPresets } from '../../presets';
import type { SimulationState } from '../../physics/simulation';
import { hasBodyModel, MODEL_PATTERN_NOTE } from '../../bodyModels';
import type { BodyKind, CelestialBody, Universe } from '../../types';
import { draftViewRadius } from '../DraftBody';
import { PanelButton, PanelText, useFingerDrag } from './PanelParts';
import { PanelBackdrop } from './PanelAppearance';
import { XrColorWheel } from './XrColorWheel';
import { EDITOR_PANEL_WIDTH, usePanelPlacement } from './usePanelPlacement';
import { XrPlaybackSpeed } from './XrPlaybackSpeed';

// Questで天体を作る・編集する3Dパネル。天体の左隣か、開いた手の上に置く。

type Props = {
  universe: Universe;
  simRef: RefObject<SimulationState>;
  editing: boolean;
  palm: RoomPoint | null;
  besideDraft?: { group: RefObject<THREE.Group | null>; radius: number; kind: BodyKind };
  panelRef?: RefObject<THREE.Group | null>;
  playbackControls?: {
    timeScale: (typeof TIME_SCALES)[number];
    onTimeScaleChange: (value: (typeof TIME_SCALES)[number]) => void;
    onSave: () => void;
    /** 編集を終えて再生に戻る（天体を足さなくても、今の宇宙を再生できるように）。宇宙に天体がないときは渡さない */
    onFinishEditing?: () => void;
    onHints?: () => void;
  };
  onReturnToBrowserForSave?: () => void;
  showPlayback: boolean;
  /** 選んでいる天体（両手で天体を作ったときは、その天体が選ばれた状態で開く） */
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onResumeDraft?: () => void;
  /** 「止めて編集する」で true、「再生」で false */
  onEditingChange: (editing: boolean) => void;
  /** 天体の一覧を変える。今の一覧を受け取って新しい一覧を返す関数を渡す */
  onBodiesChange: (change: (bodies: CelestialBody[]) => CelestialBody[]) => void;
  canUndo: boolean;
  onUndo: () => void;
  onHome?: () => void;
  onSpeedRatioChange: (id: string, speedRatio: number) => void;
  /** 衝突・飲み込み・飛び出し発生時の調整ヒント一覧（#32） */
  hints?: string[];
  /** ヒントから「編集に戻る」を押したときの処理（#32） */
  onReturnToEdit?: () => void;
  /**
   * まっさらな宇宙で最初に作った天体（主星）を編集している間は、タブの代わりに主星の候補を出す。
   * 「主星にする」で呼ぶ
   */
  onConfirmPrimary?: () => void;
  onChooseKind?: (kind: BodyKind) => void;
  canChooseStar?: boolean;
  canChoosePlanet?: boolean;
};

const SPEED_STEP = 0.1;
/** 柄のボタンは3つずつ並べる。2段目からの段の分だけ、「新規の天体」のパネルを縦に伸ばす */
const PATTERN_EXTRA = (Math.ceil(BODY_PATTERNS.length / 3) - 1) * 0.04;

export function XrEditPanel({
  universe,
  simRef,
  editing,
  palm,
  besideDraft,
  panelRef,
  playbackControls,
  onReturnToBrowserForSave,
  showPlayback,
  selectedId,
  onSelect: setSelectedId,
  onResumeDraft,
  onEditingChange,
  onBodiesChange,
  canUndo,
  onUndo,
  onHome,
  onSpeedRatioChange,
  hints = [],
  onReturnToEdit,
  onConfirmPrimary,
  onChooseKind,
  canChooseStar = true,
  canChoosePlanet = true,
}: Props) {
  const [tab, setTab] = useState<'preset' | 'new' | null>(null);
  const [showHelp, setShowHelp] = useState(false);
  const editorOpen = editing && Boolean(palm || besideDraft);
  useEffect(() => {
    if (!editorOpen) {
      setTab(null);
      setShowHelp(false);
    }
  }, [editorOpen]);
  const [hintIndex, setHintIndex] = useState(0);
  const marker = useRef<THREE.Mesh>(null);
  const choosingPrimary = !!onConfirmPrimary;
  const showFooter = Boolean(playbackControls && !choosingPrimary && !onChooseKind);
  const hintsRowHeight = playbackControls?.onHints ? 0.045 : 0;
  const saveRowHeight = 0.055;
  const footerHeight = showFooter ? 0.135 + hintsRowHeight + saveRowHeight : 0;
  const showSelectedName = !showHelp && tab === 'preset';
  const detailRowHeight = !choosingPrimary && !onChooseKind && (onResumeDraft || showSelectedName) ? 0.045 : 0;
  const editorHeight = (onChooseKind ? 0.125 : choosingPrimary ? 0.49 : showHelp ? 0.317 : tab === 'new' ? 0.553 + PATTERN_EXTRA : tab === 'preset' ? 0.401 : 0.221) + footerHeight + detailRowHeight;
  const panelTop = editorHeight / 2;
  const bottom = -panelTop;
  const headerY = panelTop - 0.037;
  const top = panelTop - detailRowHeight;
  const panel = usePanelPlacement(editing ? palm : null, editorHeight, editing && besideDraft ? {
    group: besideDraft.group,
    radius: draftViewRadius(besideDraft.radius, besideDraft.kind) * 1.2,
    panelWidth: EDITOR_PANEL_WIDTH,
  } : undefined, panelRef);

  useEffect(() => {
    if (hints.length === 0) {
      setHintIndex(0);
    } else if (hintIndex >= hints.length) {
      setHintIndex(hints.length - 1);
    }
  }, [hints.length, hintIndex]);

  const bodies = universe.bodies;
  const index = Math.max(0, bodies.findIndex((b) => b.id === selectedId));
  const selected = bodies[index];
  const editedBody = bodies.find((body) => body.id === selectedId);
  // 3Dモデルの天体には柄が貼られないので、柄のボタンは押せなくする
  const patternLocked = !editedBody || hasBodyModel(editedBody);
  const select = (direction: number) => {
    if (bodies.length) setSelectedId(bodies[(index + direction + bodies.length) % bodies.length].id);
  };

  // 選んでいる天体に白い網をかぶせる（編集・再生中ともに選択天体を表示）。パネルの置き場所も決める
  useFrame(() => {
    const m = marker.current;
    if (!m) return;
    const sim = selected && simRef.current.bodies.find((b) => b.id === selected.id);
    m.visible = !!sim && sim.alive;
    if (sim && selected) {
      m.position.set(toMeters(sim.position[0]), toMeters(sim.position[1]), toMeters(sim.position[2]));
      m.scale.setScalar(toMeters(bodySize(selected.radius)) * 1.6);
    }
  });

  const change = (patch: Partial<Omit<CelestialBody, 'id' | 'kind'>>) => {
    if (editedBody) onBodiesChange((current) => updateBody(current, editedBody.id, patch));
  };
  const selectTab = (next: typeof tab) => {
    setShowHelp(false);
    setTab(next);
  };
  const changeSpeed = (nextRatio: number) => {
    if (!selected || index === 0) return;
    const clamped = Math.min(SPEED_RATIO_RANGE.max, Math.max(SPEED_RATIO_RANGE.min, Math.round(nextRatio * 100) / 100));
    onSpeedRatioChange(selected.id, clamped);
  };
  const handleReturnToEdit = () => {
    if (onReturnToEdit) {
      onReturnToEdit();
    } else {
      onEditingChange(true);
    }
  };

  const safeHintIndex = hints.length > 0 ? Math.min(hintIndex, hints.length - 1) : 0;
  const currentHint = hints[safeHintIndex];
  const hasMultipleHints = hints.length > 1;
  const hintTitle = hasMultipleHints ? `！ 調整のヒント（${safeHintIndex + 1}/${hints.length}）` : '！ 調整のヒント';

  const selectedSim = selected ? simRef.current.bodies.find((b) => b.id === selected.id) : undefined;
  const isSelectedAlive = !selectedSim || selectedSim.alive;
  const isSpeedEditable = !!selected && index > 0 && isSelectedAlive;
  if (editing ? !editorOpen : !showPlayback) return null;
  if (onChooseKind) return <group ref={panel} name="xr-editor-panel">
    <Background height={editorHeight} centerY={0} />
    <PanelText position={[0, 0.033]} width={0.33} height={0.031} lines={['天体の種類を選ぶ']} align="center" />
    {(['star', 'planet'] as const).map((kind, index) => (
      <PanelButton key={kind} position={[index ? 0.082 : -0.082, -0.019]} width={0.153}
        label={kind === 'star' ? '恒星' : '惑星'} disabled={kind === 'star' ? !canChooseStar : !canChoosePlanet}
        onPress={() => {
          setShowHelp(false);
          setTab(kind === 'star' ? 'preset' : null);
          onChooseKind(kind);
        }} />
    ))}
  </group>;

  return (
    <>
      <mesh ref={marker} visible={false}>
        <sphereGeometry args={[1, 16, 12]} />
        <meshBasicMaterial color="#ffffff" wireframe transparent opacity={0.7} />
      </mesh>

      <group ref={panel} name="xr-editor-panel">
        <group position={[0, editing ? 0 : currentHint ? -0.11 : -0.15, 0]}>
        {!editing ? (
          currentHint ? (
            hasMultipleHints ? (
              <>
                <Background height={0.31} centerY={0.11} />
                <PanelText position={[0, 0.235]} width={0.33} height={0.035} lines={[hintTitle]} align="center" fontSize={0.018} />
                <PanelText position={[0, 0.155]} width={0.33} height={0.11} lines={[currentHint]} align="left" fontSize={0.014} wrap />
                <PanelButton
                  position={[-0.085, 0.065]}
                  width={0.14}
                  height={0.036}
                  label="◀ 前"
                  disabled={safeHintIndex === 0}
                  onPress={() => setHintIndex((i) => Math.max(0, i - 1))}
                />
                <PanelButton
                  position={[0.085, 0.065]}
                  width={0.14}
                  height={0.036}
                  label="次 ▶"
                  disabled={safeHintIndex >= hints.length - 1}
                  onPress={() => setHintIndex((i) => Math.min(hints.length - 1, i + 1))}
                />
                <PanelButton position={[0, 0.01]} width={0.3} label="編集に戻る" color="#2b5a7a" onPress={handleReturnToEdit} />
              </>
            ) : (
              <>
                <Background height={0.26} centerY={0.11} />
                <PanelText position={[0, 0.21]} width={0.33} height={0.035} lines={[hintTitle]} align="center" fontSize={0.018} />
                <PanelText position={[0, 0.13]} width={0.33} height={0.11} lines={[currentHint]} align="left" fontSize={0.014} wrap />
                <PanelButton position={[0, 0.03]} width={0.3} label="編集に戻る" color="#2b5a7a" onPress={handleReturnToEdit} />
              </>
            )
          ) : (
            <>
              <Background height={0.27} centerY={0.12} />
              <PanelText position={[0, 0.225]} width={0.32} height={0.035} lines={['再生中・速さの調整']} align="center" fontSize={0.018} />

              {selected && (
                <>
                  {/* 再生中の天体選択 */}
                  <PanelButton position={[-0.14, 0.175]} width={0.04} label="◀" onPress={() => select(-1)} />
                  <PanelText position={[0, 0.175]} width={0.22} height={0.04} lines={[selected.name]} align="center" fontSize={0.019} />
                  <PanelButton position={[0.14, 0.175]} width={0.04} label="▶" onPress={() => select(1)} />

                  {/* 現在の速度倍率表示 */}
                  <PanelText
                    position={[0, 0.125]}
                    width={0.33}
                    height={0.04}
                    lines={[
                      index === 0
                        ? '主星（中心のため固定）'
                        : !isSelectedAlive
                          ? '消失済み（速度変更不可）'
                          : `速さ倍率: ×${selected.speedRatio.toFixed(2)}`,
                    ]}
                    align="center"
                    fontSize={0.015}
                  />

                  {/* 速さ倍率の変更ボタン */}
                  <PanelButton
                    position={[-0.105, 0.075]}
                    width={0.08}
                    label="－遅く"
                    disabled={!isSpeedEditable || selected.speedRatio <= SPEED_RATIO_RANGE.min}
                    onPress={() => changeSpeed(selected.speedRatio - SPEED_STEP)}
                  />
                  <PanelButton
                    position={[0, 0.075]}
                    width={0.09}
                    label="×1.0戻す"
                    disabled={!isSpeedEditable || Math.abs(selected.speedRatio - 1) < 1e-6}
                    onPress={() => changeSpeed(1)}
                  />
                  <PanelButton
                    position={[0.105, 0.075]}
                    width={0.08}
                    label="＋速く"
                    disabled={!isSpeedEditable || selected.speedRatio >= SPEED_RATIO_RANGE.max}
                    onPress={() => changeSpeed(selected.speedRatio + SPEED_STEP)}
                  />
                </>
              )}

              <PanelButton position={[0, 0.015]} width={0.3} label="■ 止めて編集する" onPress={() => onEditingChange(true)} />
            </>
          )
        ) : (
          <>
            <Background height={editorHeight} centerY={0} />
            <group name="一手戻る">
              <PanelButton position={[-0.143, headerY]} width={0.046} label="↶" disabled={!canUndo} onPress={onUndo} />
            </group>
            <PanelButton position={[0, headerY]} width={0.052} label="ホームに戻る" icon="home"
              disabled={!onHome} onPress={() => onHome?.()} />
            <group name="操作説明">
              <PanelButton position={[0.143, headerY]} width={0.046} label="？"
                active={showHelp} onPress={() => setShowHelp((open) => !open)} />
            </group>
            {onConfirmPrimary ? <PrimaryChoices top={top - 0.045} body={editedBody} showHelp={showHelp} onConfirm={onConfirmPrimary}
              onChoose={(body) => change({ name: body.name, color: body.color, radius: body.radius,
                mass: body.mass, pattern: body.pattern, model: body.model })} />
            : <>
            {onResumeDraft ? <PanelButton position={[0, top - 0.037]} width={0.205} label="作成中の天体に戻る" fontSize={0.012} onPress={onResumeDraft} />
              : showSelectedName && <PanelText position={[0, top - 0.037]} width={0.215} height={0.034} align="center"
                fontSize={0.012} wrap lines={[editedBody?.name ?? '天体を選んでください']} />}
            <group name="天体のタブ">
              <mesh position={[0, top - 0.109, 0.002]}>
                <planeGeometry args={[0.326, 0.004]} />
                <meshBasicMaterial color="#86caff" />
              </mesh>
              <PanelButton position={[-0.082, top - 0.086]} width={0.158} label="新規の天体"
                active={tab === 'new' && !showHelp} onPress={() => selectTab('new')} />
              <PanelButton position={[0.082, top - 0.086]} width={0.158} label="既存の天体"
                active={tab === 'preset' && !showHelp} onPress={() => selectTab('preset')} />
            </group>

            {!showHelp && tab === 'preset' && (editedBody?.kind === 'star' ? starPresets : planetPresets).map(({ body }, i) => (
              <PanelButton key={body.id} position={[i % 2 ? 0.082 : -0.082, top - 0.142 - Math.floor(i / 2) * 0.044]}
                width={0.158} height={0.038} label={body.name} disabled={!editedBody}
                onPress={() => change({ name: body.name, color: body.color, radius: body.radius,
                  mass: body.mass, pattern: body.pattern, model: body.model })} />
            ))}
            {!showHelp && tab === 'new' && <>
              {/* 3Dモデルの天体は、名前の下の行に柄を変えられない理由を出す（名前が長くても理由が見切れないように） */}
              {editedBody && hasBodyModel(editedBody)
                ? <PanelText position={[0, top - 0.126]} width={0.33} height={0.034} align="center" fontSize={0.012}
                  lines={[editedBody.name, MODEL_PATTERN_NOTE]} />
                : <PanelText position={[0, top - 0.129]} width={0.33} height={0.019} align="center" fontSize={0.012}
                  lines={[editedBody?.name ?? '天体を作るか、一列の天体を選びます']} />}
              <PanelText position={[-0.15, top - 0.228]} width={0.034} height={0.032} align="center" lines={['色']} />
              <group position={[0, top - 0.228, 0.005]}>
                <XrColorWheel key={editedBody?.id} color={editedBody?.color ?? '#ffffff'} disabled={!editedBody}
                  onChange={(color) => change({ color })} />
              </group>
              <PanelText position={[-0.15, top - 0.337]} width={0.034} height={0.032} align="center" lines={['柄']} />
              {/* 柄は3つずつ並べる */}
              {BODY_PATTERNS.map((pattern, i) => <PanelButton key={pattern} position={[-0.08 + (i % 3) * 0.096, top - 0.337 - Math.floor(i / 3) * 0.04]}
                width={0.085} height={0.034} label={PATTERN_LABEL[pattern]} disabled={patternLocked}
                fontSize={Array.from(PATTERN_LABEL[pattern]).length > 3 ? 0.013 : undefined}
                active={editedBody?.pattern === pattern} onPress={() => change({ pattern })} />)}
              {selected && <group position={[0, top - 0.425 - PATTERN_EXTRA, 0]}>
                <MassSlider key={selected.id} body={selected} disabled={!editedBody} onChange={(mass) => change({ mass })} />
              </group>}
            </>}
            {showHelp && <PanelText position={[0, top - 0.171]} width={0.34} height={0.098} fontSize={0.012} wrap
              lines={['手のひらを上に向けて2秒で編集を開く', 'つまんで距離を調整・両手の枠で大きさを調整', '↶ で直前の編集を取り消す',
                ...(onReturnToBrowserForSave ? ['PC表示に戻ったら「保存」を押す'] : [])]} />}
            </>}
            {!showFooter && onReturnToBrowserForSave && !choosingPrimary && (
              <PanelButton position={[0, bottom + 0.03]} width={0.324} height={0.044} label="PCに戻って保存" color="#164a94"
                onPress={onReturnToBrowserForSave} />
            )}
            {showFooter && playbackControls && <>
              <group position={[0, bottom + 0.088 + hintsRowHeight + saveRowHeight, 0]}>
                <XrPlaybackSpeed scale={playbackControls.timeScale} onChange={playbackControls.onTimeScaleChange} trackWidth={0.27} />
              </group>
              {playbackControls.onHints && <PanelButton position={[0, bottom + 0.024 + saveRowHeight]} width={0.25} label="調整のヒント" onPress={playbackControls.onHints} />}
              {/* 保存の段を左右に分け、左に「編集を終える」を置く（パネルの高さは変えない） */}
              <PanelButton position={[-0.082, bottom + 0.035]} width={0.158} height={0.056} label="編集を終える"
                disabled={!playbackControls.onFinishEditing} onPress={() => playbackControls.onFinishEditing?.()} />
              <PanelButton position={[0.082, bottom + 0.035]} width={0.158} height={0.056} label="保存"
                color="#164a94" onPress={playbackControls.onSave} />
            </>}
          </>
        )}
        </group>
      </group>
    </>
  );
}

/** 主星の候補（恒星）と、選んでいる星の特徴 */
function PrimaryChoices({ top, body, showHelp, onChoose, onConfirm }: {
  top: number; body: CelestialBody | undefined; showHelp: boolean; onChoose: (body: CelestialBody) => void; onConfirm: () => void;
}) {
  const chosen = starPresets.find((preset) => preset.body.model === body?.model);
  return <>
    <PanelText position={[0, top - 0.037]} width={0.215} height={0.034} align="center" fontSize={0.016} lines={['主星を選ぶ']} />
    {showHelp ? <PanelText position={[0, top - 0.171]} width={0.34} height={0.098} fontSize={0.012} wrap
      lines={['ボタンで主星の種類を選ぶ', '「主星にする」で宇宙の中心に置く', 'そのあと両手を合わせると惑星を作れる']} />
    : <>
      {starPresets.map((preset, i) => (
        <PanelButton key={preset.body.id} position={[i % 2 ? 0.082 : -0.082, top - 0.09 - Math.floor(i / 2) * 0.044]}
          width={0.158} height={0.038} label={preset.body.name} disabled={!body}
          active={preset === chosen} onPress={() => onChoose(preset.body)} />
      ))}
      <PanelText position={[0, top - 0.377]} width={0.33} height={0.064} align="center" fontSize={0.012} wrap
        lines={[chosen?.feature ?? '']} />
    </>}
    <PanelText position={[0, top - 0.256]} width={0.33} height={0.028} align="center" fontSize={0.017}
      lines={[body?.name ?? '星を選んでください']} />
    <PanelButton position={[0, top - 0.304]} width={0.28} height={0.046} label="主星にする"
      color="#164a94" disabled={!body} onPress={onConfirm} />
  </>;
}

function Background({ height, centerY }: { height: number; centerY: number }) {
  return <PanelBackdrop width={EDITOR_PANEL_WIDTH} height={height} centerY={centerY} />;
}

const sliderWidth = 0.27;
const massFormat = new Intl.NumberFormat('ja-JP', { maximumSignificantDigits: 3 });
/** 重さを表す基準：恒星は太陽、惑星は地球（PC の編集画面と同じ） */
const massUnit = (kind: CelestialBody['kind']) => kind === 'star' ? { name: '太陽', mass: 1 } : { name: '地球', mass: EARTH_MASS };
function MassSlider({ body, disabled, onChange }: { body: CelestialBody; disabled: boolean; onChange: (mass: number) => void }) {
  const [preview, setPreview] = useState<number | null>(null);
  const drag = useRef(false);
  const handledClick = useRef(false);
  const { min, max } = MASS_RANGE[body.kind];
  const range = Math.log(max / min);
  const mass = preview ?? body.mass;
  const fraction = THREE.MathUtils.clamp(Math.log(mass / min) / range, 0, 1);
  const unit = massUnit(body.kind);
  const ratio = massFormat.format(mass / unit.mass);

  /** スライダーの上の位置 x（中心が 0、m）の重さ */
  function massAt(x: number) {
    const amount = THREE.MathUtils.clamp(x / sliderWidth + 0.5, 0, 1);
    const ratio = (min / unit.mass) * Math.exp(amount * range);
    return THREE.MathUtils.clamp(Number(ratio.toPrecision(3)) * unit.mass, min, max);
  }
  function read(event: ThreeEvent<PointerEvent | MouseEvent>) {
    return massAt(event.object.worldToLocal(event.point.clone()).x);
  }
  // 指でなぞっても動かせる（光線でつまむのと同じ）
  const hit = useRef<THREE.Mesh>(null);
  useFingerDrag(hit, sliderWidth, 0.044, {
    onStart: (p) => setPreview(massAt(p.x)),
    onMove: (p) => setPreview(massAt(p.x)),
    onEnd: (p) => { setPreview(null); onChange(massAt(p.x)); },
    onCancel: () => setPreview(null),
  }, !disabled);

  return <>
    <PanelText position={[0, 0.051]} width={0.32} height={0.032} fontSize={0.016} align="center"
      lines={[disabled ? `重さ（${unit.name}の何倍）` : `重さ　${unit.name}の${ratio}倍`]} />
    <group position={[0, 0, 0.006]}>
      <mesh position={[0, 0, -0.001]}>
        <planeGeometry args={[sliderWidth, 0.009]} /><meshBasicMaterial color={disabled ? '#536a86' : '#86caff'} />
      </mesh>
      {!disabled && <mesh position={[(fraction - 0.5) * sliderWidth, 0, 0]}>
        <circleGeometry args={[0.014, 18]} /><meshBasicMaterial color="#fff1a6" />
      </mesh>}
      {!disabled && <mesh ref={hit} name="重さスライド" position={[0, 0, 0.002]}
        onPointerDown={(e) => { e.stopPropagation(); drag.current = true; handledClick.current = false; setPreview(read(e)); }}
        onPointerMove={(e) => { if (drag.current) setPreview(read(e)); }}
        onPointerUp={(e) => {
          if (!drag.current) return;
          e.stopPropagation();
          drag.current = false;
          handledClick.current = true;
          setPreview(null);
          onChange(read(e));
        }}
        onPointerLeave={() => { drag.current = false; setPreview(null); }}
        onClick={(e) => {
          e.stopPropagation();
          if (!handledClick.current) onChange(read(e));
          handledClick.current = false;
        }}>
        <planeGeometry args={[sliderWidth, 0.044]} /><meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>}
    </group>
  </>;
}
