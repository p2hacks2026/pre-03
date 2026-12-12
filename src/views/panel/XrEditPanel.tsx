import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useRef, useState, type RefObject } from 'react';
import * as THREE from 'three';
import { bodySize, EARTH_MASS, toMeters } from '../../config';
import { BODY_PATTERNS, MASS_RANGE, PATTERN_LABEL, updateBody } from '../../core/bodyEdits';
import { planetPresets, starPresets } from '../../presets';
import type { SimulationState } from '../../physics/simulation';
import { hasBodyModel, MODEL_PATTERN_NOTE } from '../../bodyModels';
import type { BodyKind, BodyPattern, CelestialBody, Universe } from '../../types';
import { PanelButton, PanelText, useFingerDrag } from './PanelParts';
import { PanelBackdrop } from './PanelAppearance';
import { XrColorWheel } from './XrColorWheel';
import { EDITOR_PANEL_WIDTH, usePanelPlacement } from './usePanelPlacement';
import { XrModelList } from './XrModelList';

// Questで天体を作る・編集する3Dパネル。編集中の天体の左隣に置く。
// 既存の天体・主星の候補・柄は、3Dモデル＋名前のカードの一覧で出し、指でなぞってスクロールする（XrModelList）。

type Props = {
  universe: Universe;
  simRef: RefObject<SimulationState>;
  besideBody?: { group: RefObject<THREE.Group | null>; radius: number; kind: BodyKind };
  /** 選んでいる天体（両手で天体を作ったときは、その天体が選ばれた状態で開く） */
  selectedId: string | null;
  onResumeDraft?: () => void;
  /** 天体の一覧を変える。今の一覧を受け取って新しい一覧を返す関数を渡す */
  onBodiesChange: (change: (bodies: CelestialBody[]) => CelestialBody[]) => void;
  canUndo: boolean;
  onUndo: () => void;
  onFinishEditing?: () => void;
  /** 配置済みの天体の編集を決める（パネルと手元の天体を閉じて、一列に戻す）。配置済みの天体を編集しているときだけ渡す */
  onConfirmBody?: () => void;
  /**
   * まっさらな宇宙で最初に作った天体（主星）を編集している間は、タブの代わりに主星の候補を出す。
   * 「主星にする」で呼ぶ
   */
  onConfirmPrimary?: () => void;
  onChooseKind?: (kind: BodyKind) => void;
  canChooseStar?: boolean;
  canChoosePlanet?: boolean;
};

/** 柄の一覧（3Dモデル＋名前のカードを横に並べる）の高さの分だけ、「新規の天体」のパネルを縦に伸ばす */
const PATTERN_EXTRA = 0.035;
/** 天体の一覧（既存の天体・主星の候補）：3列のカードを2段見せ、指で上下になぞってスクロールする */
const BODY_LIST = { width: 0.34, height: 0.2, columns: 3, cellWidth: 0.34 / 3, cellHeight: 0.1 } as const;
/** 柄の一覧：横一列にカードを並べ、指で左右になぞってスクロールする */
const PATTERN_LIST = { width: 0.3, height: 0.085, cellWidth: 0.075, cellHeight: 0.085 } as const;
/** 天体を選んでいないときに、柄のカードに見せる天体 */
const PATTERN_SAMPLE: CelestialBody = {
  id: 'pattern-sample', kind: 'planet', name: '', color: '#9fb6cc', radius: 0.05, mass: 1, pattern: 'none', distance: 1, speedRatio: 1,
};

