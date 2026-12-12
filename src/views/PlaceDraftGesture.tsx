import { useFrame } from '@react-three/fiber';
import { useRef, type RefObject } from 'react';
import type { BodyModelId } from '../bodyModels';
import * as THREE from 'three';
import {
  bodySize,
  CARRY_FLOAT_METERS,
  CLASP_HAND_THICKNESS_METERS,
  CLASP_HOLD_SECONDS,
  CLASP_MAX_PALM_GAP_METERS,
  CLASP_NEAR_DRAFT_METERS,
  FRAME_FLICKER_SECONDS,
  fromMeters,
  HAND_BODY_GAP_METERS,
  toMeters,
} from '../config';
import { indexPointing, type HandLockOwner, type Hands, type RoomPoint } from '../input/hands';
import type { SimulationState } from '../physics/simulation';
import type { CelestialBody, Vec3 } from '../types';
import { DRAFT_SPIN_SPEED, DraftLook, draftViewRadius } from './DraftBody';
import { placeOnOrbit, type OrbitObstacle } from './placeOnOrbit';

// #56 編集が終わった天体（下書き）を、手で宇宙に置く。Quest のモード（xr）で、下書きがあるときだけ動く。
// 1. 下書きの天体を両手で握るように、両手の指を組んで握る（CLASP_HOLD_SECONDS 続ける）
//    両手を近づけていく間は、天体が両手の間の幅に合わせて小さくなる
//    → 天体が手の中に移り、右手の人差し指の先が光る
// 2. 右手の人差し指だけを立てると、指先から少し浮いた所に天体が出てくる（編集中と同じように自転する）。一列のどこに入るかを、線の上の網で示す
// 3. 置きたい場所まで動かして、左手で親指と人差し指をつまむと、その距離で一列に入る
// 手を下ろして（両手とも見えなくなって）しばらくたつと取り消し。天体は元の場所に戻る。

type Props = {
  hands: Hands;
  simRef: RefObject<SimulationState>;
  handLock: RefObject<HandLockOwner | null>;
  /** 浮かべている天体と、その見えている位置（毎フレーム DraftBody が書き換える ref。体についてくるため） */
  draft: { body: CelestialBody; position: Vec3 | RefObject<Vec3> } | null;
  onHoldChange: (holding: boolean) => void;
  onPlace: (distance: number) => void;
  draftScale: RefObject<number>;
  onModelError: (model: BodyModelId) => void;
};

type Phase = 'idle' | 'clasping' | 'holding' | 'pointing' | 'releasing';

const CANCEL_LOST_SECONDS = 2;

