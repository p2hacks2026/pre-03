// No.39（#42）手の認識。Quest のハンドトラッキング（WebXR）から、手の形と指先の位置を取る。
// WebXR は片手25個の関節の3Dの位置（m）をくれるので、指のまっすぐ度と指先の距離で判定する。
// 試作 prototype/quest/src/hands.js を移したもの。

import {
  FIST_STRAIGHTNESS,
  GESTURE_CONFIRM_SECONDS,
  HAND_DROP_GRACE_SECONDS,
  L_INDEX_STRAIGHTNESS,
  L_KEEP_MARGIN,
  L_MAX_THUMB_INDEX_COS,
  L_OTHER_MAX_STRAIGHTNESS,
  L_THUMB_STRAIGHTNESS,
  OPEN_STRAIGHTNESS,
  PINCH_OFF_METERS,
  PINCH_ON_METERS,
  POINT_INDEX_STRAIGHTNESS,
  POINT_OTHER_MAX_STRAIGHTNESS,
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
  /** 親指と人差し指の先の間の距離（m）。手が見えないときは null */
  pinchGap: number | null;
  /** 人差し指の先。手が見えないときは null */
  indexTip: RoomPoint | null;
  /** 人差し指の向き（第一関節から指先へ、長さ 1）。取れないときは null */
  indexDirection: RoomPoint | null;
  /** 手のひらの真ん中。手が見えないときは null */
  palmCenter: RoomPoint | null;
  /** 手のひらの面に垂直な向き（長さ 1。表か裏かは左右で逆になる）。手が見えないときは null */
  palmNormal: RoomPoint | null;
  /** 手首から中指の付け根への向き（長さ 1。手の伸びている向き。ひねる角度を測る軸）。手が見えないときは null */
  palmForward: RoomPoint | null;
  /** 人差し指・中指・薬指・小指のまっすぐ度（1 に近いほど伸びている）。関節が取れなかった指は null */
  straightness: (number | null)[];
  /** 親指と人差し指でL字を作っているとき、その角（親指と人差し指の付け根の間）の位置。L字でなければ null */
  lCorner: RoomPoint | null;
};

export type Handedness = 'left' | 'right';

/** 判定の途中の値も持つ片手の状態 */
export type HandState = HandInfo & {
  pinching: boolean;
  /** 今のフレームの手の形（確定前） */
  raw: HandGesture;
  /** raw が続いている秒数 */
  rawSeconds: number;
  /** 関節が取れないフレームが続いている秒数（HAND_DROP_GRACE_SECONDS までは見失ったことにしない） */
  missingSeconds: number;
};

/** 左右の手の状態 */
export type Hands = Record<Handedness, HandState>;

/**
 * 今、手の操作を使っているもの。null ならだれも使っていない。使っている間は、ほかの操作（パー・グーも）は反応しない。
 * create：両手で天体を作っている（#67）、move：惑星・主星をつまんで動かしている（#43）、resize：片手のL字で大きさを変えている、
 * cut：人差し指の光線で天体を切っている、dial：つまんでひねって宇宙全体の速さを変えている。
 * 持ち主だけが自分の値を消す（ほかの操作の値を上書きしない）。
 */
export type HandLockOwner = 'create' | 'move' | 'resize' | 'place' | 'menu' | 'cut' | 'dial';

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
    pinchGap: null,
    indexTip: null,
    indexDirection: null,
    palmCenter: null,
    palmNormal: null,
    palmForward: null,
    straightness: [],
    lCorner: null,
    pinching: false,
    raw: 'none',
    rawSeconds: 0,
    missingSeconds: 0,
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

/**
 * このフレームで手の関節が取れなかったとき。少しの間（HAND_DROP_GRACE_SECONDS）は直前の状態のままにして、
 * それより長く取れなければ見失ったことにする
 */
export function missHand(state: HandState, seconds: number) {
  if (!state.visible) return;
  state.missingSeconds += seconds;
  if (state.missingSeconds > HAND_DROP_GRACE_SECONDS) loseHand(state);
}

/** 手が見えなくなったとき */
export function loseHand(state: HandState) {
  state.visible = false;
  state.missingSeconds = 0;
  state.pinching = false;
  state.pinchPoint = null;
  state.pinchGap = null;
  state.indexTip = null;
  state.indexDirection = null;
  state.palmCenter = null;
  state.palmNormal = null;
  state.palmForward = null;
  state.lCorner = null;
  state.gesture = 'none';
  state.raw = 'none';
  state.rawSeconds = 0;
}

