import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type RefObject } from 'react';
import * as THREE from 'three';
import {
  FRAME_CONFIRM_LOOKBACK_SECONDS,
  FRAME_FLICKER_SECONDS,
  fromMeters,
  GESTURE_CONFIRM_SECONDS,
  HAND_LOST_GRACE_SECONDS,
  toMeters,
} from '../config';
import { RADIUS_RANGE, updateBody } from '../core/bodyEdits';
import type { HandLockOwner, Hands, RoomPoint } from '../input/hands';
import type { SimulationState } from '../physics/simulation';
import type { CelestialBody, Universe, Vec3 } from '../types';
import { DRAFT_VIEW_RADIUS, draftViewRadius } from './DraftBody';
import { createLabel } from './HandControls';

// #56 両手のL字で作った枠で、天体の大きさを変える。Quest のモード（xr）で、編集の間だけ置く。
// 1. 左手のL字と右手の逆L字を組んで枠を作り、枠の真ん中に天体を入れる（GESTURE_CONFIRM_SECONDS 続けると始まる）
//    天体を枠で囲んでも、目と天体の間に枠をかざして「枠の中に見える」ようにしてもよい
// 2. 両手を近づけたり離したりすると、天体が枠にぴったり収まる大きさに変わる
// 3. どちらかの手で親指と人差し指をつまむと、その大きさで決まる。つままずに枠をくずすと、元の大きさに戻る

type Props = {
  /** 編集中の天体の一覧（下書きを含む） */
  universe: Universe;
  hands: Hands;
  simRef: RefObject<SimulationState>;
  handLock: RefObject<HandLockOwner | null>;
  editing: boolean;
  /** 下書きの天体の id と浮かべている場所（宇宙の置き場所の中の位置、m）。ないときは null */
  draft: { id: string; position: Vec3 } | null;
  /** 大きさを変え始めた天体を選ぶ */
  onSelect: (id: string) => void;
  onBodiesChange: (change: (bodies: CelestialBody[]) => CelestialBody[]) => void;
};

type Phase = 'idle' | 'framing' | 'resizing' | 'released';

/** 枠に入っているか：枠の真ん中から天体の真ん中までが、枠の1辺のこの割合より近い */
const INSIDE_RATIO = 0.5;
/** 目から見て枠の中に見えるか：枠の真ん中から天体までの見える角度が、枠の半分の見える角度のこの倍より小さい */
const VIEW_INSIDE_RATIO = 1.2;
/** 枠が小さいときでも、この距離（m）までは枠に入っていることにする */
const INSIDE_MIN_METERS = 0.05;
/** 大きさを宇宙のデータに書き込む間隔（秒）。毎フレーム書くと画面の作り直しが重い */
const APPLY_INTERVAL = 0.1;
const LABEL_INTERVAL = 0.1;

