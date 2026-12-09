import { useState } from 'react';
import {
  DEFAULT_DISTANCE_STEP,
  EARTH_MASS,
  MAX_BODY_DISTANCE,
  MAX_PLANETS,
  MAX_STARS,
  MIN_BODY_DISTANCE,
} from '../config';
import type { BodyKind, BodyPattern, CelestialBody } from '../types';

type BodyEditorPanelProps = {
  bodies: CelestialBody[];
  onChangeBodies: (nextBodies: CelestialBody[]) => void;
  disabled?: boolean;
};

type PresetDefinition = {
  id: string;
  label: string;
  kind: BodyKind;
  name: string;
  color: string;
  radius: number;
  mass: number;
  pattern: BodyPattern;
  description: string;
};

/** No.08 & #11: 既存の天体プリセット一覧（特徴説明付き） */
const PRESET_BODIES: PresetDefinition[] = [
  {
    id: 'preset-sun',
    label: '🌞 太陽（恒星）',
    kind: 'star',
    name: '太陽',
    color: '#ffcc33',
    radius: 0.15,
    mass: 1,
    pattern: 'none',
    description: '標準的な恒星です。強い重力で周囲の惑星を従えます（2個目の恒星として連星を作ることもできます）。',
  },
  {
    id: 'preset-earth',
    label: '🌍 地球',
    kind: 'planet',
    name: '地球',
    color: '#4f8cff',
    radius: 0.05,
    mass: EARTH_MASS,
    pattern: 'none',
    description: '私たちが住む標準的な岩石惑星です。バランスの良い軌道を描きます。',
  },
  {
    id: 'preset-mars',
    label: '🔴 火星',
    kind: 'planet',
    name: '火星',
    color: '#e2603b',
    radius: 0.04,
    mass: 0.107 * EARTH_MASS,
    pattern: 'none',
    description: '地球の約10分の1の重さの小さな赤い惑星です。他の大きな惑星の影響を受けやすい性質があります。',
  },
  {
    id: 'preset-jupiter',
    label: '🟠 木星',
    kind: 'planet',
    name: '木星',
    color: '#d9a066',
    radius: 0.1,
    mass: 317.8 * EARTH_MASS,
    pattern: 'stripe',
    description: '地球の約318倍の重さを持つ巨大なガス惑星です。しま模様が特徴で、近くの小惑星の軌道を大きく曲げます。',
  },
  {
    id: 'preset-saturn',
    label: '🪐 土星',
    kind: 'planet',
    name: '土星',
    color: '#e6c88a',
    radius: 0.09,
    mass: 95.2 * EARTH_MASS,
    pattern: 'stripe',
    description: '地球の約95倍の重さを持つ美しいしま模様の大型ガス惑星です。',
  },
  {
    id: 'preset-neptune',
    label: '🔵 海王星',
    kind: 'planet',
    name: '海王星',
    color: '#3b66e2',
    radius: 0.06,
    mass: 17.1 * EARTH_MASS,
    pattern: 'spot',
    description: '地球の約17倍の重さを持つ深い青色の氷惑星です。特徴的な斑点模様があります。',
  },
];

const PATTERN_LABELS: Record<BodyPattern, string> = {
  none: 'なし（単色）',
  stripe: 'しましま',
  spot: '斑点',
};

/** 距離を共通ルールの範囲内（MIN_BODY_DISTANCE 〜 MAX_BODY_DISTANCE）に収める */
function clampDistance(value: number): number {
  const rounded = Number(value.toFixed(1));
  return Math.min(MAX_BODY_DISTANCE, Math.max(MIN_BODY_DISTANCE, rounded));
}

