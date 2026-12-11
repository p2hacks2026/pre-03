import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type RefObject } from 'react';
import * as THREE from 'three';
import {
  CLASP_HAND_THICKNESS_METERS,
  CREATE_HOLD_SECONDS,
  CREATE_MIN_SPREAD_METERS,
  EARTH_MASS,
  fromMeters,
  HAND_BODY_GAP_METERS,
  HAND_LOST_GRACE_SECONDS,
  MAX_PLANETS,
  PALMS_FACING,
  PALMS_TOGETHER_METERS,
} from '../config';
import type { HandLockOwner, Hands, RoomPoint } from '../input/hands';
import type { SimulationState } from '../physics/simulation';
import type { CelestialBody, Universe, Vec3 } from '../types';
import { createLabel } from './HandControls';
import { placeOnOrbit } from './placeOnOrbit';

// No.52（#67）両手を合わせて開くと、新しい天体が出てくる。Quest のモード（xr）のときだけ置く。
// 1. 両手のひらを向かい合わせて近づける → 手の間の輪が CREATE_HOLD_SECONDS かけて満ちる
// 2. 手を開くと、両手の真ん中に白い天体がふくらむ（手の間が広いほど大きい）
// 3. 片手でつまむと、その大きさの天体ができる。編集の間はその場（目の前）に浮かび、3Dパネルで編集できる（#56）。
//    距離は、できた場所の主星からの水平な距離にする。宇宙に入るのは、パネルで「宇宙に入れる」か「▶ 再生」を押したとき
// 手を下ろす（見えなくなる）と取り消し。
// 作っている間と、置いたあとつまんだ指を離すまでは、手の操作を 'create' で持ち、ほかの操作（つまんで動かす・パー・グー）を止める。
// ほかの操作（惑星をつかんでいる間など）が手を使っているときは、作り始めない。

type Props = {
  universe: Universe;
  /** false の間は作り始めない（作りかけの天体があるとき・ダイアログを出している間など。両手で握って置く操作 PlaceDraftGesture とぶつからないように） */
  enabled?: boolean;
  hands: Hands;
  simRef: RefObject<SimulationState>;
  /** 手の操作の持ち主。作っている間は 'create' にして、ほかの手の操作（パー・グー、つまんで動かす、枠）を止める */
  handLock: RefObject<HandLockOwner | null>;
  /**
   * 天体ができたときに呼ぶ（位置はどれも宇宙の置き場所の中の位置、m）。
   * from：できた場所（両手の間）。view：編集しやすい場所（目の前の少し先）
   */
  onCreate: (body: CelestialBody, from: Vec3, view: Vec3) => void;
};

/** releasing：置いたあと、つまんだ指を離すのを待っている（離すまでに新しくつかんでしまわないように） */
type Phase = 'idle' | 'charging' | 'growing' | 'releasing';

const MIN_RADIUS_METERS = 0.015;
const MAX_RADIUS_METERS = 0.1;

/** 置いたあとの「置きました」などを出しておく秒数 */
const MESSAGE_SECONDS = 2;

const LABEL_INTERVAL = 0.1;

/** できた天体を浮かべる場所：目から前へ、下へ、右へ（m） */
const VIEW_AHEAD = 0.55;
const VIEW_BELOW = 0.12;
const VIEW_RIGHT = 0.15;

