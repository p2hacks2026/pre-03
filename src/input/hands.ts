// No.39（#42）手の認識。Quest のハンドトラッキング（WebXR）から、手の形と指先の位置を取る。
// WebXR は片手25個の関節の3Dの位置（m）をくれるので、指のまっすぐ度と指先の距離で判定する。
// 試作 prototype/quest/src/hands.js を移したもの。

import {
  FIST_STRAIGHTNESS,
  GESTURE_CONFIRM_SECONDS,
  OPEN_STRAIGHTNESS,
  PINCH_OFF_METERS,
  PINCH_ON_METERS,
} from '../config';

/** 手の形 */
export type HandGesture = 'pinch' | 'open' | 'fist' | 'none';

/** 部屋の中の位置（m） */
export type RoomPoint = { x: number; y: number; z: number };

/** 片手の状態。ほかの Issue（#43〜#45、#56）にはこれを渡す */
export type HandInfo = {
  /** 手が見えているか */
  visible: boolean;
  /** 確定した手の形（同じ形が GESTURE_CONFIRM_SECONDS 続いたもの） */
  gesture: HandGesture;
  /** 親指と人差し指の先の真ん中（つまむ位置）。手が見えないときは null */
  pinchPoint: RoomPoint | null;
  /** 手のひらの真ん中。手が見えないときは null */
  palmCenter: RoomPoint | null;
  /** 手のひらの面に垂直な向き（長さ 1。表か裏かは左右で逆になる）。手が見えないときは null */
  palmNormal: RoomPoint | null;
  /** 人差し指・中指・薬指・小指のまっすぐ度（1 に近いほど伸びている）。関節が取れなかった指は null */
  straightness: (number | null)[];
};

export type Handedness = 'left' | 'right';

/** 判定の途中の値も持つ片手の状態 */
export type HandState = HandInfo & {
  pinching: boolean;
  /** 今のフレームの手の形（確定前） */
  raw: HandGesture;
  /** raw が続いている秒数 */
  rawSeconds: number;
};

/** 左右の手の状態 */
export type Hands = Record<Handedness, HandState>;

/**
 * 今、手の操作を使っているもの。null ならだれも使っていない。
 * create：両手で天体を作っている（#67）、move：惑星をつまんで動かしている（#43）。
 * 持ち主だけが自分の値を消す（ほかの操作の値を上書きしない）。
 */
export type HandLockOwner = 'create' | 'move';

export function createHands(): Hands {
  return { left: createHandState(), right: createHandState() };
}

export const GESTURE_LABEL: Record<HandGesture, string> = { pinch: 'つまむ', open: 'パー', fist: 'グー', none: '—' };

const FINGERS = ['index-finger', 'middle-finger', 'ring-finger', 'pinky-finger'] as const;
const FINGER_JOINTS = ['phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip'] as const;

export function createHandState(): HandState {
  return {
    visible: false,
    gesture: 'none',
    pinchPoint: null,
    palmCenter: null,
    palmNormal: null,
    straightness: [],
    pinching: false,
    raw: 'none',
    rawSeconds: 0,
  };
}

function jointPosition(frame: XRFrame, hand: XRHand, name: XRHandJoint, space: XRReferenceSpace): RoomPoint | null {
  const joint = hand.get(name);
  if (!joint) return null;
  const pose = frame.getJointPose?.(joint, space);
  return pose ? pose.transform.position : null;
}

function distance(a: RoomPoint, b: RoomPoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

function sub(a: RoomPoint, b: RoomPoint): RoomPoint {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function cross(a: RoomPoint, b: RoomPoint): RoomPoint {
  return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x };
}

function normalize(a: RoomPoint): RoomPoint | null {
  const length = Math.hypot(a.x, a.y, a.z);
  return length > 0 ? { x: a.x / length, y: a.y / length, z: a.z / length } : null;
}

/** まっすぐ度：付け根から先までの直線距離 ÷ 関節をたどった長さ（伸ばすと 1 に近い）。
 *  関節が取れなかったときは null（0 にすると「曲がっている＝グー」と間違えるため） */
function straightness(points: (RoomPoint | null)[]): number | null {
  if (!points.every((p): p is RoomPoint => p !== null)) return null;
  let path = 0;
  for (let i = 1; i < points.length; i++) path += distance(points[i - 1], points[i]);
  return path > 0 ? distance(points[0], points[points.length - 1]) / path : null;
}

/** 手が見えなくなったとき */
export function loseHand(state: HandState) {
  state.visible = false;
  state.pinching = false;
  state.pinchPoint = null;
  state.palmCenter = null;
  state.palmNormal = null;
  state.gesture = 'none';
  state.raw = 'none';
  state.rawSeconds = 0;
}

/** 1フレームぶん判定して state を書き換える。seconds は前のフレームからの秒数 */
export function updateHand(state: HandState, hand: XRHand, frame: XRFrame, space: XRReferenceSpace, seconds: number) {
  const thumb = jointPosition(frame, hand, 'thumb-tip', space);
  const index = jointPosition(frame, hand, 'index-finger-tip', space);
  if (!thumb || !index) {
    loseHand(state);
    return;
  }
  state.visible = true;

  // つまむ（近づいたら ON、少し離れるまで OFF にしない）
  const gap = distance(thumb, index);
  state.pinching = state.pinching ? gap < PINCH_OFF_METERS : gap < PINCH_ON_METERS;
  state.pinchPoint = { x: (thumb.x + index.x) / 2, y: (thumb.y + index.y) / 2, z: (thumb.z + index.z) / 2 };

  // 手のひら（手首と、人差し指・中指・小指の付け根から求める）
  const wrist = jointPosition(frame, hand, 'wrist', space);
  const indexBase = jointPosition(frame, hand, 'index-finger-phalanx-proximal', space);
  const middleBase = jointPosition(frame, hand, 'middle-finger-phalanx-proximal', space);
  const pinkyBase = jointPosition(frame, hand, 'pinky-finger-phalanx-proximal', space);
  if (wrist && indexBase && middleBase && pinkyBase) {
    state.palmCenter = { x: (wrist.x + middleBase.x) / 2, y: (wrist.y + middleBase.y) / 2, z: (wrist.z + middleBase.z) / 2 };
    state.palmNormal = normalize(cross(sub(indexBase, wrist), sub(pinkyBase, wrist)));
  } else {
    state.palmCenter = null;
    state.palmNormal = null;
  }

  // パー・グー（4本の指のまっすぐ度）
  // 関節が取れなかった指は null。1本でも null ならパー・グーとは決めない
  state.straightness = FINGERS.map((finger) =>
    straightness(FINGER_JOINTS.map((j) => jointPosition(frame, hand, `${finger}-${j}` as XRHandJoint, space))),
  );
  const s = state.straightness;
  const allKnown = s.every((v) => v !== null);
  let raw: HandGesture = 'none';
  if (state.pinching && s[0] !== null && s[0] > 0.5) raw = 'pinch';
  else if (allKnown && s.every((v) => v! > OPEN_STRAIGHTNESS)) raw = 'open';
  else if (allKnown && s.every((v) => v! < FIST_STRAIGHTNESS)) raw = 'fist';

  // 同じ形が続いたら確定
  if (raw === state.raw) state.rawSeconds += seconds;
  else {
    state.raw = raw;
    state.rawSeconds = 0;
  }
  if (state.rawSeconds >= GESTURE_CONFIRM_SECONDS) state.gesture = raw;
}
