import { useEffect, useState } from 'react';
import { GalaxyNameForm } from './GalaxyNameForm';
import { PcDialog } from './PcDialog';
import type { Universe } from './types';
import { UsageHelp } from './UsageNotice';
import { useUniverseSave } from './useUniverseSave';

export type PcStage = 'place' | 'edit' | 'play';

export type PcSession = {
  startAt: PcStage;
  savedId?: string;
  onBack: (stage: PcStage) => void;
  onHome: () => void;
  onMode: () => void;
  onLibrary: () => void;
};

type Props = {
  session: PcSession;
  stage: PcStage;
  universe: Universe;
  onName: (name: string) => void;
  onPlay: () => void;
  onEdit: () => void;
  onRestoreSaved: (universe: Universe) => void;
  /** ヒント枠側に「編集に戻る」を移している間はナビ側のボタンを隠す */
  hideRewind?: boolean;
  /** 外部（ヒント枠など）から確認ダイアログを開くためのトリガー値 */
  rewindTrigger?: number;
};

type Dialog = { kind: 'help' | 'name' | 'rewind' | 'save' | 'new-save' | 'save-copy' | 'saved' } |
  { kind: 'exit'; destination: 'back' | 'home' };

const helpText: Record<PcStage, string> = {
  place: '床をクリックして主星の場所を決めます。ドラッグで視点を回せます。',
  edit: '天体を追加して距離を調整できます。完成すると再生画面へ進みます。',
  play: '再生・一時停止で動きを確認できます。設定を変えるときは「編集に戻る」を選んでください。',
};

export function PcSessionControls({
  session,
  stage,
  universe,
  onName,
  onPlay,
  onEdit,
  onRestoreSaved,
  hideRewind = false,
  rewindTrigger = 0,
}: Props) {
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [savedId, setSavedId] = useState(session.savedId);
  const [savedUniverse, setSavedUniverse] = useState(session.startAt === 'place' ? null : universe);
  const [error, setError] = useState('');
  const { saving, save } = useUniverseSave();

  useEffect(() => {
    if (rewindTrigger > 0) {
      setError('');
      setDialog({ kind: 'rewind' });
    }
  }, [rewindTrigger]);

  function show(next: Dialog | null) {
    setError('');
    setDialog(next);
  }

  const close = () => { if (!saving) show(null); };

  function leave(destination: 'back' | 'home') {
    if (destination === 'home') session.onHome();
    else session.onBack(stage);
  }

  function requestLeave(destination: 'back' | 'home') {
    if (universe !== savedUniverse) show({ kind: 'exit', destination });
    else leave(destination);
  }

  function saveSettings(name: string, overwrite = false) {
    setError('');
    void save(universe, name, overwrite ? savedId : undefined, (next) => {
      setSavedId(next.id);
      setSavedUniverse(next);
      onRestoreSaved(next);
      show({ kind: 'saved' });
    }).then((failure) => { if (failure) setError(failure); });
  }

  function saveUniverse() {
    if (savedId) show({ kind: 'save' });
    else {
      show({ kind: 'new-save' });
      saveSettings(universe.name);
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
      case 'name': return <PcDialog title="宇宙に名前をつける" onClose={close}>
        <GalaxyNameForm action="決定" onCancel={close} onConfirm={(name) => { onName(name); onPlay(); close(); }} />
      </PcDialog>;
      case 'rewind': return <PcDialog title="編集に戻りますか？" onClose={close}>
        <p>再生を止め、天体を初期配置に戻します。天体の設定は引き継ぎます。</p>{confirm('編集に戻る', () => { onEdit(); close(); })}
      </PcDialog>;
      case 'exit': return <PcDialog title="未保存の変更を破棄しますか？" onClose={close}>
        <p>保存していない変更は失われます。</p>{confirm('変更を破棄', () => leave(dialog.destination))}
      </PcDialog>;
      case 'save': return <PcDialog title="保存方法を選ぶ" onClose={close}>
        {saveStatus || errorMessage}
        <div className="pc-flow-actions">
          <button type="button" disabled={saving} onClick={close}>キャンセル</button>
          <button type="button" disabled={saving} onClick={() => show({ kind: 'save-copy' })}>別名保存</button>
          <button type="button" disabled={saving} className="primary" onClick={() => saveSettings(universe.name, true)}>上書き保存</button>
        </div>
      </PcDialog>;
      case 'new-save': return <PcDialog title="宇宙を保存" onClose={close}>
        {saveStatus || errorMessage}
        {!saving && confirm('再試行', () => saveSettings(universe.name))}
      </PcDialog>;
      case 'save-copy': return <PcDialog title="別名で保存" onClose={close}>
        {saveStatus || errorMessage}
        <GalaxyNameForm initialName={universe.name} action="保存" busy={saving} onCancel={close} onConfirm={saveSettings} />
      </PcDialog>;
      case 'saved': return <PcDialog title="保存しました" onClose={close}>
        <p>「{universe.name}」をこのブラウザに保存しました。</p>
        <div className="pc-flow-actions">
          <button type="button" onClick={close}>閉じる</button>
          <button type="button" onClick={session.onMode}>モード選択</button>
          <button type="button" className="primary" onClick={session.onLibrary}>保存一覧</button>
        </div>
      </PcDialog>;
    }
  }

  return (
    <>
      <nav className="pc-flow-actions pc-session-actions" aria-label="画面の移動">
        <button type="button" onClick={() => requestLeave('back')}>戻る</button>
        <button type="button" onClick={() => requestLeave('home')}>ホーム</button>
        <button type="button" aria-label="操作説明" onClick={() => show({ kind: 'help' })}>？</button>
        {stage === 'edit' && <button type="button" className="primary" onClick={() => universe.name ? onPlay() : show({ kind: 'name' })}>完成</button>}
        {stage === 'play' && <>
          {!hideRewind && <button type="button" onClick={() => show({ kind: 'rewind' })}>編集に戻る</button>}
          <button type="button" className="primary" onClick={saveUniverse}>保存</button>
        </>}
      </nav>
      {renderDialog()}
    </>
  );
}
