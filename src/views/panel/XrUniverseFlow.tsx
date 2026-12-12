import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { TIME_SCALES } from '../../config';
import { sampleUniverse } from '../../sample';
import type { Universe } from '../../types';
import { usageNoticeLines } from '../../UsageNotice';
import { createDraftUniverse, type SavedUniverse, universeRepository } from '../../universeRepository';
import { useUniverseSave } from '../../useUniverseSave';
import { XrFlowPanel, XrSavedToast, type XrFooterActions, type XrPanelAction } from './XrFlowPanel';
import { XrBigBang } from './XrBigBang';
import { XrPlaybackSpeed } from './XrPlaybackSpeed';
import { type BrowserNameRequest, XrNamePanel } from './XrNamePanel';

type Stage = 'mode' | 'bang' | 'library' | 'detail' | 'workspace';
type Dialog = 'help' | 'rewind' | 'save' | 'new-save' | 'rename' | 'delete' | 'exit-home' | 'hints' | 'finish-draft';
type TimeScale = (typeof TIME_SCALES)[number];

type Props = {
  session: XRSession | undefined;
  universe: Universe;
  editableBodies: Universe['bodies'];
  editing: boolean;
  playing: boolean;
  timeScale: TimeScale;
  onLoad: (universe: Universe, editing: boolean, isSaved?: boolean) => void;
  savedUniverse?: Universe;
  onEdit: () => void;
  /** 「編集に戻りますか？」を取り消したとき（手のひらで開こうとした場所を忘れる。③） */
  onRewindCancel?: () => void;
  onTimeScaleChange: (timeScale: TimeScale) => void;
  onSaved: (universe: Universe) => void;
  onLeave: () => void;
  onBrowserInput: (request: BrowserNameRequest) => Promise<boolean>;
  /** ヒント側など外部から「編集に戻る」確認ダイアログを開くためのトリガー値 */
  rewindTrigger?: number;
  editorRequest?: { action: 'home' | 'save' | 'hints' | 'finish' };
  /** 作成中の天体を消して編集を終える（「編集を終える」の確認で選んだとき） */
  onFinishEditing: () => void;
  onEditorRequestDone: () => void;
  onDialogOpenChange: (open: boolean) => void;
  hints: string[];
};

const pageSize = 3;

function shortName(name: string, limit = 9) {
  const chars = Array.from(name);
  return chars.length > limit ? `${chars.slice(0, limit - 1).join('')}…` : name;
}

function message(error: unknown, fallback: string) {
  return error instanceof Error && !(error instanceof DOMException) ? error.message : fallback;
}

