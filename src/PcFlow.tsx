import { useCallback, useState } from 'react';
import { App } from './App';
import { BodyPresetPicker } from './BodyPresetPicker';
import { GalaxyNameForm } from './GalaxyNameForm';
import { PcDialog } from './PcDialog';
import type { PcStage } from './PcSessionControls';
import { createPresetBody, type BodyPreset } from './presets';
import { sampleUniverse } from './sample';
import type { Universe } from './types';
import { BigBang } from './UniverseStart';
import { createId, type SavedUniverse, universeRepository } from './universeRepository';
import { ModeSwitcher } from './views/ModeSwitcher';
import type { ModeSupport, ViewMode } from './views/viewMode';

const safetyKey = 'my-universe:safety-confirmed';

type Screen =
  | { stage: 'title' | 'device' | 'safety' | 'ready' | 'mode' | 'bang' | 'primary' | 'library' }
  | { stage: 'detail'; record: SavedUniverse | Universe }
  | { stage: 'workspace'; universe: Universe; startAt: PcStage; recordId?: string };

const titles = {
  device: 'デバイスを選ぶ', safety: '利用上の注意', ready: '準備', mode: 'My宇宙', primary: '主星を選ぶ', library: '保存した宇宙',
};

const instructions = [
  '周りに人や家具がないことを確認し、足元に気をつけてください。',
  '気分が悪くなったときは、すぐに体験を中断して休んでください。',
];

function wasSafetyConfirmed() {
  try { return localStorage.getItem(safetyKey) === 'yes'; } catch { return false; }
}

function preview(universe: Pick<Universe, 'bodies'>) {
  return <div className="pc-universe-preview" aria-hidden="true">
    {[...universe.bodies].sort((a, b) => a.distance - b.distance).slice(0, 6).map((body, index) => (
      <span key={body.id} className="preset-swatch" style={{ backgroundColor: body.color, scale: index ? '0.7' : '1' }} />
    ))}
  </div>;
}

