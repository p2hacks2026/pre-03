import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { createContext, useContext, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import * as THREE from 'three';
import type { Handedness, Hands } from '../../input/hands';
import { UI_FONT } from '../../uiFont';
import { reportFingerPush } from '../PushStopHand';
import { HolographicButtonFrame, HOLOGRAPHIC_CORNER_RATIO } from './HolographicButtonFrame';
import { readableTextColor, usePanelAppearance } from './PanelAppearance';

// 3Dパネルの部品（ボタンと文字）。AR・VR の中では HTML が見えないので、文字をキャンバスに描いて板に貼る。
// ボタンは @react-three/xr の指（人差し指で押す）・手の光線（つまむ）・PC のマウスのどれでも押せる（onClick）。

/** 1m あたりのキャンバスの画素数。文字がにじまない程度に細かく */
const PIXELS_PER_METER = 2400;

/**
 * 指で触れて押すための手の状態（#42 の hands）。App が FingerTouchContext で渡す。
 * @react-three/xr の指のポインターだけでは、Quest で触れても押せないことがあったので、指先の位置で自分でも判定する。
 */
export const FingerTouchContext = createContext<Hands | null>(null);

/** 指先がボタンの面からこの距離（m）より手前に入ったら、押したとみなす（少し奥まで入っても押したまま） */
const TOUCH_PRESS_DEPTH = 0.01;
/** 指先がボタンの正面で、面からこの距離（m）より手前に離れたら、次に押せるようにする。面の奥にこの距離より入ったら、押せないようにする */
const TOUCH_RELEASE_DEPTH = 0.03;
/**
 * なぞる操作（useFingerDrag）で、値を動かす指先の面からの距離（m）。面に当たった感触がないので、なぞる途中で少し浮いても動くようにする。
 * これより手前（TOUCH_RELEASE_DEPTH まで）は、離していく途中として値を止める
 */
const TOUCH_DRAG_DEPTH = 0.02;
/** 次に押せるようにする「正面」の広さ。ボタンの縁から、この幅（m）だけ外まで（斜めから近づいても押せるように） */
const TOUCH_ARM_MARGIN = 0.02;
/** 指先が面のすぐ前（この距離 m 以内）にあれば、近づいている印にボタンを明るくする */
const TOUCH_HOVER_DEPTH = 0.05;
/** ボタンの縁から、この幅（m）だけ外でも当たりにする（指先の位置の揺れのぶん） */
const TOUCH_MARGIN = 0.005;
const SIDES: Handedness[] = ['left', 'right'];

/** 同じ押し方で2回押されないように（指で押すと光線のクリックも重なることがあるため）、この秒数は次を受け付けない */
const PRESS_COOLDOWN_MS = 300;

type TextStyle = {
  background: string;
  color: string;
  /** 文字の高さ（m） */
  fontSize: number;
  align: 'left' | 'center';
  wrap?: boolean | 'balance';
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

const NO_LINE_START = /^[。、，．！？!?：；・）］｝」』】〉》”’]/u;
const NO_LINE_END = /[（［｛「『【〈《“‘]$/u;

/** 禁則を守り、同じ行数で収まる中で各行の文字数の差が小さい改行を選ぶ。 */
function balanceLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const chars = Array.from(text);
  const layouts: Array<{ rows: number; score: number; previous: number; line: string } | undefined> = [
    { rows: 0, score: 0, previous: 0, line: '' },
  ];
  for (let start = 0; start < chars.length; start++) {
    const layout = layouts[start];
    if (!layout) continue;
    for (let end = start + 1; end <= chars.length; end++) {
      const line = chars.slice(start, end).join('');
      if (ctx.measureText(line).width > maxWidth) break;
      if (end < chars.length && (NO_LINE_START.test(chars[end]) || NO_LINE_END.test(line))) continue;
      const rows = layout.rows + 1;
      const score = layout.score + (end - start) ** 2;
      const current = layouts[end];
      if (!current || rows < current.rows || (rows === current.rows && score < current.score)) {
        layouts[end] = { rows, score, previous: start, line };
      }
    }
  }
  if (!layouts[chars.length]) return wrapLines(ctx, [text], maxWidth);
  const lines: string[] = [];
  for (let row = layouts[chars.length]; row && row.rows > 0; row = layouts[row.previous]) {
    lines.push(row.line);
  }
  return lines.reverse();
}

function useTextTexture(lines: string[], width: number, height: number, style: TextStyle) {
  const key = lines.join('\n');
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * PIXELS_PER_METER);
    canvas.height = Math.round(height * PIXELS_PER_METER);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = style.background;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = style.color;
    const fontPx = style.fontSize * PIXELS_PER_METER;
    if (style.background === '#00000000') {
      ctx.shadowColor = style.color === '#091a32' || style.color === '#3b4f67' ? '#ffffff' : '#000000';
      ctx.shadowBlur = fontPx * 0.13;
    }
    ctx.font = `${fontPx}px ${UI_FONT}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = style.align;
    const pad = fontPx * 0.4;
    const maxWidth = canvas.width - pad * 2;
    const displayLines = style.wrap === 'balance'
      ? lines.flatMap((line) => balanceLines(ctx, line, maxWidth))
      : style.wrap ? wrapLines(ctx, lines, maxWidth) : lines;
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
  }, [key, width, height, style.background, style.color, style.fontSize, style.align, style.wrap, style.icon]);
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
  destructive?: boolean;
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
  destructive = false,
  active = false,
  disabled = false,
  onPress,
}: ButtonProps) {
  const [hover, setHover] = useState(false);
  const hands = useContext(FingerTouchContext);
  const plane = useRef<THREE.Mesh>(null);
  /**
   * 指先で押せる状態か（左右それぞれ）。ボタンの正面で面から離れているのを見たときだけ押せるようにし、押したら、また正面で離れるまで押さない。
   * 正面の外（横）に出た・面の奥に入った・手を見失ったときも押せなくする（横や裏から入ったり、裏で手が見え直したりしたとき押さないように）
   */
  const armed = useRef<Record<Handedness, boolean>>({ left: false, right: false });
  // 前のフレームで見えていたか（出たばかりかを知るため）
  const shown = useRef(false);
  const fingerHover = useRef(false);
  const local = useRef(new THREE.Vector3());
  const tipWorld = useRef(new THREE.Vector3());
  const surface = useRef(new THREE.Vector3());
  // 押した時刻。出た時刻から数えるので、出たばかりのボタンは PRESS_COOLDOWN_MS のあいだ押せない
  // （押して画面が切り替わったとき、同じ場所に出た別のボタンまで続けて押されないように）
  const lastPressAt = useRef(performance.now());
  const [pressed, setPressed] = useState(false);
  const { light, text } = usePanelAppearance();
  const glowColor = destructive ? '#f995a2' : '#65eaff';
  const glowIntensity = disabled ? 0.32 : pressed || active ? 1 : hover ? 0.9 : 0.72;
  const cornerCut = Math.min(height * HOLOGRAPHIC_CORNER_RATIO, width / 2);
  const texture = useTextTexture([label], width, height, {
    background: '#00000000',
    color: disabled ? (light ? '#3b4f67' : '#91a9c4') : text,
    fontSize,
    align: 'center',
    icon,
  });

  /** 押す。待ち時間の中などで受け付けなかったら false */
  const pressNow = (): boolean => {
    if (disabled) return false;
    const now = performance.now();
    if (now - lastPressAt.current < PRESS_COOLDOWN_MS) return false;
    lastPressAt.current = now;
    onPress();
    return true;
  };

  const press = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    pressNow();
  };

  // 指先で触れて押す：人差し指の先をボタンの面の座標に直し、面の範囲の中で、前から面に触れたら押す
  useFrame(() => {
    const mesh = plane.current;
    if (!hands || !mesh || !shownInWorld(mesh)) {
      shown.current = false;
      // 隠れたら、指を近づけたときの明るさも消す（次に出たとき残らないように）
      if (fingerHover.current) {
        fingerHover.current = false;
        setHover(false);
      }
      return;
    }
    // 出たばかりのボタンは、指先がいったん正面で離れてから押せる（手の上にパネルが出たとき、そのまま押してしまわないように）
    if (!shown.current) {
      shown.current = true;
      armed.current.left = false;
      armed.current.right = false;
    }
    mesh.updateWorldMatrix(true, false);
    let near = false;
    for (const side of SIDES) {
      const tip = hands[side].visible ? hands[side].indexTip : null;
      if (!tip) {
        armed.current[side] = false;
        continue;
      }
      const p = mesh.worldToLocal(local.current.set(tip.x, tip.y, tip.z));
      const inside = Math.abs(p.x) <= width / 2 + TOUCH_MARGIN && Math.abs(p.y) <= height / 2 + TOUCH_MARGIN;
      const inFront = Math.abs(p.x) <= width / 2 + TOUCH_ARM_MARGIN && Math.abs(p.y) <= height / 2 + TOUCH_ARM_MARGIN;
      if (!inFront || p.z < -TOUCH_RELEASE_DEPTH) {
        armed.current[side] = false;
      } else if (disabled && p.z <= TOUCH_RELEASE_DEPTH) {
        // 押せないボタンに触れた：押せるようになっても、そのまま押さない（一度正面で離れてから）
        armed.current[side] = false;
      } else if (p.z > TOUCH_RELEASE_DEPTH) {
        armed.current[side] = true;
      } else if (armed.current[side] && inside && p.z < TOUCH_PRESS_DEPTH && pressNow()) {
        // 受け付けなかったとき（待ち時間の中）は押せるままにして、待ち時間が過ぎたら押す
        armed.current[side] = false;
      }
      if (inside && p.z < TOUCH_HOVER_DEPTH && p.z > -TOUCH_RELEASE_DEPTH) near = true;
      // 指先が面より奥に入っていたら、見えている手を面まで戻すように知らせる（PushStopHand）
      if (inside && p.z < 0) {
        mesh.localToWorld(surface.current.set(p.x, p.y, 0));
        reportFingerPush(side, surface.current.sub(tipWorld.current.set(tip.x, tip.y, tip.z)));
      }
    }
    if (near !== fingerHover.current) {
      fingerHover.current = near;
      setHover(near);
    }
  });

  return (
    <group name={icon ? label : undefined} position={[position[0], position[1], 0.004]}>
      <mesh
        ref={plane}
        onClick={press}
        onPointerEnter={() => setHover(true)}
        onPointerDown={() => { if (!disabled) setPressed(true); }}
        onPointerUp={() => setPressed(false)}
        onPointerLeave={() => { setHover(false); setPressed(false); }}
      >
        <planeGeometry args={[width, height]} />
        <meshBasicMaterial map={texture} transparent alphaTest={0.01} toneMapped={false} />
      </mesh>
      <HolographicButtonFrame width={width} height={height} cornerCut={cornerCut} color={glowColor} intensity={glowIntensity} />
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
  wrap?: boolean | 'balance';
};

/** 文字だけの板 */
export function PanelText({ position, width, height, lines, fontSize = 0.016, align = 'left', background = '#00000000', wrap = false }: TextProps) {
  const { text } = usePanelAppearance();
  const texture = useTextTexture(lines, width, height, { background, color: background === '#00000000' ? text : readableTextColor(background), fontSize, align, wrap });
  return (
    <mesh position={[position[0], position[1], 0.003]}>
      <planeGeometry args={[width, height]} />
      <meshBasicMaterial map={texture} transparent toneMapped={false} />
    </mesh>
  );
}

/** 自分と親がすべて表示されているか（隠れているパネルのボタンは、指で触れても押さない） */
/** 指でなぞる操作に渡す、面の上の位置（面の中心が原点。x が右、y が上、m） */
export type FingerDragHandlers = {
  onStart?: (point: THREE.Vector3) => void;
  onMove?: (point: THREE.Vector3) => void;
  /** 指を離した（面から手前に戻した）とき。手を見失った・面が隠れた・範囲の外へ大きく出たときは onCancel */
  onEnd?: (point: THREE.Vector3) => void;
  onCancel?: () => void;
};

/**
 * 人差し指の先で面に触れて、なぞる操作（スライダー・色の輪）。ボタン（PanelButton）と同じく、
 * 正面で面から離れているのを見てから、面に触れたら始め（onStart）、触れたまま動かすと onMove、面から手前に離すと onEnd。
 * mesh は平らな面（planeGeometry・circleGeometry）で、width・height はその範囲（m）。round なら丸い面（色の輪）として、丸の中に触れたときだけ始める。
 * 値を動かすのは、指先が面の近く（面から TOUCH_DRAG_DEPTH まで）にある間だけ。離していく途中で指が横にずれても、値は変わらない
 */
export function useFingerDrag(mesh: RefObject<THREE.Object3D | null>, width: number, height: number,
  handlers: FingerDragHandlers, enabled = true, round = false) {
  const hands = useContext(FingerTouchContext);
  const latest = useRef(handlers);
  latest.current = handlers;
  const armed = useRef<Record<Handedness, boolean>>({ left: false, right: false });
  const active = useRef<Handedness | null>(null);
  const last = useRef(new THREE.Vector3());
  const local = useRef(new THREE.Vector3());
  const surface = useRef(new THREE.Vector3());
  const tipWorld = useRef(new THREE.Vector3());

  useFrame(() => {
    const target = mesh.current;
    if (!hands || !target || !enabled || !shownInWorld(target)) {
      armed.current.left = armed.current.right = false;
      if (active.current) {
        active.current = null;
        latest.current.onCancel?.();
      }
      return;
    }
    target.updateWorldMatrix(true, false);
    const read = (side: Handedness) => {
      const tip = hands[side].visible ? hands[side].indexTip : null;
      return tip ? { tip, p: target.worldToLocal(local.current.set(tip.x, tip.y, tip.z)) } : null;
    };
    // なぞっている途中：面から手前に離したら終わり。範囲から大きく外れた・手を見失ったら取り消す
    if (active.current) {
      const side = active.current;
      const seen = read(side);
      const out = !seen || Math.abs(seen.p.x) > width / 2 + TOUCH_ARM_MARGIN * 2 || Math.abs(seen.p.y) > height / 2 + TOUCH_ARM_MARGIN * 2
        || seen.p.z < -TOUCH_RELEASE_DEPTH * 2;
      if (out) {
        active.current = null;
        armed.current[side] = false;
        latest.current.onCancel?.();
      } else if (seen.p.z > TOUCH_RELEASE_DEPTH) {
        active.current = null;
        armed.current[side] = true;
        latest.current.onEnd?.(last.current.clone());
      } else if (seen.p.z <= TOUCH_DRAG_DEPTH) {
        // 面の近くにある間だけ動かす（離していく途中は、最後の値のまま）
        last.current.set(THREE.MathUtils.clamp(seen.p.x, -width / 2, width / 2), THREE.MathUtils.clamp(seen.p.y, -height / 2, height / 2), 0);
        latest.current.onMove?.(last.current.clone());
        if (seen.p.z < 0) {
          target.localToWorld(surface.current.set(seen.p.x, seen.p.y, 0));
          reportFingerPush(side, surface.current.sub(tipWorld.current.set(seen.tip.x, seen.tip.y, seen.tip.z)));
        }
      }
      return;
    }
    for (const side of SIDES) {
      const seen = read(side);
      if (!seen) {
        armed.current[side] = false;
        continue;
      }
      const { p } = seen;
      const inside = round
        ? Math.hypot(p.x / (width / 2), p.y / (height / 2)) <= 1 + TOUCH_MARGIN / (width / 2)
        : Math.abs(p.x) <= width / 2 + TOUCH_MARGIN && Math.abs(p.y) <= height / 2 + TOUCH_MARGIN;
      const inFront = Math.abs(p.x) <= width / 2 + TOUCH_ARM_MARGIN && Math.abs(p.y) <= height / 2 + TOUCH_ARM_MARGIN;
      if (!inFront || p.z < -TOUCH_RELEASE_DEPTH) {
        armed.current[side] = false;
      } else if (p.z > TOUCH_RELEASE_DEPTH) {
        armed.current[side] = true;
      } else if (armed.current[side] && inside && p.z < TOUCH_PRESS_DEPTH) {
        armed.current[side] = false;
        active.current = side;
        last.current.set(THREE.MathUtils.clamp(p.x, -width / 2, width / 2), THREE.MathUtils.clamp(p.y, -height / 2, height / 2), 0);
        latest.current.onStart?.(last.current.clone());
        return;
      }
    }
  });
}

function shownInWorld(object: THREE.Object3D): boolean {
  for (let o: THREE.Object3D | null = object; o; o = o.parent) if (!o.visible) return false;
  return true;
}
