import { type FormEvent, useId, useState } from 'react';
import { MAX_UNIVERSE_NAME_LENGTH } from './config';
import { validateUniverseName } from './universeName';

type Props = { action: string; initialName?: string; onConfirm: (name: string) => void; onCancel?: () => void };

export function GalaxyNameForm({ action, initialName = '', onConfirm, onCancel }: Props) {
  const fieldId = useId();
  const hintId = useId();
  const errorId = useId();
  const [error, setError] = useState('');

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = validateUniverseName(String(new FormData(event.currentTarget).get('galaxyName') ?? ''));
    if ('error' in result) {
      setError(result.error);
      return;
    }
    setError('');
    onConfirm(result.name);
  }

  return (
    <form className="galaxy-name-form" onSubmit={submit} noValidate>
      <label htmlFor={fieldId}>銀河の名前</label>
      <input id={fieldId} name="galaxyName" required defaultValue={initialName}
        aria-describedby={error ? `${hintId} ${errorId}` : hintId} aria-invalid={Boolean(error)}
        onChange={() => setError('')} />
      <small id={hintId}>{MAX_UNIVERSE_NAME_LENGTH}文字まで</small>
      {error && <p id={errorId} role="alert">{error}</p>}
      {onCancel ? <div className="pc-flow-actions">
        <button type="button" onClick={onCancel}>キャンセル</button>
        <button type="submit" className="primary">{action}</button>
      </div> : <button type="submit">{action}</button>}
    </form>
  );
}
