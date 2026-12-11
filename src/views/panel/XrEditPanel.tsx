import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef, useState, type RefObject } from 'react';
import * as THREE from 'three';
import { EARTH_MASS, PANEL_ABOVE_HAND_GAP, toMeters } from '../../config';
import { BODY_COLORS, BODY_LIMIT, canAddBody, PATTERN_LABEL, SPEED_RATIO_RANGE, addBody, removeBody, updateBody } from '../../core/bodyEdits';
import { calcOrbitalPeriod } from '../../physics/orbit';
import type { SimulationState } from '../../physics/simulation';
import type { BodyPattern, CelestialBody, Universe, Vec3 } from '../../types';
import { SelectedPreview } from '../SelectedPreview';
import { PanelButton, PanelText } from './PanelParts';

// No.51（#56）Quest の中で天体を作る・編集する3Dパネル。Quest のモード（xr）のときだけ、宇宙の左に置く。
// 天体の選択・特徴の表示・追加と削除・色・柄・重さ・距離の変更・？ヘルプ。
// 再生中は天体を選択して個別の速度倍率（speedRatio）を変更できる（No.21 / #24）。宇宙全体の速さは、つまんでひねる操作（DialToSpeed）とボタンで変える。
// 大きさはパネルではなく、片手のL字で親指と人差し指の間を狭めたり広げたりして変える（FrameToResize）。
// 編集の間は再生を止めて、天体を一列に並べる（App が受け持つ）。
// 両手で作ったばかりの天体（下書き）があるときは、パネルをその左隣に、自分の方へ向けて出す。

type Props = {
  universe: Universe;
  simRef: RefObject<SimulationState>;
  editing: boolean;
  /** 選んでいる天体（両手で天体を作ったときは、その天体が選ばれた状態で開く） */
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** 「止めて編集する」で true、「再生」で false */
  onEditingChange: (editing: boolean) => void;
  /** 天体の一覧を変える。今の一覧を受け取って新しい一覧を返す関数を渡す */
  onBodiesChange: (change: (bodies: CelestialBody[]) => CelestialBody[]) => void;
  /** 再生中に選択天体の速度倍率（speedRatio）を変更する（No.21 / #24） */
  onSpeedRatioChange?: (id: string, speedRatio: number) => void;
  /** 下書きの天体の id と場所（宇宙の置き場所の中の位置、m）。ないときは null */
  draft: { id: string; position: Vec3 } | null;
  /** 下書きを宇宙（一列）に入れる */
  onCommitDraft: () => void;
  /** 手のひらを上に向けて開いたときの、手のひらの場所（ワールド座標）。下書きがないときはその上に出す（PalmToEdit） */
  anchor?: THREE.Vector3 | null;
  /** 衝突・飲み込み・飛び出し発生時の調整ヒント一覧（#32） */
  hints?: string[];
  /** ヒントから「編集に戻る」を押したときの処理（#32） */
  onReturnToEdit?: () => void;
};

/** パネルの置き場所（宇宙の主星から見て左手前、少しこちらを向ける） */
const PANEL_POSITION: [number, number, number] = [-0.5, 0.05, 0.15];
const PANEL_ROTATION_Y = 0.4;

/**
 * 下書きの中心から、パネルの中心までの横の距離（m）。
 * パネルの幅の半分（0.185）＋ 下書きの見せる半径の最大（0.1）と白い網（×1.2）＋ すき間 で、大きくしてもかぶらないようにする
 */
const PANEL_BESIDE_DRAFT = 0.37;

/** パネルの中心から、編集中のパネルの下の縁までの高さ（m）。背景（中心 -0.02、高さ 0.5）の下の縁 */
const PANEL_BOTTOM_BELOW_CENTER = 0.27;

/** ボタン1回で変える量 */
const MASS_STEP = 2;
const DISTANCE_STEP = 0.25;
const SPEED_STEP = 0.1;

const PATTERNS: BodyPattern[] = ['none', 'stripe', 'spot'];

