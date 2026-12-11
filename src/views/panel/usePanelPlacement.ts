import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import { Group, Vector3 } from 'three';

type Placement = 'front' | 'front-left' | 'left-fixed';
const distance = 0.58;
const leftOffset = 0.49;
const sessionHeights = new WeakMap<XRSession, number>();
const fixedPanels = new WeakMap<XRSession, { position: Vector3; yaw: number }>();

export function usePanelPlacement(placement: Placement) {
  const panel = useRef<Group>(null);
  const previous = useRef<{ session: XRSession | null; placement: Placement }>(null);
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
    const offset = placement === 'front' ? 0 : leftOffset;
    target.current.copy(eye.current).addScaledVector(forward, placement === 'front' ? distance : 0.44);
    target.current.x += forward.z * offset;
    target.current.z -= forward.x * offset;
    // 中心を目線より少し下にそろえ、さらに下にある主星と重なりにくくする。
    const height = eye.current.y - 0.07;
    const centerHeight = session ? sessionHeights.get(session) ?? height : height;
    if (session) sessionHeights.set(session, centerHeight);
    target.current.y = centerHeight;
    let yaw = Math.atan2(-forward.x, -forward.z);

    if (placement === 'left-fixed' && session) {
      let fixed = fixedPanels.get(session);
      if (!fixed) {
        fixed = { position: target.current.clone(), yaw };
        fixedPanels.set(session, fixed);
      }
      target.current.copy(fixed.position);
      yaw = fixed.yaw;
    }

    if (!previous.current || previous.current.session !== session || previous.current.placement !== placement) {
      previous.current = { session, placement };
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
