import { useFrame } from '@react-three/fiber';
import { useEffect, useRef, useState } from 'react';
import { MAX_UNIVERSE_NAME_LENGTH } from '../../config';
import type { Universe } from '../../types';
import { validateUniverseName } from '../../universeName';
import { XrFlowPanel } from './XrFlowPanel';

export type BrowserNameRequest = {
  title: string;
  initialName: string;
  onConfirm: (name: string) => string | void | Promise<string | void>;
  onCancel: () => void;
  onConfirmAndSave?: (name: string) => Promise<string | void>;
  saveAfterNaming?: (universe: Universe) => Promise<string | void>;
};

export function XrNamePanel({ session, request, onBrowserInput, side, saving }: {
  session: XRSession;
  request: BrowserNameRequest;
  onBrowserInput: (request: BrowserNameRequest) => Promise<boolean>;
  side: boolean;
  saving: boolean;
}) {
  const [name, setName] = useState(request.initialName);
  const [error, setError] = useState('');
  const [panelPositionVersion, setPanelPositionVersion] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const supported = (session as XRSession & { isSystemKeyboardSupported?: boolean }).isSystemKeyboardSupported === true;

  useFrame(() => {
    const value = input.current?.value;
    if (value !== undefined && value !== name) setName(value);
  });

  useEffect(() => {
    // Quest のキーボードを閉じて AR に戻ったときにも、確定後の入力値を読み取る。
    const syncAfterKeyboard = () => {
      if (session.visibilityState === 'visible' && input.current) {
        setName(input.current.value);
        setPanelPositionVersion((version) => version + 1);
      }
    };
    session.addEventListener('visibilitychange', syncAfterKeyboard);
    return () => {
      session.removeEventListener('visibilitychange', syncAfterKeyboard);
      input.current?.remove();
      input.current = null;
    };
  }, [session]);

  function openKeyboard() {
    if (!supported) return;
    const field = input.current ?? document.createElement('input');
    if (!input.current) {
      field.type = 'text';
      field.enterKeyHint = 'done';
      field.value = name;
      field.setAttribute('aria-label', '銀河の名前');
      Object.assign(field.style, { position: 'fixed', top: '0', left: '0', opacity: '0', pointerEvents: 'none' });
      const syncName = () => setName(field.value);
      field.addEventListener('input', syncName);
      field.addEventListener('change', syncName);
      field.addEventListener('compositionend', syncName);
      field.addEventListener('blur', syncName);
      document.body.append(field);
      input.current = field;
    }
    field.focus();
    setError('');
  }

  async function confirm(submit: BrowserNameRequest['onConfirm']) {
    const currentName = input.current?.value ?? name;
    setName(currentName);
    const result = validateUniverseName(currentName);
    if ('error' in result) {
      setError(result.error);
      return;
    }
    setError((await submit(result.name)) ?? '');
  }

  const characters = Array.from(name);
  const preview = characters.length > MAX_UNIVERSE_NAME_LENGTH
    ? `${characters.slice(0, MAX_UNIVERSE_NAME_LENGTH - 1).join('')}…` : name;
  const confirmAndSave = request.onConfirmAndSave;
  return <XrFlowPanel key={panelPositionVersion} title={request.title} side={side} nameField={{
    value: preview.trim() ? preview : supported ? 'ここを押して名前を入力' : '入力された名前がここに表示されます',
    onPress: supported && !saving ? openKeyboard : undefined,
  }} lines={[
    saving ? '宇宙を保存しています…' : error ||
      (supported ? 'キーボードを閉じ、枠の名前を確認してください。' : '「ブラウザで入力」から名前を入力できます。'),
  ]} actions={[
    { label: 'ブラウザで入力', disabled: saving, run: () => {
      void onBrowserInput({ ...request, initialName: (input.current?.value ?? name).trim() }).then((ok) => {
        if (!ok) setError('ARを終了できませんでした。');
      });
    } },
    ...(confirmAndSave ? [{
      label: '決定して保存', run: () => void confirm(confirmAndSave), disabled: saving,
    }] : []),
    { label: '決定', run: () => void confirm(request.onConfirm), disabled: saving },
    { label: 'キャンセル', run: request.onCancel, disabled: saving },
  ]} />;
}
