import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { UI_FONT } from '../uiFont';
import * as THREE from 'three';
import { GESTURE_LABEL, missHand, updateHand, type HandGesture, type Handedness, type HandLockOwner, type Hands } from '../input/hands';
import { palmFacesUp } from './PalmToEdit';

// No.42（#45）パーで再生・グーで一時停止。Quest のモード（xr）のときだけ置く。
// 宇宙の上に、今の手の形と再生の状態を出す板を浮かべる（AR の中では HTML が見えないため）。

type Props = {
  /** 左右の手の状態。ここで毎フレーム書き換え、ほかの手の操作（つまむ #43 など）も同じものを読む */
  hands: Hands;
  playing: boolean;
  preview?: boolean;
  enabled?: boolean;
  palmMenuOpen?: boolean;
  onPlayingChange: (playing: boolean) => void;
  /** ほかの手の操作（両手で作る #67・つまんで動かす #43・L字で大きさを変える）が使っている間は、パー・グーで再生・一時停止しない */
  handLock: RefObject<HandLockOwner | null>;
};

const SIDES: Handedness[] = ['left', 'right'];
const SIDE_LABEL: Record<Handedness, string> = { left: '左手', right: '右手' };

/** 表示を書き換える間隔（秒）。毎フレーム書き換えると重いので間引く */
const LABEL_INTERVAL = 0.2;

/** 両手ともこの秒数より長く見えないと、手を映すための案内を出す */
const HANDS_UNSEEN_HINT_SECONDS = 3;
/** 板は2行しか入らないので、案内を出すときは2行とも置き換える */
const HANDS_UNSEEN_HINT = ['手が見えません', 'コントローラーを置き、手を胸の前へ'];

export function HandControls({ hands, playing, preview = false, enabled = true, palmMenuOpen = false, onPlayingChange, handLock }: Props) {
  const lastGesture = useRef<Record<Handedness, HandGesture>>({ left: 'none', right: 'none' });
  const label = useMemo(() => createLabel(), []);
  const labelTimer = useRef(0);
  const unseenSeconds = useRef(0);
  /** 板にいま、手が見えないときの案内を描いているか */
  const showingHint = useRef(false);
  const playingRef = useRef(playing);
  playingRef.current = playing;

  useEffect(() => () => label.dispose(), [label]);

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

    // 両手とも見えない時間（長く続いたら、手を映すための案内を出す）
    unseenSeconds.current = SIDES.some((side) => hands[side].visible) ? 0 : unseenSeconds.current + delta;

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

    // 再生画面（編集中でないとき）は、主星の上の説明を出さない（宇宙を見るじゃまにならないように）。編集中の試し再生では出す。
    // ただし、手が見えないときの案内は再生画面でも出す（出さないと、手で操作できない理由がわからないため）
    const unseen = unseenSeconds.current > HANDS_UNSEEN_HINT_SECONDS;
    label.mesh.visible = enabled && (preview || (unseen && showingHint.current));
    if (!enabled) return;
    labelTimer.current += delta;
    if (labelTimer.current >= LABEL_INTERVAL) {
      labelTimer.current = 0;
      showingHint.current = unseen;
      label.draw(unseen ? HANDS_UNSEEN_HINT : [
        playingRef.current
          ? `▶ ${preview ? '試し再生中' : '再生中'}（グーで一時停止）`
          : preview ? '❚❚ 編集中（パーで試し再生）' : '❚❚ 一時停止中（パーで再生）',
        SIDES.map((s) => `${SIDE_LABEL[s]}：${hands[s].visible ? GESTURE_LABEL[hands[s].gesture] : '見えない'}`).join('　'),
      ]);
    }
  });

  return <primitive object={label.mesh} position={[0, 0.3, 0]} />;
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
