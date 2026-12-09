import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type RefObject } from 'react';
import * as THREE from 'three';
import { fromMeters, GRAB_REACH_METERS, METERS_PER_DISTANCE, toMeters } from '../config';
import type { Handedness, Hands } from '../input/hands';
import { calcCircularSpeed } from '../physics/orbit';
import type { SimulationState } from '../physics/simulation';
import type { SimBody, Universe } from '../types';
import { createLabel } from './HandControls';

// No.40（#43）つまんで距離を変える。Quest のモード（xr）のときだけ置く。
// 惑星に指先を近づけると黄色い輪が出る。そこでつまむとつかめる（先につまんでから近づけてもよい）。
// つかんだまま手を動かすと、主星からの距離が変わる。
// 離すと、その距離でちょうど円を描く速さ（× speedRatio）で、また回り始める。

type Props = {
  universe: Universe;
  hands: Hands;
  simRef: RefObject<SimulationState>;
  /** 離したときに呼ぶ。編集のデータ（CelestialBody.distance）を書き換える */
  onDistanceChange: (id: string, distance: number) => void;
};

type Grab = { side: Handedness; id: string };
type Nearest = { id: string; gap: number };

const SIDES: Handedness[] = ['right', 'left'];
const SIDE_LABEL: Record<Handedness, string> = { left: '左手', right: '右手' };

/** 惑星が主星に近づきすぎたり、遠くへ行きすぎたりしないための範囲（距離の単位） */
const MIN_DISTANCE = 0.3;
const MAX_DISTANCE = 10;

/** 表示を書き換える間隔（秒） */
const LABEL_INTERVAL = 0.2;

