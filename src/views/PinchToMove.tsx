import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type RefObject } from 'react';
import * as THREE from 'three';
import { fromMeters, GRAB_REACH_METERS, METERS_PER_DISTANCE, toMeters } from '../config';
import type { Handedness, Hands } from '../input/hands';
import { calcCircularSpeed } from '../physics/orbit';
import type { SimulationState } from '../physics/simulation';
import type { SimBody, Universe, Vec3 } from '../types';
import { createLabel } from './HandControls';

// No.40（#43）つまんで距離を変える。Quest のモード（xr）のときだけ置く。
// 惑星に指先を近づけると黄色い輪が出る。そこでつまむとつかめる（先につまんでから近づけてもよい）。
// つかんだまま手を動かすと、主星からの距離が変わる。
// 離すと、その距離でちょうど円を描く速さ（× speedRatio）で、また回り始める。
// 編集中（keepOnLine）は、一列の並び（主星から +x 方向）を保ったまま、線に沿って距離だけ変える。
// つかんでいる間、その惑星は重力・衝突の計算から外す（SimulationState.heldIds）。
// 手を見失ったときは、少し待って戻らなければ取り消して、つかむ前の位置・速さに戻す。
// 自分で指を離したときだけ、新しい距離に決める。

type Props = {
  universe: Universe;
  hands: Hands;
  simRef: RefObject<SimulationState>;
  /** 編集中：一列の並びを保ったまま距離を変える。false（再生中）は水平面のどこへでも動かせる */
  keepOnLine: boolean;
  /** 離したときに呼ぶ。編集のデータ（CelestialBody.distance）を書き換える */
  onDistanceChange: (id: string, distance: number) => void;
};

type Grab = {
  side: Handedness;
  id: string;
  /** つかむ前の位置と速さ。手を見失って取り消したときに戻す */
  startPosition: Vec3;
  startVelocity: Vec3;
  /** 手を見失ってからの秒数（見えている間は 0） */
  lostSeconds: number;
};
type Nearest = { id: string; gap: number };

const SIDES: Handedness[] = ['right', 'left'];
const SIDE_LABEL: Record<Handedness, string> = { left: '左手', right: '右手' };

/** 惑星が主星に近づきすぎたり、遠くへ行きすぎたりしないための範囲（距離の単位） */
const MIN_DISTANCE = 0.3;
const MAX_DISTANCE = 10;

/** 手を見失っても、この秒数のうちに戻ってくれば、つかんだまま続ける */
const LOST_GRACE_SECONDS = 0.5;

/** 表示を書き換える間隔（秒） */
const LABEL_INTERVAL = 0.2;

export function PinchToMove({ universe, hands, simRef, keepOnLine, onDistanceChange }: Props) {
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

  /** 離したとき：その距離でちょうど円を描く速さを与え（上から見て反時計回り）、距離を書き戻す */
  const release = (body: SimBody, primary: SimBody, id: string) => {
    const dx = body.position[0] - primary.position[0];
    const dz = body.position[2] - primary.position[2];
    const distance = Math.hypot(dx, dz);
    const source = universe.bodies.find((b) => b.id === id);
    const primaryMass = universe.bodies[0]?.mass ?? 1;
    const speed = calcCircularSpeed(primaryMass, distance) * (source?.speedRatio ?? 1);
    body.velocity = [
      primary.velocity[0] + (dz / distance) * speed,
      primary.velocity[1],
      primary.velocity[2] - (dx / distance) * speed,
    ];
    onDistanceChange(id, distance);
    grab.current = null;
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
        const body = n ? bodies.find((b) => b.id === n.id) : undefined;
        if (hands[side].pinching && n && n.gap < reach && body) {
          grab.current = {
            side,
            id: n.id,
            startPosition: [...body.position],
            startVelocity: [...body.velocity],
            lostSeconds: 0,
          };
          break;
        }
      }
    }

    const g = grab.current;
    const body = g ? bodies.find((b) => b.id === g.id) : undefined;
    if (g && (!body || !body.alive || !primary)) grab.current = null;

    if (g && body && body.alive && primary) {
      const hand = hands[g.side];
      const cancel = () => {
        body.position = [...g.startPosition];
        body.velocity = [...g.startVelocity];
        grab.current = null;
      };
      if (!hand.visible) {
        // 手を見失った：その場で待つ。戻らなければ取り消す
        g.lostSeconds += delta;
        if (g.lostSeconds >= LOST_GRACE_SECONDS) cancel();
      } else if (!hand.pinching) {
        // 見失ったあと、つまんでいない手で戻ってきた：離したのかどうか分からないので取り消す
        if (g.lostSeconds > 0) cancel();
        // 見えたまま指を離した：今の距離に決める
        else release(body, primary, g.id);
      } else {
        g.lostSeconds = 0;
        const p = toUniverse(g.side);
        if (p) {
          if (keepOnLine) {
            // 編集中：主星から +x の線の上だけを動かす（手の x 座標を線に写す）
            const distance = clampDistance(p.x - primary.position[0]);
            body.position = [primary.position[0] + distance, primary.position[1], primary.position[2]];
          } else {
            // 再生中：主星から水平方向の距離だけを手に合わせる（惑星は y = 0 の面を回る）
            const dx = p.x - primary.position[0];
            const dz = p.z - primary.position[2];
            const r = Math.hypot(dx, dz);
            const distance = clampDistance(r);
            const ux = r > 0 ? dx / r : 1;
            const uz = r > 0 ? dz / r : 0;
            body.position = [primary.position[0] + ux * distance, primary.position[1], primary.position[2] + uz * distance];
          }
          body.velocity = [...primary.velocity];
        }
      }
    }

    // つかんでいる惑星は、物理計算（重力・衝突）から外す
    simRef.current.heldIds = grab.current ? [grab.current.id] : [];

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
        ? grabbed.lostSeconds > 0
          ? `手を見失いました。すぐ戻らないと${nameOf(grabbed.id)}は元の位置に戻ります`
          : `${nameOf(grabbed.id)}をつかんでいます（${keepOnLine ? '離すと距離が決まります' : '離すと回り始めます'}）`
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

function clampDistance(distance: number) {
  return Math.min(MAX_DISTANCE, Math.max(MIN_DISTANCE, distance));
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
