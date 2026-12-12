// 試しながら決める数字はここにまとめる。ほかのファイルに同じ数字を直接書かない。

/** 太陽と同じ重さの恒星の周りを距離1で回るときの、1周の秒数 */
export const ORBIT_SECONDS = 30;

/** 重力の定数 × 太陽の重さ。距離1・重さ1のとき1周がちょうど ORBIT_SECONDS 秒になる */
export const GM_SUN = (4 * Math.PI ** 2) / ORBIT_SECONDS ** 2;

/** 部屋の中での大きさ：距離1 が何メートルか（仮の値。⑬で調整） */
export const METERS_PER_DISTANCE = 0.5;

/**
 * 天体の大きさの倍率。天体のデータの半径（radius）に掛けたものを、見える大きさとぶつかる大きさにする。
 * 距離（軌道）はそのままで、天体だけを大きく見せる。描く・手で触る・衝突を判定する所は、どれも bodySize を通す
 */
export const BODY_SIZE_SCALE = 2;

/** 天体の見える・ぶつかる半径（距離の単位） */
export function bodySize(radius: number): number {
  return radius * BODY_SIZE_SCALE;
}

/** 疑似ARで画面中央の照準が示す主星の距離（メートル） */
export const PLACE_STAR_AR_DISTANCE_METERS = 2;

/** 銀河の名前の長さの上限（文字）。見出しや Quest のパネル、みんなの宇宙の一覧で1行に収まる長さ */
export const MAX_UNIVERSE_NAME_LENGTH = 20;

/** 惑星の数の上限（恒星とは別に数える） */
export const MAX_PLANETS = 10;

/** 恒星の数の上限（仮の値。動作確認ができたら増やす。⑫） */
export const MAX_STARS = 2;

/** 主星からこの距離より遠く離れたら「飛び出し」とする */
export const ESCAPE_DISTANCE = 20;

/** 地球の重さ（太陽 = 1）。惑星の重さを「地球の何倍か」から直すときに使う */
export const EARTH_MASS = 3.003e-6;

/** 特殊イベントの発生質量（アプリ内ルール、太陽 = 1） */
export const PLANET_IGNITION_MASS = 750 * EARTH_MASS;
export const BLACK_HOLE_MASS = 9.5;

/** 最初から太陽の10倍の質量を持つ超巨星プリセットはブラックホール化の例外にする */
export const BLACK_HOLE_EXEMPT_MODELS = ['antares', 'rigel', 'betelgeuse'] as const;

export function isBlackHoleCandidate(body: { kind: string; model?: string }, mass: number): boolean {
  if (body.kind !== 'star' || mass < BLACK_HOLE_MASS) return false;
  return !(BLACK_HOLE_EXEMPT_MODELS as readonly string[]).includes(body.model ?? '');
}

/** ブラックホールが周囲の天体を吸い込む力（接線方向の減衰率 / 秒・中心方向への引き込み加速度） */
export const BLACK_HOLE_SUCTION_DRAG = 0.25;
export const BLACK_HOLE_SUCTION_PULL = 0.06;

/** 早送りの倍率 */
export const TIME_SCALES = [1, 2, 5, 10] as const;

/** 距離の単位をメートルに直す。3D表示で描く直前の1か所だけで使う */
export function toMeters(distance: number): number {
  return distance * METERS_PER_DISTANCE;
}

// 手の操作（Quest のハンドトラッキング。#42・#45）。Quest 3 で確かめた値（prototype/quest/README.md）

/** 親指と人差し指の先がこれより近いと「つまむ」（m） */
export const PINCH_ON_METERS = 0.02;

/** つまんでいる間は、これより離れるまで離したことにしない（m。ちらつき防止） */
export const PINCH_OFF_METERS = 0.035;

/** 4本の指のまっすぐ度がすべてこれより大きければ「パー」（Quest 3 で 1.00） */
export const OPEN_STRAIGHTNESS = 0.9;

/** 4本の指のまっすぐ度がすべてこれより小さければ「グー」（Quest 3 で 0.40〜0.50） */
export const FIST_STRAIGHTNESS = 0.7;

/** 同じ手の形がこの秒数続いたら確定にする（関係ない手の動きで反応しないように） */
export const GESTURE_CONFIRM_SECONDS = 0.3;

/**
 * 手の関節が取れないフレームが続いても、この秒数までは直前の手の状態を使う（手が一瞬隠れただけで見失わないように）。
 * Quest は指が重なったり、手が視界の端に寄ったりすると、数フレームだけ関節を返さないことがある
 */
