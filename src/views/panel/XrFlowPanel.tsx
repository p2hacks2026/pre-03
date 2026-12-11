import { useFrame } from '@react-three/fiber';
import { type ReactNode, useMemo, useRef } from 'react';
import { type Group, type Mesh, type MeshBasicMaterial, Vector3 } from 'three';
import { BIG_BANG_DURATION_MS } from '../../config';
import type { CelestialBody } from '../../types';
import { PanelButton, PanelText } from './PanelParts';

export type XrPanelAction = { id?: string; label: string; run: () => void; disabled?: boolean; active?: boolean };

export function XrFlowPanel({ title, lines = [], actions, side = false, bodies, children, nameField }: {
  title: string;
  lines?: string[];
  actions: XrPanelAction[];
  side?: boolean;
  bodies?: CelestialBody[];
  children?: ReactNode;
  nameField?: { value: string; onPress?: () => void };
}) {
  const group = useRef<Group>(null);
  const anchored = useRef(false);
  const eye = useMemo(() => new Vector3(), []);
  const forward = useMemo(() => new Vector3(), []);
  const rows = Math.ceil(actions.length / 2);
  const width = 0.58;
  const textHeight = lines.length ? Math.max(0.045, lines.length * 0.027) : 0;
  const previewHeight = bodies?.length ? 0.065 : 0;
  const fieldHeight = nameField ? 0.065 : 0;
  const height = 0.12 + fieldHeight + textHeight + previewHeight + rows * 0.07;
  const fieldY = height / 2 - 0.085;

  useFrame(({ gl, camera }) => {
    const panel = group.current;
    if (anchored.current || !panel) return;
    const view = gl.xr.isPresenting ? gl.xr.getCamera() : camera;
    view.getWorldPosition(eye);
    view.getWorldDirection(forward);
    forward.y = 0;
    if (forward.lengthSq() < 0.0001) forward.set(0, 0, -1);
    forward.normalize();
    const offset = side ? 0.42 : 0;
    panel.position.copy(eye).addScaledVector(forward, 0.65);
    panel.position.x -= forward.z * offset;
    panel.position.z += forward.x * offset;
    panel.position.y -= side ? 0.27 : 0.16;
    panel.rotation.y = Math.atan2(eye.x - panel.position.x, eye.z - panel.position.z);
    anchored.current = true;
  });

  return (
    <group ref={group} name="xr-navigation-panel">
      <mesh>
        <planeGeometry args={[width, height]} />
        <meshBasicMaterial color="#131c31" transparent opacity={0.95} />
      </mesh>
      <PanelText position={[0, height / 2 - 0.04]} width={width - 0.04} height={0.055} lines={[title]} align="center" fontSize={0.024} />
      {nameField && <group name="名前を入力">
        {nameField.onPress ? <PanelButton position={[0, fieldY]} width={width - 0.05} height={0.05} fontSize={0.019}
          label={nameField.value} onPress={nameField.onPress} active /> :
          <PanelText position={[0, fieldY]} width={width - 0.05} height={0.05} fontSize={0.019}
            lines={[nameField.value]} align="center" background="#2b3550" />}
      </group>}
      {textHeight > 0 && <PanelText position={[0, height / 2 - 0.08 - fieldHeight - textHeight / 2]} width={width - 0.04}
        height={textHeight} lines={lines} align="center" fontSize={0.017} />}
      {children}
      {bodies?.slice(0, 6).map((body, index) => (
        <mesh key={body.id} position={[(index - (Math.min(6, bodies.length) - 1) / 2) * 0.065, height / 2 - 0.11 - textHeight, 0.03]}>
          <sphereGeometry args={[index === 0 ? 0.022 : 0.015, 16, 12]} />
          <meshBasicMaterial color={body.color} />
        </mesh>
      ))}
      {actions.map(({ id, label, run, disabled, active }, index) => (
        <group key={id ?? label} name={label}>
          <PanelButton position={[index % 2 ? 0.137 : -0.137, height / 2 - 0.12 - fieldHeight - textHeight - previewHeight - Math.floor(index / 2) * 0.07]}
            width={0.25} height={0.05} label={label} onPress={run} disabled={disabled} active={active} />
        </group>
      ))}
    </group>
  );
}

export function XrBangLight() {
  const light = useRef<Mesh>(null);
  const material = useRef<MeshBasicMaterial>(null);
  const elapsed = useRef(0);
  useFrame((_, delta) => {
    elapsed.current += delta;
    const progress = Math.min(1, elapsed.current * 1000 / BIG_BANG_DURATION_MS);
    light.current?.scale.setScalar(0.015 + 0.19 * progress);
    if (material.current) material.current.opacity = 0.5 * (1 - progress);
  });
  return <mesh ref={light} position={[0, 0, 0.04]}>
    <sphereGeometry args={[1, 24, 16]} />
    <meshBasicMaterial ref={material} color="#97b5ff" transparent depthWrite={false} />
  </mesh>;
}
