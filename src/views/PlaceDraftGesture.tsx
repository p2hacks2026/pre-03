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
import { minDistanceFrom } from '../core/bodyEdits';
import type { CelestialBody, Vec3 } from '../types';
import { DRAFT_SPIN_SPEED, DraftLook, draftViewRadius } from './DraftBody';
import { MAX_ORBIT_DISTANCE } from './placeOnOrbit';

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
  /** 下書きの天体と浮かべている場所（宇宙の置き場所の中の位置、m）。ないときは null */
  draft: { body: CelestialBody; position: Vec3 } | null;
  /** 天体が手に移ったとき true、戻ったとき false（手にある間は、浮かべている天体を隠す） */
  onHoldChange: (holding: boolean) => void;
  /** 左手でつまんで置いたときに呼ぶ。主星からの距離（距離の単位） */
  onPlace: (distance: number) => void;
  /** 浮かべている下書きを見せる大きさの倍率。握るとき、手の幅に合わせてここを書き換える（DraftBody が読む） */
  draftScale: RefObject<number>;
  onModelError: (model: BodyModelId) => void;
};

/**
 * clasping：握っている途中。holding：手の中にある（指先が光る）。pointing：人差し指の先に出ている。
 * releasing：置いたあと、左手のつまんだ指を離すのを待っている（離すまでに近くの惑星をつかんでしまわないように）
 */
type Phase = 'idle' | 'clasping' | 'holding' | 'pointing' | 'releasing';

