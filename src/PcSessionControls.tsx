import { useEffect, useState } from 'react';
import { GalaxyNameForm } from './GalaxyNameForm';
import { PcDialog } from './PcDialog';
import type { Universe } from './types';
import { universeRepository } from './universeRepository';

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

  const close = () => show(null);

  function leave(destination: 'back' | 'home') {
    if (destination === 'home') session.onHome();
    else session.onBack(stage);
  }

  function requestLeave(destination: 'back' | 'home') {
    if (universe !== savedUniverse) show({ kind: 'exit', destination });
    else leave(destination);
  }

  function save(name: string, overwrite = false) {
    const settings = { name, bodies: universe.bodies };
    try {
      let id = savedId;
      if (overwrite && id) universeRepository.update(id, settings);
      else id = universeRepository.create(settings).id;
      const next = { ...universe, id, name };
      setSavedId(id);
      setSavedUniverse(next);
      onRestoreSaved(next);
      show({ kind: 'saved' });
    } catch (cause) {
      setError(cause instanceof DOMException ? 'このブラウザに保存できませんでした。設定や空き容量を確認してください。' :
        cause instanceof Error ? cause.message : '宇宙を保存できませんでした。');
    }
  }

  function saveUniverse() {
    if (savedId) show({ kind: 'save' });
    else {
      show({ kind: 'new-save' });
      save(universe.name);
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
    switch (dialog.kind) {
      case 'help': return <PcDialog title="操作説明" onClose={close}><p>{helpText[stage]}</p><button type="button" onClick={close}>閉じる</button></PcDialog>;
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
        {errorMessage}
        <div className="pc-flow-actions">
          <button type="button" onClick={close}>キャンセル</button>
          <button type="button" onClick={() => show({ kind: 'save-copy' })}>別名保存</button>
          <button type="button" className="primary" onClick={() => save(universe.name, true)}>上書き保存</button>
        </div>
      </PcDialog>;
      case 'new-save': return <PcDialog title="宇宙を保存" onClose={close}>
        {errorMessage}{confirm('再試行', () => save(universe.name))}
      </PcDialog>;
      case 'save-copy': return <PcDialog title="別名で保存" onClose={close}>
        {errorMessage}<GalaxyNameForm initialName={universe.name} action="保存" onCancel={close} onConfirm={save} />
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
