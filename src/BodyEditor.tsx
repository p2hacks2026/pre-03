import { useState } from 'react';
import { BODY_LIMITS, EARTH_MASS, MAX_PLANETS, MAX_STARS } from './config';
import { sampleUniverse } from './sample';
import type { BodyKind, BodyPattern, CelestialBody } from './types';
import { createId } from './universeRepository';
import { PlanetSwatch } from './ui';

const presets = [
  { body: sampleUniverse.bodies[0], note: '黄色く輝く、太陽系の中心の恒星。' },
  { body: { ...sampleUniverse.bodies[0], id: 'red-star', name: '赤色矮星', color: '#ff7353', radius: 0.1, mass: 0.3 }, note: '太陽より小さく、赤く輝く恒星。' },
  { body: sampleUniverse.bodies[1], note: '海が表面を覆う青い惑星。' },
  { body: sampleUniverse.bodies[2], note: '赤い地表を持つ岩石の惑星。' },
  { body: sampleUniverse.bodies[3], note: '縞模様が目印の大きなガス惑星。' },
];

export function bodyKindName(kind: BodyKind) {
  return kind === 'star' ? '恒星' : '惑星';
}

export const patternNames: Record<BodyPattern, string> = { none: 'なし', stripe: '縞模様', spot: '斑点' };

export function bodyFeature(body: CelestialBody) {
  return presets.find(({ body: preset }) => preset.name === body.name && preset.kind === body.kind)?.note ??
    (body.kind === 'star' ? '自ら光を放つ天体。' : '恒星の周りを公転する天体。');
}

export function BodyPicker({ primary = false, bodies, onCancel, onPick }: {
  primary?: boolean; bodies: CelestialBody[]; onCancel: () => void; onPick: (body: CelestialBody, custom: boolean) => void;
}) {
  const planetsFull = bodies.filter((body) => body.kind === 'planet').length >= MAX_PLANETS;
  const starsFull = bodies.filter((body) => body.kind === 'star').length >= MAX_STARS;
  const [kind, setKind] = useState<BodyKind>(primary || planetsFull ? 'star' : 'planet');
  const choices = presets.filter(({ body }) => body.kind === kind);
  const [choice, setChoice] = useState<string>();
  const custom = choice === 'custom';
  const selected = choices.find(({ body }) => body.id === choice) ?? choices[0];
  const base = custom ? {
    ...selected.body,
    name: `オリジナル${bodyKindName(kind)}`,
    color: kind === 'star' ? '#ffab71' : '#9877f5',
  } : selected.body;
  const distance = primary ? 0 : Math.min(BODY_LIMITS.distance.max, Math.max(
    base.distance,
    ...bodies.map((body) => body.distance + 0.5),
  ));
  const unavailable = kind === 'star' ? starsFull : planetsFull;

  return (
    <div>
      {!primary && <div className="segments" aria-label="天体の種類">
        <button type="button" aria-pressed={kind === 'planet'} onClick={() => { setKind('planet'); setChoice(undefined); }}>惑星</button>
        <button type="button" aria-pressed={kind === 'star'} onClick={() => { setKind('star'); setChoice(undefined); }}>恒星</button>
      </div>}
      <div className="picker-layout">
        <div className="choice-list" aria-label="天体の候補">
          {choices.map(({ body }) => <button type="button" key={body.id} className="choice" aria-pressed={!custom && selected.body.id === body.id} onClick={() => setChoice(body.id)}><PlanetSwatch body={body} />{body.name}</button>)}
          <button type="button" className="choice" aria-pressed={custom} onClick={() => setChoice('custom')}><PlanetSwatch body={{ kind, color: '#9877f5', pattern: 'none' }} />オリジナル</button>
        </div>
        <div className="body-preview starfield">
          <PlanetSwatch body={base} />
          <strong>{base.name}</strong>
          <p>{custom ? '名前や色、模様、大きさを設定できます。' : selected.note}</p>
        </div>
      </div>
      {unavailable && <p className="inline-error" role="status">{bodyKindName(kind)}は{kind === 'star' ? MAX_STARS : MAX_PLANETS}個まで配置できます。</p>}
      <div className="dialog-actions">
        <button type="button" className="secondary" onClick={onCancel}>取消</button>
        <button type="button" className="primary" disabled={unavailable} onClick={() => onPick({ ...base, distance: Number(distance.toFixed(2)), id: createId() }, custom)}>{custom ? '設定する' : primary ? '決定' : '追加'}</button>
      </div>
    </div>
  );
}

type NumberField = 'radius' | 'mass' | 'distance';

export function BodyEditor({ body, primary, onApply, onCancel }: { body: CelestialBody; primary: boolean; onApply: (body: CelestialBody) => void; onCancel: () => void }) {
  const [name, setName] = useState(body.name);
  const [color, setColor] = useState(body.color);
  const [pattern, setPattern] = useState(body.pattern);
  const massUnit = body.kind === 'planet' ? EARTH_MASS : 1;
  const initialMass = String(Number((body.mass / massUnit).toPrecision(12)));
  const [numbers, setNumbers] = useState({ radius: String(body.radius), mass: initialMass, distance: String(body.distance) });
  const massLimits = body.kind === 'planet' ? BODY_LIMITS.planetMass : BODY_LIMITS.starMass;

  function numberField(field: NumberField, label: string, limits: { min: number; max: number }) {
    return <label className="field">{label}<input required type="number" inputMode="decimal" {...limits} step="any" value={numbers[field]} onChange={(event) => setNumbers({ ...numbers, [field]: event.target.value })} /></label>;
  }

  return (
    <form onSubmit={(event) => {
      event.preventDefault();
      const mass = numbers.mass === initialMass ? body.mass : Number(numbers.mass) * massUnit;
      if (name.trim()) onApply({ ...body, name: name.trim(), color, pattern, radius: Number(numbers.radius), mass, distance: primary ? 0 : Number(numbers.distance) });
    }}>
      <div className="picker-layout edit-layout">
        <div className="body-preview starfield"><PlanetSwatch body={{ ...body, color, pattern }} /><strong>{name || bodyKindName(body.kind)}</strong><p>{bodyFeature(body)}</p></div>
        <div className="fields">
          <label className="field">天体名<input autoFocus required maxLength={32} value={name} onChange={(event) => setName(event.target.value)} /></label>
          <div className="fields two-col">
            <label className="field">色<input type="color" value={color} onChange={(event) => setColor(event.target.value)} /></label>
            <label className="field">柄<select value={pattern} onChange={(event) => setPattern(event.target.value as BodyPattern)}>{Object.entries(patternNames).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
          </div>
          {numberField('radius', '大きさ（半径）', BODY_LIMITS.radius)}
          {numberField('mass', `質量（${body.kind === 'planet' ? '地球' : '太陽'} = 1）`, massLimits)}
          {!primary && <>
            {numberField('distance', '主星からの距離（地球と太陽の距離 = 1）', BODY_LIMITS.distance)}
            <input aria-label="主星からの距離を調整" type="range" {...BODY_LIMITS.distance} value={numbers.distance || BODY_LIMITS.distance.min} onChange={(event) => setNumbers({ ...numbers, distance: event.target.value })} />
          </>}
        </div>
      </div>
      <div className="dialog-actions"><button type="button" className="secondary" onClick={onCancel}>取消</button><button type="submit" className="primary" disabled={!name.trim()}>適用</button></div>
    </form>
  );
}
