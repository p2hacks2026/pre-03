// 天体と宇宙のデータの形（README「共通ルール」）。
// 変えたいときは Issue に書き、全員に知らせてから変える。

export type BodyKind = 'star' | 'planet';

export type CelestialBody = {
  id: string;
  kind: BodyKind;
  name: string;
  color: string; // 例: '#ffcc33'
  radius: number; // 見た目の大きさ（m）。衝突の判定にも使う
  mass: number; // 太陽 = 1
  pattern: 'none' | 'stripe' | 'spot';
  distance: number; // 主星からの距離（地球 = 1）
  speed: number | 'auto'; // 'auto' はちょうど円を描く速さ
};

export type Universe = {
  id: string;
  name: string; // 銀河の名前
  ownerId: string;
  bodies: CelestialBody[]; // 先頭の恒星を主星とする
  isPublic: boolean;
  createdAt: string;
};