export function PinchToMove({ universe, hands, simRef, onDistanceChange }: Props) {
  // 宇宙の置き場所（親の group）。手の位置（部屋の中の位置）を宇宙の中の位置に直すのに使う
  const anchor = useRef<THREE.Group>(null);
  const grabMarker = useRef<THREE.Mesh>(null);
  const hoverMarker = useRef<THREE.Mesh>(null);
  const grab = useRef<Grab | null>(null);
  const local = useRef(new THREE.Vector3());
  const label = useMemo(() => createLabel(), []);
  const labelTimer = useRef(0);

  useEffect(() => () => label.dispose(), [label]);

  /** つまむ位置を、宇宙の中の位置（距離の単位）に直す */
  const toUniverse = (side: Handedness): THREE.Vector3 | null => {
    const point = hands[side].pinchPoint;
    if (!point || !anchor.current) return null;
    anchor.current.updateWorldMatrix(true, false);
    const v = anchor.current.worldToLocal(local.current.set(point.x, point.y, point.z));
    return v.set(fromMeters(v.x), fromMeters(v.y), fromMeters(v.z));
  };

  useFrame((_, delta) => {
    const bodies = simRef.current.bodies;
    const primary = bodies[0];
    const reach = fromMeters(GRAB_REACH_METERS);

    // 手ごとに、一番近い惑星を調べる（表示と、つかむ判定に使う）
    const nearest: Record<Handedness, Nearest | null> = { left: null, right: null };
    for (const side of SIDES) {
      const p = hands[side].visible ? toUniverse(side) : null;
      nearest[side] = p ? findNearestPlanet(universe, bodies, p) : null;
    }

    // つまんでいる手が惑星の近くにあれば、つかむ
    if (!grab.current) {
      for (const side of SIDES) {
        const n = nearest[side];
        if (hands[side].pinching && n && n.gap < reach) {
          grab.current = { side, id: n.id };
          break;
        }
      }
    }

    const g = grab.current;
    const body = g ? bodies.find((b) => b.id === g.id) : undefined;
    if (g && (!body || !body.alive || !primary)) grab.current = null;

    if (g && body && body.alive && primary) {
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
      }

      // 離したら、その距離でちょうど円を描く速さを与える（上から見て反時計回り）
      if (!hands[g.side].visible || !hands[g.side].pinching) {
        const dx = body.position[0] - primary.position[0];
        const dz = body.position[2] - primary.position[2];
        const distance = Math.hypot(dx, dz);
        const source = universe.bodies.find((b) => b.id === g.id);
        const primaryMass = universe.bodies[0]?.mass ?? 1;
        const speed = calcCircularSpeed(primaryMass, distance) * (source?.speedRatio ?? 1);
        body.velocity = [
          primary.velocity[0] + (dz / distance) * speed,
          primary.velocity[1],
          primary.velocity[2] - (dx / distance) * speed,
        ];
        onDistanceChange(g.id, distance);
        grab.current = null;
      }
    }

    // 輪：つかんでいる惑星は白、つかめる惑星は黄色
    const grabbed = grab.current;
    placeMarker(grabMarker.current, universe, bodies, grabbed?.id ?? null);
    const hoverId = grabbed ? null : (SIDES.map((s) => nearest[s]).find((n) => n && n.gap < reach)?.id ?? null);
    placeMarker(hoverMarker.current, universe, bodies, hoverId);

    // 表示：つかんでいるもの、手から一番近い惑星までの距離（cm）
    labelTimer.current += delta;
    if (labelTimer.current >= LABEL_INTERVAL) {
      labelTimer.current = 0;
      const nameOf = (id: string) => universe.bodies.find((b) => b.id === id)?.name ?? id;
      const first = grabbed
        ? `${nameOf(grabbed.id)}をつかんでいます（離すと回り始めます）`
        : '惑星に指を近づけて、つまむとつかめます';
      const second = SIDES.map((s) => {
        const n = nearest[s];
        if (!hands[s].visible) return `${SIDE_LABEL[s]}：見えない`;
        if (!n) return `${SIDE_LABEL[s]}：—`;
        const cm = Math.max(0, n.gap * METERS_PER_DISTANCE * 100).toFixed(0);
        return `${SIDE_LABEL[s]}：${nameOf(n.id)}まで${cm}cm${hands[s].pinching ? '（つまむ）' : ''}`;
      }).join('　');
      label.draw([first, second]);
    }
  });

  return (
    <group ref={anchor}>
      <primitive object={label.mesh} position={[0, 0.4, 0]} />
      <mesh ref={grabMarker} visible={false}>
        <sphereGeometry args={[1, 16, 12]} />
        <meshBasicMaterial color="#ffffff" wireframe transparent opacity={0.7} />
      </mesh>
      <mesh ref={hoverMarker} visible={false}>
        <sphereGeometry args={[1, 16, 12]} />
        <meshBasicMaterial color="#ffe14d" wireframe transparent opacity={0.7} />
      </mesh>
    </group>
  );
}

/** 輪を、id の惑星に重ねる。id が null なら隠す */
function placeMarker(marker: THREE.Mesh | null, universe: Universe, bodies: SimBody[], id: string | null) {
  if (!marker) return;
  const body = id ? bodies.find((b) => b.id === id) : undefined;
  if (!body) {
    marker.visible = false;
    return;
  }
  const radius = universe.bodies.find((b) => b.id === body.id)?.radius ?? 0.05;
  marker.visible = true;
  marker.position.set(toMeters(body.position[0]), toMeters(body.position[1]), toMeters(body.position[2]));
  marker.scale.setScalar(toMeters(radius) * 1.8);
}

/** つまむ位置に一番近い惑星と、その表面までの距離（距離の単位） */
function findNearestPlanet(universe: Universe, bodies: SimBody[], p: THREE.Vector3): Nearest | null {
  let best: Nearest | null = null;
  for (const body of bodies) {
    const source = universe.bodies.find((b) => b.id === body.id);
    if (!body.alive || !source || source.kind !== 'planet') continue;
    const center = Math.hypot(p.x - body.position[0], p.y - body.position[1], p.z - body.position[2]);
    const gap = center - source.radius; // 表面までの距離
    if (!best || gap < best.gap) best = { id: body.id, gap };
  }
  return best;
}
