import { useState } from 'react';
import { bodySize, EARTH_MASS } from '../config';
import {
  BODY_COLORS,
  BODY_LIMIT,
  canAddBody,
  DISTANCE_RANGE,
  MASS_RANGE,
  BODY_PATTERNS,
  PATTERN_LABEL,
  RADIUS_RANGE,
  minDistanceFrom,
  removeBody,
  updateBody,
} from '../core/bodyEdits';
import { hasBodyModel, MODEL_PATTERN_NOTE } from '../bodyModels';
import { sampleUniverse } from '../sample';
import { bodyPresets } from '../presets';
import type { BodyKind, BodyPattern, CelestialBody } from '../types';

type BodyEditorPanelProps = {
  bodies: CelestialBody[];
  onChangeBodies: (nextBodies: CelestialBody[]) => void;
  disabled?: boolean;
};

type BodyTemplate = Pick<CelestialBody, 'kind' | 'name' | 'color' | 'radius' | 'mass' | 'pattern' | 'model'>;

type PresetDefinition = BodyTemplate & {
  id: string;
  label: string;
  description: string;
};

/** 既存の天体プリセット一覧（特徴説明付き） */
const PRESET_BODIES: PresetDefinition[] = [
  {
    id: 'preset-sun', model: 'sun',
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
    id: 'preset-mars', model: 'mars',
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
    id: 'preset-jupiter', model: 'jupiter',
    label: '🟠 木星',
    kind: 'planet',
    name: '木星',
    color: '#d9a066',
    radius: 0.1,
    mass: 317.8 * EARTH_MASS,
    pattern: 'stripe',
    description: '地球の約318倍の重さを持つ巨大なガス惑星です。しま模様が特徴で、近くの小惑星の軌道を大きく曲げます。',
  },
  // 上で並べた太陽・火星・木星は、2回出さない
  ...bodyPresets.filter(({ body }) => body.model !== undefined && !['sun', 'mars', 'jupiter'].includes(body.model)).map(({ body, feature }) => ({
    ...body,
    label: body.name,
    description: feature,
  })),
];

const DEFAULT_STEP = sampleUniverse.bodies[1].distance;

/**
 * 新しい天体を置く「空いている距離」を探す。
 * 追加する天体の半径（newRadius）と既存天体の半径の合計（+ 余裕 0.05）より離れているかで判定し、
 * 置いた瞬間の衝突を防ぐ。
 */
function findAvailableDistance(bodies: CelestialBody[], newRadius: number): number | null {
  if (bodies.length === 0) return 0;

  // 主星（距離 0）も同じ式で判定する。外すと主星のすぐ近くに置かれ、再生した瞬間にぶつかる（#78）
  const isOccupied = (d: number) =>
    bodies.some((b) => Math.abs(b.distance - d) < bodySize(b.radius) + bodySize(newRadius) + 0.05);

  const farthest = Math.max(0, ...bodies.map((b) => b.distance));
  const candidateOuter = Number((farthest + DEFAULT_STEP).toFixed(1));
  if (candidateOuter <= DISTANCE_RANGE.max && !isOccupied(candidateOuter)) {
    return candidateOuter;
  }

  // 外側に置けない場合は、0.3 から 10.0 まで 0.1 刻みで半径の合計が重ならない場所を探す
  for (let d = DISTANCE_RANGE.min; d <= DISTANCE_RANGE.max + 1e-9; d += 0.1) {
    const rounded = Number(d.toFixed(1));
    if (!isOccupied(rounded)) {
      return rounded;
    }
  }

  return null;
}