export function FrameToResize({ universe, hands, simRef, handLock, editing, draft, onSelect, onBodiesChange }: Props) {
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
  const framingSeconds = useRef(0);
  const lostSeconds = useRef(0);
  /** 枠を作っている途中で、枠が途切れている秒数 */
  const flickerSeconds = useRef(0);
  const target = useRef<{ id: string; isDraft: boolean; original: number; center: THREE.Vector3 } | null>(null);
  /** 枠がくずれていない間の大きさの記録（つまんだとき、少し前の大きさを使うため） */
  const history = useRef<{ time: number; radius: number }[]>([]);
  const radius = useRef(0);
  const applyTimer = useRef(0);
  const applied = useRef(0);
  const labelTimer = useRef(0);
  const a = useRef(new THREE.Vector3());
  const b = useRef(new THREE.Vector3());

  useEffect(() => () => label.dispose(), [label]);

  const apply = (id: string, value: number) => {
    applied.current = value;
    onBodiesChange((current) => updateBody(current, id, { radius: value }));
  };

  const release = () => {
    phase.current = 'released';
    target.current = null;
    history.current = [];
  };

  useFrame((state, delta) => {
    const now = state.clock.elapsedTime;
    const frame = editing && anchor.current ? readFrame(hands.left.lCorner, hands.right.lCorner) : null;

    if (!editing && phase.current === 'resizing') {
      // 大きさを変えている途中で編集が終わった（再生を始めた）：今の大きさのまま終える。
      // 再生が始まったあとに大きさを書き換えると、動き出した宇宙が並べ直されてしまうので、ここでは何も書き換えない。
      // （枠で変えた大きさは APPLY_INTERVAL ごとにもう反映しているので、見えている大きさがそのまま残る）
      release();
    } else if (phase.current === 'idle' || phase.current === 'framing') {
      // 枠の中にある天体を探す。ほかの操作が手を使っている間は始めない
      const found = frame && !handLock.current ? findInside(frame) : null;
      if (found) {
        framingSeconds.current += delta;
        flickerSeconds.current = 0;
        phase.current = 'framing';
        if (framingSeconds.current >= GESTURE_CONFIRM_SECONDS) {
          phase.current = 'resizing';
          target.current = found;
          radius.current = found.original;
          applied.current = found.original;
          lostSeconds.current = 0;
          history.current = [];
          handLock.current = 'resize';
          onSelect(found.id);
        }
      } else if (phase.current === 'framing' && (flickerSeconds.current += delta) < FRAME_FLICKER_SECONDS) {
        // 一瞬途切れただけなら、数え直さずに待つ
      } else {
        phase.current = 'idle';
        framingSeconds.current = 0;
      }
    } else if (phase.current === 'resizing' && target.current) {
      const t = target.current;
      const pinched = hands.left.pinching || hands.right.pinching;
      if (frame) {
        // 枠の1辺 ＝ 天体の見えている直径。見えている大きさから、本当の大きさに直す
        lostSeconds.current = 0;
        radius.current = toBodyRadius(frame.side / 2, t.isDraft);
        history.current.push({ time: now, radius: radius.current });
        while (history.current.length > 0 && now - history.current[0].time > 1) history.current.shift();
        applyTimer.current += delta;
        if (applyTimer.current >= APPLY_INTERVAL && Math.abs(radius.current - applied.current) > applied.current * 0.02) {
          applyTimer.current = 0;
          apply(t.id, radius.current);
        }
      } else if (pinched) {
        // つまんだら、くずれる少し前の大きさで決める
        apply(t.id, radiusBefore(now - FRAME_CONFIRM_LOOKBACK_SECONDS));
        release();
      } else {
        lostSeconds.current += delta;
        if (lostSeconds.current > HAND_LOST_GRACE_SECONDS) {
          apply(t.id, t.original); // つままずに枠をくずしたら、元に戻す
          release();
        }
      }
    } else if (phase.current === 'released') {
      // 決めたあと、つまんだ指を離すまでは、つかむ操作などに反応させない
      if (!hands.left.pinching && !hands.right.pinching) {
        phase.current = 'idle';
        framingSeconds.current = 0;
        if (handLock.current === 'resize') handLock.current = null;
      }
    }

    // 輪：大きさを変えている天体のまわりに出す（いつも自分の方を向ける）
    const r = ring.current;
    const t = target.current;
    if (r) {
      r.visible = phase.current === 'resizing' && !!t;
      if (t) {
        r.position.copy(t.center);
        r.scale.setScalar(viewRadius(radius.current, t.isDraft) * 1.25);
        r.quaternion.copy(camera.quaternion);
      }
    }

    labelTimer.current += delta;
    if (labelTimer.current >= LABEL_INTERVAL) {
      labelTimer.current = 0;
      label.mesh.visible = phase.current === 'resizing' && !!t;
      if (t) {
        const view = viewRadius(radius.current, t.isDraft);
        label.mesh.position.set(t.center.x, t.center.y + view + 0.06, t.center.z);
        label.mesh.quaternion.copy(camera.quaternion);
        label.draw([`大きさ ${radius.current.toFixed(2)}（直径 ${Math.round(view * 200)}cm）`, 'つまむと決まる・枠をくずすと戻る']);
      }
    }
  });

  /** 両手のL字の角から、枠（真ん中・1辺の長さ、宇宙の置き場所の中の m）を求める。どちらかがL字でなければ null */
  const readFrame = (left: RoomPoint | null, right: RoomPoint | null) => {
    if (!left || !right || !anchor.current) return null;
    anchor.current.updateWorldMatrix(true, false);
    const pa = anchor.current.worldToLocal(a.current.set(left.x, left.y, left.z));
    const pb = anchor.current.worldToLocal(b.current.set(right.x, right.y, right.z));
    // 2つの角は枠の対角。正方形とみなして、1辺 ＝ 対角線 ÷ √2
    return { center: pa.clone().add(pb).multiplyScalar(0.5), side: pa.distanceTo(pb) / Math.SQRT2 };
  };

  /**
   * 枠に入っている天体。次のどちらかなら入っているとみなし、枠の真ん中に一番近く見えるものを選ぶ。
   * - 天体を枠で囲んでいる（枠の真ん中から近い）
   * - 目から見て、枠の中に見えている（枠を天体の手前にかざしている）
   */
  const findInside = (frame: { center: THREE.Vector3; side: number }) => {
    const limit = Math.max(frame.side * INSIDE_RATIO, INSIDE_MIN_METERS);
    const root = anchor.current;
    if (!root) return null;
    root.updateWorldMatrix(true, false);
    const eye = root.worldToLocal(camera.getWorldPosition(new THREE.Vector3()));
    const toFrame = frame.center.clone().sub(eye);
    const frameDistance = toFrame.length();
    // 枠の半分が目から見える角度
    const frameHalfAngle = Math.atan2(Math.max(frame.side / 2, INSIDE_MIN_METERS), frameDistance);
    let best: { id: string; isDraft: boolean; original: number; center: THREE.Vector3 } | null = null;
    let bestScore = Infinity;
    for (const body of universe.bodies) {
      const center = bodyCenter(body);
      if (!center) continue;
      const toBody = center.clone().sub(eye);
      const angle = toFrame.angleTo(toBody); // 目から見た、枠の真ん中と天体のずれ
      const around = center.distanceTo(frame.center) < limit;
      // 枠より奥（または同じくらいの距離）にあって、枠の中に見えている
      const seen = toBody.length() > frameDistance * 0.8 && angle < frameHalfAngle * VIEW_INSIDE_RATIO;
      if ((around || seen) && angle < bestScore) {
        bestScore = angle;
        best = { id: body.id, isDraft: body.id === draft?.id, original: body.radius, center };
      }
    }
    return best;
  };

  /** 天体の見えている真ん中（宇宙の置き場所の中の m）。下書きは浮かべている場所、ほかは一列の場所 */
  const bodyCenter = (body: CelestialBody): THREE.Vector3 | null => {
    if (body.id === draft?.id) return new THREE.Vector3(...draft.position);
    const sim = simRef.current.bodies.find((s) => s.id === body.id);
    if (!sim || !sim.alive) return null;
    return new THREE.Vector3(toMeters(sim.position[0]), toMeters(sim.position[1]), toMeters(sim.position[2]));
  };

  /** 指定した時刻より前で一番新しい大きさ（なければ一番古いもの） */
  const radiusBefore = (time: number) => {
    const list = history.current;
    let value = list[0]?.radius ?? radius.current;
    for (const h of list) if (h.time <= time) value = h.radius;
    return value;
  };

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

/** 本当の大きさ（距離の単位）を、見えている半径（m）に直す。下書きは見せる範囲に収めている（DraftBody） */
function viewRadius(radius: number, isDraft: boolean): number {
  return isDraft ? draftViewRadius(radius) : toMeters(radius);
}

/** 見えている半径（m）を、本当の大きさ（距離の単位）に直す。範囲の外は端に止める */
function toBodyRadius(view: number, isDraft: boolean): number {
  let radius: number;
  if (isDraft) {
    const t = (view - DRAFT_VIEW_RADIUS.min) / (DRAFT_VIEW_RADIUS.max - DRAFT_VIEW_RADIUS.min);
    radius = RADIUS_RANGE.min + t * (RADIUS_RANGE.max - RADIUS_RANGE.min);
  } else {
    radius = fromMeters(view);
  }
  return Math.min(RADIUS_RANGE.max, Math.max(RADIUS_RANGE.min, radius));
}
