import { useFrame } from '@react-three/fiber';
import { type ReactNode, useRef } from 'react';
import { type Mesh, type MeshBasicMaterial } from 'three';
import { BIG_BANG_DURATION_MS } from '../../config';
import type { CelestialBody } from '../../types';
import { PanelButton, PanelText } from './PanelParts';
import { PanelBackdrop, usePanelAppearance } from './PanelAppearance';
import { usePanelPlacement } from './usePanelPlacement';

export type XrPanelAction = { id?: string; label: string; run: () => void; disabled?: boolean; active?: boolean; icon?: 'home' };

export function XrFlowPanel({ title, lines = [], actions, footerActions, bodies, children, nameField, adjustAppearance = false }: {
  title: string;
  lines?: string[];
  actions: XrPanelAction[];
  footerActions?: [XrPanelAction, XrPanelAction];
  side?: boolean;
  bodies?: CelestialBody[];
  children?: ReactNode;
  adjustAppearance?: boolean;
  nameField?: { value: string; onPress?: () => void };
}) {
  const group = usePanelPlacement();
  const { light, toggle } = usePanelAppearance();
  const buttons: XrPanelAction[] = adjustAppearance ? [...actions, { label: light ? '明るい部屋向け' : '暗い部屋向け', run: toggle }] : actions;
  const footerRow = Math.ceil(buttons.length / 2);
  const rows = footerRow + (footerActions ? 1 : 0);
  const placedButtons = [...buttons.map((action, index) => ({ action, column: index % 2, row: Math.floor(index / 2) })),
    ...(footerActions?.map((action, column) => ({ action, column, row: footerRow })) ?? [])];
  const width = 0.53;
  const textRows = lines.reduce((sum, line) => sum + Math.max(1, Math.ceil(Array.from(line).length / 26)), 0);
  const textHeight = textRows ? Math.max(0.045, textRows * 0.027) : 0;
  const previewHeight = bodies?.length ? 0.065 : 0;
  const fieldHeight = nameField ? 0.065 : 0;
  const height = 0.12 + fieldHeight + textHeight + previewHeight + rows * 0.07;
  const fieldY = height / 2 - 0.085;

  return (
    <group ref={group} name="xr-navigation-panel">
      <PanelBackdrop width={width} height={height} />
      <PanelText position={[0, height / 2 - 0.04]} width={width - 0.04} height={0.055} lines={[title]} align="center" fontSize={0.024} wrap />
      {nameField && <group name="名前を入力">
        {nameField.onPress ? <PanelButton position={[0, fieldY]} width={width - 0.05} height={0.05} fontSize={0.019}
          label={nameField.value} onPress={nameField.onPress} active /> :
          <PanelText position={[0, fieldY]} width={width - 0.05} height={0.05} fontSize={0.019}
            lines={[nameField.value]} align="center" background="#2b3550" />}
      </group>}
      {textHeight > 0 && <PanelText position={[0, height / 2 - 0.08 - fieldHeight - textHeight / 2]} width={width - 0.04}
        height={textHeight} lines={lines} align="center" fontSize={0.017} wrap />}
      {children}
      {bodies?.slice(0, 6).map((body, index) => (
        <mesh key={body.id} position={[(index - (Math.min(6, bodies.length) - 1) / 2) * 0.065, height / 2 - 0.11 - fieldHeight - textHeight, 0.03]}>
          <sphereGeometry args={[index === 0 ? 0.022 : 0.015, 16, 12]} />
          <meshBasicMaterial color={body.color} />
        </mesh>
      ))}
      {placedButtons.map(({ action: { id, label, run, disabled, active, icon }, column, row }) => (
        <group key={id ?? label} name={label}>
          <PanelButton position={[column ? 0.124 : -0.124, height / 2 - 0.12 - fieldHeight - textHeight - previewHeight - row * 0.07]}
            width={0.23} height={0.05} label={label} icon={icon} onPress={run} disabled={disabled} active={active} />
        </group>
      ))}
    </group>
  );
}

export function XrBangLight() {
  const anchor = usePanelPlacement();
  const light = useRef<Mesh>(null);
  const material = useRef<MeshBasicMaterial>(null);
  const elapsed = useRef(0);
  useFrame((_, delta) => {
    elapsed.current += delta;
    const progress = Math.min(1, elapsed.current * 1000 / BIG_BANG_DURATION_MS);
    light.current?.scale.setScalar(0.015 + 0.19 * progress);
    if (material.current) material.current.opacity = 0.5 * (1 - progress);
  });
  return <group ref={anchor} name="xr-big-bang">
    <mesh ref={light} scale={0.015} position={[0, 0, 0.04]}>
      <sphereGeometry args={[1, 24, 16]} />
      <meshBasicMaterial ref={material} color="#97b5ff" transparent depthWrite={false} />
    </mesh>
  </group>;
}
