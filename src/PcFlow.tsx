import { useCallback, useState } from 'react';
import { App } from './App';
import { BodyPresetPicker } from './BodyPresetPicker';
import { GalaxyNameForm } from './GalaxyNameForm';
import { PcDialog } from './PcDialog';
import type { PcStage } from './PcSessionControls';
import { createPresetBody, type BodyPreset } from './presets';
import { sampleUniverse } from './sample';
import type { Universe } from './types';
import { rememberUsageNoticeConfirmation, UsageHelp, UsageNotice, wasUsageNoticeConfirmed } from './UsageNotice';
import { BigBang } from './UniverseStart';
import { createDraftUniverse, type SavedUniverse, universeRepository } from './universeRepository';
import type { ViewMode } from './views/viewMode';

type Screen =
  | { stage: 'title' | 'safety' | 'ready' | 'mode' | 'bang' | 'primary' | 'library' }
  | { stage: 'detail'; record: SavedUniverse | Universe }
  | { stage: 'workspace'; universe: Universe; startAt: PcStage; recordId?: string };

const titles = {
  safety: '利用上の注意', ready: '媒体を選択してください', mode: 'My宇宙', primary: '主星を選ぶ', library: '保存した宇宙',
};

function preview(universe: Pick<Universe, 'bodies'>) {
  return <div className="pc-universe-preview" aria-hidden="true">
    {[...universe.bodies].sort((a, b) => a.distance - b.distance).slice(0, 6).map((body, index) => (
      <span key={body.id} className="preset-swatch" style={{ backgroundColor: body.color, scale: index ? '0.7' : '1' }} />
    ))}
  </div>;
}

