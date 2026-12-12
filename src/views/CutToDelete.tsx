import { useFrame } from '@react-three/fiber';
import { useEffect, useRef, type RefObject } from 'react';
import * as THREE from 'three';
import { CUT_CHARGE_SECONDS, CUT_LASER_LENGTH_METERS, FRAME_FLICKER_SECONDS } from '../config';
import { removeBody } from '../core/bodyEdits';
import { twoFingersPointing, type Handedness, type HandInfo, type HandLockOwner, type Hands } from '../input/hands';
import type { SimulationState } from '../physics/simulation';
import type { CelestialBody, Universe } from '../types';
import { bodyCenterInRoom, bodyViewRadius, type ForegroundBodyTarget } from './bodyInRoom';
import { selectedPreviewNow } from './SelectedPreview';

// 編集中、人差し指と中指の2本で光線を出して、天体を切ると消す（パネルの「削除」と同じ）。Quest のモード（xr）で置く。
// 1. 人差し指と中指を立てたまま CUT_CHARGE_SECONDS 続ける（指先の玉が大きくなっていく）と、指先から光線が出る
// 2. 光線で天体を横切る（光線が天体に入って、反対側へ抜ける）と、その天体が消える。向けただけでは消えない
//    一列の中の天体のほか、パネルの横の見本（SelectedPreview）を切っても消える
// 3. 2本の指をくずすと、光線が消える
// 主星は消せない。L字（大きさを変える）の形のときと、ほかの操作が手を使っている間は始めない。
// パネルを手の上に出したとき（PalmToEdit）は、パネルを出していない側の手からだけ光線を出す。

type Props = {
  /** 編集中の天体の一覧（下書きを含む） */
  universe: Universe;
  hands: Hands;
  simRef: RefObject<SimulationState>;
  handLock: RefObject<HandLockOwner | null>;
  editing: boolean;
  draft: ForegroundBodyTarget | null;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onBodiesChange: (change: (bodies: CelestialBody[]) => CelestialBody[]) => void;
  /** パネルを出した手（手のひらを上に向けた手）。この手からは光線を出さない。null ならどちらの手でもよい */
  panelSide: Handedness | null;
};

type Phase = 'idle' | 'charging' | 'laser';

const SIDES: Handedness[] = ['left', 'right'];
const Y_AXIS = new THREE.Vector3(0, 1, 0);

