import { type FormEvent } from 'react';
import { MAX_UNIVERSE_NAME_LENGTH } from './config';

type Props = { action: string; initialName?: string; busy?: boolean; onConfirm: (name: string) => void; onCancel?: () => void };

export function GalaxyNameForm({ action, initialName = '', busy = false, onConfirm, onCancel }: Props) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const name = String(new FormData(event.currentTarget).get('galaxyName') ?? '').trim();
    if (name && Array.from(name).length <= MAX_UNIVERSE_NAME_LENGTH) onConfirm(name);
  }

  return (
    <form className="galaxy-name-form" onSubmit={submit}>
      <label htmlFor="galaxy-name">銀河の名前</label>
      <input id="galaxy-name" name="galaxyName" required pattern=".*\S.*" maxLength={MAX_UNIVERSE_NAME_LENGTH}
        defaultValue={initialName} aria-describedby="galaxy-name-hint" disabled={busy} />
      <small id="galaxy-name-hint">{MAX_UNIVERSE_NAME_LENGTH}文字まで</small>
      {onCancel ? <div className="pc-flow-actions">
        <button type="button" disabled={busy} onClick={onCancel}>キャンセル</button>
        <button type="submit" disabled={busy} className="primary">{action}</button>
      </div> : <button type="submit" disabled={busy}>{action}</button>}
    </form>
  );
}
