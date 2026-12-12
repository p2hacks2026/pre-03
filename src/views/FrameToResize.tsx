import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type RefObject } from 'react';
import * as THREE from 'three';
import {
  bodySize,
  FRAME_FLICKER_SECONDS,
  GESTURE_CONFIRM_SECONDS,
  HAND_LOST_GRACE_SECONDS,
  L_RESIZE_FOLLOW_SPEED,
  L_RESIZE_GAP_METERS,
  toMeters,
  SHOW_XR_GUIDES,
} from '../config';
import { RADIUS_RANGE, updateBody } from '../core/bodyEdits';
import type { HandLockOwner, Hands } from '../input/hands';
import type { SimulationState } from '../physics/simulation';
import type { BodyKind, CelestialBody, Universe } from '../types';
import { bodyCenterInRoom, type ForegroundBodyTarget } from './bodyInRoom';
import { draftViewRadius } from './DraftBody';
import { createLabel } from './HandControls';

// #56 片手のL字で、編集中の天体の大きさを変える。Quest のモード（xr）で、編集の間だけ置く。
// 1. 左右どちらかの手でL字を作る（GESTURE_CONFIRM_SECONDS 続けると始まる）。対象はパネルで選んでいる天体
// 2. 親指と人差し指の間を狭めると小さく、広げると大きくなる（指の開きがそのまま大きさ。L_RESIZE_GAP_METERS）
// 3. もう片方の手で親指と人差し指をつまむと、その大きさで決まる。L字の手を開く（パー）と、元の大きさに戻る

type Props = {
  /** 編集中の天体の一覧（下書きを含む） */
  universe: Universe;
  hands: Hands;
  simRef: RefObject<SimulationState>;
  handLock: RefObject<HandLockOwner | null>;
  editing: boolean;
  enabled?: boolean;
  /** 下書きの天体の id と浮かべている場所（宇宙の置き場所の中の位置、m）。ないときは null */
  draft: ForegroundBodyTarget | null;
  /** パネルで選んでいる天体。この天体の大きさを変える */
  selectedId: string | null;
  onBodiesChange: (change: (bodies: CelestialBody[]) => CelestialBody[]) => void;
};

type Side = 'left' | 'right';
type Phase = 'idle' | 'forming' | 'resizing' | 'released';

/** 大きさを宇宙のデータに書き込む間隔（秒）。毎フレーム書くと画面の作り直しが重い */
const APPLY_INTERVAL = 0.1;
const LABEL_INTERVAL = 0.1;

