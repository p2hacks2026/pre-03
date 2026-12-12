import { useEffect, useRef, useState } from 'react';
import { EARTH_MASS } from './config';
import { bodyPresets, type BodyPreset } from './presets';
import type { BodyKind } from './types';

type Props = {
  primary: boolean;
  canAdd: (kind: BodyKind) => boolean;
  onConfirm: (preset: BodyPreset) => void;
  onCancel: () => void;
};

export function BodyPresetPicker({ primary, canAdd, onConfirm, onCancel }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const candidates = primary ? bodyPresets.filter(({ body }) => body.kind === 'star') : bodyPresets;
  const [selected, setSelected] = useState(() => candidates.find(({ body }) => canAdd(body.kind)) ?? candidates[0]);
  const { body, feature } = selected;
  const star = body.kind === 'star';
  const available = canAdd(body.kind);

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog ref={dialogRef} className="preset-picker" aria-labelledby="preset-picker-title" onCancel={(event) => {
      event.preventDefault();
      onCancel();
    }}>
      <h2 id="preset-picker-title">{primary ? '主星を選ぶ' : '既存の天体を選ぶ'}</h2>
      <div className="preset-options" role="group" aria-label="天体の候補">
        {candidates.map((preset) => (
          <button key={preset.body.id} type="button" aria-pressed={preset === selected} onClick={() => setSelected(preset)}>
            {preset.body.name}
          </button>
        ))}
      </div>
      <div className="preset-detail" aria-live="polite">
        <div className="preset-detail-heading">
          <span className="preset-swatch" style={{ backgroundColor: body.color }} aria-hidden="true" />
          <h3>{body.name}（{star ? '恒星' : '惑星'}）</h3>
        </div>
        <p className="preset-feature">{feature}</p>
        <p className="preset-mass">質量 {Number((star ? body.mass : body.mass / EARTH_MASS).toPrecision(6))}（{star ? '太陽' : '地球'} = 1）</p>
      </div>
      {!available && <p role="status">{star ? '恒星' : '天体'}の上限に達しています。</p>}
      <div className="preset-actions">
        {primary ? <>
          <button type="button" className="pc-home-button" aria-label="ホームに戻る" onClick={onCancel} />
          <button type="button" className="primary preset-primary-confirm" disabled={!available}
            onClick={() => onConfirm(selected)}>主星にする</button>
        </> : <>
          <button type="button" onClick={onCancel}>キャンセル</button>
          <button type="button" className="primary" disabled={!available} onClick={() => onConfirm(selected)}>この天体を追加</button>
        </>}
      </div>
    </dialog>
  );
}
