import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type RefObject } from 'react';
import * as THREE from 'three';
import { fromMeters, GRAB_REACH_METERS, METERS_PER_DISTANCE, toMeters, XR_HEIGHT_RANGE_METERS } from '../config';
import type { HandLockOwner, Handedness, Hands } from '../input/hands';
import type { SimulationState } from '../physics/simulation';
import type { SimBody, Universe } from '../types';
import { createLabel } from './HandControls';
import { placeOnOrbit } from './placeOnOrbit';

// No.40（#43）つまんで距離を変える。Quest のモード（xr）のときだけ置く。
// 惑星に指先を近づけると黄色い輪が出る。そこでつまむとつかめる（先につまんでから近づけてもよい）。
// つかんだまま手を動かすと、主星からの距離が変わる。
// 離すと、その距離でちょうど円を描く速さ（× speedRatio）で、また回り始める。
// 主星（中心の天体）をつまんで上下に動かすと、宇宙全体の高さが変わる。

type Props = {
  universe: Universe;
  hands: Hands;
  simRef: RefObject<SimulationState>;
  /** 離したときに呼ぶ。編集のデータ（CelestialBody.distance）を書き換える */
  onDistanceChange: (id: string, distance: number) => void;
  /** true の間は新しくつかまない（両手で天体を作っている間 #67） */
  handLock: RefObject<HandLockOwner | null>;
  /** 宇宙を置く高さ（m）。主星をつかんで動かすと書き換える */
  universeHeight: RefObject<number>;
};

/** つかんでいるもの。主星のときは、つかんだときの手の高さと宇宙の高さを覚えておく */
type Grab = { side: Handedness; id: string; startHandY?: number; startHeight?: number };
type Nearest = { id: string; gap: number };

const SIDES: Handedness[] = ['right', 'left'];
const SIDE_LABEL: Record<Handedness, string> = { left: '左手', right: '右手' };

/** 表示を書き換える間隔（秒） */
const LABEL_INTERVAL = 0.2;

export function PinchToMove({ universe, hands, simRef, onDistanceChange, handLock, universeHeight }: Props) {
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

    // 手ごとに、一番近い惑星（または主星）を調べる（表示と、つかむ判定に使う）
    const nearest: Record<Handedness, Nearest | null> = { left: null, right: null };
    for (const side of SIDES) {
      const p = hands[side].visible ? toUniverse(side) : null;
      nearest[side] = p ? findNearestBody(universe, bodies, p) : null;
    }

    // つまんでいる手が惑星の近くにあれば、つかむ（両手で天体を作っている間はつかまない）
    if (!grab.current && !handLock.current) {
      for (const side of SIDES) {
        const n = nearest[side];
        if (hands[side].pinching && n && n.gap < reach) {
          const isPrimary = n.id === primary?.id;
          grab.current = isPrimary
            ? { side, id: n.id, startHandY: hands[side].pinchPoint?.y ?? 0, startHeight: universeHeight.current }
            : { side, id: n.id };
          break;
        }
      }
    }

    const g = grab.current;
    const body = g ? bodies.find((b) => b.id === g.id) : undefined;
    if (g && (!body || !body.alive || !primary)) grab.current = null;

    // 主星をつかんでいる：手を上下に動かした分だけ、宇宙全体の高さを変える
    if (g && body && body === primary && g.startHandY !== undefined && g.startHeight !== undefined) {
      const handY = hands[g.side].pinchPoint?.y;
      if (handY !== undefined) {
        const { min, max } = XR_HEIGHT_RANGE_METERS;
        universeHeight.current = Math.min(max, Math.max(min, g.startHeight + (handY - g.startHandY)));
      }
      if (!hands[g.side].visible || !hands[g.side].pinching) grab.current = null;
    } else if (g && body && body.alive && primary) {
      const source = universe.bodies.find((b) => b.id === g.id);
      const primaryMass = universe.bodies[0]?.mass ?? 1;

      // つかんだまま動かす：主星から水平方向の距離だけを手に合わせる（惑星は y = 0 の面を回る）
      const p = toUniverse(g.side);
      if (p) {
        const placed = placeOnOrbit(primary, primaryMass, p.x - primary.position[0], p.z - primary.position[2], 1);
        body.position = placed.position;
        body.velocity = [...primary.velocity];
      }

      // 離したら、その距離でちょうど円を描く速さを与える（上から見て反時計回り）
      if (!hands[g.side].visible || !hands[g.side].pinching) {
        const dx = body.position[0] - primary.position[0];
        const dz = body.position[2] - primary.position[2];
        const placed = placeOnOrbit(primary, primaryMass, dx, dz, source?.speedRatio ?? 1);
        body.velocity = placed.velocity;
        onDistanceChange(g.id, placed.distance);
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
      const first = !grabbed
        ? '惑星をつまむと距離、主星をつまむと高さが変わります'
        : grabbed.id === primary?.id
          ? `上下に動かすと宇宙の高さが変わります（床から${Math.round(universeHeight.current * 100)}cm）`
          : `${nameOf(grabbed.id)}をつかんでいます（離すと回り始めます）`;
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

/** つまむ位置に一番近い惑星か主星と、その表面までの距離（距離の単位）。主星以外の恒星はつかめない */
function findNearestBody(universe: Universe, bodies: SimBody[], p: THREE.Vector3): Nearest | null {
  let best: Nearest | null = null;
  for (const body of bodies) {
    const source = universe.bodies.find((b) => b.id === body.id);
    if (!body.alive || !source || (source.kind !== 'planet' && body !== bodies[0])) continue;
    const center = Math.hypot(p.x - body.position[0], p.y - body.position[1], p.z - body.position[2]);
    const gap = center - source.radius; // 表面までの距離
    if (!best || gap < best.gap) best = { id: body.id, gap };
  }
  return best;
}
