import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type RefObject } from 'react';
import * as THREE from 'three';
import { bodySize, fromMeters, GRAB_REACH_METERS, METERS_PER_DISTANCE, toMeters, XR_HEIGHT_RANGE_METERS } from '../config';
import type { Handedness, HandLockOwner, Hands } from '../input/hands';
import type { SimulationState } from '../physics/simulation';
import type { SimBody, Universe, Vec3 } from '../types';
import { createLabel } from './HandControls';
import { placeOnOrbit, type OrbitObstacle } from './placeOnOrbit';

type Props = {
  universe: Universe;
  enabled?: boolean;
  hands: Hands;
  simRef: RefObject<SimulationState>;
  keepOnLine: boolean;
  onDistanceChange: (id: string, distance: number) => void;
  handLock: RefObject<HandLockOwner | null>;
  universeHeight: RefObject<number>;
};

type Grab = {
  side: Handedness;
  id: string;
  startPosition: Vec3;
  startVelocity: Vec3;
  lostSeconds: number;
  startDistance?: number;
  appliedDistance?: number;
  applySeconds: number;
  startHandY?: number;
  startHeight?: number;
};
type Nearest = { id: string; gap: number };

const SIDES: Handedness[] = ['right', 'left'];
const SIDE_LABEL: Record<Handedness, string> = { left: '左手', right: '右手' };
const LOST_GRACE_SECONDS = 0.5;
const APPLY_INTERVAL = 0.1;
const LABEL_INTERVAL = 0.2;