/** 両手とも見えない時間がこれより長くなったら、取り消して元の場所に戻す */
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
  /** 左手が前のフレームでつまんでいたか（つまみ始めた瞬間だけ「置く」にする） */
  const leftWasPinching = useRef(false);
  const tip = useRef(new THREE.Vector3());
  /** 指先の天体の真ん中（指先から、指の向きに「浮かせる距離 + 天体の半径」だけ先） */
  const carriedCenter = useRef(new THREE.Vector3());

  /** 部屋の中の位置を、宇宙の置き場所の中の位置（m）に直す */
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
    // 左手でつまみ始めた瞬間（指先に出す前からつまんでいたら、一度離すまで置かない）
    const leftPinchStarted = left.pinching && !leftWasPinching.current;
    leftWasPinching.current = left.pinching;

    // 下書きがなくなった・変わった（パネルの「宇宙に入れる」など）ら、はじめから
    const id = draft?.body.id ?? null;
    if (id !== draftId.current) {
      draftId.current = id;
      if (phase.current !== 'idle' && phase.current !== 'releasing') reset();
    }

    if (phase.current === 'releasing') {
      // 置いたあと：左手の指を離すまで待つ（置くと下書きはなくなるので、下書きより先に見る）
      if (!left.pinching) reset();
    } else if (!draft) {
      // 何もしない
    } else if (phase.current === 'idle' || phase.current === 'clasping') {
      // 両手の指を組んで、天体の近くで握っている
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
      // 手の中にある：右手の人差し指を立てると出てきて、左手でつまむと置く。
      // 天体を載せている右手を見失ったまま続いたら取り消す（左手が見えていても。待っている間に左手は外れやすいので、右手で決める）
      lostSeconds.current = right.visible ? 0 : lostSeconds.current + delta;
      if (lostSeconds.current > CANCEL_LOST_SECONDS) {
        reset(); // 手を下ろした：取り消して元の場所に戻す
      } else if (right.visible && right.indexTip) {
        toLocal(right.indexTip, tip.current);
        const pointing = indexPointing(right);
        // 指を立てている間だけ、天体の場所を動かす（指が少しくずれても、置く場所がずれないように）
        if (pointing || phase.current === 'holding') {
          // 指先から、指の向きに「浮かせる距離 + 天体の半径」だけ先（向きが取れなければ上向き）
          const dir = right.indexDirection ?? { x: 0, y: 1, z: 0 };
          const ahead = CARRY_FLOAT_METERS + draftViewRadius(draft.body.radius, draft.body.kind);
          toLocal({ x: right.indexTip.x + dir.x * ahead, y: right.indexTip.y + dir.y * ahead, z: right.indexTip.z + dir.z * ahead }, carriedCenter.current);
        }
        if (phase.current === 'holding' && pointing) setPhase('pointing');
        else if (phase.current === 'pointing' && leftPinchStarted) {
          const distance = landingDistance(carriedCenter.current);
          reset();
          if (distance !== null) {
            setPhase('releasing');
            onPlace(distance);
          }
        }
      }
    }

    // 手の操作を持つのは、手の中にある間と、置いたあと指を離すまで（握っている途中は、ほかの操作を止めない）
    const holding = phase.current === 'holding' || phase.current === 'pointing';
    if (holding || phase.current === 'releasing') handLock.current = 'place';
    else if (handLock.current === 'place') handLock.current = null;

    // 見た目：光る指先（手の中にある間）、指先の天体と、一列のどこに入るかの網（人差し指を立てている間）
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

    // 握るとき：浮かべている天体を、両手の間の幅に合わせて小さくする（なめらかに追いかける）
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

  /** 両手を組んで握っていて（両手のひらが近い）、その真ん中が下書きの天体の近くにある */
  const isClasped = (): boolean => {
    const { left, right } = hands;
    if (!draft || !left.visible || !right.visible || !left.palmCenter || !right.palmCenter) return false;
    // 指を組むと指の関節がうまく取れない（伸びていると読まれることもある）ので、指の形は見ない。
    // 両手のひらが近くにあること（編集中は両手で作る操作が動かないので、ぶつからない）で判断する
    const a = left.palmCenter;
    const b = right.palmCenter;
    if (Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) > CLASP_MAX_PALM_GAP_METERS) return false;
    const center = toLocal({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 }, new THREE.Vector3());
    return center.distanceTo(new THREE.Vector3(...draft.position)) < CLASP_NEAR_DRAFT_METERS;
  };

  /**
   * 浮かべている天体を見せる大きさの倍率。両手のひらが天体の近くにあって、手の間の幅が天体より狭いときは、
   * 幅に、手と少し空けて収まる大きさまで小さくする（握り込むように）。それ以外は 1
   */
  const squeezeScale = (): number => {
    const { left, right } = hands;
    if (!draft || (phase.current !== 'idle' && phase.current !== 'clasping')) return 1;
    if (!left.visible || !right.visible || !left.palmCenter || !right.palmCenter) return 1;
    const a = left.palmCenter;
    const b = right.palmCenter;
    const center = toLocal({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 }, new THREE.Vector3());
    if (center.distanceTo(new THREE.Vector3(...draft.position)) > CLASP_NEAR_DRAFT_METERS) return 1;
    // 両手の間（手の厚みを除く）から、両側の手との隙間も引いた幅に収める
    const room = Math.max(0, Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) - CLASP_HAND_THICKNESS_METERS - 2 * HAND_BODY_GAP_METERS);
    const radius = draftViewRadius(draft.body.radius, draft.body.kind);
    return Math.min(1, Math.max(0.1, room / 2 / radius));
  };

  /** 天体をその場所に置いたときの、主星からの距離（距離の単位）。一列には、主星から水平方向の距離で入る */
  const landingDistance = (p: THREE.Vector3): number | null => {
    const primary = simRef.current.bodies[0];
    if (!primary) return null;
    const r = Math.hypot(fromMeters(p.x) - primary.position[0], fromMeters(p.z) - primary.position[2]);
    return Math.min(MAX_ORBIT_DISTANCE, Math.max(minDistanceFrom(primary.radius, draft?.body.radius ?? 0), r));
  };

  return (
    <group ref={anchor}>
      {/* 光る指先 */}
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
      {/* 指先の天体 */}
      <group ref={carried} visible={false}>
        <group ref={carriedSpin}>{draft && <DraftLook body={draft.body} onModelError={onModelError} />}</group>
      </group>
      {/* 一列のどこに入るか */}
      <mesh ref={landing} visible={false}>
        <sphereGeometry args={[1, 16, 12]} />
        <meshBasicMaterial color="#ffffff" wireframe transparent opacity={0.5} />
      </mesh>
    </group>
  );
}