export function PcFlow({ immersive = false, browserMode = 'pc' }: { immersive?: boolean; browserMode?: Exclude<ViewMode, 'xr'> }) {
  const [screen, setScreen] = useState<Screen>({ stage: 'title' });
  const [confirmed, setConfirmed] = useState(wasUsageNoticeConfirmed);
  const [records, setRecords] = useState<SavedUniverse[]>([]);
  const [libraryError, setLibraryError] = useState('');
  const [dialogError, setDialogError] = useState('');
  const [updatingRecord, setUpdatingRecord] = useState(false);
  const [dialog, setDialog] = useState<'help' | 'rename' | 'delete' | null>(null);
  const [draftUniverse, setDraftUniverse] = useState<Universe>();
  const [xrUniverse] = useState(() => createDraftUniverse());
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
    rememberUsageNoticeConfirmation();
    setConfirmed(true);
    setScreen({ stage: 'ready' });
  }

  function beginCreate() {
    setDraftUniverse(createDraftUniverse());
    setScreen({ stage: 'bang' });
  }

  function pickPrimary(preset: BodyPreset) {
    if (!draftUniverse) return;
    const universe = { ...draftUniverse, bodies: [{ ...createPresetBody(preset), distance: 0 }] };
    setScreen({ stage: 'workspace', universe, startAt: 'place' });
  }

  function openRecord(startAt: 'edit' | 'play') {
    if (screen.stage !== 'detail') return;
    const { record } = screen;
    const universe = { ownerId: '', ownerName: '', isPublic: false, ...record };
    setScreen({ stage: 'workspace', universe, startAt, recordId: record.id });
  }

  async function rename(name: string) {
    if (screen.stage !== 'detail' || updatingRecord) return;
    setUpdatingRecord(true);
    try {
      await universeRepository.rename(screen.record.id, name);
      goLibrary(screen.record.id);
    } catch (error) { setDialogError(error instanceof Error ? error.message : '名前を変更できませんでした。'); }
    finally { setUpdatingRecord(false); }
  }

  async function remove() {
    if (screen.stage !== 'detail' || updatingRecord) return;
    setUpdatingRecord(true);
    try {
      await universeRepository.remove(screen.record.id);
      goLibrary();
    } catch (error) { setDialogError(error instanceof Error ? error.message : '削除できませんでした。'); }
    finally { setUpdatingRecord(false); }
  }

  if (screen.stage === 'bang') return <BigBang onComplete={finishBigBang} />;
  if (screen.stage === 'safety') return (
    <main className="launch-screen" aria-labelledby="usage-notice-title">
      <h1 id="usage-notice-title">利用上の注意</h1>
      <UsageNotice />
      <button type="button" className="primary usage-notice-confirm" onClick={confirmSafety}>確認しました</button>
    </main>
  );
  if (screen.stage === 'ready' && immersive) return <App initialUniverse={xrUniverse} xrWorkflow
    onPcHome={() => setScreen({ stage: 'mode' })} onPcLibrary={() => goLibrary()} />;
  if (screen.stage === 'workspace') {
    const { recordId, startAt, universe } = screen;
    return <App initialUniverse={universe} browserMode={browserMode} pcSession={{ startAt, savedId: recordId === sampleUniverse.id ? undefined : recordId,
      onHome: () => setScreen({ stage: 'mode' }), onLibrary: () => goLibrary() }} />;
  }

  if (screen.stage === 'title') return (
    <main className="universe-start pc-space-backdrop">
      <button type="button" className="pc-start-button" onClick={() => setScreen({ stage: confirmed ? 'ready' : 'safety' })}>Tap to start</button>
    </main>
  );

  function home() {
    show(null);
    setScreen({ stage: screen.stage === 'ready' ? 'title' : 'mode' });
  }

  return (
    <main className="pc-space-backdrop pc-navigation">
      {screen.stage !== 'mode' && screen.stage !== 'detail' && <header className="app-bar">
        <h1>{titles[screen.stage]}</h1>
        <button type="button" className="pc-home-button" aria-label="ホームに戻る" onClick={home} />
        <button type="button" aria-label="操作説明" onClick={() => show('help')}>？</button>
      </header>}

      {screen.stage === 'ready' && <section className="pc-flow-panel">
        {browserMode === 'pseudo-ar' ? <>
          <h2>スマホ</h2><p>画面中央の照準で恒星を配置します。スマホを動かすか、センサーが使えないときは画面をドラッグして見回せます。</p>
        </> : <>
          <h2>PC</h2><p>クリックで配置し、ドラッグで見回します。スクロールで拡大・縮小できます。</p>
        </>}
        <button type="button" className="primary" onClick={() => setScreen({ stage: 'mode' })}>はじめる</button>
      </section>}

      {screen.stage === 'mode' && <section className="pc-flow-panel pc-mode-panel">
        <h1>{titles.mode}</h1>
        <div className="pc-flow-actions pc-action-grid">
          <button type="button" onClick={beginCreate}>つくる</button>
          <button type="button" onClick={() => goLibrary()}>みる</button>
        </div>
      </section>}

      {screen.stage === 'primary' && <BodyPresetPicker primary canAdd={(kind) => kind === 'star'} onConfirm={pickPrimary} onCancel={home} />}

      {screen.stage === 'library' && <section className="pc-flow-panel" aria-label="保存一覧">
        {libraryError ? <><p role="alert">{libraryError}</p><button type="button" onClick={() => goLibrary()}>再読み込み</button></> :
          records.length ? <div className="pc-library-grid">{records.map((record) => (
            <button type="button" key={record.id} onClick={() => setScreen({ stage: 'detail', record })}>
              {preview(record)}<strong>{record.name}</strong><span>天体 {record.bodies.length} 個</span>
            </button>
          ))}</div> : <><p>保存した宇宙はまだありません。</p><button type="button" className="primary" onClick={beginCreate}>つくる</button></>}
        <button type="button" onClick={() => setScreen({ stage: 'detail', record: sampleUniverse })}>太陽系の見本</button>
      </section>}

      {screen.stage === 'detail' && <section className="pc-flow-panel">
        <h1>{screen.record.name}</h1>
        {preview(screen.record)}
        <p>天体 {screen.record.bodies.length} 個・主星 {screen.record.bodies[0]?.name}</p>
        <div className="pc-flow-actions pc-action-grid">
          <button type="button" className="primary" onClick={() => openRecord('play')}>みる</button>
          <button type="button" onClick={() => openRecord('edit')}>{screen.record.id === sampleUniverse.id ? 'コピーして編集' : '編集'}</button>
          {screen.record.id !== sampleUniverse.id && <>
            <button type="button" onClick={() => show('rename')}>名前を変更</button>
            <button type="button" onClick={() => show('delete')}>宇宙を削除</button>
          </>}
          <button type="button" onClick={() => goLibrary()}>保存一覧へ</button>
          <button type="button" className="pc-home-button" aria-label="ホームに戻る" onClick={home} />
        </div>
      </section>}

      {dialog === 'help' && <UsageHelp onClose={() => show(null)}>
        {screen.stage === 'library' || screen.stage === 'detail' ? <p>保存した宇宙は、詳細から再生・編集できます。</p> :
          <p>「つくる」で新しい宇宙を作り、「みる」で保存した宇宙を開きます。</p>}
      </UsageHelp>}
      {screen.stage === 'detail' && dialog === 'rename' && <PcDialog title="宇宙の名前を変更" onClose={() => { if (!updatingRecord) show(null); }}>
        {dialogError && <p role="alert">{dialogError}</p>}
        <GalaxyNameForm initialName={screen.record.name} action="変更" busy={updatingRecord} onConfirm={rename} onCancel={() => show(null)} />
      </PcDialog>}
      {screen.stage === 'detail' && dialog === 'delete' && <PcDialog title="本当に削除しますか？" onClose={() => { if (!updatingRecord) show(null); }}>
        <p>「{screen.record.name}」を保存一覧から削除します。</p>
        {dialogError && <p role="alert">{dialogError}</p>}
        <div className="pc-flow-actions">
          <button type="button" disabled={updatingRecord} onClick={() => show(null)}>いいえ</button>
          <button type="button" className="pc-delete-confirm" disabled={updatingRecord} onClick={() => void remove()}>はい</button>
        </div>
      </PcDialog>}
    </main>
  );
}