export function XrUniverseFlow(props: Props) {
  const { session, universe, editing, playing, timeScale, rewindTrigger = 0, onDialogOpenChange } = props;
  const [stage, setStage] = useState<Stage>('mode');
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [error, setError] = useState('');
  const [draftUniverse, setDraftUniverse] = useState<Universe>();
  const [records, setRecords] = useState<SavedUniverse[]>([]);
  const [page, setPage] = useState(0);
  const [hintPage, setHintPage] = useState(0);
  const [detail, setDetail] = useState<SavedUniverse | Universe>(sampleUniverse);
  const savedId = props.savedUniverse?.id;
  const [savedToastSeq, setSavedToastSeq] = useState(0);
  const [showSavedToast, setShowSavedToast] = useState(false);
  const [baseline, setBaseline] = useState<Universe | null>(null);
  const [removing, setRemoving] = useState(false);
  const { saving, save } = useUniverseSave();
  const handledRewindTrigger = useRef(rewindTrigger);
  const handledEditorRequest = useRef<Props['editorRequest']>(undefined);
  const dialogOpen = Boolean(session && (dialog || saving));

  useLayoutEffect(() => {
    onDialogOpenChange(dialogOpen);
  }, [dialogOpen, onDialogOpenChange]);

  useEffect(() => {
    const request = props.editorRequest;
    if (!request || handledEditorRequest.current === request) return;
    handledEditorRequest.current = request;
    if (stage !== 'workspace') return;
    if (request.action === 'save') saveUniverse();
    else if (request.action === 'finish') show('finish-draft');
    else if (request.action === 'hints') {
      setHintPage(0);
      show('hints');
    }
    else requestLeave();
  }, [props.editorRequest, stage, universe]);

  useEffect(() => {
    if (rewindTrigger === handledRewindTrigger.current) return;
    handledRewindTrigger.current = rewindTrigger;
    if (stage === 'workspace') {
      setError('');
      setDialog('rewind');
    }
  }, [rewindTrigger, stage]);

  useEffect(() => {
    if (savedToastSeq === 0) return;
    setShowSavedToast(true);
    const timer = window.setTimeout(() => setShowSavedToast(false), 1000);
    return () => window.clearTimeout(timer);
  }, [savedToastSeq]);

  // ビッグバンが終わったら、まっさらな宇宙で編集を始める（主星は両手を合わせて作る）。
  // XrBigBang は onComplete が変わると再生し直すので、関数は変えずに最新の処理を呼ぶ
  const openBlankWorkspace = useRef(() => {});
  const finishBigBang = useCallback(() => openBlankWorkspace.current(), []);

  function show(next: Dialog | null) {
    setError('');
    setDialog(next);
    if (!next && props.editorRequest) props.onEditorRequestDone();
  }

  function go(next: Stage) {
    show(null);
    setStage(next);
  }

  function library() {
    go('library');
    setPage(0);
    try { setRecords(universeRepository.list()); }
    catch (cause) { setError(message(cause, '保存一覧を読み込めませんでした。')); setRecords([]); }
  }

  function selectRecord(record: SavedUniverse | Universe) {
    setDetail(record);
    go('detail');
  }

  function openRecord(forEditing: boolean) {
    const next = { ownerId: '', ownerName: '', isPublic: false, ...detail };
    setShowSavedToast(false);
    setBaseline(next);
    props.onLoad(next, forEditing, detail.id !== sampleUniverse.id);
    go('workspace');
  }

  function beginCreate() {
    setDraftUniverse(createDraftUniverse());
    go('bang');
  }

  openBlankWorkspace.current = () => {
    if (stage !== 'bang') return;
    setShowSavedToast(false);
    setBaseline(null);
    props.onLoad(draftUniverse ?? createDraftUniverse(), true);
    go('workspace');
  };

  function leaveWorkspace() {
    setShowSavedToast(false);
    props.onLeave();
    go('mode');
  }

  function requestLeave() {
    const lastSaved = props.savedUniverse ?? baseline;
    if (lastSaved?.id === universe.id && lastSaved.bodies.length === props.editableBodies.length &&
      lastSaved.bodies.every((body, index) => body === props.editableBodies[index])) leaveWorkspace();
    else show('exit-home');
  }

  function saveWithNotice(overwrite = false) {
    setError('');
    const snapshot = props.editableBodies === universe.bodies ? universe : { ...universe, bodies: props.editableBodies };
    void save(snapshot, overwrite ? savedId : undefined, (next) => {
      setBaseline(next);
      props.onSaved(next);
      show(null);
      setSavedToastSeq((n) => n + 1);
    }).then((failure) => { if (failure) setError(failure); });
  }

  function saveUniverse() {
    if (savedId) show('save');
    else {
      show('new-save');
      saveWithNotice();
    }
  }

  async function rename(name: string) {
    try {
      const next = await universeRepository.rename(detail.id, name);
      if (next) selectRecord(next);
      else return '宇宙が見つかりませんでした。';
    } catch (cause) { return message(cause, '名前を変更できませんでした。'); }
  }

  async function remove() {
    if (removing) return;
    setRemoving(true);
    try { await universeRepository.remove(detail.id); library(); }
    catch (cause) { setError(message(cause, '宇宙を削除できませんでした。')); }
    finally { setRemoving(false); }
  }

  if (!session) return null;

  const side = stage === 'workspace';
  const cancel = { label: 'キャンセル', run: () => show(null) };
  const home: XrPanelAction = { label: 'ホームに戻る', icon: 'home', run: () => go('mode') };
  const help = { label: '操作説明', run: () => show('help') };
  const notices = error ? [shortName(error, 29)] : [];
  const panel = (title: string, actions: XrPanelAction[], lines?: string[], bodies?: Universe['bodies'],
    footerActions?: XrFooterActions) =>
    <XrFlowPanel key={dialog ?? stage} title={title} actions={actions} lines={lines} bodies={bodies}
      footerActions={footerActions} />;

  let content: React.ReactNode = null;
  if (dialog === 'rename') {
    const request: BrowserNameRequest = {
      title: '宇宙の名前を変更',
      initialName: detail.name,
      onConfirm: rename,
      onCancel: cancel.run,
    };
    content = <XrNamePanel session={session} request={request} onBrowserInput={props.onBrowserInput} />;
  } else if (saving) {
    content = panel('宇宙を保存しています…', []);
  } else {
    switch (dialog) {
      case 'hints': {
        const last = props.hints.length - 1;
        if (last < 0) {
          content = panel('調整のヒント', [cancel]);
          break;
        }
        const current = Math.min(last, hintPage);
        const title = last > 0 ? `調整のヒント（${current + 1}/${props.hints.length}）` : '調整のヒント';
        content = panel(title, [
          ...(last > 0 ? [
            { label: '◀ 前', disabled: current === 0, run: () => setHintPage(current - 1) },
            { label: '次 ▶', disabled: current === last, run: () => setHintPage(current + 1) },
          ] : []),
          { label: '編集に戻る', run: () => show('rewind') },
          { label: '閉じる', run: cancel.run },
        ], [props.hints[current]]);
        break;
      }
      case 'help':
        content = panel('操作説明と利用上の注意', [{ label: '閉じる', run: cancel.run }], [
          side ? '指でボタンを押すと天体を編集できます。' : '「つくる」で新規作成、「みる」で保存一覧へ。',
          ...usageNoticeLines,
        ]);
        break;
      case 'rewind':
        content = panel('編集に戻りますか？', [{ ...cancel, run: () => { props.onRewindCancel?.(); show(null); } }, { label: '編集に戻る', run: () => { props.onEdit(); show(null); } }], ['再生を止め、天体を初期配置に戻します。']);
        break;
      case 'save':
        content = panel('保存方法を選ぶ', [
          { label: '新規保存', run: () => saveWithNotice() },
          { label: '上書き保存', run: () => saveWithNotice(true) },
        ], notices, undefined, [cancel]);
        break;
      case 'new-save':
        content = panel('宇宙を保存', [cancel, { label: '再試行', run: () => saveWithNotice() }], notices);
        break;
      case 'delete':
        content = panel('本当に削除しますか？', [
          { label: 'いいえ', disabled: removing, run: cancel.run },
          { label: 'はい', disabled: removing, destructive: true, run: () => void remove() },
        ], [shortName(detail.name, 20), ...notices]);
        break;
      case 'finish-draft':
        content = panel('編集中の天体があります', [
          cancel, { label: '削除して終える', destructive: true, run: () => { show(null); props.onFinishEditing(); } },
        ], ['編集を終えると、作成中の天体は削除されます。']);
        break;
      case 'exit-home':
        content = panel('変更を破棄しますか？', [
          cancel, { label: '変更を破棄', run: () => leaveWorkspace() },
        ], ['保存していない変更は失われます。']);
        break;
      default:
        switch (stage) {
          case 'mode':
            content = panel('My宇宙', [
              { label: 'つくる', run: beginCreate }, { label: 'みる', run: library },
            ]);
            break;
          case 'bang':
            content = <XrBigBang onComplete={finishBigBang} />;
            break;
          case 'library': {
            const count = Math.max(1, Math.ceil(records.length / pageSize));
            const items = records.slice(page * pageSize, (page + 1) * pageSize);
            content = panel('保存一覧', [
              ...items.map((record) => ({ id: record.id, label: shortName(record.name), run: () => selectRecord(record) })),
              ...(records.length > pageSize ? [{ label: '前のページ', run: () => setPage(page - 1), disabled: page === 0 },
                { label: '次のページ', run: () => setPage(page + 1), disabled: page + 1 >= count }] : []),
              ...(error ? [{ label: '再読み込み', run: library }] : []),
              { label: '太陽系の見本', run: () => selectRecord(sampleUniverse) }, home, help,
            ], error ? notices : records.length ? [`${page + 1}/${count} ページ`] : ['保存した宇宙はまだありません。']);
            break;
          }
          case 'detail':
            content = panel(shortName(detail.name, 20), [
              { label: 'みる', run: () => openRecord(false) }, { label: detail.id === sampleUniverse.id ? 'コピーして編集' : '編集', run: () => openRecord(true) },
              ...(detail.id === sampleUniverse.id ? [] : [{ label: '名前を変更', run: () => show('rename') }, { label: '宇宙を削除', run: () => show('delete') }]),
              { label: '保存一覧へ', run: library }, home,
            ], [`天体 ${detail.bodies.length}個・主星 ${detail.bodies[0]?.name ?? ''}`], detail.bodies);
            break;
          // 編集中や再生中はパネルを出さない（一時停止中に保存・ヒント・再生速度を操作できる）
          case 'workspace':
            content = editing || playing ? null : <XrFlowPanel key="workspace" title={shortName(universe.name || '宇宙をつくる', 20)} actions={[
              ...(props.hints.length ? [{ label: '調整のヒント', run: () => { setHintPage(0); show('hints'); } }] : []),
              { label: '編集に戻る', run: () => show('rewind') },
              { label: '保存', run: saveUniverse },
              { ...home, run: () => requestLeave() },
              help,
            ]} lines={props.hints.slice(0, 1)}>
              <XrPlaybackSpeed scale={timeScale} onChange={props.onTimeScaleChange} />
            </XrFlowPanel>;
            break;
        }
    }
  }

  return (
    <>
      {content}
      {showSavedToast && <XrSavedToast />}
    </>
  );
}