const HELP_LINES = [
  '◀ ▶ で天体を選ぶ',
  '色・柄・重さ・距離をボタンで変える',
  '両手のL字で枠を作って天体を入れ、広げ狭めて大きさを変え、つまんで決める',
  `＋で天体を足す（惑星は${BODY_LIMIT.planet}個・恒星は${BODY_LIMIT.star}個まで）`,
  '両手を合わせて3秒 → 開く → つまむ でも作れる',
  '惑星をつまんで動かすと、距離が変わる',
  '主星をつまんで上下に動かすと、宇宙の高さが変わる',
  '作った天体は目の前で編集し、「宇宙に入れる」で一列に入る',
  '▶ 再生 で動き出す（編集中はパー・グーは効かない。再生中は速さを変えられる）',
  'ボタンは人差し指で押す。もう一度 ？ で閉じる',
];

export function XrEditPanel({
  universe,
  simRef,
  editing,
  selectedId,
  onSelect: setSelectedId,
  onEditingChange,
  onBodiesChange,
  onSpeedRatioChange,
  draft,
  onCommitDraft,
  anchor = null,
  hints = [],
  onReturnToEdit,
}: Props) {
  const [showHelp, setShowHelp] = useState(false);
  const [hintIndex, setHintIndex] = useState(0);
  const marker = useRef<THREE.Mesh>(null);
  const panel = useRef<THREE.Group>(null);
  const placedFor = useRef<string | null | undefined>(undefined);
  const camera = useThree((s) => s.camera);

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

  // 選んでいる天体に白い網をかぶせる（編集・再生中ともに選択天体を表示）。パネルの置き場所も決める
  useFrame(() => {
    placePanel();
    const m = marker.current;
    if (!m) return;
    const sim = selected && simRef.current.bodies.find((b) => b.id === selected.id);
    m.visible = !!sim && sim.alive;
    if (sim && selected) {
      m.position.set(toMeters(sim.position[0]), toMeters(sim.position[1]), toMeters(sim.position[2]));
      m.scale.setScalar(toMeters(selected.radius) * 1.6);
    }
  });

  /**
   * 手のひらで開いたら（anchor）その手の上に、そうでなく下書きがあれば左隣に、自分の方へ向けて置く
   * （置き場所が変わったときだけ決め直す。押している間に動かないように）。
   * 下書きの編集中でも、手のひらで開き直したら手の上に出す（光線を出せる手 panelSide も App で一緒に変わる）
   */
  const placePanel = () => {
    const g = panel.current;
    if (!g || !g.parent) return;
    const key = anchor ? `anchor:${anchor.toArray().join(',')}` : draft ? `${draft.id}:${draft.position.join(',')}` : null;
    if (key === placedFor.current) return;
    placedFor.current = key;
    if (anchor) {
      // 手の上：下の縁が手のひらから PANEL_ABOVE_HAND_GAP 上。出たときの場所に止めて、自分の方へ向ける（手を動かしても変えない）
      const eye = g.parent.worldToLocal(camera.getWorldPosition(new THREE.Vector3()));
      const above = anchor.clone();
      above.y += PANEL_ABOVE_HAND_GAP + PANEL_BOTTOM_BELOW_CENTER;
      const p = g.parent.worldToLocal(above);
      g.position.copy(p);
      g.rotation.set(0, Math.atan2(eye.x - p.x, eye.z - p.z), 0);
      return;
    }
    if (!draft) {
      g.position.set(...PANEL_POSITION);
      g.rotation.set(0, PANEL_ROTATION_Y, 0);
      return;
    }
    const eye = g.parent.worldToLocal(camera.getWorldPosition(new THREE.Vector3()));
    const [x, y, z] = draft.position;
    const toEye = Math.atan2(eye.x - x, eye.z - z); // 下書きから自分の方への向き
    // 自分から見て右向きは (cos, 0, -sin)。その反対（左）にずらす
    const px = x - Math.cos(toEye) * PANEL_BESIDE_DRAFT;
    const pz = z + Math.sin(toEye) * PANEL_BESIDE_DRAFT;
    g.position.set(px, y + 0.02, pz);
    // パネルそのものを自分の方へ向ける
    g.rotation.set(0, Math.atan2(eye.x - px, eye.z - pz), 0);
  };

  const isDraft = !!draft && selected?.id === draft.id;

  const select = (step: number) => {
    if (bodies.length === 0) return;
    setSelectedId(bodies[(index + step + bodies.length) % bodies.length].id);
  };
  const change = (patch: Partial<Omit<CelestialBody, 'id' | 'kind'>>) => {
    if (selected) onBodiesChange((current) => updateBody(current, selected.id, patch));
  };
  const changeSpeed = (nextRatio: number) => {
    if (!selected || index === 0) return;
    const clamped = Math.min(SPEED_RATIO_RANGE.max, Math.max(SPEED_RATIO_RANGE.min, Math.round(nextRatio * 100) / 100));
    if (onSpeedRatioChange) {
      onSpeedRatioChange(selected.id, clamped);
    } else {
      change({ speedRatio: clamped });
    }
  };
  const add = (kind: CelestialBody['kind']) => {
    const id = `body-${Date.now()}`;
    onBodiesChange((current) => addBody(current, kind, id));
    setSelectedId(id);
  };
  const remove = () => {
    if (!selected || index === 0) return;
    onBodiesChange((current) => removeBody(current, selected.id));
    setSelectedId(bodies[index - 1]?.id ?? null);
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

  return (
    <>
      <mesh ref={marker} visible={false}>
        <sphereGeometry args={[1, 16, 12]} />
        <meshBasicMaterial color="#ffffff" wireframe transparent opacity={0.7} />
      </mesh>

      {/* 置き場所は placePanel で決める（props で渡すと、描き直すたびに戻ってしまうため） */}
      <group ref={panel}>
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
                          : `速さ倍率: ×${round(selected.speedRatio)}`,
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
            <Background height={0.5} centerY={-0.02} />
            {/* 選んでいる天体の見本を、下書きと同じ場所（パネルの右隣）に浮かべる。下書きがあるときは、下書きそのものがそこにあるので出さない */}
            {selected && !draft && <SelectedPreview key={selected.id} body={selected} position={[PANEL_BESIDE_DRAFT, -0.02, 0]} />}
            <PanelText position={[-0.03, 0.2]} width={0.26} height={0.04} lines={['天体の編集']} fontSize={0.02} />
            <PanelButton position={[0.14, 0.2]} width={0.04} label="？" active={showHelp} onPress={() => setShowHelp((s) => !s)} />

            {showHelp ? (
              <PanelText position={[0, 0]} width={0.34} height={0.34} lines={HELP_LINES} fontSize={0.014} />
            ) : (
              selected && (
                <>
                  {/* 選ぶ */}
                  <PanelButton position={[-0.14, 0.15]} width={0.04} label="◀" onPress={() => select(-1)} />
                  <PanelText position={[0, 0.15]} width={0.22} height={0.04} lines={[selected.name]} align="center" fontSize={0.02} />
                  <PanelButton position={[0.14, 0.15]} width={0.04} label="▶" onPress={() => select(1)} />

                  {/* 特徴 */}
                  <PanelText position={[0, 0.095]} width={0.34} height={0.06} lines={describe(selected, index, bodies)} fontSize={0.014} />

                  {/* 色 */}
                  {BODY_COLORS.map((color, i) => (
                    <PanelButton
                      key={color}
                      position={[-0.13 + i * 0.052, 0.04]}
                      width={0.042}
                      label=""
                      color={color}
                      active={selected.color.toLowerCase() === color}
                      onPress={() => change({ color })}
                    />
                  ))}

                  {/* 柄 */}
                  <PanelText position={[-0.125, -0.01]} width={0.07} height={0.04} lines={['柄']} />
                  {PATTERNS.map((pattern, i) => (
                    <PanelButton
                      key={pattern}
                      position={[-0.045 + i * 0.075, -0.01]}
                      width={0.068}
                      label={PATTERN_LABEL[pattern]}
                      active={selected.pattern === pattern}
                      onPress={() => change({ pattern })}
                    />
                  ))}

                  {/* 重さ（大きさは、片手のL字で変える。FrameToResize） */}
                  <Stepper y={-0.06} x={-0.09} label="重さ" onMinus={() => change({ mass: selected.mass / MASS_STEP })} onPlus={() => change({ mass: selected.mass * MASS_STEP })} />

                  {/* 距離（主星は動かせない） */}
                  <Stepper
                    y={-0.11}
                    x={-0.09}
                    label="距離"
                    disabled={index === 0}
                    onMinus={() => change({ distance: selected.distance - DISTANCE_STEP })}
                    onPlus={() => change({ distance: selected.distance + DISTANCE_STEP })}
                  />

                  {/* 足す・消す（下書きのときは、宇宙に入れる・取り消す） */}
                  {isDraft ? (
                    <>
                      <PanelButton position={[-0.055, -0.16]} width={0.21} label="↓ 宇宙に入れる" color="#2b5a7a" onPress={onCommitDraft} />
                      <PanelButton position={[0.11, -0.16]} width={0.1} label="取り消し" color="#6b2b2b" onPress={remove} />
                    </>
                  ) : (
                    <>
                      <PanelButton position={[-0.11, -0.16]} width={0.1} label="＋惑星" disabled={!canAddBody(bodies, 'planet')} onPress={() => add('planet')} />
                      <PanelButton position={[0, -0.16]} width={0.1} label="＋恒星" disabled={!canAddBody(bodies, 'star')} onPress={() => add('star')} />
                      <PanelButton position={[0.11, -0.16]} width={0.1} label="削除" color="#6b2b2b" disabled={index === 0} onPress={remove} />
                    </>
                  )}
                </>
              )
            )}

            <PanelButton position={[0, -0.22]} width={0.32} height={0.045} label="▶ 再生" color="#2f7a46" onPress={() => onEditingChange(false)} />
          </>
        )}
      </group>
    </>
  );
}

