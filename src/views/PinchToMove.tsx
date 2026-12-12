import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type RefObject } from 'react';
import * as THREE from 'three';
import type { HorizontalOffset } from './ModeViews';
import { bodySize, fromMeters, GRAB_REACH_METERS, METERS_PER_DISTANCE, toMeters, XR_HEIGHT_RANGE_METERS, XR_SIDE_RANGE_METERS } from '../config';
import type { Handedness, HandLockOwner, Hands } from '../input/hands';
import type { SimulationState } from '../physics/simulation';
import type { SimBody, Universe, Vec3 } from '../types';
import { createLabel } from './HandControls';
import { placeOnOrbit } from './placeOnOrbit';

// No.40（#43）つまんで距離を変える。Quest のモード（xr）のときだけ置く。
// 惑星に指先を近づけると黄色い輪が出る。そこでつまむとつかめる（先につまんでから近づけてもよい）。
// つかんだまま手を動かすと、主星からの距離が変わる。
// 離すと、その距離でちょうど円を描く速さ（× speedRatio）で、また回り始める。
// 編集中（keepOnLine）は、一列の並び（主星から +x 方向）を保ったまま、線に沿って距離だけ変える。
// 編集中は一列の位置を距離（CelestialBody.distance）から描くので、つかんでいる間も距離をこまめに書き戻して、惑星が手についてくるようにする。
// つかんでいる間、その惑星は重力・衝突の計算から外す（SimulationState.heldIds）。
// 手を見失ったときは、少し待って戻らなければ取り消して、つかむ前の位置・速さに戻す。
// 自分で指を離したときだけ、新しい距離に決める。
// 主星（中心の天体）をつまんで動かすと、宇宙全体が上下・左右に動く。

type Props = {
  universe: Universe;
  enabled?: boolean;
  hands: Hands;
  simRef: RefObject<SimulationState>;
  /** 編集中：一列の並びを保ったまま距離を変える。false（再生中）は水平面のどこへでも動かせる */
  keepOnLine: boolean;
  /** 離したときに呼ぶ。編集のデータ（CelestialBody.distance）を書き換える */
  onDistanceChange: (id: string, distance: number) => void;
  /** 手の操作の持ち主。ほかの操作（両手で作る #67 など）が持っている間は新しくつかまない。つかんでいる間は 'move' にする */
  handLock: RefObject<HandLockOwner | null>;
  /** 宇宙を置く高さ（m）。主星をつかんで動かすと書き換える */
  universeHeight: RefObject<number>;
  /** 宇宙をはじめの場所から水平にずらす量（m）。主星をつかんで左右に動かすと書き換える */
  universeSide: RefObject<HorizontalOffset>;
};

type Grab = {
  side: Handedness;
  id: string;
  /** つかむ前の位置と速さ。手を見失って取り消したときに戻す */
  startPosition: Vec3;
  startVelocity: Vec3;
  /** 手を見失ってからの秒数（見えている間は 0） */
  lostSeconds: number;
  /** 編集中：つかむ前の距離（取り消したときに書き戻す）と、最後に書き戻した距離・そこからの秒数 */
  startDistance?: number;
  appliedDistance?: number;
  applySeconds: number;
  /** 主星をつかんだとき：つかんだときの手の高さ・左右の位置と、宇宙の高さ・左右のずれ */
  startHandY?: number;
  startHeight?: number;
  startHandX?: number;
  startHandZ?: number;
  startSide?: HorizontalOffset;
  /** 主星をつかんだときの、自分から見た右の向き（水平）。手をこの向きに動かした分だけ、宇宙を左右に動かす */
  right?: HorizontalOffset;
};
type Nearest = { id: string; gap: number };

const SIDES: Handedness[] = ['right', 'left'];
const SIDE_LABEL: Record<Handedness, string> = { left: '左手', right: '右手' };

/** 手を見失っても、この秒数のうちに戻ってくれば、つかんだまま続ける */
const LOST_GRACE_SECONDS = 0.5;

/** 編集中に、つかんでいる惑星の距離を書き戻す間隔（秒）。毎フレームだと画面全体の描き直しが重いので間引く */
const APPLY_INTERVAL = 0.1;

