import { useFrame } from '@react-three/fiber';
import { useRef, type RefObject } from 'react';
import * as THREE from 'three';
import { fromMeters, GRAB_REACH_METERS, toMeters } from '../config';
import type { Handedness, Hands } from '../input/hands';
import { calcCircularSpeed } from '../physics/orbit';
import type { SimBody, Universe } from '../types';

// No.40（#43）つまんで距離を変える。Quest のモード（xr）のときだけ置く。
// 惑星をつまむとつかめる。つかんだまま手を動かすと、主星からの距離が変わる。
// 離すと、その距離でちょうど円を描く速さ（× speedRatio）で、また回り始める。

type Props = {
  universe: Universe;
  hands: Hands;
  simRef: RefObject<SimBody[]>;
  /** 離したときに呼ぶ。編集のデータ（CelestialBody.distance）を書き換える */
  onDistanceChange: (id: string, distance: number) => void;
};

type Grab = { side: Handedness; id: string };

const SIDES: Handedness[] = ['right', 'left'];

/** 惑星が主星に近づきすぎたり、遠くへ行きすぎたりしないための範囲（距離の単位） */
const MIN_DISTANCE = 0.3;
const MAX_DISTANCE = 10;

export function PinchToMove({ universe, hands, simRef, onDistanceChange }: Props) {
  // 宇宙の置き場所（親の group）。手の位置（部屋の中の位置）を宇宙の中の位置に直すのに使う
  const anchor = useRef<THREE.Group>(null);
  const marker = useRef<THREE.Mesh>(null);
  const grab = useRef<Grab | null>(null);
  const wasPinching = useRef<Record<Handedness, boolean>>({ left: false, right: false });
  const local = useRef(new THREE.Vector3());

  /** つまむ位置を、宇宙の中の位置（距離の単位）に直す */
  const toUniverse = (side: Handedness): THREE.Vector3 | null => {
    const point = hands[side].pinchPoint;
    if (!point || !anchor.current) return null;
    const v = anchor.current.worldToLocal(local.current.set(point.x, point.y, point.z));
    return v.set(fromMeters(v.x), fromMeters(v.y), fromMeters(v.z));
  };

  useFrame(() => {
    const bodies = simRef.current;
    const primary = bodies[0];

    // つまみ始めた手があれば、一番近い惑星をつかむ
    if (!grab.current && primary) {
      for (const side of SIDES) {
        const pinching = hands[side].visible && hands[side].pinching;
        const started = pinching && !wasPinching.current[side];
        if (started) {
          const p = toUniverse(side);
          const id = p && findNearestPlanet(universe, bodies, p);
          if (id) {
            grab.current = { side, id };
            break;
          }
        }
      }
    }
    for (const side of SIDES) wasPinching.current[side] = hands[side].visible && hands[side].pinching;

    const g = grab.current;
    const body = g && bodies.find((b) => b.id === g.id);
    if (!g || !body || !body.alive || !primary) {
      grab.current = null;
      if (marker.current) marker.current.visible = false;
      return;
    }

    // つかんだまま動かす：主星から水平方向の距離だけを手に合わせる（惑星は y = 0 の面を回る）
    const p = toUniverse(g.side);
    if (p) {
      const dx = p.x - primary.position[0];
      const dz = p.z - primary.position[2];
      const r = Math.hypot(dx, dz);
      const distance = Math.min(MAX_DISTANCE, Math.max(MIN_DISTANCE, r));
      const ux = r > 0 ? dx / r : 1;
      const uz = r > 0 ? dz / r : 0;
      body.position = [primary.position[0] + ux * distance, primary.position[1], primary.position[2] + uz * distance];
      body.velocity = [...primary.velocity];

      // 離したら、その距離でちょうど円を描く速さを与える（上から見て反時計回り）
      if (!hands[g.side].visible || !hands[g.side].pinching) {
        const source = universe.bodies.find((b) => b.id === g.id);
        const primaryMass = universe.bodies[0]?.mass ?? 1;
        const speed = calcCircularSpeed(primaryMass, distance) * (source?.speedRatio ?? 1);
        body.velocity = [primary.velocity[0] + uz * speed, primary.velocity[1], primary.velocity[2] - ux * speed];
        onDistanceChange(g.id, distance);
        grab.current = null;
      }
    }

    // つかんでいる惑星を、輪で目立たせる
    if (marker.current) {
      const radius = universe.bodies.find((b) => b.id === body.id)?.radius ?? 0.05;
      marker.current.visible = grab.current !== null;
      marker.current.position.set(toMeters(body.position[0]), toMeters(body.position[1]), toMeters(body.position[2]));
      marker.current.scale.setScalar(toMeters(radius) * 1.8);
    }
  });

  return (
    <group ref={anchor}>
      <mesh ref={marker} visible={false}>
        <sphereGeometry args={[1, 16, 12]} />
        <meshBasicMaterial color="#ffffff" wireframe transparent opacity={0.6} />
      </mesh>
    </group>
  );
}

/** つまむ位置に一番近い惑星の id。手の届く範囲（GRAB_REACH_METERS）に惑星がなければ null */
function findNearestPlanet(universe: Universe, bodies: SimBody[], p: THREE.Vector3): string | null {
  let best: string | null = null;
  let bestGap = fromMeters(GRAB_REACH_METERS);
  for (const body of bodies) {
    const source = universe.bodies.find((b) => b.id === body.id);
    if (!body.alive || !source || source.kind !== 'planet') continue;
    const center = Math.hypot(p.x - body.position[0], p.y - body.position[1], p.z - body.position[2]);
    const gap = center - source.radius; // 表面までの距離
    if (gap < bestGap) {
      bestGap = gap;
      best = body.id;
    }
  }
  return best;
}
