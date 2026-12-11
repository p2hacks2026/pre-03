import { useFrame } from '@react-three/fiber';
import { useEffect, useRef, type RefObject } from 'react';
import { Matrix4, Shape, Vector3, type Group } from 'three';
import { toMeters } from '../config';
import type { SimulationState } from '../physics/simulation';
import type { SimEvent } from '../types';

const ALERT_SECONDS = 4;
const EDGE_INSET = 30;

const arrowShape = new Shape()
  .moveTo(-0.029, -0.004).lineTo(-0.01, -0.004).lineTo(-0.01, -0.013)
  .lineTo(0.01, 0).lineTo(-0.01, 0.013).lineTo(-0.01, 0.004)
  .lineTo(-0.029, 0.004).closePath();

/** カメラ座標から、視界外なら画面に沿った方向、視界内なら null を返す。 */
export function offscreenDirection(point: Vector3, projection: Matrix4, projected: Vector3) {
  const { x, y, z } = point;
  if (z < 0) {
    projected.copy(point).applyMatrix4(projection);
    if (Math.abs(projected.x) <= 1 && Math.abs(projected.y) <= 1 &&
        projected.z >= -1 && projected.z <= 1) return null;
    return projected;
  }
  // 背後では透視除算による左右・上下の反転を避ける。
  return projected.set(x * projection.elements[0], y * projection.elements[5], 0);
}

type Props = {
  simRef: RefObject<SimulationState>;
  overlayRef: RefObject<HTMLAnchorElement | null>;
};

export function OffscreenAlert({ simRef, overlayRef }: Props) {
  const anchor = useRef<Group>(null);
  const hud = useRef<Group>(null);
  const arrow = useRef<Group>(null);
  const previous = useRef({ first: simRef.current.events[0], count: simRef.current.events.length });
  const pending = useRef<{ event: SimEvent; expires: number }[]>([]);
  const scratch = useRef({
    toCamera: new Matrix4(),
    worldToAnchor: new Matrix4(),
    point: new Vector3(),
    projected: new Vector3(),
  }).current;

  useEffect(() => {
    const overlay = overlayRef.current;
    return () => {
      if (overlay) overlay.hidden = true;
    };
  }, [overlayRef]);

  useFrame(({ camera, gl, size, clock }) => {
    const overlay = overlayRef.current;
    if (!anchor.current || !hud.current || !arrow.current) return;

    const events = simRef.current.events;
    const cursor = previous.current;
    if (cursor.count > events.length || (cursor.count > 0 && cursor.first !== events[0])) {
      pending.current = [];
      cursor.count = 0;
    }
    cursor.first = events[0];

    let angle: number | undefined;
    if (cursor.count < events.length || pending.current.length > 0) {
      const inXr = gl.xr.isPresenting;
      const view = inXr ? gl.xr.getCamera() : camera;
      if (!inXr) view.updateWorldMatrix(true, false);
      anchor.current.updateWorldMatrix(true, false);
      scratch.toCamera.copy(view.matrixWorld).invert().multiply(anchor.current.matrixWorld);

      const now = clock.elapsedTime;
      const aspect = inXr
        ? view.projectionMatrix.elements[5] / view.projectionMatrix.elements[0]
        : size.width / Math.max(1, size.height);
      const getAngle = ({ position: [x, y, z] }: SimEvent) => {
        scratch.point.set(toMeters(x), toMeters(y), toMeters(z)).applyMatrix4(scratch.toCamera);
        const direction = offscreenDirection(scratch.point, view.projectionMatrix, scratch.projected);
        if (!direction) return undefined;
        // 真後ろは左右どちらに振り向いてもよいので右に案内する。
        if (Math.hypot(direction.x, direction.y) < 1e-6) return 0;
        return Math.atan2(direction.y, direction.x * aspect);
      };

      for (let index = cursor.count; index < events.length; index++) {
        pending.current.push({ event: events[index], expires: now + ALERT_SECONDS });
      }
      cursor.count = events.length;
      pending.current = pending.current.filter(({ event, expires }) => {
        if (now >= expires) return false;
        const nextAngle = getAngle(event);
        if (nextAngle === undefined) return false;
        angle = nextAngle;
        return true;
      });

      if (inXr && angle !== undefined) {
        scratch.worldToAnchor.copy(anchor.current.matrixWorld).invert();
        hud.current.matrix.multiplyMatrices(scratch.worldToAnchor, view.matrixWorld);
        hud.current.matrixWorldNeedsUpdate = true;
        arrow.current.rotation.z = angle;
      }
    }

    hud.current.visible = gl.xr.isPresenting && angle !== undefined;
    if (!overlay) return;
    overlay.hidden = gl.xr.isPresenting || angle === undefined;
    if (overlay.hidden || angle === undefined) return;

    const x = Math.cos(angle);
    const y = -Math.sin(angle);
    const distance = Math.min(
      Math.max(0, size.width / 2 - EDGE_INSET) / Math.abs(x),
      Math.max(0, size.height / 2 - EDGE_INSET) / Math.abs(y),
    );
    overlay.style.left = `${size.width / 2 + x * distance}px`;
    overlay.style.top = `${size.height / 2 + y * distance}px`;
    overlay.style.setProperty('--alert-angle', `${-angle}rad`);
  });

  return (
    <group ref={anchor}>
      <group ref={hud} matrixAutoUpdate={false} visible={false}>
        <group position={[0, -0.19, -0.65]}>
          <mesh renderOrder={20}>
            <circleGeometry args={[0.057, 24]} />
            <meshBasicMaterial color="#172540" depthTest={false} depthWrite={false} toneMapped={false} />
          </mesh>
          <group ref={arrow} position={[-0.015, 0, 0.001]}>
            <mesh position={[0.01, 0, 0]} renderOrder={21}>
              <shapeGeometry args={[arrowShape]} />
              <meshBasicMaterial color="#ffce66" depthTest={false} depthWrite={false} toneMapped={false} />
            </mesh>
          </group>
          <mesh position={[0.027, 0.008, 0.001]} renderOrder={21}>
            <planeGeometry args={[0.006, 0.019]} />
            <meshBasicMaterial color="#ffce66" depthTest={false} depthWrite={false} toneMapped={false} />
          </mesh>
          <mesh position={[0.027, -0.009, 0.001]} renderOrder={21}>
            <circleGeometry args={[0.004, 12]} />
            <meshBasicMaterial color="#ffce66" depthTest={false} depthWrite={false} toneMapped={false} />
          </mesh>
        </group>
      </group>
    </group>
  );
}
