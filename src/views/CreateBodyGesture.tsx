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
  SHOW_XR_GUIDES,
} from '../config';
import { RADIUS_RANGE } from '../core/bodyEdits';
import type { HandLockOwner, Hands, RoomPoint } from '../input/hands';
import { createPresetBody, starPresets } from '../presets';
import type { SimulationState } from '../physics/simulation';
import type { CelestialBody, Universe, Vec3 } from '../types';
import { bodyEditPosition } from './DraftBody';
import { createLabel } from './HandControls';
import { placeOnOrbit, type OrbitObstacle } from './placeOnOrbit';

// No.52（#67）両手を合わせて開くと、新しい天体が出てくる。Quest のモード（xr）のときだけ置く。

type Props = {
  universe: Universe;
  enabled?: boolean;
  hands: Hands;
  simRef: RefObject<SimulationState>;
  handLock: RefObject<HandLockOwner | null>;
  onCreate: (body: CelestialBody, from: Vec3, view: Vec3) => void;
};

type Phase = 'idle' | 'charging' | 'growing' | 'releasing';

const MIN_RADIUS_METERS = 0.015;
const MAX_RADIUS_METERS = 0.1;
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

    if (!enabled && phase.current !== 'releasing') {
      reset();
      if (handLock.current === 'create') handLock.current = null;
      message.current = null;
      ring.mesh.visible = false;
      if (sphere.current) sphere.current.visible = false;
      label.mesh.visible = false;
      return;
    }

    if (a && b && anchor.current) {
      anchor.current.updateWorldMatrix(true, false);
      anchor.current.worldToLocal(center.current.set((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2));
    }

    if (!enabled && (phase.current === 'charging' || phase.current === 'growing')) {
      reset();
    } else if (phase.current === 'idle') {
      if (enabled && !handLock.current && a && b && palmsTogether(a, b, left.palmNormal, right.palmNormal)) {
        if (atBodyLimit()) {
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
        const room = (spread - CLASP_HAND_THICKNESS_METERS) / 2 - HAND_BODY_GAP_METERS;
        radiusMeters.current = clamp(room, MIN_RADIUS_METERS, MAX_RADIUS_METERS);
        if (pinchStarted && spread > CREATE_MIN_SPREAD_METERS) {
          message.current = { text: place(), seconds: MESSAGE_SECONDS };
          reset();
          phase.current = 'releasing';
        }
      }
    } else if (phase.current === 'releasing') {
      if (!pinching) phase.current = 'idle';
    }
    if (phase.current !== 'idle') handLock.current = 'create';
    else if (handLock.current === 'create') handLock.current = null;

    ring.mesh.visible = SHOW_XR_GUIDES && phase.current === 'charging';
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

    if (message.current) {
      message.current.seconds -= delta;
      if (message.current.seconds <= 0) message.current = null;
    }
    labelTimer.current += delta;
    if (labelTimer.current >= LABEL_INTERVAL) {
      labelTimer.current = 0;
      label.mesh.visible = SHOW_XR_GUIDES && (phase.current === 'idle' || phase.current === 'releasing') && message.current !== null;
      // 案内を出さない設定なら、文字も描かない（出さないときは描かない。見えない板の描き直しで、Quest の処理を重くしないように）
      if (SHOW_XR_GUIDES && message.current) {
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
      const star: CelestialBody = { ...createPresetBody(starPresets[0]), distance: 0 };
      onCreate(star, from, view);
      return '主星ができました';
    }
    const primary = simRef.current.bodies[0];
    const primaryBody = universe.bodies[0];
    if (!primary || !primaryBody) return '主星がないので置けません';
    if (atBodyLimit()) return '追加できる天体が上限に達しています';

    const obstacles: OrbitObstacle[] = [];
    for (let i = 1; i < simRef.current.bodies.length; i++) {
      const b = simRef.current.bodies[i];
      if (!b.alive) continue;
      const dist = Math.hypot(b.position[0] - primary.position[0], b.position[2] - primary.position[2]);
      obstacles.push({ distance: dist, radius: b.radius });
    }

    // 手の間の白い天体と同じ大きさに見えるように、倍率（BODY_SIZE_SCALE）で割って半径にする
    const radius = Math.max(RADIUS_RANGE.planet.min, fromMeters(radiusMeters.current) / BODY_SIZE_SCALE);
    const dx = fromMeters(p.x) - primary.position[0];
    const dz = fromMeters(p.z) - primary.position[2];
    const placed = placeOnOrbit(primary, primaryBody.mass, dx, dz, 1, EARTH_MASS, radius, obstacles);
    if (!placed) return '空いている場所がないため置けません';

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

function palmsTogether(a: RoomPoint, b: RoomPoint, na: RoomPoint | null, nb: RoomPoint | null): boolean {
  if (!na || !nb) return false;
  const align = na.x * nb.x + na.y * nb.y + na.z * nb.z;
  if (Math.abs(align) < PALMS_PARALLEL) return false;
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
