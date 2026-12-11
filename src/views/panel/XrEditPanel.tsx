import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useRef, useState, type RefObject } from 'react';
import * as THREE from 'three';
import { EARTH_MASS, toMeters } from '../../config';
import { BODY_COLORS, canAddBody, MASS_RANGE, PATTERN_LABEL, addBody, updateBody } from '../../core/bodyEdits';
import { appendPresetBody, bodyPresets, createPresetBody } from '../../presets';
import type { SimulationState } from '../../physics/simulation';
import type { BodyKind, BodyPattern, CelestialBody, Universe } from '../../types';
import { PanelButton, PanelText } from './PanelParts';
import { PanelBackdrop } from './PanelAppearance';
import { usePanelPlacement } from './usePanelPlacement';

// No.51（#56）Quest の中で天体を作る・編集する3Dパネル。Quest のモード（xr）のときだけ、宇宙の左に置く。
// 天体の追加と、選択中の天体の色・柄・重さを調整する。
// 大きさはパネルではなく、両手のL字の枠で変える（FrameToResize）。
// 編集の間は再生を止めて、天体を一列に並べる（App が受け持つ）。速さの変更は再生中の操作（#44 弾く）で行う。

type Props = {
  universe: Universe;
  simRef: RefObject<SimulationState>;
  editing: boolean;
  editorOpen: boolean;
  playing: boolean;
  alongsideNavigation: boolean;
  /** 選んでいる天体（両手で天体を作ったときは、その天体が選ばれた状態で開く） */
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** 「止めて編集する」で true、「再生」で false */
  onEditingChange: (editing: boolean) => void;
  /** 天体の一覧を変える。今の一覧を受け取って新しい一覧を返す関数を渡す */
  onBodiesChange: (change: (bodies: CelestialBody[]) => CelestialBody[]) => void;
  canUndo: boolean;
  onUndo: () => void;
  onFinish: () => void;
  onHome?: () => void;
  /** 衝突・飲み込み・飛び出し発生時の調整ヒント一覧（#32） */
  hints?: string[];
  /** ヒントから「編集に戻る」を押したときの処理（#32） */
  onReturnToEdit?: () => void;
};

const PATTERNS: BodyPattern[] = ['none', 'stripe', 'spot'];