export function CreateBodyGesture({ universe, hands, simRef, handLock, enabled = true, onCreate }: Props) {
  const anchor = useRef<THREE.Group>(null);
  const camera = useThree((s) => s.camera);
  const ring = useMemo(() => createProgressRing(), []);
  const sphere = useRef<THREE.Mesh>(null);
  const label = useMemo(() => createLabel(), []);

  const phase = useRef<Phase>('idle');
  const progress = useRef(0);
  const lostSeconds = useRef(0);
  const radiusMeters = useRef(MIN_RADIUS_METERS);
  const wasPinching = useRef(false);
  const message = useRef<{ text: string; seconds: number } | null>(null);
  const labelTimer = useRef(0);
  const center = useRef(new THREE.Vector3());

  useEffect(
    () => () => {
      ring.dispose();
      label.dispose();
    },
    [ring, label],
  );

  const reset = () => {
    phase.current = 'idle';
    progress.current = 0;
    lostSeconds.current = 0;
  };

  useFrame((_, delta) => {
    const left = hands.left;
    const right = hands.right;
    const a = left.visible ? left.palmCenter : null;
    const b = right.visible ? right.palmCenter : null;
    const spread = a && b ? distance(a, b) : null;
    const pinching = left.pinching || right.pinching;
    const pinchStarted = pinching && !wasPinching.current;
    wasPinching.current = pinching;

    // 止めている間は何もしない（置いたあと指を離すのを待っている releasing は、下で続ける）
    if (!enabled && phase.current !== 'releasing') {
      reset();
      if (handLock.current === 'create') handLock.current = null;
      message.current = null;
      ring.mesh.visible = false;
      if (sphere.current) sphere.current.visible = false;
      label.mesh.visible = false;
      return;
    }

    // 両手の真ん中（宇宙の置き場所の中の位置、m）
    if (a && b && anchor.current) {
      anchor.current.updateWorldMatrix(true, false);
      anchor.current.worldToLocal(center.current.set((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2));
    }

    if (!enabled && (phase.current === 'charging' || phase.current === 'growing')) {
      // 作っている途中で編集が始まった：取り消す（置いたあと指を離すのを待つ releasing はそのまま続ける）
      reset();
    } else if (phase.current === 'idle') {
      // 編集中と、ほかの操作が手を使っている間は始めない
      if (enabled && !handLock.current && a && b && palmsTogether(a, b, left.palmNormal, right.palmNormal)) {
        if (planetCount() >= MAX_PLANETS) {
          // 上限に達していたら、輪を出さずに知らせるだけ
          if (!message.current) message.current = { text: `惑星は${MAX_PLANETS}個までです`, seconds: MESSAGE_SECONDS };
        } else {
          phase.current = 'charging';
          progress.current = 0;
          lostSeconds.current = 0;
        }
      }
    } else if (phase.current === 'charging') {
      if (a && b && palmsTogether(a, b, left.palmNormal, right.palmNormal)) {
        progress.current += delta;
        lostSeconds.current = 0;
        if (progress.current >= CREATE_HOLD_SECONDS) phase.current = 'growing';
      } else {
        // 一瞬見失ったり、少し離れたりしただけでは数え直さない
        lostSeconds.current += delta;
        if (lostSeconds.current > HAND_LOST_GRACE_SECONDS) reset();
      }
    } else if (phase.current === 'growing') {
      if (spread === null) {
        lostSeconds.current += delta;
        if (lostSeconds.current > HAND_LOST_GRACE_SECONDS) {
          reset();
          message.current = { text: '取り消しました', seconds: MESSAGE_SECONDS };
        }
      } else {
        lostSeconds.current = 0;
        // 両手の間（手の厚みを除く）に収まり、両側の手とは HAND_BODY_GAP_METERS ずつ空く大きさ
        const room = (spread - CLASP_HAND_THICKNESS_METERS) / 2 - HAND_BODY_GAP_METERS;
        radiusMeters.current = clamp(room, MIN_RADIUS_METERS, MAX_RADIUS_METERS);
        if (pinchStarted && spread > CREATE_MIN_SPREAD_METERS) {
          message.current = { text: place(), seconds: MESSAGE_SECONDS };
          reset();
          phase.current = 'releasing';
        }
      }
    } else if (phase.current === 'releasing') {
      // 置くときにつまんだ指を離すまで待つ（そのまま近くの惑星をつかまないように）
      if (!pinching) phase.current = 'idle';
    }
    // 自分の値だけを書き換える（ほかの操作が持っているときは触らない）
    if (phase.current !== 'idle') handLock.current = 'create';
    else if (handLock.current === 'create') handLock.current = null;

    // 輪（手を合わせている間）と、白い天体（開いている間）
    ring.mesh.visible = phase.current === 'charging';
    if (ring.mesh.visible && a && b) {
      ring.mesh.position.copy(center.current);
      ring.mesh.quaternion.setFromUnitVectors(Z_AXIS, new THREE.Vector3(b.x - a.x, b.y - a.y, b.z - a.z).normalize());
      ring.setProgress(progress.current / CREATE_HOLD_SECONDS);
    }
    if (sphere.current) {
      sphere.current.visible = phase.current === 'growing';
      sphere.current.position.copy(center.current);
      sphere.current.scale.setScalar(radiusMeters.current);
    }

    // 表示
    if (message.current) {
      message.current.seconds -= delta;
      if (message.current.seconds <= 0) message.current = null;
    }
    labelTimer.current += delta;
    if (labelTimer.current >= LABEL_INTERVAL) {
      labelTimer.current = 0;
      label.mesh.visible = phase.current !== 'idle' || message.current !== null;
      if (phase.current === 'charging') {
        label.draw([`手を合わせたまま…あと${Math.max(0, CREATE_HOLD_SECONDS - progress.current).toFixed(1)}秒`, '離すと取り消し']);
      } else if (phase.current === 'growing') {
        label.draw(['手を開いて大きさを決める', spread !== null && spread > CREATE_MIN_SPREAD_METERS ? 'つまむと置く' : 'もう少し開く']);
      } else if (message.current) {
        label.draw([message.current.text, '']);
      }
    }
  });

  /** 編集しやすい場所：目の前 VIEW_AHEAD 先の、少し下・少し右（左にパネルが出るため） */
  const viewPosition = (): Vec3 => {
    const a = anchor.current;
    if (!a) return [center.current.x, center.current.y, center.current.z];
    a.updateWorldMatrix(true, false);
    const eye = a.worldToLocal(camera.getWorldPosition(new THREE.Vector3()));
    const look = camera.getWorldDirection(new THREE.Vector3());
    const forward = new THREE.Vector2(look.x, look.z);
    if (forward.lengthSq() < 1e-6) forward.set(0, -1);
    forward.normalize();
    // 自分から見て右向き = (-forward.z, forward.x)
    return [
      eye.x + forward.x * VIEW_AHEAD - forward.y * VIEW_RIGHT,
      eye.y - VIEW_BELOW,
      eye.z + forward.y * VIEW_AHEAD + forward.x * VIEW_RIGHT,
    ];
  };
  /** 作れるのは惑星だけなので、惑星の数で上限を判定する（恒星は MAX_STARS で別に数える） */
  const planetCount = () => universe.bodies.filter((b) => b.kind === 'planet').length;

  /** 今の場所・大きさで天体を置く。表示する文を返す */
  const place = (): string => {
    const primary = simRef.current.bodies[0];
    const primaryBody = universe.bodies[0];
    if (!primary || !primaryBody) return '主星がないので置けません';
    if (planetCount() >= MAX_PLANETS) return `惑星は${MAX_PLANETS}個までです`;

    const p = center.current;
    const dx = fromMeters(p.x) - primary.position[0];
    const dz = fromMeters(p.z) - primary.position[2];
    const placed = placeOnOrbit(primary, primaryBody.mass, dx, dz, 1);
    const count = planetCount() + 1;
    const body: CelestialBody = {
      id: `body-${Date.now()}`,
      kind: 'planet',
      name: `新しい惑星${count}`,
      color: '#ffffff',
      radius: fromMeters(radiusMeters.current),
      mass: EARTH_MASS,
      pattern: 'none',
      distance: placed.distance,
      speedRatio: 1,
    };
    onCreate(body, [p.x, p.y, p.z], viewPosition());
    return `${body.name}ができました`;
  };

  return (
    <group ref={anchor}>
      <primitive object={ring.mesh} />
      <mesh ref={sphere} visible={false}>
        <sphereGeometry args={[1, 32, 32]} />
        <meshStandardMaterial color="#ffffff" emissive="#ffffff" emissiveIntensity={0.4} />
      </mesh>
      <primitive object={label.mesh} position={[0, 0.5, 0]} />
    </group>
  );
}

const Z_AXIS = new THREE.Vector3(0, 0, 1);

/** 両手のひらが近くて、向かい合っているか（表か裏かは問わない） */
function palmsTogether(a: RoomPoint, b: RoomPoint, na: RoomPoint | null, nb: RoomPoint | null): boolean {
  const gap = distance(a, b);
  if (gap > PALMS_TOGETHER_METERS || !na || !nb) return false;
  if (gap === 0) return true;
  // 両手を結ぶ向きと、それぞれの手のひらの向きがそろっていれば、向かい合っている
  const dir = { x: (b.x - a.x) / gap, y: (b.y - a.y) / gap, z: (b.z - a.z) / gap };
  const facingA = Math.abs(dir.x * na.x + dir.y * na.y + dir.z * na.z);
  const facingB = Math.abs(dir.x * nb.x + dir.y * nb.y + dir.z * nb.z);
  return facingA > PALMS_FACING && facingB > PALMS_FACING;
}

function distance(a: RoomPoint, b: RoomPoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** 満ちていく輪。進み具合（0〜1）が変わったときだけ形を作り直す */
function createProgressRing() {
  const material = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85, side: THREE.DoubleSide });
  const background = new THREE.Mesh(
    new THREE.RingGeometry(0.06, 0.07, 48),
    new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.2, side: THREE.DoubleSide }),
  );
  const mesh = new THREE.Mesh(new THREE.RingGeometry(0.06, 0.07, 48, 1, Math.PI / 2, 0), material);
  mesh.add(background);
  mesh.visible = false;
  let lastStep = -1;
  return {
    mesh,
    setProgress(value: number) {
      const step = Math.round(clamp(value, 0, 1) * 48);
      if (step === lastStep) return;
      lastStep = step;
      mesh.geometry.dispose();
      // 上から時計回りに満ちる
      mesh.geometry = new THREE.RingGeometry(0.06, 0.07, 48, 1, Math.PI / 2, (-step / 48) * Math.PI * 2);
    },
    dispose() {
      mesh.geometry.dispose();
      material.dispose();
      background.geometry.dispose();
      (background.material as THREE.Material).dispose();
    },
  };
}