export function PlaceDraftGesture({ hands, simRef, handLock, draft, onHoldChange, onPlace, draftScale, onModelError }: Props) {
  const anchor = useRef<THREE.Group>(null);
  const glow = useRef<THREE.Group>(null);
  const carried = useRef<THREE.Group>(null);
  const carriedSpin = useRef<THREE.Group>(null);
  const landing = useRef<THREE.Mesh>(null);

  const phase = useRef<Phase>('idle');
  const progress = useRef(0);
  const flickerSeconds = useRef(0);
  const lostSeconds = useRef(0);
  const draftId = useRef<string | null>(null);
  const leftWasPinching = useRef(false);
  const tip = useRef(new THREE.Vector3());
  const carriedCenter = useRef(new THREE.Vector3());

  const toLocal = (p: RoomPoint, out: THREE.Vector3) => {
    const a = anchor.current;
    out.set(p.x, p.y, p.z);
    if (!a) return out;
    a.updateWorldMatrix(true, false);
    return a.worldToLocal(out);
  };

  const setPhase = (next: Phase) => {
    const wasHolding = phase.current === 'holding' || phase.current === 'pointing';
    const holding = next === 'holding' || next === 'pointing';
    phase.current = next;
    if (holding !== wasHolding) onHoldChange(holding);
  };

  const reset = () => {
    setPhase('idle');
    progress.current = 0;
    flickerSeconds.current = 0;
    lostSeconds.current = 0;
  };

  useFrame((_, delta) => {
    const { left, right } = hands;
    const leftPinchStarted = left.pinching && !leftWasPinching.current;
    leftWasPinching.current = left.pinching;

    const id = draft?.body.id ?? null;
    if (id !== draftId.current) {
      draftId.current = id;
      if (phase.current !== 'idle' && phase.current !== 'releasing') reset();
    }

    if (phase.current === 'releasing') {
      if (!left.pinching) reset();
    } else if (!draft) {
      // 何もしない
    } else if (phase.current === 'idle' || phase.current === 'clasping') {
      const clasped = !handLock.current && isClasped();
      if (clasped) {
        flickerSeconds.current = 0;
        phase.current = 'clasping';
        progress.current += delta;
        if (progress.current >= CLASP_HOLD_SECONDS) setPhase('holding');
      } else if (phase.current === 'clasping' && (flickerSeconds.current += delta) < FRAME_FLICKER_SECONDS) {
        // 一瞬途切れただけなら待つ
      } else {
        reset();
      }
    } else {
      lostSeconds.current = right.visible ? 0 : lostSeconds.current + delta;
      if (lostSeconds.current > CANCEL_LOST_SECONDS) {
        reset();
      } else if (right.visible && right.indexTip) {
        toLocal(right.indexTip, tip.current);
        const pointing = indexPointing(right);
        if (pointing || phase.current === 'holding') {
          const dir = right.indexDirection ?? { x: 0, y: 1, z: 0 };
          const ahead = CARRY_FLOAT_METERS + draftViewRadius(draft.body.radius, draft.body.kind);
          toLocal({ x: right.indexTip.x + dir.x * ahead, y: right.indexTip.y + dir.y * ahead, z: right.indexTip.z + dir.z * ahead }, carriedCenter.current);
        }
        if (phase.current === 'holding' && pointing) setPhase('pointing');
        else if (phase.current === 'pointing' && leftPinchStarted) {
          const distance = landingDistance(carriedCenter.current);
          if (distance !== null) {
            reset();
            setPhase('releasing');
            onPlace(distance);
          }
        }
      }
    }

    const holding = phase.current === 'holding' || phase.current === 'pointing';
    if (holding || phase.current === 'releasing') handLock.current = 'place';
    else if (handLock.current === 'place') handLock.current = null;

    const tipVisible = holding && right.visible && !!right.indexTip;
    if (glow.current) {
      glow.current.visible = tipVisible && phase.current === 'holding';
      glow.current.position.copy(tip.current);
    }
    if (carried.current) {
      carried.current.visible = tipVisible && phase.current === 'pointing';
      carried.current.position.copy(carriedCenter.current);
    }
    if (carriedSpin.current) carriedSpin.current.rotation.y += delta * DRAFT_SPIN_SPEED;

    const target = squeezeScale();
    draftScale.current += (target - draftScale.current) * Math.min(1, delta * 15);
    if (landing.current) {
      const distance = phase.current === 'pointing' && tipVisible ? landingDistance(carriedCenter.current) : null;
      const primary = simRef.current.bodies[0];
      landing.current.visible = distance !== null && !!primary && !!draft;
      if (distance !== null && primary && draft) {
        landing.current.position.set(toMeters(primary.position[0] + distance), toMeters(primary.position[1]), toMeters(primary.position[2]));
        landing.current.scale.setScalar(Math.max(toMeters(bodySize(draft.body.radius)), 0.02) * 1.5);
      }
    }
  });

  const isClasped = (): boolean => {
    const { left, right } = hands;
    if (!draft || !left.visible || !right.visible || !left.palmCenter || !right.palmCenter) return false;
    const a = left.palmCenter;
    const b = right.palmCenter;
    if (Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) > CLASP_MAX_PALM_GAP_METERS) return false;
    const center = toLocal({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 }, new THREE.Vector3());
    return center.distanceTo(draftAt(draft.position)) < CLASP_NEAR_DRAFT_METERS;
  };

  const squeezeScale = (): number => {
    const { left, right } = hands;
    if (!draft || (phase.current !== 'idle' && phase.current !== 'clasping')) return 1;
    if (!left.visible || !right.visible || !left.palmCenter || !right.palmCenter) return 1;
    const a = left.palmCenter;
    const b = right.palmCenter;
    const center = toLocal({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 }, new THREE.Vector3());
    if (center.distanceTo(draftAt(draft.position)) > CLASP_NEAR_DRAFT_METERS) return 1;
    const room = Math.max(0, Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) - CLASP_HAND_THICKNESS_METERS - 2 * HAND_BODY_GAP_METERS);
    const radius = draftViewRadius(draft.body.radius, draft.body.kind);
    return Math.min(1, Math.max(0.1, room / 2 / radius));
  };

  /** 既存天体との衝突・重なりをすべて回避した確定距離を返す。空きがなければ null */
  const landingDistance = (p: THREE.Vector3): number | null => {
    const bodies = simRef.current.bodies;
    const primary = bodies[0];
    if (!primary || !draft) return null;

    const obstacles: OrbitObstacle[] = [];
    for (let i = 1; i < bodies.length; i++) {
      const b = bodies[i];
      if (!b.alive) continue;
      const dist = Math.hypot(b.position[0] - primary.position[0], b.position[2] - primary.position[2]);
      obstacles.push({ distance: dist, radius: b.radius });
    }

    const dx = fromMeters(p.x) - primary.position[0];
    const dz = fromMeters(p.z) - primary.position[2];
    const placed = placeOnOrbit(primary, primary.mass, dx, dz, draft.body.speedRatio, draft.body.mass, draft.body.radius, obstacles);
    return placed ? placed.distance : null;
  };

  return (
    <group ref={anchor}>
      <group ref={glow} visible={false}>
        <mesh>
          <sphereGeometry args={[0.012, 16, 12]} />
          <meshBasicMaterial color="#fff6c0" />
        </mesh>
        <mesh>
          <sphereGeometry args={[0.03, 16, 12]} />
          <meshBasicMaterial color="#ffe680" transparent opacity={0.35} depthWrite={false} />
        </mesh>
      </group>
      <group ref={carried} visible={false}>
        <group ref={carriedSpin}>{draft && <DraftLook body={draft.body} onModelError={onModelError} />}</group>
      </group>
      <mesh ref={landing} visible={false}>
        <sphereGeometry args={[1, 16, 12]} />
        <meshBasicMaterial color="#ffffff" wireframe transparent opacity={0.5} />
      </mesh>
    </group>
  );
}

/** 浮かべている天体の見えている位置（宇宙の置き場所の中、m） */
function draftAt(position: Vec3 | RefObject<Vec3>): THREE.Vector3 {
  return new THREE.Vector3(...(Array.isArray(position) ? position : position.current));
}
