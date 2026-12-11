import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { BIG_BANG_DURATION_MS, TIME_SCALES } from '../../config';
import { SPEED_RATIO_RANGE } from '../../core/bodyEdits';
import { bodyPresets, createPresetBody, type BodyPreset } from '../../presets';
import { sampleUniverse } from '../../sample';
import type { Universe } from '../../types';
import { usageNoticeLines } from '../../UsageNotice';
import { createDraftUniverse, type SavedUniverse, universeRepository } from '../../universeRepository';
import { useUniverseSave } from '../../useUniverseSave';
import { XrBangLight, XrFlowPanel, type XrPanelAction } from './XrFlowPanel';
import { type BrowserNameRequest, XrNamePanel } from './XrNamePanel';

type Stage = 'mode' | 'bang' | 'primary' | 'place' | 'library' | 'detail' | 'workspace';
type Dialog = 'help' | 'rewind' | 'save' | 'new-save' | 'saved' | 'copy' | 'rename' | 'delete' | 'exit-back' | 'exit-home' | 'speed' | 'hints';
type TimeScale = (typeof TIME_SCALES)[number];

type Props = {
  session: XRSession | undefined;
  universe: Universe;
  editableBodies: Universe['bodies'];
  playing: boolean;
  editing: boolean;
  naming: boolean;
  timeScale: TimeScale;
  onPreview: (universe: Universe | null) => void;
  onLoad: (universe: Universe, editing: boolean) => void;
  onComplete: (name?: string, saved?: Universe) => void;
  onFinishEditing: () => void;
  onCancelName: () => void;
  onEdit: () => void;
  /** 「編集に戻りますか？」を取り消したとき（手のひらで開こうとした場所を忘れる。③） */
  onRewindCancel?: () => void;
  onPlayingChange: (playing: boolean) => void;
  onTimeScaleChange: (timeScale: TimeScale) => void;
  onSaved: (universe: Universe) => void;
  onLeave: () => void;
  onExitAr: () => void;
  onBrowserInput: (request: BrowserNameRequest) => Promise<boolean>;
  /** ヒント側など外部から「編集に戻る」確認ダイアログを開くためのトリガー値 */
  rewindTrigger?: number;
  editorRequest?: { action: 'home' };
  onEditorRequestDone: () => void;
  onDialogOpenChange: (open: boolean) => void;
  hints: string[];
  speedBodies: Universe['bodies'];
  selectedId: string | null;
  onSelectBody: (id: string) => void;
  onSpeedRatioChange: (id: string, ratio: number) => void;
};

const stars = bodyPresets.filter(({ body }) => body.kind === 'star');
const pageSize = 3;

function shortName(name: string, limit = 9) {
  const chars = Array.from(name);
  return chars.length > limit ? `${chars.slice(0, limit - 1).join('')}…` : name;
}

function message(error: unknown, fallback: string) {
  return error instanceof Error && !(error instanceof DOMException) ? error.message : fallback;
}

