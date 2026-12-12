import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useRef, useState } from 'react';
import * as THREE from 'three';
import { Body } from '../../scene/Body';
import type { CelestialBody } from '../../types';
import { PanelText, useFingerDrag } from './PanelParts';

// Quest の編集パネルで、天体や柄を「3Dモデル＋名前」のカードで並べる一覧。
// 指で一覧の面に触れたまま、上下（direction が horizontal なら左右）になぞるとスクロールする。はじくと少し滑ってから止まる。
// なぞらずに触れて離すと、そのカードを選ぶ。光線でも、押したまま動かすとスクロール、押して離すと選ぶ。
// 一覧の外にはみ出すカードは、ふちに近づくほど小さくして隠す。

export type ModelListItem = {
  key: string;
  label: string;
  /** カードに出す天体（3Dモデル・色・柄をそのまま見せる） */
  body: CelestialBody;
  /** 今選ばれている（枠を光らせる） */
  active?: boolean;
};

type Props = {
  /** 一覧の真ん中（パネルの中の位置、m） */
  position: [number, number];
  width: number;
  height: number;
  /** 縦に並べて上下にスクロールするか、横一列に並べて左右にスクロールするか */
  direction: 'vertical' | 'horizontal';
  /** 縦に並べるときの列の数 */
  columns?: number;
  /** カード1枚の大きさ（m） */
  cellWidth: number;
  cellHeight: number;
  items: ModelListItem[];
  disabled?: boolean;
  onSelect: (key: string) => void;
};

/** 触れてから離すまでに、これより動かしたらスクロールとして、カードを選ばない（m） */
const TAP_SLOP = 0.008;
/** はじいたあと滑る勢いが減る速さ（1秒あたり） */
const FLING_DECAY = 5;
/** 3Dモデルをゆっくり回す速さ（ラジアン/秒） */
const SPIN_SPEED = 0.5;
const noop = () => {};

