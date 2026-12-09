// Quest のハンドトラッキングから、手の形（つまむ・パー・グー）を判定する。
// WebXR は片手25個の関節の3Dの位置（m）をくれるので、MediaPipe の試作と同じ考え方で判定する。

const PINCH_ON = 0.02; // 親指と人差し指の先がこれより近いと「つまむ」（m）
const PINCH_OFF = 0.035; // つまんでいる間は、これより離れるまで離したことにしない（ちらつき防止）
const OPEN_STRAIGHT = 0.9; // 4本ともこれより大きければ「パー」
const FIST_STRAIGHT = 0.7; // 4本ともこれより小さければ「グー」
const CONFIRM_FRAMES = 5; // 同じ判定が何フレーム続いたら確定にするか

const FINGERS = ['index-finger', 'middle-finger', 'ring-finger', 'pinky-finger'];
const JOINTS = ['phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip'];

export const GESTURE_LABEL = { none: '—', pinch: 'つまむ', open: 'パー', fist: 'グー', other: '…' };

/** 片手ぶんの状態。手ごとに1つ作って、毎フレーム updateHand に渡す */
export function createHandState() {
  return { visible: false, pinching: false, raw: 'none', count: 0, gesture: 'none', pinchPoint: null, straights: [] };
}

function position(frame, joint, refSpace) {
  if (!joint) return null;
  const pose = frame.getJointPose(joint, refSpace);
  return pose ? pose.transform.position : null;
}

function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

/** まっすぐ度：付け根から先までの直線距離 ÷ 関節をたどった長さ（伸ばすと1に近い）。
 *  関節が取れなかったときは null を返す（0 にすると「曲がっている＝グー」と間違えるため） */
function straightness(points) {
  if (!points.every(Boolean)) return null;
  let path = 0;
  for (let i = 1; i < points.length; i++) path += dist(points[i - 1], points[i]);
  return path > 0 ? dist(points[0], points[points.length - 1]) / path : null;
}

/** 手が見えなくなったときに、前の判定が残らないように最初の状態に戻す */
export function resetHand(state) {
  return Object.assign(state, createHandState());
}

/** 1フレームぶん判定して state を書き換える */
export function updateHand(state, hand, frame, refSpace) {
  const thumb = position(frame, hand.get('thumb-tip'), refSpace);
  const index = position(frame, hand.get('index-finger-tip'), refSpace);
  if (!thumb || !index) return resetHand(state);
  state.visible = true;

  // つまむ（ヒステリシスつき）
  const gap = dist(thumb, index);
  state.pinching = state.pinching ? gap < PINCH_OFF : gap < PINCH_ON;
  state.pinchPoint = { x: (thumb.x + index.x) / 2, y: (thumb.y + index.y) / 2, z: (thumb.z + index.z) / 2 };

  // パー・グー（4本の指のまっすぐ度）
  // 関節が取れなかった指は null。1本でも null ならパー・グーとは決めない（other のまま）
  state.straights = FINGERS.map((f) =>
    straightness(JOINTS.map((j) => position(frame, hand.get(`${f}-${j}`), refSpace))),
  );
  const allKnown = state.straights.every((s) => s !== null);
  let raw = 'other';
  if (state.pinching && state.straights[0] !== null && state.straights[0] > 0.5) raw = 'pinch';
  else if (allKnown && state.straights.every((s) => s > OPEN_STRAIGHT)) raw = 'open';
  else if (allKnown && state.straights.every((s) => s < FIST_STRAIGHT)) raw = 'fist';

  // 同じ判定が続いたら確定
  if (raw === state.raw) state.count++;
  else {
    state.raw = raw;
    state.count = 1;
  }
  if (state.count >= CONFIRM_FRAMES) state.gesture = raw;
  return state;
}