export function XrEditPanel({
  universe,
  simRef,
  editing,
  editorOpen,
  playing,
  alongsideNavigation,
  selectedId,
  onSelect: setSelectedId,
  onEditingChange,
  onBodiesChange,
  canUndo,
  onUndo,
  onFinish,
  onHome,
  hints = [],
  onReturnToEdit,
}: Props) {
  const [options, setOptions] = useState<'color' | 'pattern' | 'preset' | 'new' | 'help' | null>(null);
  const toggle = (next: typeof options) => setOptions((previous) => previous === next ? null : next);
  useEffect(() => { if (!editorOpen) setOptions(null); }, [editorOpen]);
  const [hintIndex, setHintIndex] = useState(0);
  const marker = useRef<THREE.Mesh>(null);
  const panel = usePanelPlacement(editing ? 'left-fixed' : alongsideNavigation ? 'front-left' : 'front');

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

  // 選んでいる天体に白い網をかぶせる（編集の間だけ）。
  useFrame(() => {
    const m = marker.current;
    if (!m) return;
    const sim = selected && simRef.current.bodies.find((b) => b.id === selected.id);
    m.visible = editing && !!sim && sim.alive;
    if (sim && selected) {
      m.position.set(toMeters(sim.position[0]), toMeters(sim.position[1]), toMeters(sim.position[2]));
      m.scale.setScalar(toMeters(selected.radius) * 1.6);
    }
  });

  const change = (patch: Partial<Omit<CelestialBody, 'id' | 'kind'>>) => {
    if (selected) onBodiesChange((current) => updateBody(current, selected.id, patch));
  };
  const add = (kind: CelestialBody['kind']) => {
    const id = `body-${Date.now()}`;
    onBodiesChange((current) => addBody(current, kind, id));
    setSelectedId(id);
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

  if (editing && !editorOpen) return null;

  return (
    <>
      <mesh ref={marker} visible={false}>
        <sphereGeometry args={[1, 16, 12]} />
        <meshBasicMaterial color="#ffffff" wireframe transparent opacity={0.7} />
      </mesh>

      <group ref={panel} name="xr-editor-panel">
        <group position={[0, editing ? 0.02 : currentHint ? -0.11 : -0.15, 0]}>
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
              <Background height={0.12} centerY={0.15} />
                <PanelText position={[0, 0.18]} width={0.32} height={0.04} lines={[playing ? '▶ 再生中' : '■ 停止中']} align="center" fontSize={0.02} />
                <PanelButton position={[0, 0.125]} width={0.3} label="編集に戻る" onPress={() => onEditingChange(true)} />
            </>
          )
        ) : (
          <>
            <Background height={0.54} centerY={-0.02} />
            <PanelText position={[-0.026, 0.214]} width={0.27} height={0.041} lines={[selected?.name ?? '天体の編集']}
              align="center" fontSize={0.018} wrap />
            <PanelButton position={[0.145, 0.212]} width={0.046} label="↶" disabled={!canUndo} onPress={onUndo} />

            <PanelButton position={[-0.087, 0.149]} width={0.158} label="色" active={options === 'color'}
              disabled={!selected} onPress={() => toggle('color')} />
            <PanelButton position={[0.087, 0.149]} width={0.158} label="柄" active={options === 'pattern'}
              disabled={!selected} onPress={() => toggle('pattern')} />
            <PanelButton position={[-0.087, 0.096]} width={0.158} label="既存の天体" active={options === 'preset'} onPress={() => toggle('preset')} />
            <PanelButton position={[0.087, 0.096]} width={0.158} label="新規の天体" active={options === 'new'} onPress={() => toggle('new')} />
            <PanelButton position={[-0.087, 0.043]} width={0.158} label="ヘルプ" active={options === 'help'} onPress={() => toggle('help')} />
            <PanelButton position={[0.087, 0.043]} width={0.158} label="ホームに戻る" disabled={!onHome} onPress={() => onHome?.()} />

            {options === 'color' && BODY_COLORS.map((color, i) => <PanelButton key={color}
              position={[-0.13 + i * 0.052, -0.036]} width={0.042} label="" color={color}
              active={selected?.color.toLowerCase() === color} onPress={() => change({ color })} />)}
            {options === 'pattern' && PATTERNS.map((pattern, i) => <PanelButton key={pattern}
              position={[-0.108 + i * 0.108, -0.036]} width={0.096} label={PATTERN_LABEL[pattern]}
              active={selected?.pattern === pattern} onPress={() => change({ pattern })} />)}
            {options === 'preset' && bodyPresets.map((preset, i) => <PanelButton key={preset.body.id}
              position={[i % 2 ? 0.087 : -0.087, -0.015 - Math.floor(i / 2) * 0.043]}
              width={0.158} height={0.036} label={preset.body.name} disabled={!canAddBody(bodies, preset.body.kind)}
              onPress={() => {
                const body = createPresetBody(preset);
                onBodiesChange((current) => appendPresetBody(current, body));
                setSelectedId(body.id);
                setOptions(null);
              }} />)}
            {options === 'new' && (['planet', 'star'] as BodyKind[]).map((kind, i) => <PanelButton key={kind}
              position={[i ? 0.087 : -0.087, -0.036]} width={0.158} label={kind === 'star' ? '恒星' : '惑星'}
              disabled={!canAddBody(bodies, kind)} onPress={() => { add(kind); setOptions(null); }} />)}
            {options === 'help' && <PanelText position={[0, -0.037]} width={0.34} height={0.08} fontSize={0.012} wrap
              lines={['手のひらを上に向けて2秒で編集を開く', 'つまんで距離を調整・両手の枠で大きさを調整', '↶ で直前の編集を取り消す']} />}

            {selected && <MassSlider key={selected.id} body={selected} onChange={(mass) => change({ mass })} />}
            <PanelButton position={[0, -0.232]} width={0.32} height={0.046} label="完成" onPress={onFinish} />
          </>
        )}
        </group>
      </group>
    </>
  );
}

function Background({ height, centerY }: { height: number; centerY: number }) {
  return <PanelBackdrop width={0.37} height={height} centerY={centerY} />;
}

const sliderWidth = 0.27;
function MassSlider({ body, onChange }: { body: CelestialBody; onChange: (mass: number) => void }) {
  const [preview, setPreview] = useState<number | null>(null);
  const drag = useRef(false);
  const handledClick = useRef(false);
  const { min, max } = MASS_RANGE[body.kind];
  const range = Math.log(max / min);
  const mass = preview ?? body.mass;
  const fraction = THREE.MathUtils.clamp(Math.log(mass / min) / range, 0, 1);
  const unit = body.kind === 'star' ? '太陽' : '地球';
  const ratio = body.kind === 'star' ? mass : mass / EARTH_MASS;

  function read(event: ThreeEvent<PointerEvent | MouseEvent>) {
    const local = event.object.worldToLocal(event.point.clone());
    const amount = THREE.MathUtils.clamp(local.x / sliderWidth + 0.5, 0, 1);
    return Number((min * Math.exp(amount * range)).toPrecision(3));
  }

  return <>
    <PanelText position={[0, -0.115]} width={0.32} height={0.04} fontSize={0.016} align="center"
      lines={[`重さ　${unit}の${Number(ratio.toPrecision(3))}倍`]} />
    <group position={[0, -0.166, 0.006]}>
      <mesh position={[0, 0, -0.001]}>
        <planeGeometry args={[sliderWidth, 0.009]} /><meshBasicMaterial color="#86caff" />
      </mesh>
      <mesh position={[(fraction - 0.5) * sliderWidth, 0, 0]}>
        <circleGeometry args={[0.014, 18]} /><meshBasicMaterial color="#fff1a6" />
      </mesh>
      <mesh name="重さスライド" position={[0, 0, 0.002]}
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
      </mesh>
    </group>
  </>;
}
