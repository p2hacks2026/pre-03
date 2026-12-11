import { useFrame } from '@react-three/fiber';
import { useRef, type RefObject } from 'react';
import { type Group, Vector3 } from 'three';
import type { RoomPoint } from '../../input/hands';

const distance = 0.58;
const palmGap = 0.05;
const bodyGap = 0.025;

export type BodyPanelAnchor = {
  group: RefObject<Group | null>;
  radius: number;
  panelWidth: number;
};

export const EDITOR_PANEL_WIDTH = 0.37;

export function usePanelPlacement(palm: RoomPoint | null = null, height = 0, besideBody?: BodyPanelAnchor, panelRef?: RefObject<Group | null>) {
  const localPanel = useRef<Group>(null);
  const panel = panelRef ?? localPanel;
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
    target.current.y = eye.current.y - 0.07;
    let yaw = Math.atan2(-forward.x, -forward.z);

    if (palm) {
      target.current.set(palm.x, palm.y + palmGap + height / 2, palm.z);
      yaw = Math.atan2(eye.current.x - palm.x, eye.current.z - palm.z);
    } else if (besideBody?.group.current) {
      besideBody.group.current.getWorldPosition(target.current);
      direction.current.subVectors(eye.current, target.current).setY(0);
      if (direction.current.lengthSq() < 0.0001) direction.current.set(Math.sin(yaw), 0, Math.cos(yaw));
      direction.current.normalize();
      const offset = besideBody.radius + bodyGap + besideBody.panelWidth / 2;
      // 天体の正面から見た左に、天体とパネルの端が重ならない間隔で並べる。
      target.current.x -= direction.current.z * offset;
      target.current.z += direction.current.x * offset;
      yaw = Math.atan2(direction.current.x, direction.current.z);
    }

    if (palm || besideBody || !previous.current || previous.current.session !== session || previous.current.palm !== palm) {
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