/** 1フレームぶん判定して state を書き換える。seconds は前のフレームからの秒数 */
export function updateHand(state: HandState, hand: XRHand, frame: XRFrame, space: XRReferenceSpace, seconds: number) {
  const thumb = jointPosition(frame, hand, 'thumb-tip', space);
  const index = jointPosition(frame, hand, 'index-finger-tip', space);
  if (!thumb || !index) {
    missHand(state, seconds);
    return;
  }
  state.visible = true;
  state.missingSeconds = 0;

  // つまむ（近づいたら ON、少し離れるまで OFF にしない）
  const gap = distance(thumb, index);
  state.pinchGap = gap;
  state.pinching = state.pinching ? gap < PINCH_OFF_METERS : gap < PINCH_ON_METERS;
  state.pinchPoint = { x: (thumb.x + index.x) / 2, y: (thumb.y + index.y) / 2, z: (thumb.z + index.z) / 2 };
  state.indexTip = index;
  const indexDistal = jointPosition(frame, hand, 'index-finger-phalanx-distal', space);
  state.indexDirection = indexDistal ? normalize(sub(index, indexDistal)) : null;

  // 手のひら（手首と、人差し指・中指・小指の付け根から求める）
  const wrist = jointPosition(frame, hand, 'wrist', space);
  const indexBase = jointPosition(frame, hand, 'index-finger-phalanx-proximal', space);
  const middleBase = jointPosition(frame, hand, 'middle-finger-phalanx-proximal', space);
  const pinkyBase = jointPosition(frame, hand, 'pinky-finger-phalanx-proximal', space);
  if (wrist && indexBase && middleBase && pinkyBase) {
    state.palmCenter = { x: (wrist.x + middleBase.x) / 2, y: (wrist.y + middleBase.y) / 2, z: (wrist.z + middleBase.z) / 2 };
    state.palmNormal = normalize(cross(sub(indexBase, wrist), sub(pinkyBase, wrist)));
    state.palmForward = normalize(sub(middleBase, wrist));
  } else {
    state.palmCenter = null;
    state.palmNormal = null;
    state.palmForward = null;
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

  // L字：人差し指と親指を伸ばして開き、中指・薬指・小指は曲げている
  // 前のフレームでL字だったら、少しゆるめて判定する（ふちの値で付いたり消えたりしないように）
  const keep = state.lCorner ? L_KEEP_MARGIN : 0;
  state.lCorner = null;
  const thumbBase = jointPosition(frame, hand, 'thumb-phalanx-proximal', space);
  const thumbMid = jointPosition(frame, hand, 'thumb-phalanx-distal', space);
  const thumbStraight = straightness([thumbBase, thumbMid, thumb]);
  if (
    !state.pinching &&
    allKnown &&
    s[0]! > L_INDEX_STRAIGHTNESS - keep &&
    s.slice(1).every((v) => v! < L_OTHER_MAX_STRAIGHTNESS + keep) &&
    thumbStraight !== null &&
    thumbStraight > L_THUMB_STRAIGHTNESS - keep &&
    thumbBase &&
    indexBase
  ) {
    const thumbDir = normalize(sub(thumb, thumbBase));
    const indexDir = normalize(sub(index, indexBase));
    const cos = thumbDir && indexDir ? thumbDir.x * indexDir.x + thumbDir.y * indexDir.y + thumbDir.z * indexDir.z : 1;
    if (cos < L_MAX_THUMB_INDEX_COS + keep) {
      state.lCorner = { x: (thumbBase.x + indexBase.x) / 2, y: (thumbBase.y + indexBase.y) / 2, z: (thumbBase.z + indexBase.z) / 2 };
    }
  }

  // 同じ形が続いたら確定
  if (raw === state.raw) state.rawSeconds += seconds;
  else {
    state.raw = raw;
    state.rawSeconds = 0;
  }
  if (state.rawSeconds >= GESTURE_CONFIRM_SECONDS) state.gesture = raw;
}

/** 人差し指と中指の2本を立てているか（薬指と小指は曲げる。親指はどちらでもよい） */
export function twoFingersPointing(state: HandInfo): boolean {
  const [index, middle, ...others] = state.straightness;
  const known = others.filter((v): v is number => v !== null);
  return (
    index != null && middle != null &&
    index > POINT_INDEX_STRAIGHTNESS && middle > POINT_INDEX_STRAIGHTNESS &&
    known.length >= 1 && known.every((v) => v < POINT_OTHER_MAX_STRAIGHTNESS)
  );
}

/** 人差し指だけを立てているか（親指はどちらでもよい） */
export function indexPointing(state: HandInfo): boolean {
  const [index, ...others] = state.straightness;
  const known = others.filter((v): v is number => v !== null);
  return index != null && index > POINT_INDEX_STRAIGHTNESS && known.length >= 2 && known.every((v) => v < POINT_OTHER_MAX_STRAIGHTNESS);
}
