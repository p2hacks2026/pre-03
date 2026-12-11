import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import { Group, Vector3 } from 'three';
import type { RoomPoint } from '../../input/hands';

const distance = 0.58;
const palmGap = 0.05;
const sessionHeights = new WeakMap<XRSession, number>();

export function usePanelPlacement(palm: RoomPoint | null = null, height = 0) {
  const panel = useRef<Group>(null);
  const previous = useRef<{ session: XRSession | null; palm: RoomPoint | null }>(null);
  const position = useRef(new Vector3());
  const eye = useRef(new Vector3());
  const direction = useRef(new Vector3());
  const target = useRef(new Vector3());

  useFrame(({ gl, camera }, delta) => {
    const group = panel.current;
    if (!group?.parent) return;
    const session = gl.xr.getSession();
    const view = session ? gl.xr.getCamera() : camera;
    if (session && !gl.xr.isPresenting) return;

    view.getWorldPosition(eye.current);
    view.getWorldDirection(direction.current);
    direction.current.y = 0;
    if (direction.current.lengthSq() < 0.0001) direction.current.set(0, 0, -1);
    direction.current.normalize();
    const forward = direction.current;
    target.current.copy(eye.current).addScaledVector(forward, distance);
    const eyeHeight = eye.current.y - 0.07;
    const centerHeight = session ? sessionHeights.get(session) ?? eyeHeight : eyeHeight;
    if (session) sessionHeights.set(session, centerHeight);
    target.current.y = centerHeight;
    let yaw = Math.atan2(-forward.x, -forward.z);

    if (palm) {
      target.current.set(palm.x, palm.y + palmGap + height / 2, palm.z);
      yaw = Math.atan2(eye.current.x - palm.x, eye.current.z - palm.z);
    }

    if (palm || !previous.current || previous.current.session !== session || previous.current.palm !== palm) {
      previous.current = { session, palm };
      position.current.copy(target.current);
      group.rotation.y = yaw;
    } else {
      const blend = 1 - Math.exp(-12 * delta);
      position.current.lerp(target.current, blend);
      const difference = yaw - group.rotation.y;
      group.rotation.y += Math.atan2(Math.sin(difference), Math.cos(difference)) * blend;
    }
    group.parent.worldToLocal(group.position.copy(position.current));
  });

  return panel;
}