export function CutToDelete({ universe, hands, simRef, handLock, editing, draft, selectedId, onSelect, onBodiesChange, panelSide }: Props) {
  const anchor = useRef<THREE.Group>(null);
  const beam = useRef<THREE.Mesh>(null);
  const charge = useRef<THREE.Mesh>(null);

  const phase = useRef<Phase>('idle');
  const side = useRef<Handedness | null>(null);
  const seconds = useRef(0);
  const flickerSeconds = useRef(0);
  /** 光線が今入っている天体と、入ったときの向き（天体の真ん中から光線への向き）。抜けた向きが反対なら、切った */
  const inside = useRef(new Map<string, THREE.Vector3>());
  const start = useRef(new THREE.Vector3());
  const end = useRef(new THREE.Vector3());

  const stop = () => {
    phase.current = 'idle';
    side.current = null;
    seconds.current = 0;
    flickerSeconds.current = 0;
    inside.current.clear();
    if (handLock.current === 'cut') handLock.current = null;
  };

  /** 光線や玉に使える手か（人差し指と中指を立てていて、L字ではない） */
  const pointing = (hand: HandInfo) => hand.visible && !!hand.indexTip && !hand.lCorner && twoFingersPointing(hand);

  /**
   * 消したあと、一覧（universe）が新しくなるまでは、次を消さない。
   * 同じフレームで2つ切ると、2回目が古い一覧から作り直して1回目を打ち消し、下書きが戻るなど食い違うため
   */
  const waiting = useRef(false);
  useEffect(() => {
    waiting.current = false;
  }, [universe]);

  const remove = (id: string) => {
    const index = universe.bodies.findIndex((b) => b.id === id);
    if (index <= 0 || waiting.current) return; // 主星は消せない
    waiting.current = true;
    onBodiesChange((current) => removeBody(current, id));
    if (selectedId === id) onSelect(universe.bodies[index - 1]?.id ?? null);
  };

  useFrame((_, delta) => {
    const root = anchor.current;
    if (!editing || !root) {
      if (phase.current !== 'idle') stop();
    } else if (phase.current === 'idle' || phase.current === 'charging') {
      // 人差し指と中指を立て続けている手（ためている途中の手を続けて使う）
      // パネルを出した手は使わない
      const keep = phase.current === 'charging' && side.current && side.current !== panelSide && pointing(hands[side.current]) ? side.current : null;
      const found = handLock.current ? null : (keep ?? SIDES.find((s) => s !== panelSide && pointing(hands[s])) ?? null);
      if (found) {
        if (found !== side.current) seconds.current = 0;
        side.current = found;
        phase.current = 'charging';
        seconds.current += delta;
        flickerSeconds.current = 0;
        if (seconds.current >= CUT_CHARGE_SECONDS) {
          phase.current = 'laser';
          inside.current.clear();
          handLock.current = 'cut';
        }
      } else if (phase.current === 'charging' && (flickerSeconds.current += delta) < FRAME_FLICKER_SECONDS) {
        // 一瞬途切れただけなら、数え直さずに待つ
      } else {
        stop();
      }
    } else if (phase.current === 'laser' && side.current) {
      const hand = hands[side.current];
      if (!pointing(hand) || !hand.indexDirection) {
        // 指をくずしたら（一瞬なら待つ）、光線を消す
        if ((flickerSeconds.current += delta) >= FRAME_FLICKER_SECONDS) stop();
      } else {
        flickerSeconds.current = 0;
        // 光線：指先から、指の向きに CUT_LASER_LENGTH_METERS（宇宙の置き場所の中の m）
        root.updateWorldMatrix(true, false);
        const t = hand.indexTip!;
        const d = hand.indexDirection;
        root.worldToLocal(start.current.set(t.x, t.y, t.z));
        root.worldToLocal(end.current.set(t.x + d.x * CUT_LASER_LENGTH_METERS, t.y + d.y * CUT_LASER_LENGTH_METERS, t.z + d.z * CUT_LASER_LENGTH_METERS));
        const segment = new THREE.Line3(start.current, end.current);
        const closest = new THREE.Vector3();
        /** 光線が球（key で見分ける）を横切ったか調べ、横切ったら id の天体を消す。center がなければ見えていない */
        const check = (key: string, id: string, center: THREE.Vector3 | null, radius: number) => {
          if (!center) {
            inside.current.delete(key);
            return;
          }
          segment.closestPointToPoint(center, true, closest);
          const offset = closest.clone().sub(center); // 球の真ん中から光線への向き
          const hit = offset.length() < radius;
          const entered = inside.current.get(key);
          if (hit && !entered) {
            inside.current.set(key, offset);
          } else if (!hit && entered) {
            inside.current.delete(key);
            // 入ったときと反対側へ抜けた：切った
            if (entered.dot(offset) < 0) remove(id);
          }
        };
        // 主星のほかの天体（一列の中の本物と、パネルの横の見本 SelectedPreview）
        for (const body of universe.bodies.slice(1)) {
          check(body.id, body.id, bodyCenterInRoom(body.id, draft, simRef), bodyViewRadius(body, body.id === draft?.id));
        }
        const preview = selectedPreviewNow();
        if (preview && universe.bodies.findIndex((b) => b.id === preview.id) > 0) {
          check(`preview:${preview.id}`, preview.id, root.worldToLocal(preview.center.clone()), preview.radius);
        } else {
          for (const key of inside.current.keys()) if (key.startsWith('preview:')) inside.current.delete(key);
        }
      }
    }

    // 見た目：ためている間は指先の玉が大きくなり、光線が出たら指先から伸びる線
    const hand = side.current ? hands[side.current] : null;
    if (charge.current) {
      charge.current.visible = phase.current === 'charging' && !!hand?.indexTip;
      if (charge.current.visible && hand?.indexTip && root) {
        root.updateWorldMatrix(true, false);
        charge.current.position.copy(root.worldToLocal(new THREE.Vector3(hand.indexTip.x, hand.indexTip.y, hand.indexTip.z)));
        charge.current.scale.setScalar(0.004 + 0.008 * Math.min(1, seconds.current / CUT_CHARGE_SECONDS));
      }
    }
    if (beam.current) {
      beam.current.visible = phase.current === 'laser' && flickerSeconds.current === 0;
      if (beam.current.visible) {
        const dir = end.current.clone().sub(start.current);
        beam.current.position.copy(start.current).addScaledVector(dir, 0.5);
        beam.current.quaternion.setFromUnitVectors(Y_AXIS, dir.clone().normalize());
        beam.current.scale.set(1, dir.length(), 1);
      }
    }
  });

  return (
    <group ref={anchor}>
      <mesh ref={charge} visible={false}>
        <sphereGeometry args={[1, 16, 12]} />
        <meshBasicMaterial color="#ff5a5a" transparent opacity={0.8} />
      </mesh>
      <mesh ref={beam} visible={false}>
        <cylinderGeometry args={[0.003, 0.003, 1, 8]} />
        <meshBasicMaterial color="#ff5a5a" transparent opacity={0.85} />
      </mesh>
    </group>
  );
}