export function BodyEditorPanel({ bodies, onChangeBodies, disabled = false }: BodyEditorPanelProps) {
  // ⑥ プリセット選択プレビュー用の状態
  const [selectedPreset, setSelectedPreset] = useState<PresetDefinition | null>(null);

  // オリジナル天体作成フォームの状態
  const [customKind, setCustomKind] = useState<BodyKind>('planet');
  const [customName, setCustomName] = useState('オリジナル惑星');
  const [customColor, setCustomColor] = useState('#66e3a4');
  const [customRadius, setCustomRadius] = useState(0.05);
  const [customEarthMassRatio, setCustomEarthMassRatio] = useState(1);
  const [customStarMassRatio, setCustomStarMassRatio] = useState(1);
  const [customPattern, setCustomPattern] = useState<BodyPattern>('none');

  // ③ 配置済み天体の再編集対象 ID
  const [editingBodyId, setEditingBodyId] = useState<string | null>(null);

  // ⑦ 削除確認対象 ID
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // ① 種類ごとの数と上限チェック（惑星10個・恒星2個まで）
  const starCount = bodies.filter((b) => b.kind === 'star').length;
  const planetCount = bodies.filter((b) => b.kind === 'planet').length;
  const isMaxStars = starCount >= MAX_STARS;
  const isMaxPlanets = planetCount >= MAX_PLANETS;

  const canAddKind = (kind: BodyKind): boolean => {
    if (disabled) return false;
    return kind === 'star' ? !isMaxStars : !isMaxPlanets;
  };

  const getLimitReason = (kind: BodyKind): string | null => {
    if (disabled) return '再生中は天体を追加できません';
    if (kind === 'star' && isMaxStars) return `恒星は最大 ${MAX_STARS} 個までです`;
    if (kind === 'planet' && isMaxPlanets) return `惑星は最大 ${MAX_PLANETS} 個までです`;
    return null;
  };

  // ⑤ 新しい天体を追加するときの初期距離（共通ルールの範囲内に収める）
  const getNextDistance = (): number => {
    if (bodies.length === 0) return 0;
    const maxDist = Math.max(...bodies.map((b) => b.distance));
    return clampDistance(maxDist + DEFAULT_DISTANCE_STEP);
  };

  // 天体を追加する共通処理
  const addBody = (template: {
    kind: BodyKind;
    name: string;
    color: string;
    radius: number;
    mass: number;
    pattern: BodyPattern;
  }) => {
    if (!canAddKind(template.kind)) return;

    const newBody: CelestialBody = {
      id: `body-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      kind: template.kind,
      name: template.name.trim() || (template.kind === 'star' ? '新しい恒星' : '新しい惑星'),
      color: template.color,
      radius: template.radius,
      mass: template.mass,
      pattern: template.pattern,
      distance: bodies.length === 0 ? 0 : getNextDistance(),
      speedRatio: 1, // ② 初期速度は自動（1倍）を設定
    };

    onChangeBodies([...bodies, newBody]);
  };

  const handleAddCustomBody = () => {
    const internalMass =
      customKind === 'star' ? customStarMassRatio : customEarthMassRatio * EARTH_MASS;

    addBody({
      kind: customKind,
      name: customName,
      color: customColor,
      radius: customRadius,
      mass: internalMass,
      pattern: customPattern,
    });
  };

  const updateBody = (id: string, patch: Partial<CelestialBody>) => {
    if (disabled) return;
    onChangeBodies(bodies.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  };

  const confirmRemoveBody = (id: string) => {
    if (disabled) return;
    onChangeBodies(bodies.filter((b) => b.id !== id));
    if (editingBodyId === id) setEditingBodyId(null);
    setConfirmDeleteId(null);
  };

  return (
    <section
      aria-label="天体の作成と編集パネル"
      style={{
        marginTop: '16px',
        padding: '16px',
        borderRadius: '12px',
        background: '#131c31',
        color: '#f0f4ff',
        display: 'grid',
        gap: '16px',
      }}
    >
      <header
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '8px',
        }}
      >
        <h2 style={{ margin: 0, fontSize: '1.1rem' }}>天体を作る・編集する</h2>
        <span style={{ fontSize: '0.85rem', color: '#a8b8d8' }}>
          惑星 {planetCount} / {MAX_PLANETS} 個 ・ 恒星 {starCount} / {MAX_STARS} 個
        </span>
      </header>

      {/* ① 上限に達している場合は理由を分かりやすく表示 */}
      {(isMaxPlanets || isMaxStars) && (
        <p
          role="status"
          style={{
            margin: 0,
            padding: '8px 12px',
            borderRadius: '8px',
            background: '#2b2118',
            border: '1px solid #8a5a2b',
            color: '#ffd6a5',
            fontSize: '0.85rem',
          }}
        >
          {isMaxPlanets && `※ 惑星が上限（${MAX_PLANETS}個）に達しているため、新しい惑星は追加できません。`}
          {isMaxPlanets && isMaxStars && <br />}
          {isMaxStars && `※ 恒星が上限（${MAX_STARS}個）に達しているため、新しい恒星は追加できません。`}
        </p>
      )}

      {/* ⑥ 既存の天体から選ぶ（候補選択 → 特徴確認 → 追加） */}
      <div style={{ display: 'grid', gap: '10px' }}>
        <h3 style={{ margin: 0, fontSize: '0.95rem' }}>既存の天体から追加（候補を選んで特徴を確認）</h3>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
          {PRESET_BODIES.map((preset) => {
            const isSelected = selectedPreset?.id === preset.id;
            const limitReason = getLimitReason(preset.kind);
            return (
              <button
                key={preset.id}
                type="button"
                title={limitReason ?? `${preset.name}の特徴を見る`}
                onClick={() => setSelectedPreset(isSelected ? null : preset)}
                style={{
                  padding: '6px 12px',
                  borderRadius: '8px',
                  border: isSelected ? '2px solid #60a5fa' : '1px solid #354a75',
                  background: isSelected ? '#1e3a6e' : '#223357',
                  color: '#ffffff',
                  cursor: 'pointer',
                  opacity: limitReason ? 0.65 : 1,
                }}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        {/* 選択したプリセットの特徴プレビューカード */}
        {selectedPreset && (
          <div
            style={{
              padding: '12px',
              borderRadius: '8px',
              background: '#0e1526',
              border: '1px solid #3b82f6',
              display: 'grid',
              gap: '8px',
              fontSize: '0.9rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span
                style={{
                  display: 'inline-block',
                  width: '16px',
                  height: '16px',
                  borderRadius: '50%',
                  background: selectedPreset.color,
                }}
              />
              <strong>{selectedPreset.name}</strong>
              <span style={{ fontSize: '0.8rem', color: '#93c5fd' }}>
                （{selectedPreset.kind === 'star' ? '恒星' : '惑星'}）
              </span>
            </div>
            <p style={{ margin: 0, color: '#cbd5e1', lineHeight: 1.5 }}>{selectedPreset.description}</p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', fontSize: '0.82rem', color: '#94a3b8' }}>
              <span>大きさ（半径）: {selectedPreset.radius}</span>
              <span>
                重さ:{' '}
                {selectedPreset.kind === 'star'
                  ? `太陽の ${selectedPreset.mass} 倍`
                  : `地球の ${(selectedPreset.mass / EARTH_MASS).toFixed(2)} 倍`}
              </span>
              <span>模様: {PATTERN_LABELS[selectedPreset.pattern]}</span>
            </div>
            {getLimitReason(selectedPreset.kind) ? (
              <p style={{ margin: 0, color: '#fca5a5', fontSize: '0.85rem' }}>
                {getLimitReason(selectedPreset.kind)}
              </p>
            ) : (
              <div style={{ display: 'flex', gap: '8px', marginTop: '4px' }}>
                <button
                  type="button"
                  onClick={() => {
                    addBody(selectedPreset);
                    setSelectedPreset(null);
                  }}
                  style={{
                    padding: '6px 14px',
                    borderRadius: '6px',
                    border: 'none',
                    background: '#3b82f6',
                    color: '#fff',
                    fontWeight: 'bold',
                    cursor: 'pointer',
                  }}
                >
                  この天体を宇宙に追加する
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedPreset(null)}
                  style={{
                    padding: '6px 12px',
                    borderRadius: '6px',
                    border: '1px solid #475569',
                    background: 'transparent',
                    color: '#cbd5e1',
                    cursor: 'pointer',
                  }}
                >
                  閉じる
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* オリジナルの天体を作る */}
      <details
        style={{
          background: '#0e1526',
          padding: '12px',
          borderRadius: '8px',
          border: '1px solid #263755',
        }}
      >
        <summary style={{ cursor: 'pointer', fontWeight: 'bold', fontSize: '0.95rem' }}>
          ✨ オリジナルの天体を作る
        </summary>
        <div style={{ marginTop: '12px', display: 'grid', gap: '10px', fontSize: '0.9rem' }}>
          <label style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <span>種類:</span>
            <select
              value={customKind}
              disabled={disabled}
              onChange={(e) => setCustomKind(e.target.value as BodyKind)}
            >
              <option value="planet" disabled={isMaxPlanets}>
                惑星（上限 {MAX_PLANETS} 個）
              </option>
              <option value="star" disabled={isMaxStars}>
                恒星（上限 {MAX_STARS} 個）
              </option>
            </select>
          </label>

          <label style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <span>名前:</span>
            <input
              type="text"
              value={customName}
              disabled={disabled}
              maxLength={16}
              onChange={(e) => setCustomName(e.target.value)}
            />
          </label>

          <label style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <span>色:</span>
            <input
              type="color"
              value={customColor}
              disabled={disabled}
              onChange={(e) => setCustomColor(e.target.value)}
            />
            <span>模様:</span>
            <select
              value={customPattern}
              disabled={disabled}
              onChange={(e) => setCustomPattern(e.target.value as BodyPattern)}
            >
              <option value="none">なし</option>
              <option value="stripe">しましま</option>
              <option value="spot">斑点</option>
            </select>
          </label>

          <label style={{ display: 'grid', gap: '4px' }}>
            <span>大きさ（半径）: {customRadius.toFixed(2)}</span>
            <input
              type="range"
              min={0.02}
              max={0.25}
              step={0.01}
              value={customRadius}
              disabled={disabled}
              onChange={(e) => setCustomRadius(Number(e.target.value))}
            />
          </label>

          {customKind === 'planet' ? (
            <label style={{ display: 'grid', gap: '4px' }}>
              <span>重さ（地球の何倍か）: {customEarthMassRatio} 倍</span>
              <input
                type="range"
                min={0.1}
                max={350}
                step={0.1}
                value={customEarthMassRatio}
                disabled={disabled}
                onChange={(e) => setCustomEarthMassRatio(Number(e.target.value))}
              />
            </label>
          ) : (
            <label style={{ display: 'grid', gap: '4px' }}>
              <span>重さ（太陽の何倍か）: {customStarMassRatio.toFixed(1)} 倍</span>
              <input
                type="range"
                min={0.2}
                max={3.0}
                step={0.1}
                value={customStarMassRatio}
                disabled={disabled}
                onChange={(e) => setCustomStarMassRatio(Number(e.target.value))}
              />
            </label>
          )}

          {getLimitReason(customKind) ? (
            <p style={{ margin: 0, color: '#fca5a5', fontSize: '0.85rem' }}>
              {getLimitReason(customKind)}
            </p>
          ) : (
            <button
              type="button"
              onClick={handleAddCustomBody}
              style={{
                padding: '8px 14px',
                borderRadius: '8px',
                border: 'none',
                background: '#3b82f6',
                color: '#fff',
                fontWeight: 'bold',
                cursor: 'pointer',
              }}
            >
              この天体を追加する
            </button>
          )}
        </div>
      </details>

      {/* ③ & ⑤ & ⑦ 配置済み天体の一覧（距離調整・パラメータ再編集・確認付き削除） */}
      <div style={{ display: 'grid', gap: '10px' }}>
        <h3 style={{ margin: 0, fontSize: '0.95rem' }}>配置中の天体（距離・見た目の編集）</h3>
        {bodies.map((body, index) => {
          const isPrimary = index === 0;
          const isEditing = editingBodyId === body.id;
          const isConfirmingDelete = confirmDeleteId === body.id;

          return (
            <div
              key={body.id}
              style={{
                padding: '12px',
                borderRadius: '8px',
                background: '#0e1526',
                border: isEditing ? '1px solid #60a5fa' : '1px solid #263755',
                display: 'grid',
                gap: '10px',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '8px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span
                    style={{
                      display: 'inline-block',
                      width: '14px',
                      height: '14px',
                      borderRadius: '50%',
                      background: body.color,
                    }}
                  />
                  <strong>{body.name}</strong>
                  <span style={{ fontSize: '0.8rem', color: '#8fa3c8' }}>
                    （{isPrimary ? '主星・中心' : body.kind === 'star' ? '第2恒星' : '惑星'}）
                  </span>
                </div>

                <div style={{ display: 'flex', gap: '6px' }}>
                  {/* ③ 再編集ボタン（主星も含め色・柄・大きさ・重さを再編集可能） */}
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => setEditingBodyId(isEditing ? null : body.id)}
                    style={{
                      padding: '4px 10px',
                      fontSize: '0.8rem',
                      borderRadius: '6px',
                      border: '1px solid #3b82f6',
                      background: isEditing ? '#1e3a6e' : '#172544',
                      color: '#bfdbfe',
                      cursor: disabled ? 'not-allowed' : 'pointer',
                    }}
                  >
                    {isEditing ? '編集を閉じる' : 'パラメータ編集'}
                  </button>

                  {!isPrimary && (
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => setConfirmDeleteId(body.id)}
                      style={{
                        padding: '4px 8px',
                        fontSize: '0.8rem',
                        borderRadius: '6px',
                        border: '1px solid #6b303a',
                        background: '#3b1c22',
                        color: '#ffb3be',
                        cursor: disabled ? 'not-allowed' : 'pointer',
                      }}
                    >
                      削除
                    </button>
                  )}
                </div>
              </div>

              {/* ⑦ 削除前の確認表示 */}
              {isConfirmingDelete && (
                <div
                  role="alert"
                  style={{
                    padding: '8px 12px',
                    borderRadius: '6px',
                    background: '#3b1c22',
                    border: '1px solid #f43f5e',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '8px',
                    fontSize: '0.85rem',
                  }}
                >
                  <span>「{body.name}」を本当に削除しますか？</span>
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <button
                      type="button"
                      onClick={() => confirmRemoveBody(body.id)}
                      style={{
                        padding: '4px 10px',
                        borderRadius: '4px',
                        border: 'none',
                        background: '#e11d48',
                        color: '#fff',
                        fontWeight: 'bold',
                        cursor: 'pointer',
                      }}
                    >
                      削除する
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      style={{
                        padding: '4px 10px',
                        borderRadius: '4px',
                        border: '1px solid #94a3b8',
                        background: 'transparent',
                        color: '#f8fafc',
                        cursor: 'pointer',
                      }}
                    >
                      キャンセル
                    </button>
                  </div>
                </div>
              )}

              {/* ③ 配置済み天体のパラメータ再編集フォーム（名前・色・柄・大きさ・重さ） */}
              {isEditing && (
                <div
                  style={{
                    padding: '10px',
                    borderRadius: '6px',
                    background: '#131d36',
                    border: '1px solid #2e4575',
                    display: 'grid',
                    gap: '8px',
                    fontSize: '0.85rem',
                  }}
                >
                  <label style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                    <span>名前:</span>
                    <input
                      type="text"
                      value={body.name}
                      disabled={disabled}
                      maxLength={16}
                      onChange={(e) => updateBody(body.id, { name: e.target.value })}
                    />
                  </label>

                  <label style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                    <span>色:</span>
                    <input
                      type="color"
                      value={body.color}
                      disabled={disabled}
                      onChange={(e) => updateBody(body.id, { color: e.target.value })}
                    />
                    <span>模様:</span>
                    <select
                      value={body.pattern}
                      disabled={disabled}
                      onChange={(e) =>
                        updateBody(body.id, { pattern: e.target.value as BodyPattern })
                      }
                    >
                      <option value="none">なし</option>
                      <option value="stripe">しましま</option>
                      <option value="spot">斑点</option>
                    </select>
                  </label>

                  <label style={{ display: 'grid', gap: '2px' }}>
                    <span>大きさ（半径）: {body.radius.toFixed(2)}</span>
                    <input
                      type="range"
                      min={0.02}
                      max={0.25}
                      step={0.01}
                      value={body.radius}
                      disabled={disabled}
                      onChange={(e) => updateBody(body.id, { radius: Number(e.target.value) })}
                    />
                  </label>

                  {body.kind === 'planet' ? (
                    <label style={{ display: 'grid', gap: '2px' }}>
                      <span>重さ（地球の何倍か）: {(body.mass / EARTH_MASS).toFixed(1)} 倍</span>
                      <input
                        type="range"
                        min={0.1}
                        max={350}
                        step={0.1}
                        value={Number((body.mass / EARTH_MASS).toFixed(1))}
                        disabled={disabled}
                        onChange={(e) =>
                          updateBody(body.id, { mass: Number(e.target.value) * EARTH_MASS })
                        }
                      />
                    </label>
                  ) : (
                    <label style={{ display: 'grid', gap: '2px' }}>
                      <span>重さ（太陽の何倍か）: {body.mass.toFixed(1)} 倍</span>
                      <input
                        type="range"
                        min={0.2}
                        max={3.0}
                        step={0.1}
                        value={body.mass}
                        disabled={disabled}
                        onChange={(e) => updateBody(body.id, { mass: Number(e.target.value) })}
                      />
                    </label>
                  )}
                </div>
              )}

              {/* ⑤ 距離のバー（共通ルール MIN_BODY_DISTANCE 〜 MAX_BODY_DISTANCE と完全一致） */}
              {!isPrimary && (
                <label style={{ display: 'grid', gap: '2px', fontSize: '0.85rem' }}>
                  <span>主星からの距離: {body.distance.toFixed(1)}（地球 = 1）</span>
                  <input
                    type="range"
                    min={MIN_BODY_DISTANCE}
                    max={MAX_BODY_DISTANCE}
                    step={0.1}
                    value={body.distance}
                    disabled={disabled}
                    onChange={(e) =>
                      updateBody(body.id, { distance: clampDistance(Number(e.target.value)) })
                    }
                  />
                </label>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
