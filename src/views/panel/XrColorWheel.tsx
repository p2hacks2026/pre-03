import type { ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CanvasTexture, Color, SRGBColorSpace, type Mesh } from 'three';
import { useFingerDrag } from './PanelParts';

const radius = 0.082;
const fullTurn = 2 * Math.PI;

// ホイールの角度が色相、中心からの距離が彩度。中心は白になる。
function colorAt(x: number, y: number, color: Color) {
  const hue = ((Math.atan2(y, x) + fullTurn) % fullTurn) / fullTurn;
  const saturation = Math.min(1, Math.hypot(x, y));
  return color.setHSL(hue, saturation / (2 - saturation), 1 - saturation / 2, SRGBColorSpace);
}

function createWheelTexture() {
  const size = 192;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d')!;
  const pixels = context.createImageData(size, size);
  const color = new Color();
  for (let row = 0; row < size; row++) {
    for (let column = 0; column < size; column++) {
      const rgb = colorAt((column + 0.5) * 2 / size - 1, 1 - (row + 0.5) * 2 / size, color).getHex();
      const index = (row * size + column) * 4;
      pixels.data[index] = rgb >> 16;
      pixels.data[index + 1] = (rgb >> 8) & 255;
      pixels.data[index + 2] = rgb & 255;
      pixels.data[index + 3] = 255;
    }
  }
  context.putImageData(pixels, 0, 0);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

export function XrColorWheel({ color, disabled, onChange }: {
  color: string;
  disabled: boolean;
  onChange: (color: string) => void;
}) {
  const texture = useMemo(createWheelTexture, []);
  useEffect(() => () => texture.dispose(), [texture]);
  const [preview, setPreview] = useState<string | null>(null);
  const dragging = useRef(false);
  const appliedOnRelease = useRef(false);
  const shownColor = preview ?? color;
  const { h, s, l } = new Color(shownColor).getHSL({ h: 0, s: 0, l: 0 }, SRGBColorSpace);
  const chroma = (1 - Math.abs(2 * l - 1)) * s;
  const brightness = l + chroma / 2;
  const distance = brightness > 0 ? radius * chroma / brightness : 0;

  /** 輪の上の位置（中心が 0、m）の色 */
  function colorOf(x: number, y: number) {
    return '#' + colorAt(x / radius, y / radius, new Color()).getHexString();
  }
  function read(event: ThreeEvent<PointerEvent | MouseEvent>) {
    const point = event.object.worldToLocal(event.point.clone());
    return colorOf(point.x, point.y);
  }
  // 指でなぞっても色を選べる（光線でつまむのと同じ。離したときの色に決める）
  const wheel = useRef<Mesh>(null);
  useFingerDrag(wheel, radius * 2, radius * 2, {
    onStart: (p) => setPreview(colorOf(p.x, p.y)),
    onMove: (p) => setPreview(colorOf(p.x, p.y)),
    onEnd: (p) => {
      setPreview(null);
      const next = colorOf(p.x, p.y);
      if (next !== color.toLowerCase()) onChange(next);
    },
    onCancel: () => setPreview(null),
  }, !disabled, true);

  function clearPreview() {
    dragging.current = false;
    setPreview(null);
  }

  function apply(event: ThreeEvent<PointerEvent | MouseEvent>) {
    const next = read(event);
    if (next !== color.toLowerCase()) onChange(next);
  }

  return <>
    <mesh ref={wheel} name="カラーホイール"
      onPointerDown={disabled ? undefined : (event) => {
        event.stopPropagation();
        dragging.current = true;
        appliedOnRelease.current = false;
        setPreview(read(event));
      }}
      onPointerMove={disabled ? undefined : (event) => {
        if (dragging.current) setPreview(read(event));
      }}
      onPointerUp={disabled ? undefined : (event) => {
        if (!dragging.current) return;
        event.stopPropagation();
        appliedOnRelease.current = true;
        clearPreview();
        apply(event);
      }}
      onPointerLeave={disabled ? undefined : clearPreview}
      onPointerCancel={disabled ? undefined : clearPreview}
      onClick={disabled ? undefined : (event) => {
        event.stopPropagation();
        if (!appliedOnRelease.current) apply(event);
        appliedOnRelease.current = false;
      }}>
      <circleGeometry args={[radius, 64]} />
      <meshBasicMaterial map={texture} color={disabled ? '#7b8490' : '#ffffff'} toneMapped={false} />
    </mesh>
    {!disabled && <>
      <group position={[distance * Math.cos(h * fullTurn), distance * Math.sin(h * fullTurn), 0.002]}>
        <mesh>
          <ringGeometry args={[0.006, 0.011, 24]} />
          <meshBasicMaterial color="#071324" />
        </mesh>
        <mesh position={[0, 0, 0.001]}>
          <ringGeometry args={[0.007, 0.0095, 24]} />
          <meshBasicMaterial color="#ffffff" />
        </mesh>
      </group>
      <mesh position={[0.127, 0, 0]} name="選択中の色">
        <circleGeometry args={[0.022, 24]} />
        <meshBasicMaterial color={shownColor} toneMapped={false} />
      </mesh>
    </>}
  </>;
}
