import { useState } from 'react';
import { EARTH_MASS, MAX_BODIES, MAX_STARS } from '../config';
import { calcOrbitalPeriod } from '../physics/orbit';
import type { BodyKind, BodyPattern, CelestialBody } from '../types';

type BodyEditorPanelProps = {
  bodies: CelestialBody[];
  onChangeBodies: (nextBodies: CelestialBody[]) => void;
  disabled?: boolean; // 再生中など編集をロックしたいときに true
};

/** No.08: 既存の天体プリセット一覧 */
const PRESET_BODIES: Array<{
  label: string;
  kind: BodyKind;
  name: string;
  color: string;
  radius: number;
  mass: number;
  pattern: BodyPattern;
}> = [
  { label: '🌞 太陽（恒星）', kind: 'star', name: '太陽', color: '#ffcc33', radius: 0.15, mass: 1, pattern: 'none' },
  { label: '🌍 地球', kind: 'planet', name: '地球', color: '#4f8cff', radius: 0.05, mass: EARTH_MASS, pattern: 'none' },
  { label: '🔴 火星', kind: 'planet', name: '火星', color: '#e2603b', radius: 0.04, mass: 0.107 * EARTH_MASS, pattern: 'none' },
  { label: '🟠 木星', kind: 'planet', name: '木星', color: '#d9a066', radius: 0.1, mass: 317.8 * EARTH_MASS, pattern: 'stripe' },
  { label: '🪐 土星', kind: 'planet', name: '土星', color: '#e6c88a', radius: 0.09, mass: 95.2 * EARTH_MASS, pattern: 'stripe' },
  { label: '🔵 海王星', kind: 'planet', name: '海王星', color: '#3b66e2', radius: 0.06, mass: 17.1 * EARTH_MASS, pattern: 'spot' },
];