export function BodyEditorPanel({ bodies, onChangeBodies, disabled = false }: BodyEditorPanelProps) {
  const [creationTab, setCreationTab] = useState<'preset' | 'custom'>('preset');
  // プリセット選択プレビュー用の状態
  const [selectedPreset, setSelectedPreset] = useState<PresetDefinition | null>(null);

  // オリジナル天体作成フォームの状態（main の共通範囲に合わせる）
  const [customKind, setCustomKind] = useState<BodyKind>('planet');
  const [customName, setCustomName] = useState('オリジナル惑星');
  const [customColor, setCustomColor] = useState<string>(BODY_COLORS[3]);
  const [customRadius, setCustomRadius] = useState(0.05);
  const [customEarthMassRatio, setCustomEarthMassRatio] = useState(1);
  const [customStarMassRatio, setCustomStarMassRatio] = useState(1);
  const [customPattern, setCustomPattern] = useState<BodyPattern>('none');

  // 配置済み天体の再編集対象 ID
  const [editingBodyId, setEditingBodyId] = useState<string | null>(null);

  // 削除確認対象 ID
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // 種類ごとの数と上限チェック（bodyEdits.ts の共通関数を使用）
  const starCount = bodies.filter((b) => b.kind === 'star').length;
  const planetCount = bodies.filter((b) => b.kind === 'planet').length;
  const canAddStar = canAddBody(bodies, 'star');
  const canAddPlanet = canAddBody(bodies, 'planet');

  // 現在選択中（プレビュー中 or カスタム作成中）の天体半径を基準に空き距離を判定
  const targetRadius = selectedPreset ? selectedPreset.radius : customRadius;
  const nextDistance = findAvailableDistance(bodies, targetRadius);

  const getAddBlockReason = (kind: BodyKind, radius: number): string | null => {
    if (disabled) return '再生中は天体を追加できません';
    if (!canAddBody(bodies, kind)) {
      return kind === 'star'
        ? `恒星は最大 ${BODY_LIMIT.star} 個までです`
        : `惑星は最大 ${BODY_LIMIT.planet} 個までです`;
    }
    if (findAvailableDistance(bodies, radius) === null) {
      return `距離 ${DISTANCE_RANGE.min}〜${DISTANCE_RANGE.max} の間に空いている場所がないため追加できません`;
    }
    return null;
  };

  // 天体を追加する共通処理（bodyEdits.ts の updateBody を通して範囲を保証）
  const handleAddBody = (template: BodyTemplate) => {
    const availableDistance = findAvailableDistance(bodies, template.radius);
    if (getAddBlockReason(template.kind, template.radius) !== null || availableDistance === null) return;

    const id = `body-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const draftBody: CelestialBody = {
      id,
      kind: template.kind,
      model: template.model,
      name: template.name.trim() || (template.kind === 'star' ? '新しい恒星' : '新しい惑星'),
      color: template.color,
      radius: template.radius,
      mass: template.mass,
      pattern: template.pattern,
      distance: availableDistance,
      speedRatio: 1,
    };

    const nextBodies = updateBody([...bodies, draftBody], id, draftBody);
    onChangeBodies(nextBodies);
  };

  const handleAddCustomBody = () => {
    const internalMass =
      customKind === 'star' ? customStarMassRatio : customEarthMassRatio * EARTH_MASS;

    handleAddBody({
      kind: customKind,
      name: customName,
      color: customColor,
      radius: customRadius,
      mass: internalMass,
      pattern: customPattern,
    });
  };

  const handleUpdateBody = (id: string, patch: Partial<Omit<CelestialBody, 'id' | 'kind'>>) => {
    if (disabled) return;
    onChangeBodies(updateBody(bodies, id, patch));
  };

  const handleConfirmRemove = (id: string) => {
    if (disabled) return;
    onChangeBodies(removeBody(bodies, id));
    if (editingBodyId === id) setEditingBodyId(null);
    setConfirmDeleteId(null);
  };

  const planetMinRatio = Number((MASS_RANGE.planet.min / EARTH_MASS).toFixed(1));
  const planetMaxRatio = Number((MASS_RANGE.planet.max / EARTH_MASS).toFixed(0));

  return (
    <section
      aria-label="天体の作成と編集パネル"
      className="pc-body-panel"
      style={{
        marginTop: '16px',
        padding: '16px',
        borderRadius: '12px',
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
          惑星 {planetCount} / {BODY_LIMIT.planet} 個 ・ 恒星 {starCount} / {BODY_LIMIT.star} 個
        </span>
      </header>

      {/* 上限または空き距離がない場合の理由表示 */}
      {(!canAddPlanet || !canAddStar || nextDistance === null) && (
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
          {!canAddPlanet && `※ 惑星が上限（${BODY_LIMIT.planet}個）に達しているため、新しい惑星は追加できません。`}
          {!canAddPlanet && (!canAddStar || nextDistance === null) && <br />}
          {!canAddStar && `※ 恒星が上限（${BODY_LIMIT.star}個）に達しているため、新しい恒星は追加できません。`}
          {!canAddStar && nextDistance === null && <br />}
          {nextDistance === null &&
            `※ 距離 ${DISTANCE_RANGE.min}〜${DISTANCE_RANGE.max} に空いている場所がないため、既存の天体の距離を空けてください。`}
        </p>
      )}

      <div className="pc-editor-tabs" role="group" aria-label="天体の追加方法">
        <button type="button" aria-pressed={creationTab === 'custom'} onClick={() => setCreationTab('custom')}>新規の天体</button>
        <button type="button" aria-pressed={creationTab === 'preset'} onClick={() => setCreationTab('preset')}>既存の天体</button>
      </div>
      <div className="pc-editor-tabs" role="group" aria-label="天体の種類">
        {(['star', 'planet'] as const).map((kind) => (
          <button type="button" key={kind} aria-pressed={customKind === kind} disabled={disabled}
            onClick={() => {
              setCustomKind(kind);
              setSelectedPreset(null);
              setCustomRadius((radius) => Math.min(radius, RADIUS_RANGE[kind].max));
            }}>
            {kind === 'star' ? '恒星' : '惑星'}
          </button>
        ))}
      </div>
      {creationTab === 'preset' && <div style={{ display: 'grid', gap: '10px' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
          {PRESET_BODIES.filter((preset) => preset.kind === customKind).map((preset) => {
            const isSelected = selectedPreset?.id === preset.id;
            const blockReason = getAddBlockReason(preset.kind, preset.radius);
            return (
              <button
                key={preset.id}
                type="button"
                title={blockReason ?? `${preset.name}の特徴を見る`}
                onClick={() => setSelectedPreset(isSelected ? null : preset)}
                style={{
                  padding: '6px 12px',
                  borderRadius: '8px',
                  border: isSelected ? '2px solid #60a5fa' : '1px solid #354a75',
                  background: isSelected ? '#1e3a6e' : '#223357',
                  color: '#ffffff',
                  cursor: 'pointer',
                  opacity: blockReason ? 0.65 : 1,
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
              <span>模様: {PATTERN_LABEL[selectedPreset.pattern]}</span>
            </div>
            {getAddBlockReason(selectedPreset.kind, selectedPreset.radius) ? (
              <p style={{ margin: 0, color: '#fca5a5', fontSize: '0.85rem' }}>
                {getAddBlockReason(selectedPreset.kind, selectedPreset.radius)}
              </p>
            ) : (
              <div style={{ display: 'flex', gap: '8px', marginTop: '4px' }}>
                <button
                  type="button"
                  onClick={() => {
                    handleAddBody(selectedPreset);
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
      </div>}

      {creationTab === 'custom' && <div
        style={{
          background: '#0e1526',
          padding: '12px',
          borderRadius: '8px',
          border: '1px solid #263755',
        }}
      >
        <div style={{ marginTop: '12px', display: 'grid', gap: '10px', fontSize: '0.9rem' }}>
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

          <label style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
            <span>色:</span>
            <input
              type="color"
              value={customColor}
              disabled={disabled}
              onChange={(e) => setCustomColor(e.target.value)}
            />
            {BODY_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`色を${c}にする`}
                disabled={disabled}
                onClick={() => setCustomColor(c)}
                style={{
                  width: '20px',
                  height: '20px',
                  borderRadius: '50%',
                  background: c,
                  border: customColor === c ? '2px solid #fff' : '1px solid #475569',
                  cursor: 'pointer',
                  padding: 0,
                }}
              />
            ))}
            <span>模様:</span>
            <select
              value={customPattern}
              disabled={disabled}
              onChange={(e) => setCustomPattern(e.target.value as BodyPattern)}
            >
              {BODY_PATTERNS.map((pattern) => <option key={pattern} value={pattern}>{PATTERN_LABEL[pattern]}</option>)}
            </select>
          </label>

          <label style={{ display: 'grid', gap: '4px' }}>
            <span>大きさ（半径）: {customRadius.toFixed(2)}</span>
            <input
              type="range"
              min={RADIUS_RANGE[customKind].min}
              max={RADIUS_RANGE[customKind].max}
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
                min={planetMinRatio}
                max={planetMaxRatio}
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
                min={MASS_RANGE.star.min}
                max={MASS_RANGE.star.max}
                step={0.1}
                value={customStarMassRatio}
                disabled={disabled}
                onChange={(e) => setCustomStarMassRatio(Number(e.target.value))}
              />
            </label>
          )}

          {getAddBlockReason(customKind, customRadius) ? (
            <p style={{ margin: 0, color: '#fca5a5', fontSize: '0.85rem' }}>
              {getAddBlockReason(customKind, customRadius)}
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
      </div>}

      {/* 配置済み天体の一覧（距離調整・パラメータ再編集・確認付き削除） */}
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

              {/* 削除前の確認表示 */}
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
                      onClick={() => handleConfirmRemove(body.id)}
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

              {/* 配置済み天体のパラメータ再編集フォーム */}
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
                      onChange={(e) => handleUpdateBody(body.id, { name: e.target.value })}
                      onBlur={(e) => {
                        const name = e.target.value.trim() || (isPrimary ? '主星' : body.kind === 'star' ? '恒星' : '惑星');
                        if (name !== body.name) handleUpdateBody(body.id, { name });
                      }}
                    />
                  </label>

                  <label style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                    <span>色:</span>
                    <input
                      type="color"
                      value={body.color}
                      disabled={disabled}
                      onChange={(e) => handleUpdateBody(body.id, { color: e.target.value })}
                    />
                    {BODY_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        aria-label={`色を${c}にする`}
                        disabled={disabled}
                        onClick={() => handleUpdateBody(body.id, { color: c })}
                        style={{
                          width: '18px',
                          height: '18px',
                          borderRadius: '50%',
                          background: c,
                          border: body.color === c ? '2px solid #fff' : '1px solid #475569',
                          cursor: 'pointer',
                          padding: 0,
                        }}
                      />
                    ))}
                    <span>模様:</span>
                    <select
                      value={body.pattern}
                      disabled={disabled || hasBodyModel(body)}
                      title={hasBodyModel(body) ? MODEL_PATTERN_NOTE : undefined}
                      onChange={(e) =>
                        handleUpdateBody(body.id, { pattern: e.target.value as BodyPattern })
                      }
                    >
                      {BODY_PATTERNS.map((pattern) => <option key={pattern} value={pattern}>{PATTERN_LABEL[pattern]}</option>)}
                    </select>
                    {hasBodyModel(body) && <span style={{ fontSize: '0.75em', color: '#94a3b8' }}>（{MODEL_PATTERN_NOTE}）</span>}
                  </label>

                  <label style={{ display: 'grid', gap: '2px' }}>
                    <span>大きさ（半径）: {body.radius.toFixed(2)}</span>
                    <input
                      type="range"
                      min={RADIUS_RANGE[body.kind].min}
                      max={RADIUS_RANGE[body.kind].max}
                      step={0.01}
                      value={body.radius}
                      disabled={disabled}
                      onChange={(e) => handleUpdateBody(body.id, { radius: Number(e.target.value) })}
                    />
                  </label>

                  {body.kind === 'planet' ? (
                    <label style={{ display: 'grid', gap: '2px' }}>
                      <span>重さ（地球の何倍か）: {(body.mass / EARTH_MASS).toFixed(1)} 倍</span>
                      <input
                        type="range"
                        min={planetMinRatio}
                        max={planetMaxRatio}
                        step={0.1}
                        value={Number((body.mass / EARTH_MASS).toFixed(1))}
                        disabled={disabled}
                        onChange={(e) =>
                          handleUpdateBody(body.id, { mass: Number(e.target.value) * EARTH_MASS })
                        }
                      />
                    </label>
                  ) : (
                    <label style={{ display: 'grid', gap: '2px' }}>
                      <span>重さ（太陽の何倍か）: {body.mass.toFixed(1)} 倍</span>
                      <input
                        type="range"
                        min={MASS_RANGE.star.min}
                        max={MASS_RANGE.star.max}
                        step={0.1}
                        value={body.mass}
                        disabled={disabled}
                        onChange={(e) => handleUpdateBody(body.id, { mass: Number(e.target.value) })}
                      />
                    </label>
                  )}
                </div>
              )}
              {/* 距離のバー（実際の安全距離を下限にし、表示と刻み幅を一致させる） */}
              {!isPrimary && (() => {
                const safeMinDistance = Math.min(
                  DISTANCE_RANGE.max,
                  Math.max(DISTANCE_RANGE.min, Number((bodySize(bodies[0].radius) + bodySize(body.radius) + 0.05).toFixed(2)))
                );
                return (
                  <label style={{ display: 'grid', gap: '2px', fontSize: '0.85rem' }}>
                    <span>主星からの距離: {body.distance.toFixed(2)}（地球 = 1）</span>
                    <input
                      type="range"
                      min={safeMinDistance}
                      max={DISTANCE_RANGE.max}
                      step={0.01}
                      value={body.distance}
                      disabled={disabled}
                      onChange={(e) =>
                        handleUpdateBody(body.id, { distance: Number(Number(e.target.value).toFixed(2)) })
                      }
                    />
                  </label>
                );
              })()}
            </div>
          );
        })}
      </div>
    </section>
  );
}
