import { type FormEvent, useId, useState } from 'react';
import { MAX_UNIVERSE_NAME_LENGTH } from './config';
import { validateUniverseName } from './universeName';

type Props = {
  action: string;
  initialName?: string;
  busy?: boolean;
  onConfirm: (name: string) => void;
  onConfirmAndSave?: (name: string) => void;
  onCancel?: () => void;
};

export function GalaxyNameForm({ action, initialName = '', busy = false, onConfirm, onConfirmAndSave, onCancel }: Props) {
  const fieldId = useId();
  const hintId = useId();
  const errorId = useId();
  const [error, setError] = useState('');

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const result = validateUniverseName(String(new FormData(event.currentTarget).get('galaxyName') ?? ''));
    if ('error' in result) {
      setError(result.error);
      return;
    }
    setError('');
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    if (submitter?.getAttribute('value') === 'confirm-and-save' && onConfirmAndSave) {
      onConfirmAndSave(result.name);
    } else {
      onConfirm(result.name);
    }
  }

  return (
    <form className="galaxy-name-form" onSubmit={submit} noValidate>
      <label htmlFor={fieldId}>銀河の名前</label>
      <input id={fieldId} name="galaxyName" required defaultValue={initialName} disabled={busy}
        aria-describedby={error ? `${hintId} ${errorId}` : hintId} aria-invalid={Boolean(error)}
        onChange={() => setError('')} />
      <small id={hintId}>{MAX_UNIVERSE_NAME_LENGTH}文字まで</small>
      {error && <p id={errorId} role="alert">{error}</p>}
      {onCancel ? <div className="pc-flow-actions">
        <button type="button" disabled={busy} onClick={onCancel}>キャンセル</button>
        <button type="submit" disabled={busy} className={onConfirmAndSave ? undefined : 'primary'}>{action}</button>
        {onConfirmAndSave && <button type="submit" value="confirm-and-save" disabled={busy} className="primary">決定して保存</button>}
      </div> : <button type="submit" disabled={busy}>{action}</button>}
    </form>
  );
}