export function PcFlow({ support, onOtherDevice }: { support: ModeSupport; onOtherDevice: (mode: ViewMode) => void }) {
  const [screen, setScreen] = useState<Screen>({ stage: 'title' });
  const [confirmed, setConfirmed] = useState(wasSafetyConfirmed);
  const [records, setRecords] = useState<SavedUniverse[]>([]);
  const [libraryError, setLibraryError] = useState('');
  const [dialogError, setDialogError] = useState('');
  const [dialog, setDialog] = useState<'help' | 'rename' | 'delete' | null>(null);
  const finishBigBang = useCallback(() => setScreen((current) => current.stage === 'bang' ? { stage: 'primary' } : current), []);

  function show(next: typeof dialog) {
    setDialogError('');
    setDialog(next);
  }

  function goLibrary(recordId?: string) {
    show(null);
    if (recordId === sampleUniverse.id) {
      setScreen({ stage: 'detail', record: sampleUniverse });
      return;
    }
    try {
      const saved = universeRepository.list();
      setRecords(saved);
      setLibraryError('');
      const record = saved.find((item) => item.id === recordId);
      setScreen(record ? { stage: 'detail', record } : { stage: 'library' });
    } catch (error) {
      setLibraryError(error instanceof Error ? error.message : '保存一覧を読み込めませんでした。');
      setScreen({ stage: 'library' });
    }
  }

  function confirmSafety() {
    try { localStorage.setItem(safetyKey, 'yes'); } catch { /* 現在のセッションで確認済みにする。 */ }
    setConfirmed(true);
    setScreen({ stage: 'ready' });
  }

  function pickPrimary(preset: BodyPreset) {
    const universe: Universe = {
      id: createId(), name: '', ownerId: '', ownerName: '', isPublic: false, createdAt: new Date().toISOString(),
      bodies: [{ ...createPresetBody(preset), distance: 0 }],
    };
    setScreen({ stage: 'workspace', universe, startAt: 'place' });
  }

  function openRecord(startAt: 'edit' | 'play') {
    if (screen.stage !== 'detail') return;
    const { record } = screen;
    const universe = { ownerId: '', ownerName: '', isPublic: false, ...record };
    setScreen({ stage: 'workspace', universe, startAt, recordId: record.id });
  }

  function rename(name: string) {
    if (screen.stage !== 'detail') return;
    try {
      universeRepository.rename(screen.record.id, name);
      goLibrary(screen.record.id);
    } catch (error) { setDialogError(error instanceof Error ? error.message : '名前を変更できませんでした。'); }
  }

  function remove() {
    if (screen.stage !== 'detail') return;
    try {
      universeRepository.remove(screen.record.id);
      goLibrary();
    } catch (error) { setDialogError(error instanceof Error ? error.message : '削除できませんでした。'); }
  }

  if (screen.stage === 'bang') return <BigBang onComplete={finishBigBang} onSkip={finishBigBang} />;
  if (screen.stage === 'workspace') {
    const { recordId, startAt, universe } = screen;
    return <App initialUniverse={universe} pcSession={{ startAt, savedId: recordId === sampleUniverse.id ? undefined : recordId,
      onBack: (stage) => recordId ? goLibrary(recordId) : setScreen({ stage: stage === 'place' ? 'primary' : 'mode' }),
      onHome: () => setScreen({ stage: 'title' }), onMode: () => setScreen({ stage: 'mode' }), onLibrary: () => goLibrary() }} />;
  }

  if (screen.stage === 'title') return (
    <main className="universe-start"><div className="pc-flow-title"><h1>My宇宙</h1>
      <button type="button" className="primary" onClick={() => setScreen({ stage: 'device' })}>START</button></div>
    </main>
  );

  function back() {
    switch (screen.stage) {
      case 'device': setScreen({ stage: 'title' }); break;
      case 'safety': case 'ready': setScreen({ stage: 'device' }); break;
      case 'mode': setScreen({ stage: 'ready' }); break;
      case 'detail': goLibrary(); break;
      default: setScreen({ stage: 'mode' });
    }
  }

  return (
    <main>
      <header className="app-bar">
        <h1>{screen.stage === 'detail' ? screen.record.name : titles[screen.stage]}</h1>
        <button type="button" onClick={back}>戻る</button>
        <button type="button" onClick={() => setScreen({ stage: 'title' })}>ホーム</button>
        <button type="button" aria-label="操作説明" onClick={() => show('help')}>？</button>
      </header>

      {screen.stage === 'device' && <ModeSwitcher mode="pc" support={support} busy={false}
        onChange={(mode) => mode === 'pc' ? setScreen({ stage: confirmed ? 'ready' : 'safety' }) : onOtherDevice(mode)} />}

      {screen.stage === 'safety' && <section className="pc-flow-panel">
        <ul>{instructions.map((item) => <li key={item}>{item}</li>)}</ul>
        <button type="button" className="primary" onClick={confirmSafety}>確認しました</button>
      </section>}

      {screen.stage === 'ready' && <section className="pc-flow-panel">
        <h2>PCで操作する</h2><p>クリックで配置し、ドラッグで見回します。スクロールで拡大・縮小できます。</p>
        <button type="button" className="primary" onClick={() => setScreen({ stage: 'mode' })}>はじめる</button>
      </section>}

      {screen.stage === 'mode' && <div className="pc-flow-actions">
        <button type="button" className="primary" onClick={() => setScreen({ stage: 'bang' })}>つくる</button>
        <button type="button" onClick={() => goLibrary()}>みる</button>
      </div>}

      {screen.stage === 'primary' && <BodyPresetPicker primary canAdd={(kind) => kind === 'star'} onConfirm={pickPrimary} onCancel={back} />}

      {screen.stage === 'library' && <section className="pc-flow-panel" aria-label="保存一覧">
        {libraryError ? <><p role="alert">{libraryError}</p><button type="button" onClick={() => goLibrary()}>再読み込み</button></> :
          records.length ? <div className="pc-library-grid">{records.map((record) => (
            <button type="button" key={record.id} onClick={() => setScreen({ stage: 'detail', record })}>
              {preview(record)}<strong>{record.name}</strong><span>天体 {record.bodies.length} 個</span>
            </button>
          ))}</div> : <><p>保存した宇宙はまだありません。</p><button type="button" className="primary" onClick={() => setScreen({ stage: 'bang' })}>つくる</button></>}
        <button type="button" onClick={() => setScreen({ stage: 'detail', record: sampleUniverse })}>太陽系の見本</button>
      </section>}

      {screen.stage === 'detail' && <section className="pc-flow-panel">
        {preview(screen.record)}
        <p>天体 {screen.record.bodies.length} 個・主星 {screen.record.bodies[0]?.name}</p>
        <div className="pc-flow-actions">
          <button type="button" className="primary" onClick={() => openRecord('play')}>みる</button>
          <button type="button" onClick={() => openRecord('edit')}>{screen.record.id === sampleUniverse.id ? 'コピーして編集' : '編集'}</button>
          {screen.record.id !== sampleUniverse.id && <>
            <button type="button" onClick={() => show('rename')}>名前変更</button>
            <button type="button" onClick={() => show('delete')}>削除</button>
          </>}
        </div>
      </section>}

      {dialog === 'help' && <PcDialog title="操作説明" onClose={() => show(null)}>
        {screen.stage === 'library' || screen.stage === 'detail' ? <p>保存した宇宙は、詳細から再生・編集できます。</p> :
          <p>「つくる」で新しい宇宙を作り、「みる」で保存した宇宙を開きます。</p>}
        {instructions.map((item) => <p key={item}>{item}</p>)}
        <button type="button" onClick={() => show(null)}>閉じる</button>
      </PcDialog>}
      {screen.stage === 'detail' && dialog === 'rename' && <PcDialog title="宇宙の名前を変更" onClose={() => show(null)}>
        {dialogError && <p role="alert">{dialogError}</p>}
        <GalaxyNameForm initialName={screen.record.name} action="変更" onConfirm={rename} onCancel={() => show(null)} />
      </PcDialog>}
      {screen.stage === 'detail' && dialog === 'delete' && <PcDialog title="宇宙を削除しますか？" onClose={() => show(null)}>
        <p>「{screen.record.name}」を保存一覧から削除します。</p>
        {dialogError && <p role="alert">{dialogError}</p>}
        <div className="pc-flow-actions"><button type="button" onClick={() => show(null)}>キャンセル</button>
          <button type="button" onClick={remove}>削除</button></div>
      </PcDialog>}
    </main>
  );
}