export function FrameToResize({ universe, hands, simRef, handLock, editing, enabled = true, draft, selectedId, onBodiesChange }: Props) {
  const anchor = useRef<THREE.Group>(null);
  const ring = useRef<THREE.Mesh>(null);
  const label = useMemo(() => {
    const l = createLabel();
    l.mesh.visible = false;
    l.mesh.scale.setScalar(0.5);
    return l;
  }, []);
  const camera = useThree((s) => s.camera);

  const phase = useRef<Phase>('idle');
  /** L字を作っている手 */
  const side = useRef<Side | null>(null);
  const formingSeconds = useRef(0);
  /** L字を作っている途中で、L字が途切れている秒数 */
  const flickerSeconds = useRef(0);
  const lostSeconds = useRef(0);
  /** 大きさを変えている天体。始めたときの半径と、全部の天体の距離を覚えておき、取り消したときにまとめて戻す（主星を大きくすると、ほかの天体が外へ出るため） */
  const target = useRef<{ id: string; kind: BodyKind; isDraft: boolean; original: number; distances: Map<string, number> } | null>(null);
  /** もう片方の手が前のフレームでつまんでいたか（つまみ始めた瞬間だけ「決める」にする） */
  const otherWasPinching = useRef(true);
  const radius = useRef(0);
  const applyTimer = useRef(0);
  const applied = useRef(0);
  const labelTimer = useRef(0);

  useEffect(() => () => label.dispose(), [label]);

  const apply = (id: string, value: number) => {
    applied.current = value;
    onBodiesChange((current) => updateBody(current, id, { radius: value }));
  };

  /** 大きさを変える前に戻す：半径と、押し出された天体の距離 */
  const restore = (t: { id: string; original: number; distances: Map<string, number> }) => {
    applied.current = t.original;
    onBodiesChange((current) => current.map((body) => {
      if (body.id === t.id) return body.radius === t.original ? body : { ...body, radius: t.original };
      const distance = t.distances.get(body.id);
      return distance === undefined || distance === body.distance ? body : { ...body, distance };
    }));
  };

  const release = () => {
    phase.current = 'released';
    target.current = null;
  };

  useFrame((_, delta) => {
    // ダイアログを出している間など、手の操作を止めているとき（#98）：途中なら今の大きさのまま終え、手を放す
    if (!enabled) {
      if (phase.current !== 'idle') {
        release();
        phase.current = 'idle';
        side.current = null;
        formingSeconds.current = 0;
      }
      if (handLock.current === 'resize') handLock.current = null;
      if (ring.current) ring.current.visible = false;
      label.mesh.visible = false;
      return;
    }
    if (!editing && phase.current === 'resizing') {
      // 大きさを変えている途中で編集が終わった（再生を始めた）：今の大きさのまま終える。
      // 再生が始まったあとに大きさを書き換えると、動き出した宇宙が並べ直されてしまうので、ここでは何も書き換えない。
      // （変えた大きさは APPLY_INTERVAL ごとにもう反映しているので、見えている大きさがそのまま残る）
      release();
    } else if (phase.current === 'idle' || phase.current === 'forming') {
      // 選んでいる天体があるときだけ。ほかの操作が手を使っている間は始めない
      const body = editing && !handLock.current ? selectedBody() : null;
      // L字を作っている手（作っている途中の手がL字のままなら、その手を続けて使う）
      const keep = phase.current === 'forming' && side.current && hands[side.current].lCorner ? side.current : null;
      const lSide: Side | null = keep ?? (hands.left.lCorner ? 'left' : hands.right.lCorner ? 'right' : null);
      const gap = lSide ? hands[lSide].pinchGap : null;
      if (body && lSide && gap !== null) {
        if (lSide !== side.current) formingSeconds.current = 0;
        side.current = lSide;
        phase.current = 'forming';
        formingSeconds.current += delta;
        flickerSeconds.current = 0;
        if (formingSeconds.current >= GESTURE_CONFIRM_SECONDS) {
          phase.current = 'resizing';
          target.current = { id: body.id, kind: body.kind, isDraft: body.id === draft?.id, original: body.radius,
            distances: new Map(universe.bodies.map((b) => [b.id, b.distance])) };
          radius.current = body.radius;
          applied.current = body.radius;
          lostSeconds.current = 0;
          otherWasPinching.current = hands[otherSide(lSide)].pinching; // 始めたときにもうつまんでいたら、一度離すまで決めない
          handLock.current = 'resize';
        }
      } else if (phase.current === 'forming' && (flickerSeconds.current += delta) < FRAME_FLICKER_SECONDS) {
        // 一瞬途切れただけなら、数え直さずに待つ
      } else {
        phase.current = 'idle';
        side.current = null;
        formingSeconds.current = 0;
      }
    } else if (phase.current === 'resizing' && target.current && side.current) {
      const t = target.current;
      const hand = hands[side.current];
      const other = hands[otherSide(side.current)];
      const otherPinchStarted = other.pinching && !otherWasPinching.current;
      otherWasPinching.current = other.pinching;
      if (!universe.bodies.some((body) => body.id === t.id)) {
        // 大きさを変えている天体が消えた（パネルや光線で消した）：何も書き換えずに終える
        release();
      } else if (otherPinchStarted) {
        // もう片方の手でつまんだら、今の大きさで決める
        apply(t.id, radius.current);
        release();
      } else if (hand.gesture === 'open') {
        // L字の手を開いた（パー）：元の大きさに戻す。
        // パーが確定したフレームはまだ手を使っている（handLock）ので、パーで再生は始まらない
        restore(t);
        release();
      } else if (!hand.visible || hand.pinchGap === null) {
        lostSeconds.current += delta;
        if (lostSeconds.current > HAND_LOST_GRACE_SECONDS) {
          restore(t); // 手を見失ったままなら、元に戻す
          release();
        }
      } else {
        // 指の開きに合わせた大きさへ、なめらかに近づける（L字の形がくずれても、手を開くまでは続ける）
        lostSeconds.current = 0;
        const wanted = gapToRadius(hand.pinchGap, t.kind);
        radius.current += (wanted - radius.current) * Math.min(1, delta * L_RESIZE_FOLLOW_SPEED);
        applyTimer.current += delta;
        if (applyTimer.current >= APPLY_INTERVAL && Math.abs(radius.current - applied.current) > applied.current * 0.02) {
          applyTimer.current = 0;
          apply(t.id, radius.current);
        }
      }
    } else if (phase.current === 'released') {
      // 決めたあと、つまんだ指を離すまでは、つかむ操作などに反応させない
      if (!hands.left.pinching && !hands.right.pinching) {
        phase.current = 'idle';
        side.current = null;
        formingSeconds.current = 0;
        if (handLock.current === 'resize') handLock.current = null;
      }
    }

    // 輪：大きさを変えている天体のまわりに出す（いつも自分の方を向ける）
    const r = ring.current;
    const t = target.current;
    const center = t ? bodyCenter(t.id) : null;
    // 輪と数字は、宇宙に入った半径で出す（主星を大きくしすぎてほかの天体が収まらないときは、手の幅より小さく止まるため）
    const shown = t ? universe.bodies.find((body) => body.id === t.id)?.radius ?? radius.current : radius.current;
    if (r) {
      r.visible = SHOW_XR_GUIDES && phase.current === 'resizing' && !!center;
      if (t && center) {
        r.position.copy(center);
        r.scale.setScalar(viewRadius(shown, t.kind, t.isDraft) * 1.25);
        r.quaternion.copy(camera.quaternion);
      }
    }

    labelTimer.current += delta;
    if (labelTimer.current >= LABEL_INTERVAL) {
      labelTimer.current = 0;
      label.mesh.visible = SHOW_XR_GUIDES && phase.current === 'resizing' && !!center;
      // 案内を出さない設定なら、文字も描かない（出さないときは描かない。見えない板の描き直しで、Quest の処理を重くしないように）
      if (SHOW_XR_GUIDES && t && center) {
        const view = viewRadius(shown, t.kind, t.isDraft);
        label.mesh.position.set(center.x, center.y + view + 0.06, center.z);
        label.mesh.quaternion.copy(camera.quaternion);
        label.draw([`大きさ ${shown.toFixed(2)}（直径 ${Math.round(view * 200)}cm）`, 'もう片方の手でつまむと決まる・手を開くと戻る']);
      }
    }
  });

  /** パネルで選んでいる天体（見えているものだけ） */
  const selectedBody = (): CelestialBody | null => {
    if (!selectedId) return null;
    const body = universe.bodies.find((b) => b.id === selectedId);
    return body && bodyCenter(body.id) ? body : null;
  };

  /** 天体の見えている真ん中（宇宙の置き場所の中の m）。下書きは浮かべている場所、ほかは一列の場所 */
  const bodyCenter = (id: string): THREE.Vector3 | null => bodyCenterInRoom(id, draft, simRef);

  return (
    <group ref={anchor}>
      <mesh ref={ring} visible={false}>
        <torusGeometry args={[1, 0.03, 8, 48]} />
        <meshBasicMaterial color="#7fdcff" transparent opacity={0.8} />
      </mesh>
      <primitive object={label.mesh} />
    </group>
  );
}

/** 親指と人差し指の開き（m）を、天体の大きさ（距離の単位）に直す。間は大きさの比でならす */
function gapToRadius(gap: number, kind: BodyKind): number {
  const range = RADIUS_RANGE[kind];
  const { min, max } = L_RESIZE_GAP_METERS;
  const t = Math.min(1, Math.max(0, (gap - min) / (max - min)));
  return range.min * (range.max / range.min) ** t;
}

function otherSide(side: Side): Side {
  return side === 'left' ? 'right' : 'left';
}

/** 本当の大きさ（距離の単位）を、見えている半径（m）に直す。下書きは見せる範囲に収めている（DraftBody） */
function viewRadius(radius: number, kind: BodyKind, isDraft: boolean): number {
  return isDraft ? draftViewRadius(radius, kind) : toMeters(bodySize(radius));
}
