import { type FormEvent, useEffect, useRef, useState } from 'react';
import { MAX_UNIVERSE_NAME_LENGTH } from './config';

type UniverseNameDialogProps = {
  onConfirm: (name: string) => void;
  onCancel: () => void;
};

export function UniverseNameDialog({ onConfirm, onCancel }: UniverseNameDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get('galaxyName') ?? '').trim();
    if (!name) {
      setError('銀河の名前を入力してください。');
    } else if (Array.from(name).length > MAX_UNIVERSE_NAME_LENGTH) {
      setError(`銀河の名前は${MAX_UNIVERSE_NAME_LENGTH}文字までです。`);
    } else {
      onConfirm(name);
    }
  }

  return (
    <dialog ref={dialogRef} className="universe-name-dialog" aria-labelledby="universe-name-title" onCancel={(event) => {
      event.preventDefault();
      onCancel();
    }}>
      <form onSubmit={confirm}>
        <h2 id="universe-name-title">宇宙に名前をつける</h2>
        <label htmlFor="galaxy-name">銀河の名前</label>
        <input id="galaxy-name" name="galaxyName" autoFocus aria-required="true" aria-invalid={Boolean(error)}
          aria-describedby={error ? 'galaxy-name-hint galaxy-name-error' : 'galaxy-name-hint'} onChange={() => setError('')} />
        <small id="galaxy-name-hint">{MAX_UNIVERSE_NAME_LENGTH}文字まで</small>
        {error && <p id="galaxy-name-error" role="alert">{error}</p>}
        <div className="app-bar">
          <button type="button" onClick={onCancel}>キャンセル</button>
          <button type="submit" className="primary">決定</button>
        </div>
      </form>
    </dialog>
  );
}