export function XrEditPanel({
  universe,
  simRef,
  besideBody,
  selectedId,
  onResumeDraft,
  onBodiesChange,
  canUndo,
  onUndo,
  onFinishEditing,
  onConfirmBody,
  onConfirmPrimary,
  onChooseKind,
  canChooseStar = true,
  canChoosePlanet = true,
}: Props) {
  const [tab, setTab] = useState<'preset' | 'new'>('new');
  const [showHelp, setShowHelp] = useState(false);
  const editorOpen = Boolean(besideBody);
  useEffect(() => {
    if (!editorOpen) {
      setTab('new');
      setShowHelp(false);
    }
  }, [editorOpen]);
  const marker = useRef<THREE.Mesh>(null);
  const choosingPrimary = !!onConfirmPrimary;
  const showFinish = (onFinishEditing || onConfirmBody) && !choosingPrimary && !onChooseKind;
  const footerHeight = showFinish ? 0.065 : 0;
  // タブを切り替えても、見出しやフッターを同じ場所に置く。
  const editorHeight = (onChooseKind ? 0.125 : choosingPrimary ? 0.57 : 0.432 + PATTERN_EXTRA) + footerHeight;
  const panelTop = editorHeight / 2;
  const bottom = -panelTop;
  const headerY = panelTop - (choosingPrimary ? 0.037 : 0.029);
  const top = panelTop;
  const panel = usePanelPlacement(null, editorHeight, Boolean(besideBody));

  const editedBody = universe.bodies.find((body) => body.id === selectedId);
  const presets = editedBody?.kind === 'star' ? starPresets : planetPresets;
  const selectedPreset = presets.find(({ body }) => body.name === editedBody?.name && body.model === editedBody?.model);
  // 3Dモデルの天体には柄が貼られないので、柄のボタンは押せなくする
  const patternLocked = !editedBody || hasBodyModel(editedBody);

  // 一列の元の位置にも、選択中の天体を白い網で示す
  useFrame(() => {
    const m = marker.current;
    if (!m) return;
    const sim = editedBody && simRef.current.bodies.find((b) => b.id === editedBody.id);
    m.visible = !!sim && sim.alive;
    if (sim && editedBody) {
      m.position.set(toMeters(sim.position[0]), toMeters(sim.position[1]), toMeters(sim.position[2]));
      m.scale.setScalar(toMeters(bodySize(editedBody.radius)) * 1.6);
    }
  });

  const change = (patch: Partial<Omit<CelestialBody, 'id' | 'kind'>>) => {
    if (editedBody) onBodiesChange((current) => updateBody(current, editedBody.id, patch));
  };
  const selectTab = (next: typeof tab) => {
    setShowHelp(false);
    setTab(next);
  };
  if (!editorOpen) return null;
  if (onChooseKind) return <group ref={panel} name="xr-editor-panel">
    <Background height={editorHeight} centerY={0} />
    <PanelText position={[0, 0.033]} width={0.33} height={0.031} lines={['天体の種類を選ぶ']} align="center" />
    {(['star', 'planet'] as const).map((kind, index) => (
      <PanelButton key={kind} position={[index ? 0.082 : -0.082, -0.019]} width={0.153}
        label={kind === 'star' ? '恒星' : '惑星'} disabled={kind === 'star' ? !canChooseStar : !canChoosePlanet}
        onPress={() => {
          setShowHelp(false);
          setTab('new');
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
        <Background height={editorHeight} centerY={0} />
        <group name="一手戻る">
          <PanelButton position={[-0.143, headerY]} width={0.046} label="↶" disabled={!canUndo} onPress={onUndo} />
        </group>
        <group name="操作説明">
          <PanelButton position={[0.143, headerY]} width={0.046} label="？"
            active={showHelp} onPress={() => setShowHelp((open) => !open)} />
        </group>
        {onConfirmPrimary ? <PrimaryChoices top={top - 0.045} body={editedBody} showHelp={showHelp} onConfirm={onConfirmPrimary}
          onChoose={(body) => change({ name: body.name, color: body.color, radius: body.radius,
            mass: body.mass, pattern: body.pattern, model: body.model })} />
        : <>
        {onResumeDraft ? <PanelButton position={[0, headerY]} width={0.205} label="作成中の天体に戻る" fontSize={0.012} onPress={onResumeDraft} />
          : !showHelp && <PanelText position={[0, headerY]} width={0.215} height={0.034} align="center"
            fontSize={0.012} wrap lines={[editedBody?.name ?? '天体を選んでください']} />}
        <group name="天体のタブ">
          <mesh position={[0, top - 0.101, 0.002]}>
            <planeGeometry args={[0.326, 0.004]} />
            <meshBasicMaterial color="#86caff" />
          </mesh>
          <PanelButton position={[-0.082, top - 0.08]} width={0.158} label="新規の天体"
            active={tab === 'new' && !showHelp} onPress={() => selectTab('new')} />
          <PanelButton position={[0.082, top - 0.08]} width={0.158} label="既存の天体"
            active={tab === 'preset' && !showHelp} onPress={() => selectTab('preset')} />
        </group>

        {!showHelp && tab === 'preset' && <>
          <XrModelList position={[0, top - 0.215]} direction="vertical" {...BODY_LIST} disabled={!editedBody}
            items={presets.map(({ body }) => ({ key: body.id, label: body.name, body, active: selectedPreset?.body.id === body.id }))}
            onSelect={(key) => {
              const body = presets.find((preset) => preset.body.id === key)?.body;
              if (body) change({ name: body.name, color: body.color, radius: body.radius, mass: body.mass, pattern: body.pattern, model: body.model });
            }} />
          {selectedPreset && <PanelText position={[0, top - 0.386]} width={0.34} height={0.122} fontSize={0.023}
            align="center" wrap="balance" lines={selectedPreset.feature.split('\n')} />}
        </>}
        {!showHelp && tab === 'new' && <>
          {editedBody && hasBodyModel(editedBody) && <PanelText position={[0, top - 0.113]} width={0.33}
            height={0.018} align="center" fontSize={0.012} lines={[MODEL_PATTERN_NOTE]} />}
          <PanelText position={[-0.15, top - 0.204]} width={0.034} height={0.032} align="center" lines={['色']} />
          <group position={[0, top - 0.204, 0.005]}>
            <XrColorWheel key={editedBody?.id} color={editedBody?.color ?? '#ffffff'} disabled={!editedBody}
              onChange={(color) => change({ color })} />
          </group>
          <PanelText position={[-0.15, top - 0.307]} width={0.034} height={0.032} align="center" lines={['柄']} />
          {/* 柄は、今の色でその柄を貼った天体のカードを横に並べる */}
          <XrModelList position={[0.02, top - 0.31]} direction="horizontal" {...PATTERN_LIST} disabled={patternLocked}
            items={BODY_PATTERNS.map((pattern) => ({
              key: pattern,
              label: PATTERN_LABEL[pattern],
              body: { ...(editedBody ?? PATTERN_SAMPLE), id: `pattern-${pattern}`, model: undefined, pattern },
              active: editedBody?.pattern === pattern,
            }))}
            onSelect={(key) => change({ pattern: key as BodyPattern })} />
          {editedBody && <group position={[0, top - 0.398 - PATTERN_EXTRA, 0]}>
            <MassSlider key={editedBody.id} body={editedBody} disabled={false} onChange={(mass) => change({ mass })} />
          </group>}
        </>}
        {showHelp && <PanelText position={[0, top - 0.171]} width={0.34} height={0.098} fontSize={0.012} wrap
          lines={['人差し指で天体に触れて編集する', 'つまんで距離を調整・両手の枠で大きさを調整',
            '手のひらを上に向けて2秒でホーム・保存を開く', '↶ で直前の編集を取り消す']} />}
        </>}
        {/* 配置済みの天体は「決定」で一列に戻す。「編集を終える」もあるときは左右に並べる */}
        {showFinish && onConfirmBody && <PanelButton position={[onFinishEditing ? -0.082 : 0, bottom + 0.035]}
          width={onFinishEditing ? 0.158 : 0.24} height={0.046} label="決定" onPress={onConfirmBody} />}
        {showFinish && onFinishEditing && <PanelButton position={[onConfirmBody ? 0.082 : 0, bottom + 0.035]}
          width={onConfirmBody ? 0.158 : 0.24} height={0.046} label="編集を終える" onPress={onFinishEditing} />}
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
      <XrModelList position={[0, top - 0.16]} direction="vertical" {...BODY_LIST} disabled={!body}
        items={starPresets.map((preset) => ({ key: preset.body.id, label: preset.body.name, body: preset.body, active: preset === chosen }))}
        onSelect={(key) => {
          const preset = starPresets.find((item) => item.body.id === key);
          if (preset) onChoose(preset.body);
        }} />
      {chosen && <PanelText position={[0, top - 0.383]} width={0.34} height={0.12} fontSize={0.023} align="center" wrap="balance"
        lines={chosen.feature.split('\n')} />}
    </>}
    <PanelText position={[0, top - 0.288]} width={0.33} height={0.034} align="center" fontSize={0.022}
      lines={[body?.name ?? '星を選んでください']} />
    <PanelButton position={[0, top - 0.484]} width={0.28} height={0.046} label="主星にする"
      disabled={!body} onPress={onConfirm} />
  </>;
}

function Background({ height, centerY }: { height: number; centerY: number }) {
  return <PanelBackdrop width={EDITOR_PANEL_WIDTH} height={height} centerY={centerY} />;
}

const sliderWidth = 0.21;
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
    if (amount <= 0.03) return min;
    if (amount >= 0.94) return max;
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
    <group position={[-0.048, 0, 0.006]}>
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
    <PanelButton
      position={[0.125, 0]}
      width={0.078}
      height={0.034}
      fontSize={0.013}
      label="最大"
      disabled={disabled}
      active={!disabled && mass >= max - 1e-9}
      onPress={() => {
        setPreview(null);
        onChange(max);
      }}
    />
  </>;
}