export function BodyEditorPanel({ bodies, onChangeBodies, disabled = false }: BodyEditorPanelProps) {
  // オリジナル天体作成フォームの状態（No.09）
  const [customKind, setCustomKind] = useState<BodyKind>('planet');
  const [customName, setCustomName] = useState('オリジナル惑星');
  const [customColor, setCustomColor] = useState('#66e3a4');
  const [customRadius, setCustomRadius] = useState(0.05);
  const [customEarthMassRatio, setCustomEarthMassRatio] = useState(1); // 惑星は「地球の何倍か」で入力
  const [customStarMassRatio, setCustomStarMassRatio] = useState(1);   // 恒星は「太陽の何倍か」で入力
  const [customPattern, setCustomPattern] = useState<BodyPattern>('none');

  // 現在の数と上限チェック（No.10）
  const starCount = bodies.filter((b) => b.kind === 'star').length;
  const isMaxBodies = bodies.length >= MAX_BODIES;
  const isMaxStars = starCount >= MAX_STARS;

  // 新しい天体を追加するときの初期距離（一番外側の天体の少し外側に置く）
  const getNextDistance = (): number => {
    if (bodies.length === 0) return 0;
    const maxDist = Math.max(...bodies.map((b) => b.distance));
    return Number((maxDist + 0.6).toFixed(1));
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
    if (disabled || isMaxBodies) return;
    if (template.kind === 'star' && isMaxStars) return;

    const newBody: CelestialBody = {
      id: `body-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      kind: template.kind,
      name: template.name.trim() || (template.kind === 'star' ? '新しい恒星' : '新しい惑星'),
      color: template.color,
      radius: template.radius,
      mass: template.mass,
      pattern: template.pattern,
      distance: bodies.length === 0 ? 0 : getNextDistance(),
      speedRatio: 1, // 初期値は「自動（1倍）」
    };

    onChangeBodies([...bodies, newBody]);
  };

  // オリジナル天体の追加ボタン処理（No.09）
  const handleAddCustomBody = () => {
    // 共通ルール：惑星は「地球の何倍か」で入力し、内部で太陽=1（EARTH_MASS倍）に直す
    const internalMass =
      customKind === 'star'
        ? customStarMassRatio
        : customEarthMassRatio * EARTH_MASS;

    addBody({
      kind: customKind,
      name: customName,
      color: customColor,
      radius: customRadius,
      mass: internalMass,
      pattern: customPattern,
    });
  };

  // 天体のプロパティ更新（距離バー・速さバーなど）
  const updateBody = (id: string, patch: Partial<CelestialBody>) => {
    if (disabled) return;
    onChangeBodies(bodies.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  };

  // 天体の削除（先頭の主星は最低1つ残す）
  const removeBody = (id: string) => {
    if (disabled) return;
    onChangeBodies(bodies.filter((b) => b.id !== id));
  };

  const primaryStar = bodies[0];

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
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
        <h2 style={{ margin: 0, fontSize: '1.1rem' }}>天体を作る・編集する</h2>
        <span style={{ fontSize: '0.85rem', color: '#a8b8d8' }}>
          合計 {bodies.length} / {MAX_BODIES} 個（恒星 {starCount} / {MAX_STARS} 個）
        </span>
      </header>

      {/* No.08: 既存の天体から選ぶ */}
      <div>
        <h3 style={{ margin: '0 0 8px', fontSize: '0.95rem' }}>既存の天体から追加</h3>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
          {PRESET_BODIES.map((preset) => {
            const cannotAdd =
              disabled || isMaxBodies || (preset.kind === 'star' && isMaxStars);
            return (
              <button
                key={preset.label}
                type="button"
                disabled={cannotAdd}
                onClick={() => addBody(preset)}
                style={{
                  padding: '6px 12px',
                  borderRadius: '8px',
                  border: '1px solid #354a75',
                  background: cannotAdd ? '#1c263b' : '#223357',
                  color: cannotAdd ? '#6b7b9c' : '#ffffff',
                  cursor: cannotAdd ? 'not-allowed' : 'pointer',
                }}
              >
                + {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* No.09: オリジナルの天体を作る */}
      <details style={{ background: '#0e1526', padding: '12px', borderRadius: '8px', border: '1px solid #263755' }}>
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
              <option value="planet">惑星</option>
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

          <button
            type="button"
            disabled={disabled || isMaxBodies || (customKind === 'star' && isMaxStars)}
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
        </div>
      </details>

      {/* No.14 & No.15: 配置済み天体の一覧・距離のバー・速さのバー */}
      <div style={{ display: 'grid', gap: '10px' }}>
        <h3 style={{ margin: 0, fontSize: '0.95rem' }}>配置中の天体（距離・速さの調整）</h3>
        {bodies.map((body, index) => {
          const isPrimary = index === 0;
          const period =
            !isPrimary && primaryStar
              ? calcOrbitalPeriod(primaryStar.mass, body.distance, body.speedRatio)
              : 0;

          return (
            <div
              key={body.id}
              style={{
                padding: '12px',
                borderRadius: '8px',
                background: '#0e1526',
                border: '1px solid #263755',
                display: 'grid',
                gap: '8px',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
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

                {!isPrimary && (
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => removeBody(body.id)}
                    style={{
                      padding: '4px 8px',
                      fontSize: '0.8rem',
                      borderRadius: '6px',
                      border: '1px solid #6b303a',
                      background: '#3b1c22',
                      color: '#ffb3be',
                      cursor: 'pointer',
                    }}
                  >
                    削除
                  </button>
                )}
              </div>

              {!isPrimary && (
                <>
                  {/* No.14: 距離のバー */}
                  <label style={{ display: 'grid', gap: '2px', fontSize: '0.85rem' }}>
                    <span>主星からの距離: {body.distance.toFixed(1)}（地球 = 1）</span>
                    <input
                      type="range"
                      min={0.3}
                      max={10.0}
                      step={0.1}
                      value={body.distance}
                      disabled={disabled}
                      onChange={(e) => updateBody(body.id, { distance: Number(e.target.value) })}
                    />
                  </label>

                  {/* No.15: 速さのバー */}
                  <label style={{ display: 'grid', gap: '2px', fontSize: '0.85rem' }}>
                    <span>
                      速さの倍率: {body.speedRatio.toFixed(2)} 倍
                      {period > 0 && `（1周 約 ${period.toFixed(1)} 秒）`}
                    </span>
                    <input
                      type="range"
                      min={0.1}
                      max={2.0}
                      step={0.05}
                      value={body.speedRatio}
                      disabled={disabled}
                      onChange={(e) => updateBody(body.id, { speedRatio: Number(e.target.value) })}
                    />
                  </label>
                </>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
