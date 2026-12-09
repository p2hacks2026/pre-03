import { useEffect, useRef, useState } from 'react';
import { MAX_UNIVERSE_NAME_LENGTH } from '../../config';
import { XrFlowPanel } from './XrFlowPanel';

export type BrowserNameRequest = { title: string; initialName: string; onConfirm: (name: string) => string | void; onCancel: () => void };

export function XrNamePanel({ session, request, onBrowserInput, side }: {
  session: XRSession;
  request: BrowserNameRequest;
  onBrowserInput: (request: BrowserNameRequest) => Promise<boolean>;
  side: boolean;
}) {
  const [name, setName] = useState(request.initialName);
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const supported = (session as XRSession & { isSystemKeyboardSupported?: boolean }).isSystemKeyboardSupported === true;

  useEffect(() => () => { input.current?.remove(); }, [session]);

  function openKeyboard() {
    if (!supported) return;
    const field = input.current ?? document.createElement('input');
    if (!input.current) {
      field.type = 'text';
      field.setAttribute('aria-label', '銀河の名前');
      Object.assign(field.style, { position: 'fixed', top: '0', left: '0', opacity: '0', pointerEvents: 'none' });
      field.addEventListener('input', () => setName(field.value));
      document.body.append(field);
      input.current = field;
    }
    field.value = name;
    field.focus({ preventScroll: true });
    setError('');
  }

  function confirm() {
    const value = (input.current?.value ?? name).trim();
    if (!value || Array.from(value).length > MAX_UNIVERSE_NAME_LENGTH) {
      setError(`名前は1〜${MAX_UNIVERSE_NAME_LENGTH}文字で入力してください。`);
      return;
    }
    setError(request.onConfirm(value) ?? '');
  }

  return <XrFlowPanel title={request.title} side={side} lines={[
    name.trim().slice(0, MAX_UNIVERSE_NAME_LENGTH) || '名前を入力してください。',
    error || (supported ? `${MAX_UNIVERSE_NAME_LENGTH}文字まで` : 'ブラウザの入力欄を使えます。'),
  ]} actions={[
    ...(supported ? [{ label: '名前を入力', run: openKeyboard }] : []),
    { label: 'ブラウザで入力', run: () => {
      void onBrowserInput({ ...request, initialName: (input.current?.value ?? name).trim() }).then((ok) => {
        if (!ok) setError('ARを終了できませんでした。');
      });
    } },
    { label: '決定', run: confirm, disabled: !name.trim() },
    { label: 'キャンセル', run: request.onCancel },
  ]} />;
}
