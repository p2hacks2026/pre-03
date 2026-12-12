import { useEffect, useMemo, type ReactNode } from 'react';
import { CanvasTexture, SRGBColorSpace } from 'three';
import type { CelestialBody } from '../../types';
import type { RoomPoint } from '../../input/hands';
import { UI_FONT } from '../../uiFont';
import { PanelButton, PanelText } from './PanelParts';
import { PanelBackdrop } from './PanelAppearance';
import { usePanelPlacement } from './usePanelPlacement';

export type XrPanelAction = { id?: string; label: string; run: () => void; disabled?: boolean; active?: boolean; icon?: 'home'; destructive?: boolean; compact?: boolean };
export type XrFooterActions = [XrPanelAction] | [XrPanelAction, XrPanelAction];

export function XrFlowPanel({ title, lines = [], actions, footerActions, bodies, children, nameField, palm = null, onClose }: {
  title?: string;
  lines?: string[];
  actions: XrPanelAction[];
  footerActions?: XrFooterActions;
  side?: boolean;
  bodies?: CelestialBody[];
  children?: ReactNode;
  nameField?: { value: string; onPress?: () => void };
  palm?: RoomPoint | null;
  onClose?: () => void;
}) {
  const buttons = actions;
  const footerRow = Math.ceil(buttons.length / 2);
  const rows = footerRow + (footerActions ? 1 : 0);
  const placedButtons = [
    ...buttons.map((action, index) => ({ action, x: index % 2 ? 0.124 : -0.124, row: Math.floor(index / 2) })),
    ...(footerActions?.map((action, index) => ({
      action, x: footerActions.length === 1 ? 0 : index ? 0.124 : -0.124, row: footerRow,
    })) ?? []),
  ];
  const width = 0.53;
  const textRows = lines.reduce((sum, line) => sum + Math.max(1, Math.ceil(Array.from(line).length / 26)), 0);
  const textHeight = textRows ? Math.max(0.045, textRows * 0.027) : 0;
  const previewHeight = bodies?.length ? 0.065 : 0;
  const fieldHeight = nameField ? 0.065 : 0;
  const controlsHeight = children ? 0.095 : 0;
  const headerSpace = title || onClose ? 0.12 : 0.07;
  const height = headerSpace + fieldHeight + textHeight + previewHeight + controlsHeight + rows * 0.07;
  const group = usePanelPlacement(palm, height);
  const fieldY = height / 2 - 0.085;

  return (
    <group ref={group} name="xr-navigation-panel">
      <PanelBackdrop width={width} height={height} />
      {onClose && <PanelButton position={[-width / 2 + 0.044, height / 2 - 0.04]}
        width={0.052} height={0.046} label="×" onPress={onClose} />}
      {title && <PanelText position={[0, height / 2 - 0.04]} width={width - (onClose ? 0.16 : 0.04)} height={0.055}
        lines={[title]} align="center" fontSize={0.024} wrap />}
      {nameField && <group name="名前を入力">
        {nameField.onPress ? <PanelButton position={[0, fieldY]} width={width - 0.05} height={0.05} fontSize={0.019}
          label={nameField.value} onPress={nameField.onPress} active /> :
          <PanelText position={[0, fieldY]} width={width - 0.05} height={0.05} fontSize={0.019}
            lines={[nameField.value]} align="center" background="#2b3550" />}
      </group>}
      {textHeight > 0 && <PanelText position={[0, height / 2 - 0.08 - fieldHeight - textHeight / 2]} width={width - 0.04}
        height={textHeight} lines={lines} align="center" fontSize={0.017} wrap />}
      {children && <group position={[0, height / 2 - 0.155 - fieldHeight - textHeight - previewHeight, 0]}>{children}</group>}
      {bodies?.slice(0, 6).map((body, index) => (
        <mesh key={body.id} position={[(index - (Math.min(6, bodies.length) - 1) / 2) * 0.065, height / 2 - 0.11 - fieldHeight - textHeight, 0.03]}>
          <sphereGeometry args={[index === 0 ? 0.022 : 0.015, 16, 12]} />
          <meshBasicMaterial color={body.color} />
        </mesh>
      ))}
      {placedButtons.map(({ action: { id, label, run, disabled, active, icon, destructive, compact }, x, row }) => (
        <group key={id ?? label} name={label}>
          <PanelButton position={[x, height / 2 - headerSpace - fieldHeight - textHeight - previewHeight - controlsHeight - row * 0.07]}
            width={compact ? 0.075 : 0.23} height={compact ? 0.042 : 0.05}
            label={label} icon={icon} onPress={run} disabled={disabled} active={active} destructive={destructive} />
        </group>
      ))}
    </group>
  );
}

/** 保存完了を一時的に知らせるラベル（薄い黒の背景に白い文字） */
export function XrSavedToast() {
  const group = usePanelPlacement();
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 768;
    canvas.height = 160;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#ffffff';
    ctx.font = `56px ${UI_FONT}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillText('保存されました', canvas.width / 2, canvas.height / 2);
    const t = new CanvasTexture(canvas);
    t.colorSpace = SRGBColorSpace;
    return t;
  }, []);
  useEffect(() => () => texture.dispose(), [texture]);

  return (
    <group ref={group} name="xr-saved-toast">
      <mesh position={[0, 0.08, 0.02]} renderOrder={10}>
        <planeGeometry args={[0.32, 0.067]} />
        <meshBasicMaterial map={texture} transparent depthWrite={false} depthTest={false} />
      </mesh>
    </group>
  );
}