export const HAND_DROP_GRACE_SECONDS = 0.2;

/** つまむ位置から、天体の表面までがこの距離（m）より近ければ、その天体をつかむ（#43） */
export const GRAB_REACH_METERS = 0.1;

/**
 * 両手を合わせたと見なす、手のひらの面に垂直な向きの、手のひらの真ん中どうしの距離（m）。
 * ぴったり合わせなくてもよいように少し広め（#67）
 */
export const PALMS_TOGETHER_METERS = 0.1;

/**
 * 両手を合わせたと見なす、手のひらの面に沿った向きの、手のひらの真ん中どうしのずれ（m）。
 * 合わせ方が上下・前後に少しずれていてもよく、手のひらを下にして横に並べた手（約9cm離れる）は外れる大きさ
 */
export const PALMS_SIDE_OFFSET_METERS = 0.07;

/**
 * 両手のひらの面がそろっていると見なす値（0〜1。両手のひらの向きどうしの内積の大きさ。0.5 は 60度まで）（#67）。
 * 手を合わせると両手の真ん中がほぼ重なり、その結ぶ向きはぶれるので、手のひらの向きどうしで比べる
 */
export const PALMS_PARALLEL = 0.5;

/** 両手を合わせたまま、この秒数待つと天体が出てくる（#67） */
export const CREATE_HOLD_SECONDS = 2;

/**
 * 両手を合わせている間に、片手（両手）を見失っても、この秒数までは数えたところで止めて待つ。
 * 手を合わせると、片手がもう片方に隠れて見失いやすい
 */
export const CREATE_LOST_GRACE_SECONDS = 1;

/** 手を見失っても、この秒数までは取り消さない（両手を合わせると片手が隠れやすいため）（#67） */
export const HAND_LOST_GRACE_SECONDS = 0.5;

/** 両手をこの距離（m）より開いたら、つまんで天体を置ける（合わせたままの誤反応を防ぐ）（#67） */
export const CREATE_MIN_SPREAD_METERS = 0.15;

/** 手の間に天体を出すとき（新しい天体・両手で握る）、天体の表面と手の間に空けておく距離（m） */
export const HAND_BODY_GAP_METERS = 0.03;

/** Quest で主星をつまんで宇宙の高さを変えるときの範囲（床からの m） */
export const XR_HEIGHT_RANGE_METERS = { min: 0.4, max: 2.0 } as const;

/** Quest で主星をつまんで宇宙を左右に動かせる範囲。はじめの場所から水平にこの距離（m）まで */
export const XR_SIDE_RANGE_METERS = 1.5;

// 片手のL字で、親指と人差し指の間を狭めたり広げたりして、天体の大きさを変える（#56）

/** L字の人差し指のまっすぐ度がこれより大きければ、伸ばしている（パーの判定より少しゆるい） */
export const L_INDEX_STRAIGHTNESS = 0.85;

/** L字の中指・薬指・小指のまっすぐ度がこれより小さければ、曲げている（グーの判定より少しゆるい。軽く曲げていればよい） */
export const L_OTHER_MAX_STRAIGHTNESS = 0.8;

/** L字の親指のまっすぐ度がこれより大きければ、親指を伸ばしている */
export const L_THUMB_STRAIGHTNESS = 0.8;

/** 親指と人差し指の向きのそろい具合（cos）がこれより小さければ、L字に開いている（0.5 ≒ 60度以上）。
 * 人差し指を立てただけ（つつく・光線）で親指が少し開いていても、L字にならないように、はっきり開いたときだけにする */
export const L_MAX_THUMB_INDEX_COS = 0.5;

/** 一度L字になったら、それぞれの値をこれだけゆるめて判定する（形が少しくずれても途切れないように） */
export const L_KEEP_MARGIN = 0.1;

/** L字（や両手で握る形）が途切れても、この秒数のうちなら、作っている途中のまま数え続ける */
export const FRAME_FLICKER_SECONDS = 0.2;

/**
 * 親指と人差し指の先の開き（m）と、天体の大きさの対応。min 以下で一番小さく、max 以上で一番大きい（RADIUS_RANGE）。
 * 間は、小さい天体を細かく変えられるように、大きさの比でならす（対数）
 */
export const L_RESIZE_GAP_METERS = { min: 0.02, max: 0.12 } as const;

