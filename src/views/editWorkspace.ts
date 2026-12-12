import * as THREE from 'three';

// Quest の編集の場所（編集パネルと、その右隣に浮かべる天体）を、体についてこさせる。
// 編集パネルは、指で押しやすい胸の前（目から EDIT_PANEL_FORWARD 前、EDIT_PANEL_DROP 下）に出す。
// 歩いたり体の向きを変えたりしたら、体との位置関係を保ったままついてくる。
// ボタンを押そうと少し身を乗り出したり、首を振ったりしただけでは動かない（そのたびに動くと押せないため）。

/** 編集パネルの真ん中を置く、目からの前の距離（m）。腕を軽く伸ばして指が届く所 */
export const EDIT_PANEL_FORWARD = 0.42;
/** 編集パネルの真ん中を置く、目からの下の距離（m）。胸の前の少し上 */
export const EDIT_PANEL_DROP = 0.28;
/** 編集パネルを上に傾ける角度（ラジアン）。見下ろしたときに、画面が目のほうを向くように */
export const EDIT_PANEL_TILT = THREE.MathUtils.degToRad(20);

/** 目が編集の場所の基準からこれより（水平に）離れたら、歩いたとしてついていく（m） */
const FOLLOW_DISTANCE = 0.25;
/** 目の高さがこれより変わったら（座る・立つ）、ついていく（m） */
const FOLLOW_HEIGHT = 0.15;
/** 顔の向きがこれより変わったら、体の向きを変えたとしてついていく */
const FOLLOW_YAW = THREE.MathUtils.degToRad(35);
/** ついていくとき、ここまで近づいたら止まる（m・ラジアン） */
const SETTLE_DISTANCE = 0.03;
const SETTLE_YAW = THREE.MathUtils.degToRad(4);
/** ついていく速さ（1秒あたり、残りの何割を詰めるか） */
const FOLLOW_RATE = 4;

const state = {
  ready: false,
  /** 基準にする目の位置（部屋の中、m） */
  origin: new THREE.Vector3(),
  /** 基準にする向き。前は (-sin yaw, 0, -cos yaw) */
  yaw: 0,
  followingPosition: false,
  followingYaw: false,
  /** 同じフレームで2回動かさないための印 */
  stamp: Number.NaN,
};
const eye = new THREE.Vector3();
const look = new THREE.Vector3();

/** 編集の場所を、次に動かすときの目の位置・向きで決め直す（編集パネルを新しく出すとき） */
export function resetEditWorkspace() {
  state.ready = false;
}

/** 毎フレーム呼ぶ。同じフレームで何度呼んでも1回だけ動かす（stamp に経過時間などフレームごとの値を渡す） */
export function updateEditWorkspace(view: THREE.Camera, delta: number, stamp: number) {
  if (state.stamp === stamp) return;
  state.stamp = stamp;
  view.getWorldPosition(eye);
  view.getWorldDirection(look);
  const yaw = look.x * look.x + look.z * look.z < 1e-6 ? state.yaw : Math.atan2(-look.x, -look.z);
  if (!state.ready) {
    state.ready = true;
    state.origin.copy(eye);
    state.yaw = yaw;
    state.followingPosition = false;
    state.followingYaw = false;
    return;
  }
  const blend = 1 - Math.exp(-FOLLOW_RATE * delta);

  const away = Math.hypot(eye.x - state.origin.x, eye.z - state.origin.z);
  if (away > FOLLOW_DISTANCE || Math.abs(eye.y - state.origin.y) > FOLLOW_HEIGHT) state.followingPosition = true;
  if (state.followingPosition) {
    state.origin.lerp(eye, blend);
    if (state.origin.distanceTo(eye) < SETTLE_DISTANCE) state.followingPosition = false;
  }

  const turn = Math.atan2(Math.sin(yaw - state.yaw), Math.cos(yaw - state.yaw));
  if (Math.abs(turn) > FOLLOW_YAW) state.followingYaw = true;
  if (state.followingYaw) {
    state.yaw += turn * blend;
    if (Math.abs(turn) < SETTLE_YAW) state.followingYaw = false;
  }
}

/** 編集の場所の向き（パネルを自分に向けるときの rotation.y） */
export function editWorkspaceYaw(): number {
  return state.yaw;
}

/** 編集の場所の中の点（基準の目から、右・上・前へ m）を、部屋の中の位置にする */
export function editWorkspacePoint(right: number, up: number, forward: number, target: THREE.Vector3): THREE.Vector3 {
  const sin = Math.sin(state.yaw);
  const cos = Math.cos(state.yaw);
  return target.set(
    state.origin.x + cos * right - sin * forward,
    state.origin.y + up,
    state.origin.z - sin * right - cos * forward,
  );
}

/** 編集の場所の右の向き（水平・長さ 1） */
export function editWorkspaceRight(target: THREE.Vector3): THREE.Vector3 {
  return target.set(Math.cos(state.yaw), 0, -Math.sin(state.yaw));
}
