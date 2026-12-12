import { useEffect, useState } from 'react';
import { PcDialog } from './PcDialog';
import type { Universe } from './types';
import { UsageHelp } from './UsageNotice';
import { useUniverseSave } from './useUniverseSave';

export type PcStage = 'place' | 'edit' | 'play';

export type PcSession = {
  startAt: PcStage;
  savedId?: string;
  initialSavedUniverse?: Universe | null;
  onHome: () => void;
  onLibrary: () => void;
};

type Props = {
  session: PcSession;
  stage: PcStage;
  universe: Universe;
  onEdit: () => void;
  onRestoreSaved: (universe: Universe) => void;
  saveRequested?: boolean;
  onSaveRequestHandled?: () => void;
  /** ヒント枠側に「編集に戻る」を移している間はナビ側のボタンを隠す */
  hideRewind?: boolean;
  /** 外部（ヒント枠など）から確認ダイアログを開くためのトリガー値 */
  rewindTrigger?: number;
};

type WorkspaceDestination = 'library' | 'home';
type Dialog = { kind: 'help' | 'rewind' | 'save' | 'new-save' } |
  { kind: 'exit'; destination: WorkspaceDestination };

const helpText: Record<PcStage, string> = {
  place: '床をクリックして主星の場所を決めます。ドラッグで視点を回せます。',
  edit: '天体を追加して距離を調整できます。「保存」すると再生画面へ進みます。',
  play: '再生・一時停止で動きを確認できます。設定を変えるときは「編集に戻る」を選んでください。',
};

export function PcSessionControls({
  session,
  stage,
  universe,
  onEdit,
  onRestoreSaved,
  saveRequested = false,
  onSaveRequestHandled,
  hideRewind = false,
  rewindTrigger = 0,
}: Props) {
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [savedId, setSavedId] = useState(session.savedId);
  const [savedNotice, setSavedNotice] = useState(false);
  const [savedUniverse, setSavedUniverse] = useState(
    session.initialSavedUniverse === undefined ? (session.startAt === 'place' ? null : universe) : session.initialSavedUniverse,
  );
  const [error, setError] = useState('');
  const { saving, save } = useUniverseSave();

  useEffect(() => {
    if (rewindTrigger > 0) {
      setError('');
      setDialog({ kind: 'rewind' });
    }
  }, [rewindTrigger]);

  useEffect(() => {
    if (!saveRequested || stage === 'place') return;
    setError('');
    setSavedNotice(false);
    setDialog(savedId ? { kind: 'save' } : { kind: 'new-save' });
    onSaveRequestHandled?.();
  }, [saveRequested, stage, savedId, onSaveRequestHandled]);

  function show(next: Dialog | null) {
    setError('');
    setSavedNotice(false);
    setDialog(next);
  }

  const close = () => { if (!saving) show(null); };

  function leave(destination: WorkspaceDestination) {
    if (destination === 'home') session.onHome();
    else session.onLibrary();
  }

  function requestLeave(destination: WorkspaceDestination) {
    if (universe !== savedUniverse) show({ kind: 'exit', destination });
    else leave(destination);
  }

  function saveSettings(overwrite = false) {
    setError('');
    void save(universe, overwrite ? savedId : undefined, (next) => {
      setSavedId(next.id);
      setSavedUniverse(next);
      onRestoreSaved(next);
      show(null);
      setSavedNotice(true);
    }).then((failure) => { if (failure) setError(failure); });
  }

  function saveUniverse() {
    if (savedId) show({ kind: 'save' });
    else {
      show({ kind: 'new-save' });
      saveSettings();
    }
  }

  function confirm(label: string, action: () => void) {
    return <div className="pc-flow-actions">
      <button type="button" onClick={close}>キャンセル</button>
      <button type="button" className="primary" onClick={action}>{label}</button>
    </div>;
  }

  function renderDialog() {
    if (!dialog) return null;
    const errorMessage = error && <p role="alert">{error}</p>;
    const saveStatus = saving && <p role="status">宇宙を保存しています…</p>;
    switch (dialog.kind) {
      case 'help': return <UsageHelp onClose={close}><p>{helpText[stage]}</p></UsageHelp>;
      case 'rewind': return <PcDialog title="編集に戻りますか？" onClose={close}>
        <p>再生を止め、天体を初期配置に戻します。天体の設定は引き継ぎます。</p>{confirm('編集に戻る', () => { onEdit(); close(); })}
      </PcDialog>;
      case 'exit': return <PcDialog title="未保存の変更を破棄しますか？" onClose={close}>
        <p>保存していない変更は失われます。</p>{confirm('変更を破棄', () => leave(dialog.destination))}
      </PcDialog>;
      case 'save': return <PcDialog title="保存方法を選ぶ" onClose={close}>
        {saveStatus || errorMessage}
        <div className="pc-save-options">
          <button type="button" disabled={saving} onClick={() => saveSettings()}>新規保存</button>
          <button type="button" disabled={saving} className="primary" onClick={() => saveSettings(true)}>上書き保存</button>
          <button type="button" className="pc-save-cancel" disabled={saving} onClick={close}>キャンセル</button>
        </div>
      </PcDialog>;
      case 'new-save': return <PcDialog title="宇宙を保存" onClose={close}>
        {saveStatus || errorMessage}
        {!saving && confirm(error ? '再試行' : '保存', () => saveSettings())}
      </PcDialog>;
    }
  }

  return (
    <>
      <nav className="pc-flow-actions pc-session-actions" aria-label="画面の移動">
        <button type="button" className="pc-home-button" aria-label="ホームに戻る" onClick={() => requestLeave('home')} />
        <button type="button" onClick={() => show({ kind: 'help' })}>操作説明</button>
        {stage === 'play' && <>
          {!hideRewind && <button type="button" onClick={() => show({ kind: 'rewind' })}>編集に戻る</button>}
          {savedId && <button type="button" onClick={() => requestLeave('library')}>保存一覧</button>}
        </>}
        {stage !== 'place' && <button type="button" onClick={saveUniverse}>保存</button>}
      </nav>
      {savedNotice && universe === savedUniverse && <p role="status">「{universe.name}」を保存しました。</p>}
      {renderDialog()}
    </>
  );
}