/** 指の開きに合わせた大きさへ、1秒でどれだけ近づけるか（大きいほどすぐ追いつく。始めたときに急に変わらないように） */
export const L_RESIZE_FOLLOW_SPEED = 10;

// パネルのボタンを指で押すとき、見えている手をボタンの面で止める（Quest のキーボードと同じように）

/** 指先がボタンの面からこの深さ（m）までなら、手をボタンの面まで戻して見せる。これより奥まで入れたら、本当の位置に見せる */
export const PUSH_STOP_MAX_DEPTH_METERS = 0.08;

// 人差し指で天体をつつくと選択し、編集パネルを開く

/** 人差し指の先が、天体の表面からこの距離（m）より近ければ、触れたとする（指先の位置の揺れのぶん） */
export const POKE_MARGIN_METERS = 0.025;

// 手元に浮かべた天体（パネルの横の見本・作ったばかりの下書き）を、指でなでると回る

/** 人差し指の先が、表面からこの距離（m）より近ければ、なでているとする */
export const SWIPE_SPIN_REACH_METERS = 0.02;

/** なでている間、指の動きにどれだけ早く追いつくか（大きいほど指にぴったりつく） */
export const SWIPE_SPIN_GRIP = 15;

/** 離したあと、元のゆっくりした回転に戻る早さ（小さいほど長く回り続ける） */
export const SWIPE_SPIN_DAMPING = 0.5;

/** 回る速さの上限（ラジアン/秒。約2回転/秒） */
export const SWIPE_SPIN_MAX = 12;

// 編集中、人差し指と中指を立て続けると指先から光線が出て、天体を切ると消せる

/** 人差し指と中指を立てたまま、この秒数続けると光線が出る */
export const CUT_CHARGE_SECONDS = 2;

/** 光線の長さ（m） */
export const CUT_LASER_LENGTH_METERS = 1.5;

// 再生中、天体のない所でつまんでひねると、宇宙全体の速さ（TIME_SCALES）が変わる

/** この角度（度）ひねるごとに、速さを1段変える */
export const DIAL_STEP_DEGREES = 40;

/** ひねる向き：1 なら自分から見て時計回り（右ねじを締める向き）で速く、-1 なら逆 */
export const DIAL_DIRECTION = 1;

// 手のひらを上に向けると、ホーム・保存のパネルが手の上に出る（#56）

/** 手のひらが上を向いている：手のひらの向きと真上とのそろい具合（cos）がこれより大きい（0.7 ≒ 45度以内） */
export const PALM_TO_EDIT_UP = 0.7;

/** 手を開いている：取れた指のまっすぐ度が、どれもこれより大きい */
export const PALM_TO_EDIT_OPEN_STRAIGHTNESS = 0.8;

/** 手のひらを上に向けたまま、この秒数続けると開く */
export const PALM_TO_EDIT_HOLD_SECONDS = 2;

/** 手の上に出すパネルの下の縁と、手のひらとの間の高さ（m） */
export const PANEL_ABOVE_HAND_GAP = 0.1;

// 編集が終わった天体を、両手で握って人差し指で置く（#56）

/** 握っているとみなす、両手のひらの真ん中どうしの距離（m）。指を組むと手のひらは少し離れる */
export const CLASP_MAX_PALM_GAP_METERS = 0.12;

/** 人差し指を立てているとき、ほかの指（中指・薬指・小指）は、取れた指のまっすぐ度がどれもこれより小さい */
export const POINT_OTHER_MAX_STRAIGHTNESS = 0.8;

/** 両手で握ったまま、この秒数続けると、天体が手に移る */
export const CLASP_HOLD_SECONDS = 0.5;

/** 下書きの天体から、この距離（m）以内で握ったときだけ反応する（天体を握るように） */
export const CLASP_NEAR_DRAFT_METERS = 0.3;

/** 握るとき：両手のひらの真ん中どうしの距離から、この分（手の厚み）を引いたものを、天体が入る幅とする（m） */
export const CLASP_HAND_THICKNESS_METERS = 0.04;

/** 指先の天体は、表面が指先からこの距離（m）浮いた位置に出す */
export const CARRY_FLOAT_METERS = 0.05;

/** 人差し指を立てている：人差し指のまっすぐ度がこれより大きい */
export const POINT_INDEX_STRAIGHTNESS = 0.85;

/** メートルを距離の単位に直す。手の位置など、部屋の中の位置を宇宙の距離にするときだけ使う */
export function fromMeters(meters: number): number {
  return meters / METERS_PER_DISTANCE;
}
