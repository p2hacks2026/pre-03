import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type RefObject } from 'react';
import * as THREE from 'three';
import {
  BODY_SIZE_SCALE,
  CLASP_HAND_THICKNESS_METERS,
  CREATE_HOLD_SECONDS,
  CREATE_LOST_GRACE_SECONDS,
  CREATE_MIN_SPREAD_METERS,
  EARTH_MASS,
  fromMeters,
  HAND_BODY_GAP_METERS,
  HAND_LOST_GRACE_SECONDS,
  MAX_PLANETS,
  MAX_STARS,
  PALMS_PARALLEL,
  PALMS_SIDE_OFFSET_METERS,
  PALMS_TOGETHER_METERS,
} from '../config';
import { RADIUS_RANGE } from '../core/bodyEdits';
import type { HandLockOwner, Hands, RoomPoint } from '../input/hands';
import { createPresetBody, starPresets } from '../presets';
import type { SimulationState } from '../physics/simulation';
import type { CelestialBody, Universe, Vec3 } from '../types';
import { bodyEditPosition } from './DraftBody';
import { createLabel } from './HandControls';
import { placeOnOrbit } from './placeOnOrbit';

// No.52（#67）両手を合わせて開くと、新しい天体が出てくる。Quest のモード（xr）のときだけ置く。
// 1. 両手のひらを向かい合わせて近づける → 手の間の輪が CREATE_HOLD_SECONDS かけて満ちる
// 2. 手を開くと、両手の真ん中に白い天体がふくらむ（手の間が広いほど大きい）
// 3. 片手でつまむと、その大きさの天体ができる。編集の間はその場（目の前）に浮かび、3Dパネルで編集できる（#56）。
//    距離は、できた場所の主星からの水平な距離にする。宇宙に入るのは、パネルで「宇宙に入れる」か「▶ 再生」を押したとき
//    まっさらな宇宙（天体がひとつもない）で最初に作ったときだけは、主星（恒星）ができる。種類は3Dパネルで選ぶ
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
        if (atBodyLimit()) {
          // 上限に達していたら、輪を出さずに知らせるだけ
          if (!message.current) message.current = { text: '追加できる天体が上限に達しています', seconds: MESSAGE_SECONDS };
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
        // 一瞬見失ったり、少し離れたりしただけでは数え直さない（数えたところで止めて待つ）。
        // 手を合わせると片手が隠れやすいので、見失ったときは長めに待つ
        lostSeconds.current += delta;
        if (lostSeconds.current > (a && b ? HAND_LOST_GRACE_SECONDS : CREATE_LOST_GRACE_SECONDS)) reset();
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
      // 手を合わせている間・開いている間は文字を出さない（没入感のため。輪と白い天体だけで伝える）
      label.mesh.visible = (phase.current === 'idle' || phase.current === 'releasing') && message.current !== null;
      if (message.current) {
        label.draw([message.current.text, '']);
      }
    }
  });

  const planetCount = () => universe.bodies.filter((b) => b.kind === 'planet').length;
  const atBodyLimit = () => planetCount() >= MAX_PLANETS &&
    universe.bodies.filter((body) => body.kind === 'star').length >= MAX_STARS;

  /** 今の場所・大きさで天体を置く。表示する文を返す */
  const place = (): string => {
    const p = center.current;
    const from: Vec3 = [p.x, p.y, p.z];
    const view = anchor.current ? bodyEditPosition(anchor.current, camera) : from;
    if (universe.bodies.length === 0) {
      // 最初の天体は主星。宇宙の中心（距離 0）に入る
      const star: CelestialBody = { ...createPresetBody(starPresets[0]), distance: 0 };
      onCreate(star, from, view);
      return '主星ができました';
    }
    const primary = simRef.current.bodies[0];
    const primaryBody = universe.bodies[0];
    if (!primary || !primaryBody) return '主星がないので置けません';
    if (atBodyLimit()) return '追加できる天体が上限に達しています';

    const dx = fromMeters(p.x) - primary.position[0];
    const dz = fromMeters(p.z) - primary.position[2];
    // 手の間の白い天体と同じ大きさに見えるように、倍率（BODY_SIZE_SCALE）で割って半径にする
    const radius = Math.max(RADIUS_RANGE.planet.min, fromMeters(radiusMeters.current) / BODY_SIZE_SCALE);
    const placed = placeOnOrbit(primary, primaryBody.mass, dx, dz, 1, radius);
    const count = planetCount() + 1;
    const body: CelestialBody = {
      id: `body-${Date.now()}`,
      kind: 'planet',
      name: `新しい惑星${count}`,
      color: '#ffffff',
      radius,
      mass: EARTH_MASS,
      pattern: 'none',
      distance: placed.distance,
      speedRatio: 1,
    };
    onCreate(body, from, view);
    return '恒星か惑星を選びます';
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

/**
 * 両手のひらを合わせているか（表か裏かは問わない）。
 * 両手のひらの面がそろっていて、手のひらの真ん中どうしが、面に垂直な向きに近く、面に沿った向きにも大きくずれていない。
 * 手の大きさや合わせ方（上下・前後のずれ）で外れにくいように、両手を結ぶ向きではなく、手のひらの向きどうしで比べる
 */
function palmsTogether(a: RoomPoint, b: RoomPoint, na: RoomPoint | null, nb: RoomPoint | null): boolean {
  if (!na || !nb) return false;
  const align = na.x * nb.x + na.y * nb.y + na.z * nb.z;
  if (Math.abs(align) < PALMS_PARALLEL) return false;
  // 両手のひらの向きの平均（向きをそろえてから足す）
  const sign = align < 0 ? -1 : 1;
  const nx = na.x + sign * nb.x;
  const ny = na.y + sign * nb.y;
  const nz = na.z + sign * nb.z;
  const length = Math.hypot(nx, ny, nz);
  if (length === 0) return false;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;
  const along = Math.abs((dx * nx + dy * ny + dz * nz) / length);
  const side = Math.sqrt(Math.max(0, dx * dx + dy * dy + dz * dz - along * along));
  return along < PALMS_TOGETHER_METERS && side < PALMS_SIDE_OFFSET_METERS;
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
