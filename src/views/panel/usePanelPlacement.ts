import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import { type Group, Vector3 } from 'three';
import type { RoomPoint } from '../../input/hands';
import { EDIT_PANEL_DROP, EDIT_PANEL_FORWARD, EDIT_PANEL_TILT, editWorkspacePoint, editWorkspaceYaw, updateEditWorkspace } from '../editWorkspace';

const distance = 0.58;
const palmGap = 0.05;
const bodyGap = 0.025;

export const EDITOR_PANEL_WIDTH = 0.37;

/** 編集パネルの真ん中から、右隣に浮かべる天体の真ん中までの距離（m）。viewRadius は天体の見えている半径 */
export function bodyBesidePanelOffset(viewRadius: number): number {
  return viewRadius * 1.2 + bodyGap + EDITOR_PANEL_WIDTH / 2;
}

/** editWorkspace が true のときは、編集パネルとして、体についてくる編集の場所に置く */
export function usePanelPlacement(palm: RoomPoint | null = null, height = 0, editWorkspace = false) {
  const panel = useRef<Group>(null);
  const previous = useRef<{ session: XRSession | null; palm: RoomPoint | null }>(null);
  const position = useRef(new Vector3());
  const eye = useRef(new Vector3());
  const direction = useRef(new Vector3());
  const target = useRef(new Vector3());

  useFrame(({ gl, camera, clock }, delta) => {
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
    } else if (editWorkspace) {
      // 編集パネルは、指で押しやすい胸の前に出し、歩いたり向きを変えたりしたらついてくる（editWorkspace）。
      // 天体は、パネルの右隣に浮かべる（DraftBody が bodyBesidePanelOffset で並べる）
      updateEditWorkspace(view, delta, clock.elapsedTime);
      editWorkspacePoint(0, -EDIT_PANEL_DROP, EDIT_PANEL_FORWARD, target.current);
      yaw = editWorkspaceYaw();
    }
    // 編集パネルだけ、見下ろしたときに目のほうを向くよう上に傾ける
    group.rotation.order = 'YXZ';
    group.rotation.x = editWorkspace && !palm ? -EDIT_PANEL_TILT : 0;

    if (palm || editWorkspace || !previous.current || previous.current.session !== session || previous.current.palm !== palm) {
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
