import type { SimulationState } from './physics/simulation';

export type TeamMemberCredit = {
  id: 'kousuke' | 'kasumi' | 'ryoma' | 'yuka';
  name: string;
  icon: string;
  devRole: string;
  devDetail: string;
  presentationRole: string;
};

export type PresentationRoleGroup = {
  role: string;
  names: string;
  memberIds: TeamMemberCredit['id'][];
};

export type DevEnvironmentSection = {
  category: string;
  items: string[];
};

export type DevStatItem = {
  label: string;
  value: string;
};

const baseUrl = import.meta.env.BASE_URL ?? '/';

export const ENDING_META = {
  eventName: 'P2Hacks',
  eventFullName: 'P2Hacks 2026',
  teamName: 'うおーず',
  appName: 'ビッグバン',
  tagline: '退屈な日常を非日常(!)に変換するアプリ',
  theme: 'テーマ：「！」',
} as const;

export const TEAM_MEMBERS: readonly TeamMemberCredit[] = [
  {
    id: 'kousuke',
    name: 'こうすけ',
    icon: `${baseUrl}credits/kousuke.jpg`,
    devRole: '① 3D表示 ＋ 疑似AR',
    devDetail: '天体の見た目・爆発・ブラックホール演出・カメラ映像の背景・スマホ向き操作・Quest空間表示',
    presentationRole: '実機（デモ）',
  },
  {
    id: 'kasumi',
    name: 'かすみ',
    icon: `${baseUrl}credits/kasumi.jpg`,
    devRole: '② 宇宙の計算',
    devDetail: '重力・公転の自動計算・衝突と飲み込み判定・直し方のヒント・時間操作・再生中の速さ変更',
    presentationRole: 'リコーダー（曲演奏）',
  },
  {
    id: 'ryoma',
    name: 'りょうま',
    icon: `${baseUrl}credits/ryoma.jpg`,
    devRole: '③ 手の操作とVRゴーグル',
    devDetail: 'モード切替・Quest 3 AR表示・ハンドトラッキング操作・3D編集パネル',
    presentationRole: '発表',
  },
  {
    id: 'yuka',
    name: 'ゆうか',
    icon: `${baseUrl}credits/yuka.jpg`,
    devRole: '④ 画面と共有',
    devDetail: '起動と画面遷移・宇宙作成と再生UI・端末内保存・一覧と詳細・デザイン統一',
    presentationRole: 'リコーダー（曲演奏）',
  },
];

export const PRESENTATION_ROLES: readonly PresentationRoleGroup[] = [
  { role: '発表', names: 'りょうま', memberIds: ['ryoma'] },
  { role: '実機（デモ）', names: 'こうすけ', memberIds: ['kousuke'] },
  { role: 'リコーダー（曲演奏）', names: 'かすみ・ゆうか', memberIds: ['kasumi', 'yuka'] },
];

export const DEV_ENVIRONMENT: readonly DevEnvironmentSection[] = [
  {
    category: 'プログラミング言語',
    items: ['TypeScript', 'HTML / CSS'],
  },
  {
    category: 'フレームワーク・ライブラリ',
    items: [
      'Vite + React',
      'three.js + react-three-fiber + drei',
      'WebXR + @react-three/xr',
      'カメラ機能・向きセンサー（疑似AR）',
      'localStorage（端末内保存）',
    ],
  },
  {
    category: '開発ツール・サービス',
    items: [
      'GitHub（Issues / Pull Requests）',
      'Cloudflare Workers & Pages',
      'VS Code',
      'Figma（画面設計・ロゴ）',
      'Meta Quest 3 / Quest Emulator',
      'scrcpy / 画面ミラーリング / Chrome リモートデバッグ',
    ],
  },
  {
    category: '3Dモデル・素材',
    items: ['Blender 自作モデル & NASA 等公開資料（24モデル・10種の柄）'],
  },
];

export const DEV_STATS: readonly DevStatItem[] = [
  { label: '開発期間', value: '2026.12.05 – 12.12（8日間）' },
  { label: 'Commits', value: '360+' },
  { label: 'Merged PRs', value: '69+' },
  { label: '3D Models', value: '24' },
];

export const DEV_HIGHLIGHTS: readonly string[] = [
  '「予想せず、動かして・試して・直す」体験を軸に設計',
  '初日に共通ルール（型・単位）を確定し、4人並行開発 → 12/9 に早期結合',
  '計算と見せ方を分離し、Quest 3 AR / PC / スマホ疑似AR を共通化',
  '全タスクを GitHub Issues & PR レビューで管理（メイン＋サブ協力体制）',
  'Quest AR 空間内で完結する、指で押せる 3D パネル＆ハンドトラッキング',
];

/**
 * 生きているブラックホールが、宇宙にあるほかの全天体を飲み込んだとき
 * （ほかに天体がなければブラックホール化から 1.5 秒経過したとき）に true を返す。
 */
export function hasBlackHoleSwallowedAll(state: SimulationState): boolean {
  const blackHoleIds = new Set(
    state.bodies.filter((b) => b.alive && b.transformation === 'blackhole').map((b) => b.id),
  );
  if (blackHoleIds.size === 0) return false;
  const others = state.bodies.filter((b) => !blackHoleIds.has(b.id));
  if (others.length === 0) return state.elapsedTime >= 1.5;
  if (others.some((b) => b.alive)) return false;
  return state.events.some((e) => e.type === 'swallow' && blackHoleIds.has(e.bodyIds[0]));
}
