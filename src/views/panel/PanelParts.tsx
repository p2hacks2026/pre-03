import type { ThreeEvent } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { readableTextColor, usePanelAppearance } from './PanelAppearance';

// 3Dパネルの部品（ボタンと文字）。AR・VR の中では HTML が見えないので、文字をキャンバスに描いて板に貼る。
// ボタンは @react-three/xr の指（人差し指で押す）・手の光線（つまむ）・PC のマウスのどれでも押せる（onClick）。

/** 1m あたりのキャンバスの画素数。文字がにじまない程度に細かく */
const PIXELS_PER_METER = 2400;

/** 同じ押し方で2回押されないように（指で押すと光線のクリックも重なることがあるため）、この秒数は次を受け付けない */
const PRESS_COOLDOWN_MS = 300;

type TextStyle = {
  background: string;
  color: string;
  /** 文字の高さ（m） */
  fontSize: number;
  align: 'left' | 'center';
  wrap?: boolean;
  cutCorners?: boolean;
  selected?: boolean;
  icon?: 'home';
};

/** キャンバスの横幅に収まるように文字を折り返す */
function wrapLines(ctx: CanvasRenderingContext2D, lines: string[], maxWidth: number): string[] {
  const wrapped: string[] = [];
  for (const raw of lines) {
    if (!raw) {
      wrapped.push('');
      continue;
    }
    let current = '';
    for (const ch of raw) {
      const next = current + ch;
      if (current && ctx.measureText(next).width > maxWidth) {
        wrapped.push(current);
        current = ch;
      } else {
        current = next;
      }
    }
    if (current) wrapped.push(current);
  }
  return wrapped;
}

function useTextTexture(lines: string[], width: number, height: number, style: TextStyle) {
  const key = lines.join('\n');
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * PIXELS_PER_METER);
    canvas.height = Math.round(height * PIXELS_PER_METER);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = style.background;
    if (style.cutCorners) {
      const w = canvas.width;
      const h = canvas.height;
      const cut = Math.round(Math.min(w, h) * 0.16);
      ctx.beginPath();
      ctx.moveTo(cut, 0);
      ctx.lineTo(w - cut, 0);
      ctx.lineTo(w, cut);
      ctx.lineTo(w, h - cut);
      ctx.lineTo(w - cut, h);
      ctx.lineTo(cut, h);
      ctx.lineTo(0, h - cut);
      ctx.lineTo(0, cut);
      ctx.closePath();
      ctx.fill();
      if (style.selected) {
        ctx.save();
        ctx.clip();
        ctx.lineWidth = 10;
        ctx.strokeStyle = '#fff1a6';
        ctx.stroke();
        ctx.restore();
      }
    } else ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = style.color;
    const fontPx = style.fontSize * PIXELS_PER_METER;
    ctx.font = `${fontPx}px sans-serif`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = style.align;
    const pad = fontPx * 0.4;
    const displayLines = style.wrap ? wrapLines(ctx, lines, canvas.width - pad * 2) : lines;
    const x = style.align === 'center' ? canvas.width / 2 : pad;
    const lineHeight = fontPx * 1.3;
    const top = canvas.height / 2 - (lineHeight * (displayLines.length - 1)) / 2;
    if (style.icon === 'home') {
      const half = canvas.height * 0.27;
      ctx.save();
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.scale(half, half);
      ctx.beginPath();
      ctx.moveTo(-1, -0.08);
      ctx.lineTo(0, -1);
      ctx.lineTo(1, -0.08);
      ctx.lineTo(0.73, -0.08);
      ctx.lineTo(0.73, 0.9);
      ctx.lineTo(0.25, 0.9);
      ctx.lineTo(0.25, 0.25);
      ctx.lineTo(-0.25, 0.25);
      ctx.lineTo(-0.25, 0.9);
      ctx.lineTo(-0.73, 0.9);
      ctx.lineTo(-0.73, -0.08);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    } else {
      displayLines.forEach((line, i) => ctx.fillText(line, x, top + i * lineHeight));
    }
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, width, height, style.background, style.color, style.fontSize, style.align, style.wrap, style.cutCorners, style.selected, style.icon]);
  useEffect(() => () => texture.dispose(), [texture]);
  return texture;
}

type ButtonProps = {
  position: [number, number];
  width: number;
  height?: number;
  label: string;
  icon?: 'home';
  fontSize?: number;
  /** ボタンの色。色を選ぶボタンは、その色にする */
  color?: string;
  textColor?: string;
  /** 今選ばれている（枠を付ける） */
  active?: boolean;
  disabled?: boolean;
  onPress: () => void;
};

/** 押せるボタン */
export function PanelButton({
  position,
  width,
  height = 0.04,
  label,
  icon,
  fontSize = height * 0.5,
  color = '#86caff',
  textColor,
  active = false,
  disabled = false,
  onPress,
}: ButtonProps) {
  const [hover, setHover] = useState(false);
  const lastPressAt = useRef(-Infinity);
  const [pressed, setPressed] = useState(false);
  const { light } = usePanelAppearance();
  const background = disabled ? (light ? '#829ab1' : '#334b61') : pressed ? '#167aa9' : hover ? lighten(color) : color;
  const texture = useTextTexture([label], width, height, {
    background,
    color: textColor ?? readableTextColor(background),
    fontSize,
    align: 'center',
    cutCorners: true,
    selected: active,
    icon,
  });

  const press = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (disabled) return;
    const now = performance.now();
    if (now - lastPressAt.current < PRESS_COOLDOWN_MS) return;
    lastPressAt.current = now;
    onPress();
  };

  return (
    <group name={icon ? label : undefined} position={[position[0], position[1], 0.004]}>
      <mesh
        onClick={press}
        onPointerEnter={() => setHover(true)}
        onPointerDown={() => { if (!disabled) setPressed(true); }}
        onPointerUp={() => setPressed(false)}
        onPointerLeave={() => { setHover(false); setPressed(false); }}
      >
        <planeGeometry args={[width, height]} />
        <meshBasicMaterial map={texture} transparent alphaTest={0.01} />
      </mesh>
    </group>
  );
}

type TextProps = {
  position: [number, number];
  width: number;
  height: number;
  lines: string[];
  fontSize?: number;
  align?: 'left' | 'center';
  background?: string;
  wrap?: boolean;
};

/** 文字だけの板 */
export function PanelText({ position, width, height, lines, fontSize = 0.016, align = 'left', background = '#00000000', wrap = false }: TextProps) {
  const { text } = usePanelAppearance();
  const texture = useTextTexture(lines, width, height, { background, color: background === '#00000000' ? text : readableTextColor(background), fontSize, align, wrap });
  return (
    <mesh position={[position[0], position[1], 0.003]}>
      <planeGeometry args={[width, height]} />
      <meshBasicMaterial map={texture} transparent />
    </mesh>
  );
}

/** 色を少し明るくする（指を近づけたとき） */
function lighten(color: string): string {
  return '#' + new THREE.Color(color).lerp(new THREE.Color('#ffffff'), 0.25).getHexString();
}
