import type { BodyModelId } from './bodyModels';

// 共通ルールの型。README の「共通ルール」と同じ内容。
// 変えるときは Issue に書き、全員に知らせてから変える。

/** 天体の種類 */
export type BodyKind = 'star' | 'planet';

/** 天体の柄 */
export type BodyPattern = 'none' | 'stripe' | 'spot' | 'cloud' | 'swirl' | 'land' | 'crater' | 'crack' | 'groove' | 'volcano';

/** 編集で決める天体の情報（保存するデータ） */
export type CelestialBody = {
  id: string;
  kind: BodyKind;
  /** 外部モデルを使うときの識別子 */
  model?: BodyModelId;
  name: string;
  /** 色。例: '#ffcc33' */
  color: string;
  /** 見た目の半径（距離の単位。地球と太陽の距離 = 1）。衝突の判定にも使う */
  radius: number;
  /** 重さ（太陽 = 1） */
  mass: number;
  pattern: BodyPattern;
  /** 主星からの距離（地球と太陽の距離 = 1）。主星は 0 */
  distance: number;
  /** 自動の速さ（ちょうど円を描く速さ）の何倍か。1 = 自動 */
  speedRatio: number;
};

/** 宇宙（保存するデータ） */
export type Universe = {
  id: string;
  /** 銀河の名前 */
  name: string;
  ownerId: string;
  /** 作った人のニックネーム（みんなの宇宙の一覧に出す） */
  ownerName: string;
  /** 先頭の恒星を主星とする */
  bodies: CelestialBody[];
  isPublic: boolean;
  /** ISO 8601 の日時 */
  createdAt: string;
};

/**
 * 3次元のベクトル [x, y, z]（距離の単位）。
 * 主星を置いた場所が原点。x が一列に並ぶ向き（右）、y が上、z が手前。
 * 惑星は y = 0 の水平な面で、上から見て反時計回りに回る。
 */
export type Vec3 = [number, number, number];

/** 再生中の計算用の状態（保存しない） */
export type SimBody = {
  id: string;
  /** 位置（距離の単位） */
  position: Vec3;
  /** 速度（距離の単位 / 秒） */
  velocity: Vec3;
  mass: number;
  radius: number;
  /** 衝突などで消えたら false */
  alive: boolean;
  /** 再生中に起きた天体の変化 */
  transformation?: SpecialEventType;
};

export type SpecialEventType = 'ignite' | 'blackhole';

/** 出来事の種類（衝突・飲み込み・飛び出し・特殊イベント） */
export type SimEventType = 'collision' | 'swallow' | 'escape' | SpecialEventType;

/** 計算側から見せ方の側に知らせる出来事 */
export type SimEvent = {
  type: SimEventType;
  /** 起きた場所 */
  position: Vec3;
  /** 関係した天体の id */
  bodyIds: string[];
  /** 再生を始めてからの秒数 */
  time: number;
};
