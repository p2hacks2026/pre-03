import { useFrame } from '@react-three/fiber';
import { useRef, type RefObject } from 'react';
import { UI_FONT } from '../uiFont';
import * as THREE from 'three';
import { missHand, updateHand, type HandGesture, type Handedness, type HandLockOwner, type Hands } from '../input/hands';
import { palmFacesUp } from './PalmToEdit';

// No.42（#45）パーで再生・グーで一時停止。Quest のモード（xr）のときだけ置く。
// 主星の上には、手の形や再生の状態などの説明を出さない（宇宙を見るじゃまにならないように）。

type Props = {
  /** 左右の手の状態。ここで毎フレーム書き換え、ほかの手の操作（つまむ #43 など）も同じものを読む */
  hands: Hands;
  playing: boolean;
  enabled?: boolean;
  palmMenuOpen?: boolean;
  onPlayingChange: (playing: boolean) => void;
  /** ほかの手の操作（両手で作る #67・つまんで動かす #43・L字で大きさを変える）が使っている間は、パー・グーで再生・一時停止しない */
  handLock: RefObject<HandLockOwner | null>;
};

const SIDES: Handedness[] = ['left', 'right'];

export function HandControls({ hands, playing, enabled = true, palmMenuOpen = false, onPlayingChange, handLock }: Props) {
  const lastGesture = useRef<Record<Handedness, HandGesture>>({ left: 'none', right: 'none' });
  const playingRef = useRef(playing);
  playingRef.current = playing;

  useFrame((state, delta, frame) => {
    // 手の判定（AR・VR の中にいるときだけ手が取れる）
    const session = state.gl.xr.getSession();
    const space = state.gl.xr.getReferenceSpace();
    const seen: Record<Handedness, boolean> = { left: false, right: false };
    if (frame && session && space) {
      for (const source of session.inputSources) {
        const side = source.handedness;
        if (!source.hand || (side !== 'left' && side !== 'right')) continue;
        updateHand(hands[side], source.hand, frame, space, delta);
        seen[side] = true;
      }
    }
    // Quest が手を一瞬だけ見失ったとき（inputSources から手が消えたとき）も、少しの間は直前の状態を使う
    for (const side of SIDES) if (!seen[side]) missHand(hands[side], delta);

    // 形が変わった瞬間だけ反応する（パーにし続けても何度も呼ばない）
    for (const side of SIDES) {
      const hand = hands[side];
      // 上向きのパーは手のひらメニューに使う。編集中も再生画面でも、メニューを開くだけで再生しない。
      const gesture = hand.gesture === 'open' && palmFacesUp(hand, side) ? 'none' : hand.gesture;
      if (gesture === lastGesture.current[side]) continue;
      lastGesture.current[side] = gesture;
      if (!enabled || handLock.current) continue;
      if (gesture === 'open' && !playingRef.current && !palmMenuOpen) onPlayingChange(true);
      if (gesture === 'fist' && playingRef.current) onPlayingChange(false);
    }
  });

  return null;
}

/** 文字をキャンバスに描いて板に貼る（AR の中では HTML が見えないため） */
export function createLabel() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const geometry = new THREE.PlaneGeometry(0.5, 0.094);
  const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true });
  const mesh = new THREE.Mesh(geometry, material);
  let last = '';
  return {
    mesh,
    draw(lines: string[]) {
      const text = lines.join('\n');
      if (text === last) return;
      last = text;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#fff';
      ctx.font = `52px ${UI_FONT}`;
      lines.forEach((line, i) => ctx.fillText(line, 24, 70 + i * 80));
      texture.needsUpdate = true;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      texture.dispose();
    },
  };
}