export function XrModelList({ position, width, height, direction, columns = 3, cellWidth, cellHeight, items, disabled = false, onSelect }: Props) {
  const vertical = direction === 'vertical';
  const count = items.length;
  const lines = vertical ? Math.ceil(count / columns) : count;
  const content = lines * (vertical ? cellHeight : cellWidth);
  const view = vertical ? height : width;
  const maxScroll = Math.max(0, content - view);

  const hit = useRef<THREE.Mesh>(null);
  const cards = useRef<(THREE.Group | null)[]>([]);
  const spins = useRef<(THREE.Group | null)[]>([]);
  const bar = useRef<THREE.Mesh>(null);
  const scroll = useRef(0);
  const velocity = useRef(0);
  const drag = useRef<{ start: number; startScroll: number; moved: number; lastAt: number; last: number; point: THREE.Vector3 } | null>(null);
  const pointerDown = useRef(false);
  const local = useRef(new THREE.Vector3());
  // 3Dモデルを出すカード（一覧に見えている前後の範囲だけ。全部いっぺんに読むと重いため）
  const [shownRange, setShownRange] = useState<[number, number]>([0, 0]);

  /** カードの真ん中（一覧の中の位置、m）。scroll はスクロールした量 */
  const cardAt = (index: number, s: number): [number, number] => {
    if (vertical) {
      const column = index % columns;
      const row = Math.floor(index / columns);
      return [-width / 2 + (column + 0.5) * (width / columns), height / 2 - (row + 0.5) * cellHeight + s];
    }
    return [-width / 2 + (index + 0.5) * cellWidth - s, 0];
  };
  /** 一覧の面の上の位置にあるカードの番号。ないときは -1 */
  const indexAt = (point: THREE.Vector3): number => {
    if (vertical) {
      const column = Math.floor((point.x + width / 2) / (width / columns));
      const row = Math.floor((height / 2 - point.y + scroll.current) / cellHeight);
      const index = row * columns + column;
      return column >= 0 && column < columns && row >= 0 && index < count ? index : -1;
    }
    const index = Math.floor((point.x + width / 2 + scroll.current) / cellWidth);
    return index >= 0 && index < count ? index : -1;
  };
  /** スクロールの向きの座標（縦なら y、横なら x を逆向きに。指と一緒に中身が動くように） */
  const along = (point: THREE.Vector3) => (vertical ? point.y : -point.x);

  const begin = (point: THREE.Vector3) => {
    const now = performance.now();
    velocity.current = 0;
    drag.current = { start: along(point), startScroll: scroll.current, moved: 0, lastAt: now, last: along(point), point: point.clone() };
  };
  const move = (point: THREE.Vector3) => {
    const d = drag.current;
    if (!d) return;
    const now = performance.now();
    const a = along(point);
    d.moved = Math.max(d.moved, Math.abs(a - d.start));
    scroll.current = THREE.MathUtils.clamp(d.startScroll + (a - d.start), 0, maxScroll);
    const dt = (now - d.lastAt) / 1000;
    if (dt > 0.005) {
      // はじく勢い（最近の動きを重く見る）
      velocity.current = velocity.current * 0.3 + ((a - d.last) / dt) * 0.7;
      d.lastAt = now;
      d.last = a;
    }
  };
  const end = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (d.moved < TAP_SLOP) {
      velocity.current = 0;
      const index = indexAt(d.point);
      if (index >= 0 && !disabled) onSelect(items[index].key);
    } else if (performance.now() - d.lastAt > 120) {
      velocity.current = 0; // 止めてから離したときは滑らせない
    }
  };
  const cancel = () => {
    drag.current = null;
    velocity.current = 0;
  };

  useFingerDrag(hit, width, height, { onStart: begin, onMove: move, onEnd: end, onCancel: cancel });

  // 光線：押したまま動かすとスクロール、押して離すと選ぶ
  const toLocal = (event: ThreeEvent<PointerEvent>) => hit.current ? hit.current.worldToLocal(local.current.copy(event.point)).clone() : null;
  const onPointerDown = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation();
    const p = toLocal(event);
    if (!p) return;
    pointerDown.current = true;
    begin(p);
  };
  const onPointerMove = (event: ThreeEvent<PointerEvent>) => {
    if (!pointerDown.current) return;
    const p = toLocal(event);
    if (p) move(p);
  };
  const onPointerUp = (event: ThreeEvent<PointerEvent>) => {
    if (!pointerDown.current) return;
    event.stopPropagation();
    pointerDown.current = false;
    end();
  };

  useFrame((_, delta) => {
    // はじいたあと、少し滑ってから止まる
    if (!drag.current && velocity.current !== 0) {
      scroll.current += velocity.current * delta;
      velocity.current *= Math.exp(-FLING_DECAY * delta);
      if (scroll.current <= 0 || scroll.current >= maxScroll || Math.abs(velocity.current) < 0.002) velocity.current = 0;
      scroll.current = THREE.MathUtils.clamp(scroll.current, 0, maxScroll);
    }
    const s = scroll.current;
    const cell = vertical ? cellHeight : cellWidth;
    let first = count;
    let last = -1;
    for (let i = 0; i < count; i++) {
      const card = cards.current[i];
      if (!card) continue;
      const [x, y] = cardAt(i, s);
      card.position.set(x, y, 0);
      // 一覧の外へはみ出す分だけ小さくする
      const center = vertical ? y : x;
      const overflow = Math.max(0, Math.abs(center) + cell / 2 - view / 2);
      const scale = THREE.MathUtils.clamp(1 - overflow / (cell * 0.6), 0, 1);
      card.scale.setScalar(scale);
      card.visible = scale > 0.04;
      if (Math.abs(center) < view / 2 + cell) {
        first = Math.min(first, i);
        last = Math.max(last, i);
      }
      const spin = spins.current[i];
      if (spin) spin.rotation.y += SPIN_SPEED * delta;
    }
    if (first !== shownRange[0] || last !== shownRange[1]) setShownRange([first, last]);
    // スクロールの位置を示す細い棒
    if (bar.current) {
      bar.current.visible = maxScroll > 0;
      if (maxScroll > 0) {
        const length = Math.max(0.2, view / content) * view;
        const offset = (s / maxScroll) * (view - length);
        if (vertical) {
          bar.current.scale.set(1, length, 1);
          bar.current.position.set(width / 2 + 0.008, view / 2 - length / 2 - offset, 0.004);
        } else {
          bar.current.scale.set(length, 1, 1);
          bar.current.position.set(-view / 2 + length / 2 + offset, -height / 2 - 0.006, 0.004);
        }
      }
    }
  });

  const radius = Math.min(cellWidth, cellHeight) * 0.22;
  return (
    <group position={[position[0], position[1], 0]}>
      {items.map((item, i) => (
        <group key={item.key} ref={(g) => { cards.current[i] = g; }} visible={false}>
          {/* カードの台。選ばれているカードは枠を光らせる */}
          {item.active && <mesh position={[0, 0, 0.001]}>
            <planeGeometry args={[cellWidth * 0.94, cellHeight * 0.94]} />
            <meshBasicMaterial color="#65eaff" transparent opacity={0.9} toneMapped={false} />
          </mesh>}
          <mesh position={[0, 0, 0.002]}>
            <planeGeometry args={[cellWidth * (item.active ? 0.9 : 0.94), cellHeight * (item.active ? 0.9 : 0.94)]} />
            <meshBasicMaterial color="#0d2438" transparent opacity={disabled ? 0.35 : 0.7} />
          </mesh>
          {i >= shownRange[0] && i <= shownRange[1] && <group position={[0, cellHeight * 0.12, radius + 0.006]}>
            <group ref={(g) => { spins.current[i] = g; }}>
              <Body body={item.body} previewRadius={radius} onModelError={noop} />
            </group>
          </group>}
          <PanelText position={[0, -cellHeight * 0.32]} width={cellWidth * 0.92} height={cellHeight * 0.24}
            fontSize={Math.min(cellHeight * 0.13, (cellWidth * 0.85) / Math.max(3, Array.from(item.label).length))}
            align="center" lines={[item.label]} />
        </group>
      ))}
      {/* スクロールの位置 */}
      <mesh ref={bar} visible={false}>
        <planeGeometry args={vertical ? [0.004, 1] : [1, 0.004]} />
        <meshBasicMaterial color="#86caff" transparent opacity={0.8} toneMapped={false} />
      </mesh>
      {/* 指と光線を受ける面（見えない）。カードの手前に置く */}
      <mesh ref={hit} position={[0, 0, 0.012]} name="一覧のスクロール"
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp}
        onPointerLeave={() => {
          // 押したまま一覧の外へ出たとき：動かしていたらスクロールとして終え、動かしていなければ選ばずにやめる
          if (!pointerDown.current) return;
          pointerDown.current = false;
          if (drag.current && drag.current.moved >= TAP_SLOP) end();
          else cancel();
        }}>
        <planeGeometry args={[width, height]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </group>
  );
}