/** 表示を書き換える間隔（秒） */
const LABEL_INTERVAL = 0.2;

export function PinchToMove({ universe, hands, simRef, keepOnLine, onDistanceChange, handLock, universeHeight, universeSide, enabled = true }: Props) {
  const camera = useThree((state) => state.camera);
  // 宇宙の置き場所（親の group）。手の位置（部屋の中の位置）を宇宙の中の位置に直すのに使う
  const anchor = useRef<THREE.Group>(null);
  const grabMarker = useRef<THREE.Mesh>(null);
  const hoverMarker = useRef<THREE.Mesh>(null);
  const grab = useRef<Grab | null>(null);
  const waitForRelease = useRef(false);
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
    const source = universe.bodies.find((b) => b.id === id);
    const placed = placeOnOrbit(primary, universe.bodies[0]?.mass ?? 1, dx, dz, source?.speedRatio ?? 1, body.radius);
    body.velocity = placed.velocity;
    onDistanceChange(id, placed.distance);
    grab.current = null;
  };

  useFrame((_, delta) => {
    const bodies = simRef.current.bodies;
    const primary = bodies[0];
    const anyPinch = hands.left.pinching || hands.right.pinching;
    if (!enabled) {
      const held = grab.current;
      const body = held && bodies.find((item) => item.id === held.id && item.alive);
      if (held && body && primary && body !== primary) {
        // ダイアログを開いた時点までの設定だけを残し、つかんでいるだけの移動は確定しない。
        body.position = keepOnLine && held.appliedDistance !== undefined
          ? [primary.position[0] + held.appliedDistance, primary.position[1], primary.position[2]]
          : [...held.startPosition];
        body.velocity = [...held.startVelocity];
      }
      grab.current = null;
      waitForRelease.current = anyPinch;
      if (handLock.current === 'move') handLock.current = null;
      simRef.current.heldIds = [];
      if (grabMarker.current) grabMarker.current.visible = false;
      if (hoverMarker.current) hoverMarker.current.visible = false;
      label.mesh.visible = false;
      return;
    }
    if (!anyPinch) waitForRelease.current = false;
    label.mesh.visible = true;
    const reach = fromMeters(GRAB_REACH_METERS);

    // 手ごとに、一番近い惑星（または主星）を調べる（表示と、つかむ判定に使う）
    const nearest: Record<Handedness, Nearest | null> = { left: null, right: null };
    for (const side of SIDES) {
      const p = hands[side].visible ? toUniverse(side) : null;
      nearest[side] = p ? findNearestBody(universe, bodies, p) : null;
    }

    // つまんでいる手が惑星の近くにあれば、つかむ（ほかの操作が手を使っている間はつかまない）
    if (!grab.current && !handLock.current && !waitForRelease.current) {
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
            startDistance: universe.bodies.find((b) => b.id === n.id)?.distance,
            applySeconds: 0,
            ...(n.id === primary?.id && {
              startHandY: hands[side].pinchPoint?.y ?? 0, startHeight: universeHeight.current,
              startHandX: hands[side].pinchPoint?.x ?? 0, startHandZ: hands[side].pinchPoint?.z ?? 0,
              startSide: { ...universeSide.current }, right: rightOf(camera),
            }),
          };
          break;
        }
      }
    }

    const g = grab.current;
    const body = g ? bodies.find((b) => b.id === g.id) : undefined;
    if (g && (!body || !body.alive || !primary)) grab.current = null;

    // 主星をつかんでいる：手を動かした分だけ、宇宙全体を上下・左右に動かす
    if (g && body && body === primary && g.startHandY !== undefined && g.startHeight !== undefined) {
      const point = hands[g.side].pinchPoint;
      if (point) {
        const height = XR_HEIGHT_RANGE_METERS;
        universeHeight.current = Math.min(height.max, Math.max(height.min, g.startHeight + (point.y - g.startHandY)));
        if (g.startHandX !== undefined && g.startHandZ !== undefined && g.startSide && g.right) {
          // 手の動きのうち、自分から見た左右の成分だけを使う（前後に動いても宇宙は近づいたり離れたりしない）
          const along = (point.x - g.startHandX) * g.right.x + (point.z - g.startHandZ) * g.right.z;
          const x = g.startSide.x + along * g.right.x;
          const z = g.startSide.z + along * g.right.z;
          const length = Math.hypot(x, z);
          const scale = length > XR_SIDE_RANGE_METERS ? XR_SIDE_RANGE_METERS / length : 1;
          universeSide.current = { x: x * scale, z: z * scale };
        }
      }
      if (!hands[g.side].visible || !hands[g.side].pinching) grab.current = null;
    } else if (g && body && body.alive && primary) {
      const hand = hands[g.side];
      const cancel = () => {
        body.position = [...g.startPosition];
        body.velocity = [...g.startVelocity];
        // 編集中に途中まで書き戻していた距離も、つかむ前に戻す
        if (g.appliedDistance !== undefined && g.startDistance !== undefined) onDistanceChange(g.id, g.startDistance);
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
          const primaryMass = universe.bodies[0]?.mass ?? 1;
          const dx = p.x - primary.position[0];
          const dz = p.z - primary.position[2];
          // 編集中：主星から +x の線の上だけを動かす（手の x 座標を線に写す）
          // 再生中：主星から水平方向の距離だけを手に合わせる（惑星は y = 0 の面を回る）
          const placed = keepOnLine
            ? placeOnOrbit(primary, primaryMass, Math.max(0, dx), 0, 1, body.radius)
            : placeOnOrbit(primary, primaryMass, dx, dz, 1, body.radius);
          body.position = placed.position;
          body.velocity = [...primary.velocity];

          // 編集中：距離を書き戻して、一列の表示（距離から描く）も手についてくるようにする
          g.applySeconds += delta;
          if (keepOnLine && g.applySeconds >= APPLY_INTERVAL && Math.abs(placed.distance - (g.appliedDistance ?? g.startDistance ?? 0)) > 0.01) {
            g.applySeconds = 0;
            g.appliedDistance = placed.distance;
            onDistanceChange(g.id, placed.distance);
          }
        }
      }
    }

    // つかんでいる惑星は、物理計算（重力・衝突）から外す（主星は外さない。外すとほかの天体が引っぱられなくなる）
    simRef.current.heldIds = grab.current && grab.current.id !== primary?.id ? [grab.current.id] : [];
    // つかんでいる間は手の操作を持っておき、両手で作る操作などが始まらないようにする
    if (grab.current) handLock.current = 'move';
    else if (handLock.current === 'move') handLock.current = null;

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
        ? '惑星をつまむと距離、主星をつまむと宇宙の場所が変わります'
        : grabbed.id === primary?.id
          ? `上下・左右に動かすと宇宙が動きます（床から${Math.round(universeHeight.current * 100)}cm）`
          : grabbed.lostSeconds > 0
            ? `手を見失いました。すぐ戻らないと${nameOf(grabbed.id)}は元の位置に戻ります`
            : `${nameOf(grabbed.id)}をつかんでいます（${keepOnLine ? '離すと距離が決まります' : '離すと回り始めます'}）`;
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
  marker.scale.setScalar(toMeters(bodySize(radius)) * 1.8);
}

/** つまむ位置に一番近い惑星か主星と、その表面までの距離（距離の単位）。主星以外の恒星はつかめない */
function findNearestBody(universe: Universe, bodies: SimBody[], p: THREE.Vector3): Nearest | null {
  let best: Nearest | null = null;
  for (const body of bodies) {
    const source = universe.bodies.find((b) => b.id === body.id);
    if (!body.alive || !source || (source.kind !== 'planet' && body !== bodies[0])) continue;
    const center = Math.hypot(p.x - body.position[0], p.y - body.position[1], p.z - body.position[2]);
    const gap = center - bodySize(source.radius); // 表面までの距離
    if (!best || gap < best.gap) best = { id: body.id, gap };
  }
  return best;
}

/** 自分（カメラ）から見た右の向き（水平・長さ 1） */
function rightOf(camera: THREE.Camera): HorizontalOffset {
  const look = camera.getWorldDirection(new THREE.Vector3());
  const length = Math.hypot(look.x, look.z);
  if (length < 1e-6) return { x: 1, z: 0 };
  return { x: -look.z / length, z: look.x / length };
}