function Background({ height, centerY }: { height: number; centerY: number }) {
  return (
    <mesh position={[0, centerY, 0]}>
      <planeGeometry args={[0.37, height]} />
      <meshBasicMaterial color="#0b1020" transparent opacity={0.85} />
    </mesh>
  );
}

type StepperProps = { x: number; y: number; label: string; disabled?: boolean; onMinus: () => void; onPlus: () => void };

/** 「大きさ －＋」のような、名前と2つのボタン */
function Stepper({ x, y, label, disabled = false, onMinus, onPlus }: StepperProps) {
  return (
    <>
      <PanelText position={[x - 0.045, y]} width={0.07} height={0.04} lines={[label]} fontSize={0.014} />
      <PanelButton position={[x + 0.02, y]} width={0.04} label="－" disabled={disabled} onPress={onMinus} />
      <PanelButton position={[x + 0.065, y]} width={0.04} label="＋" disabled={disabled} onPress={onPlus} />
    </>
  );
}

/** 選んだ天体の特徴（2行） */
function describe(body: CelestialBody, index: number, bodies: CelestialBody[]): string[] {
  const kind = index === 0 ? '主星' : body.kind === 'star' ? '恒星' : '惑星';
  const mass =
    body.kind === 'star' ? `太陽の${round(body.mass)}倍` : `地球の${round(body.mass / EARTH_MASS)}倍`;
  const first = `${kind}・大きさ ${round(body.radius)}・重さ ${mass}`;
  if (index === 0) return [first, '宇宙の中心'];
  const period = calcOrbitalPeriod(bodies[0]?.mass ?? 1, body.distance, body.speedRatio);
  return [first, `距離 ${round(body.distance)}・速さ ×${round(body.speedRatio)}・1周 約${Math.round(period)}秒`];
}

function round(value: number): string {
  if (value >= 100) return value.toFixed(0);
  if (value >= 10) return value.toFixed(1);
  return value.toFixed(2).replace(/\.?0+$/, '');
}