export function PinchToMove({ universe, hands, simRef, keepOnLine, onDistanceChange, handLock, universeHeight, enabled = true }: Props) {
  const anchor = useRef<THREE.Group>(null);
  const grabMarker = useRef<THREE.Mesh>(null);
  const hoverMarker = useRef<THREE.Mesh>(null);
  const grab = useRef<Grab | null>(null);
  const waitForRelease = useRef(false);
  const local = useRef(new THREE.Vector3());
  const label = useMemo(() => createLabel(), []);
  const labelTimer = useRef(0);

  useEffect(() => () => label.dispose(), [label]);

  const toUniverse = (side: Handedness): THREE.Vector3 | null => {
    const point = hands[side].pinchPoint;
    if (!point || !anchor.current) return null;
    anchor.current.updateWorldMatrix(true, false);
    const v = anchor.current.worldToLocal(local.current.set(point.x, point.y, point.z));
    return v.set(fromMeters(v.x), fromMeters(v.y), fromMeters(v.z));
  };

  const obstaclesFor = (selfId: string): OrbitObstacle[] => {
    const primary = simRef.current.bodies[0];
    const result: OrbitObstacle[] = [];
    for (let i = 1; i < simRef.current.bodies.length; i++) {
      const b = simRef.current.bodies[i];
      if (!b.alive || b.id === selfId) continue;
      const src = universe.bodies.find((item) => item.id === b.id);
      const dist = keepOnLine && src
        ? src.distance
        : primary
          ? Math.hypot(b.position[0] - primary.position[0], b.position[2] - primary.position[2])
          : 0;
      result.push({ distance: dist, radius: src?.radius ?? b.radius });
    }
    return result;
  };

  /** 離したとき：空き位置が見つかれば確定し、見つからなければ移動前の位置に戻す */
  const release = (body: SimBody, primary: SimBody, g: Grab) => {
    const dx = body.position[0] - primary.position[0];
    const dz = body.position[2] - primary.position[2];
    const source = universe.bodies.find((b) => b.id === g.id);
    const placed = placeOnOrbit(
      primary,
      universe.bodies[0]?.mass ?? 1,
      dx,
      dz,
      source?.speedRatio ?? 1,
      source?.mass ?? body.mass,
      source?.radius ?? body.radius,
      obstaclesFor(g.id)
    );
    if (!placed) {
      body.position = [...g.startPosition];
      body.velocity = [...g.startVelocity];
      if (g.appliedDistance !== undefined && g.startDistance !== undefined) {
        onDistanceChange(g.id, g.startDistance);
      }
      grab.current = null;
      return;
    }
    body.position = placed.position;
    body.velocity = placed.velocity;
    onDistanceChange(g.id, placed.distance);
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

    const nearest: Record<Handedness, Nearest | null> = { left: null, right: null };
    for (const side of SIDES) {
      const p = hands[side].visible ? toUniverse(side) : null;
      nearest[side] = p ? findNearestBody(universe, bodies, p) : null;
    }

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
            ...(n.id === primary?.id && { startHandY: hands[side].pinchPoint?.y ?? 0, startHeight: universeHeight.current }),
          };
          break;
        }
      }
    }

    const g = grab.current;
    const body = g ? bodies.find((b) => b.id === g.id) : undefined;
    if (g && (!body || !body.alive || !primary)) grab.current = null;

    if (g && body && body === primary && g.startHandY !== undefined && g.startHeight !== undefined) {
      const handY = hands[g.side].pinchPoint?.y;
      if (handY !== undefined) {
        const { min, max } = XR_HEIGHT_RANGE_METERS;
        universeHeight.current = Math.min(max, Math.max(min, g.startHeight + (handY - g.startHandY)));
      }
      if (!hands[g.side].visible || !hands[g.side].pinching) grab.current = null;
    } else if (g && body && body.alive && primary) {
      const hand = hands[g.side];
      const cancel = () => {
        body.position = [...g.startPosition];
        body.velocity = [...g.startVelocity];
        if (g.appliedDistance !== undefined && g.startDistance !== undefined) onDistanceChange(g.id, g.startDistance);
        grab.current = null;
      };
      if (!hand.visible) {
        g.lostSeconds += delta;
        if (g.lostSeconds >= LOST_GRACE_SECONDS) cancel();
      } else if (!hand.pinching) {
        if (g.lostSeconds > 0) cancel();
        else release(body, primary, g);
      } else {
        g.lostSeconds = 0;
        const p = toUniverse(g.side);
        if (p) {
          const primaryMass = universe.bodies[0]?.mass ?? 1;
          const source = universe.bodies.find((b) => b.id === g.id);
          const bodyMass = source?.mass ?? body.mass;
          const bodyRadius = source?.radius ?? body.radius;
          const dx = p.x - primary.position[0];
          const dz = p.z - primary.position[2];
          const obstacles = obstaclesFor(g.id);
          const placed = keepOnLine
            ? placeOnOrbit(primary, primaryMass, Math.max(0, dx), 0, 1, bodyMass, bodyRadius, obstacles)
            : placeOnOrbit(primary, primaryMass, dx, dz, 1, bodyMass, bodyRadius, obstacles);
          if (placed) {
            body.position = placed.position;
            body.velocity = [...primary.velocity];

            g.applySeconds += delta;
            if (keepOnLine && g.applySeconds >= APPLY_INTERVAL && Math.abs(placed.distance - (g.appliedDistance ?? g.startDistance ?? 0)) > 0.01) {
              g.applySeconds = 0;
              g.appliedDistance = placed.distance;
              onDistanceChange(g.id, placed.distance);
            }
          }
        }
      }
    }

    simRef.current.heldIds = grab.current && grab.current.id !== primary?.id ? [grab.current.id] : [];
    if (grab.current) handLock.current = 'move';
    else if (handLock.current === 'move') handLock.current = null;

    const grabbed = grab.current;
    placeMarker(grabMarker.current, universe, bodies, grabbed?.id ?? null);
    const hoverId = grabbed ? null : (SIDES.map((s) => nearest[s]).find((n) => n && n.gap < reach)?.id ?? null);
    placeMarker(hoverMarker.current, universe, bodies, hoverId);

    labelTimer.current += delta;
    if (labelTimer.current >= LABEL_INTERVAL) {
      labelTimer.current = 0;
      const nameOf = (id: string) => universe.bodies.find((b) => b.id === id)?.name ?? id;
      const first = !grabbed
        ? '惑星をつまむと距離、主星をつまむと高さが変わります'
        : grabbed.id === primary?.id
          ? `上下に動かすと宇宙の高さが変わります（床から${Math.round(universeHeight.current * 100)}cm）`
          : grabbed.lostSeconds > 0
            ? `手を見失いました。すぐ戻らないと${nameOf(grabbed.id)}は元の位置に戻ります`
            : `${nameOf(grabbed.id)}をつかんでいます（${keepOnLine ? '離すと距離が決まります' : '離すと回り始めます'}）`;
      const second = SIDES.map((s) => {
        const n = nearest[s];
        if (!hands[s].visible) return `${SIDE_LABEL[s]}：見えない`;
        if (!n) return `${SIDE_LABEL[s]}：—`;
        const cm = Math.max(0, n.gap * METERS_PER_DISTANCE * 100).toFixed(0);
        return `${SIDE_LABEL[s]}：${nameOf(n.id)}まで${cm}cm${hands[s].pinching ? '（つまむ）' : ''}`;
      }).join(' ');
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

function findNearestBody(universe: Universe, bodies: SimBody[], p: THREE.Vector3): Nearest | null {
  let best: Nearest | null = null;
  for (const body of bodies) {
    const source = universe.bodies.find((b) => b.id === body.id);
    if (!body.alive || !source || (source.kind !== 'planet' && body !== bodies[0])) continue;
    const center = Math.hypot(p.x - body.position[0], p.y - body.position[1], p.z - body.position[2]);
    const gap = center - bodySize(source.radius);
    if (!best || gap < best.gap) best = { id: body.id, gap };
  }
  return best;
}