export function XrUniverseFlow(props: Props) {
  const { session, universe, editing, playing, naming, timeScale, rewindTrigger = 0, onDialogOpenChange } = props;
  const [stage, setStage] = useState<Stage>('mode');
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [error, setError] = useState('');
  const [primary, setPrimary] = useState(stars[0]);
  const [draftUniverse, setDraftUniverse] = useState<Universe>();
  const [records, setRecords] = useState<SavedUniverse[]>([]);
  const [page, setPage] = useState(0);
  const [hintPage, setHintPage] = useState(0);
  const [detail, setDetail] = useState<SavedUniverse | Universe>(sampleUniverse);
  const [sourceId, setSourceId] = useState<string>();
  const [savedId, setSavedId] = useState<string>();
  const [baseline, setBaseline] = useState<Universe | null>(null);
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
    requestLeave('home');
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
    if (stage !== 'bang' || !session) return;
    const timer = window.setTimeout(() => setStage('primary'), BIG_BANG_DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [stage, session]);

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
    setSourceId(detail.id);
    setSavedId(detail.id === sampleUniverse.id ? undefined : detail.id);
    setBaseline(next);
    props.onLoad(next, forEditing);
    go('workspace');
  }

  function beginCreate() {
    setDraftUniverse(createDraftUniverse());
    go('bang');
  }

  function confirmPrimary(preset: BodyPreset) {
    if (!draftUniverse) return;
    props.onPreview({ ...draftUniverse, bodies: [{ ...createPresetBody(preset), distance: 0 }] });
    go('place');
  }

  function openNewWorkspace() {
    setSourceId(undefined);
    setSavedId(undefined);
    setBaseline(null);
    props.onLoad(universe, true);
    go('workspace');
  }

  function leaveWorkspace(destination: 'back' | 'home') {
    props.onLeave();
    if (destination === 'back' && sourceId) {
      if (sourceId === sampleUniverse.id) selectRecord(sampleUniverse);
      else {
        try {
          const record = universeRepository.list().find((item) => item.id === sourceId);
          if (record) selectRecord(record);
          else library();
        } catch { library(); }
      }
      return;
    }
    go('mode');
  }

  function requestLeave(destination: 'back' | 'home') {
    if (baseline === universe && props.editableBodies.length === universe.bodies.length) leaveWorkspace(destination);
    else show(destination === 'back' ? 'exit-back' : 'exit-home');
  }

  function complete(name?: string) {
    props.onComplete(name);
    show(null);
  }

  function saveSettings(name: string, overwrite = false, snapshot = universe, completeAfterSave = false) {
    setError('');
    return save(snapshot, name, overwrite ? savedId : undefined, (next) => {
      setSavedId(next.id);
      setBaseline(next);
      if (completeAfterSave) props.onComplete(next.name, next);
      else props.onSaved(next);
      show('saved');
    });
  }

  function saveWithNotice(overwrite = false) {
    void saveSettings(universe.name, overwrite).then((failure) => { if (failure) setError(failure); });
  }

  function saveUniverse() {
    if (savedId) show('save');
    else if (sourceId === sampleUniverse.id) show('copy');
    else {
      show('new-save');
      saveWithNotice();
    }
  }

  function rename(name: string) {
    try {
      const next = universeRepository.rename(detail.id, name);
      if (next) selectRecord(next);
      else return '宇宙が見つかりませんでした。';
    } catch (cause) { return message(cause, '名前を変更できませんでした。'); }
  }

  function remove() {
    try { universeRepository.remove(detail.id); library(); }
    catch (cause) { setError(message(cause, '宇宙を削除できませんでした。')); }
  }

  if (!session) return null;

  const side = stage === 'workspace' || stage === 'place';
  const cancel = { label: 'キャンセル', run: () => show(null) };
  const mode = { label: 'モード選択', run: () => go('mode') };
  const help = { label: '操作説明', run: () => show('help') };
  const notices = error ? [shortName(error, 29)] : [];
  const panel = (title: string, actions: XrPanelAction[], lines?: string[], bodies?: Universe['bodies'],
    footerActions?: [XrPanelAction, XrPanelAction]) =>
    <XrFlowPanel key={dialog ?? stage} title={title} actions={actions} lines={lines} bodies={bodies}
      adjustAppearance={stage === 'workspace' && !dialog} footerActions={footerActions} />;

  if (naming || dialog === 'copy' || dialog === 'rename') {
    const request: BrowserNameRequest = {
      title: naming ? '宇宙に名前をつける' : dialog === 'rename' ? '宇宙の名前を変更' : '別名で保存',
      initialName: !naming && dialog === 'rename' ? detail.name : universe.name,
      onConfirm: naming ? complete : dialog === 'rename' ? rename : (name) => saveSettings(name),
      onCancel: naming ? props.onCancelName : cancel.run,
      onConfirmAndSave: naming ? (name) => saveSettings(name, false, { ...universe, bodies: props.editableBodies }, true) : undefined,
      saveAfterNaming: naming ? (snapshot) => saveSettings(snapshot.name, false, snapshot) : undefined,
    };
    return <XrNamePanel key={naming ? 'name' : dialog} session={session} request={request} onBrowserInput={props.onBrowserInput}
      side={naming ? false : side} saving={saving} />;
  }

  if (saving) return panel('宇宙を保存しています…', []);

  switch (dialog) {
    case 'speed': {
      const bodies = props.speedBodies;
      const index = Math.max(0, bodies.findIndex((body) => body.id === props.selectedId));
      const body = bodies[index];
      if (!body) return panel('天体の速さ', [cancel], ['速さを変えられる天体はありません。']);
      return panel('天体の速さ', [
        { label: '◀ 前の天体', disabled: index === 0, run: () => props.onSelectBody(bodies[index - 1].id) },
        { label: '次の天体 ▶', disabled: index >= bodies.length - 1, run: () => props.onSelectBody(bodies[index + 1].id) },
        { label: '− 遅く', disabled: body.speedRatio <= SPEED_RATIO_RANGE.min, run: () => props.onSpeedRatioChange(body.id, body.speedRatio - 0.1) },
        { label: '＋ 速く', disabled: body.speedRatio >= SPEED_RATIO_RANGE.max, run: () => props.onSpeedRatioChange(body.id, body.speedRatio + 0.1) },
        { label: '×1 に戻す', disabled: body.speedRatio === 1, run: () => props.onSpeedRatioChange(body.id, 1) },
        { label: '閉じる', run: cancel.run },
      ], [`${body.name}　×${body.speedRatio.toFixed(2)}`]);
    }
    case 'hints': {
      const last = props.hints.length - 1;
      if (last < 0) return panel('調整のヒント', [cancel]);
      const current = Math.min(last, hintPage);
      return panel('調整のヒント', [
        ...(last > 0 ? [
          { label: '◀ 前', disabled: current === 0, run: () => setHintPage(current - 1) },
          { label: '次 ▶', disabled: current === last, run: () => setHintPage(current + 1) },
        ] : []),
        { label: '編集に戻る', run: () => show('rewind') },
        { label: '閉じる', run: cancel.run },
      ], [props.hints[current]]);
    }
    case 'help': return panel('操作説明と利用上の注意', [{ label: '閉じる', run: cancel.run }], [
      side ? '指でボタンを押すと天体を編集できます。' : '「つくる」で新規作成、「みる」で保存一覧へ。',
      ...usageNoticeLines,
    ]);
    case 'rewind': return panel('編集に戻りますか？', [{ ...cancel, run: () => { props.onRewindCancel?.(); show(null); } }, { label: '編集に戻る', run: () => { props.onEdit(); show(null); } }], ['再生を止め、天体を初期配置に戻します。']);
    case 'save': return panel('保存方法を選ぶ', [cancel, { label: '上書き保存', run: () => saveWithNotice(true) }, { label: '別名保存', run: () => show('copy') }], notices);
    case 'new-save': return panel('宇宙を保存', [cancel, { label: '再試行', run: () => saveWithNotice() }], notices);
    case 'saved': return panel('保存しました', [
      { label: '閉じる', run: cancel.run }, { label: '保存一覧', run: () => { props.onLeave(); library(); } },
      { label: 'モード選択', run: () => leaveWorkspace('home') },
    ], [shortName(universe.name, 20)]);
    case 'delete': return panel('宇宙を削除しますか？', [cancel, { label: '削除', run: remove }], [shortName(detail.name, 20), ...notices]);
    case 'exit-back': case 'exit-home': return panel('変更を破棄しますか？', [
      cancel, { label: '変更を破棄', run: () => leaveWorkspace(dialog === 'exit-back' ? 'back' : 'home') },
    ], ['保存していない変更は失われます。']);
  }

  switch (stage) {
    case 'mode': return panel('My宇宙', [
      { label: 'つくる', run: beginCreate }, { label: 'みる', run: library }, help, { label: 'ARを終了', run: props.onExitAr },
    ]);
    case 'bang': return <XrFlowPanel key="bang" title="ビッグバン" actions={[mode, { label: 'スキップ', run: () => go('primary') }]}><XrBangLight /></XrFlowPanel>;
    case 'primary': return panel('主星を選ぶ',
      stars.map((preset) => ({ label: preset.body.name, run: () => setPrimary(preset), active: preset === primary })),
      [primary.feature], [primary.body], [mode, { label: '主星にする', run: () => confirmPrimary(primary) }]);
    case 'place': return panel('恒星を配置する', [
      { label: '戻る', run: () => { props.onPreview(null); go('primary'); } }, { label: '配置を決定', run: openNewWorkspace },
    ], ['主星の仮位置を確認してください。']);
    case 'library': {
      const count = Math.max(1, Math.ceil(records.length / pageSize));
      const items = records.slice(page * pageSize, (page + 1) * pageSize);
      return panel('保存一覧', [
        ...items.map((record) => ({ id: record.id, label: shortName(record.name), run: () => selectRecord(record) })),
        ...(records.length > pageSize ? [{ label: '前のページ', run: () => setPage(page - 1), disabled: page === 0 },
          { label: '次のページ', run: () => setPage(page + 1), disabled: page + 1 >= count }] : []),
        ...(error ? [{ label: '再読み込み', run: library }] : []),
        { label: '太陽系の見本', run: () => selectRecord(sampleUniverse) }, mode, help,
      ], error ? notices : records.length ? [`${page + 1}/${count} ページ`] : ['保存した宇宙はまだありません。']);
    }
    case 'detail': return panel(shortName(detail.name, 20), [
      { label: 'みる', run: () => openRecord(false) }, { label: detail.id === sampleUniverse.id ? 'コピーして編集' : '編集', run: () => openRecord(true) },
      ...(detail.id === sampleUniverse.id ? [] : [{ label: '名前変更', run: () => show('rename') }, { label: '削除', run: () => show('delete') }]),
      { label: '保存一覧', run: library }, help,
    ], [`天体 ${detail.bodies.length}個・主星 ${detail.bodies[0]?.name ?? ''}`], detail.bodies);
    case 'workspace': return editing ? null : panel(shortName(universe.name || '宇宙をつくる', 20), [
      ...(!universe.name ? [{ label: '完成', run: props.onFinishEditing }] : [
        { label: playing ? '一時停止' : '再生', run: () => props.onPlayingChange(!playing) },
        ...TIME_SCALES.map((scale) => ({
          label: `×${scale}`,
          active: timeScale === scale,
          run: () => props.onTimeScaleChange(scale),
        })),
        { label: '天体の速さ', disabled: props.speedBodies.length === 0, run: () => show('speed') },
        ...(props.hints.length ? [{ label: '調整のヒント', run: () => { setHintPage(0); show('hints'); } }] : []),
        { label: '編集に戻る', run: () => show('rewind') },
        { label: '保存', run: saveUniverse },
      ]),
      { label: '戻る', run: () => requestLeave('back') }, { label: 'モード選択', run: () => requestLeave('home') }, help,
    ], props.hints.length ? [props.hints[0]] : undefined);
  }
}
