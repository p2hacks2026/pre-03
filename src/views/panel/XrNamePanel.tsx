import { useFrame } from '@react-three/fiber';
import { useEffect, useRef, useState } from 'react';
import { MAX_UNIVERSE_NAME_LENGTH } from '../../config';
import { validateUniverseName } from '../../universeName';
import { XrFlowPanel } from './XrFlowPanel';

export type BrowserNameRequest = {
  title: string;
  initialName: string;
  onConfirm: (name: string) => string | void | Promise<string | void>;
  onCancel: () => void;
};

export function XrNamePanel({ session, request, onBrowserInput }: {
  session: XRSession;
  request: BrowserNameRequest;
  onBrowserInput: (request: BrowserNameRequest) => Promise<boolean>;
}) {
  const [name, setName] = useState(request.initialName);
  const [error, setError] = useState('');
  const [renaming, setRenaming] = useState(false);
  const [panelPositionVersion, setPanelPositionVersion] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const switchingToBrowser = useRef(false);
  const supported = (session as XRSession & { isSystemKeyboardSupported?: boolean }).isSystemKeyboardSupported === true;
  const initialName = request.initialName;
  // 【#93 調査用・一時的】キーボード入力がどこまで届いているかをパネルに出す
  const debug = useRef({ input: 0, comp: 0, change: 0, blur: 0, focus: 0, vis: '', len: -1, active: false, opened: 0, keyEvents: 0 });
  const [debugText, setDebugText] = useState('');
  const debugTimer = useRef(0);

  useFrame((_, delta) => {
    const value = input.current?.value;
    if (value !== undefined && value !== name) setName(value);
    debugTimer.current += delta;
    if (debugTimer.current > 0.3) {
      debugTimer.current = 0;
      const d = debug.current;
      d.vis = session.visibilityState;
      d.len = value === undefined ? -1 : Array.from(value).length;
      d.active = !!input.current && document.activeElement === input.current;
      const t = `dbg v=${d.vis} f=${d.active ? 1 : 0} len=${d.len} in=${d.input} cp=${d.comp} ch=${d.change} bl=${d.blur} fo=${d.focus} op=${d.opened} key=${d.keyEvents} ae=${document.activeElement?.tagName ?? '-'}`;
      if (t !== debugText) setDebugText(t);
    }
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
    const count = (key: 'input' | 'comp' | 'change' | 'blur' | 'focus') => () => { debug.current[key]++; };
    field.addEventListener('input', count('input'));
    field.addEventListener('compositionupdate', count('comp'));
    field.addEventListener('change', count('change'));
    field.addEventListener('blur', count('blur'));
    field.addEventListener('focus', count('focus'));
    const countKey = () => { debug.current.keyEvents++; };
    document.addEventListener('keydown', countKey, true);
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
      document.removeEventListener('keydown', countKey, true);
      field.remove();
      input.current = null;
    };
  }, [initialName, session, supported]);

  async function openBrowserInput() {
    if (switchingToBrowser.current || renaming) return;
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
    debug.current.opened++;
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

  async function confirm() {
    if (switchingToBrowser.current || renaming) return;
    const currentName = input.current?.value ?? name;
    setName(currentName);
    const result = validateUniverseName(currentName);
    if ('error' in result) {
      setError(result.error);
      return;
    }
    setRenaming(true);
    try {
      setError((await request.onConfirm(result.name)) ?? '');
    } finally {
      setRenaming(false);
    }
  }

  const characters = Array.from(name);
  const preview = characters.length > MAX_UNIVERSE_NAME_LENGTH
    ? `${characters.slice(0, MAX_UNIVERSE_NAME_LENGTH - 1).join('')}…` : name;
  return <XrFlowPanel key={panelPositionVersion} title={request.title} nameField={{
    value: preview.trim() ? preview : 'ここを押して名前を入力',
    onPress: renaming ? undefined : supported ? openKeyboard : () => void openBrowserInput(),
  }} lines={[
    debugText,
    renaming ? '宇宙の名前を変更しています…' : error ||
      (supported ? 'キーボードが開かない場合は「ブラウザで入力」を押してください。' : 'ブラウザの入力画面が開きます。'),
  ]} actions={[
    { label: 'ブラウザで入力', disabled: renaming, run: () => void openBrowserInput() },
    { label: '決定', run: () => void confirm(), disabled: renaming },
    { label: 'キャンセル', run: request.onCancel, disabled: renaming },
  ]} />;
}
