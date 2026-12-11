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
  const switchingToBrowser = useRef(false);
  const supported = (session as XRSession & { isSystemKeyboardSupported?: boolean }).isSystemKeyboardSupported === true;
  const initialName = request.initialName;

  useFrame(() => {
    const value = input.current?.value;
    if (value !== undefined && value !== name) setName(value);
  });

  useEffect(() => {
    if (!supported) return;
    // Quest がフォーカスを受け取る前に、ビューポート内に入力欄を用意しておく。
    const field = document.createElement('input');
    field.type = 'text';
    field.enterKeyHint = 'done';
    field.tabIndex = -1;
    field.value = initialName;
    field.setAttribute('aria-label', '銀河の名前');
    Object.assign(field.style, { position: 'fixed', top: '0', left: '0', opacity: '0', pointerEvents: 'none' });
    const syncName = () => setName(field.value);
    const inputEvents = ['input', 'change', 'compositionend', 'blur'];
    for (const event of inputEvents) field.addEventListener(event, syncName);
    document.body.append(field);
    input.current = field;

    // Quest のキーボードを閉じて AR に戻ったときにも、確定後の入力値を読み取る。
    const syncAfterKeyboard = () => {
      if (session.visibilityState === 'visible') {
        syncName();
        setPanelPositionVersion((version) => version + 1);
      }
    };
    session.addEventListener('visibilitychange', syncAfterKeyboard);
    return () => {
      session.removeEventListener('visibilitychange', syncAfterKeyboard);
      for (const event of inputEvents) field.removeEventListener(event, syncName);
      field.remove();
      input.current = null;
    };
  }, [initialName, session, supported]);

  async function openBrowserInput() {
    if (switchingToBrowser.current) return;
    switchingToBrowser.current = true;
    const ok = await onBrowserInput({ ...request, initialName: input.current?.value ?? name });
    if (!ok) {
      switchingToBrowser.current = false;
      setError('ARを終了できませんでした。');
    }
  }

  function openKeyboard() {
    const field = input.current;
    if (switchingToBrowser.current || session.visibilityState !== 'visible') return;
    if (field) {
      // キーボードが開かずフォーカスだけ残った場合も、押し直せるようにする。
      if (document.activeElement === field) field.blur();
      field.focus();
      if (document.activeElement === field) {
        setError('');
        return;
      }
    }
    setError('キーボードを開けませんでした。「ブラウザで入力」を押してください。');
  }

  async function confirm(submit: BrowserNameRequest['onConfirm']) {
    if (switchingToBrowser.current) return;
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
    value: preview.trim() ? preview : 'ここを押して名前を入力',
    onPress: saving ? undefined : supported ? openKeyboard : () => void openBrowserInput(),
  }} lines={[
    saving ? '宇宙を保存しています…' : error ||
      (supported ? 'キーボードが開かない場合は「ブラウザで入力」を押してください。' : 'ブラウザの入力画面が開きます。'),
  ]} actions={[
    { label: 'ブラウザで入力', disabled: saving, run: () => void openBrowserInput() },
    ...(confirmAndSave ? [{
      label: '決定して保存', run: () => void confirm(confirmAndSave), disabled: saving,
    }] : []),
    { label: '決定', run: () => void confirm(request.onConfirm), disabled: saving },
    { label: 'キャンセル', run: request.onCancel, disabled: saving },
  ]} />;
}
