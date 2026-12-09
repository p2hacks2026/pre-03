import { lazy, Suspense, useEffect, useState } from 'react';
import { deviceNames, useAr, type Device } from './ar';
import { BodyEditor, BodyPicker, bodyFeature, bodyKindName, patternNames } from './BodyEditor';
import { BODY_LIMITS, EARTH_MASS, MAX_BODIES, MAX_PLANETS, MAX_STARS, PLACE_STAR_AR_DISTANCE_METERS, TIME_SCALES } from './config';
import { calcOrbitalPeriod } from './physics/orbit';
import { sampleUniverse } from './sample';
import type { CelestialBody, SimEvent, Vec3 } from './types';
import { Dialog, Icon, NameForm, PlanetSwatch, UniversePreview } from './ui';
import { universeRepository, type SavedUniverse } from './universeRepository';
import { useSimulation } from './useSimulation';

const SceneView = lazy(() => import('./SceneView'));
const safetyKey = 'my-universe:safety-confirmed';

type Screen = 'title' | 'device' | 'safety' | 'ready' | 'mode' | 'bang' | 'star' | 'place' | 'edit' | 'play' | 'library' | 'detail';
type Draft = { name: string; bodies: CelestialBody[]; sourceId?: string; dirty: boolean };
type DialogState =
  | { type: 'help' | 'ar-error' | 'add' | 'info' | 'name' | 'delete-body' | 'return-edit' | 'save-method' | 'save-new' | 'save-as' | 'saved' | 'rename' | 'delete-universe' }
  | { type: 'configure'; body: CelestialBody; target: 'primary' | 'add' | 'edit' }
  | { type: 'exit'; destination: Screen }
  | { type: 'hint'; event: SimEvent };

const headings: Record<Screen, string> = {
  title: 'My宇宙', device: 'デバイスを選ぶ', safety: '利用上の注意', ready: '準備', mode: 'My宇宙',
  bang: 'ビッグバン', star: '主星を選ぶ', place: '恒星を配置する', edit: '宇宙をつくる', play: '宇宙をみる', library: '保存した宇宙', detail: '宇宙の詳細',
};

const deviceInstructions: Record<Device, string> = {
  quest: '操作検証では、画面のボタンと照準をクリックまたはタップします。Quest 3 の空間操作は未接続です。',
  phone: 'スマホをゆっくり動かして見回します。画面中央の照準で恒星の位置を決め、タップで天体を選びます。',
  pc: '画面をドラッグして見回し、スクロールで拡大・縮小します。恒星を置く位置や天体をクリックします。',
};

const eventText = {
  collision: { title: '天体が衝突しました', hint: '距離を少し広げるか、天体の大きさを変えて、軌道の重なり方を見てみましょう。' },
  swallow: { title: '恒星が惑星を飲み込みました', hint: '近づきすぎた惑星の距離を伸ばすか、再生中の個別速度を「自動に戻す」で試してみましょう。' },
  escape: { title: '天体が宇宙の外へ飛び出しました', hint: '飛び出した天体の個別速度を下げるか、「自動に戻す」で軌道の変化を比べてみましょう。' },
};

function emptyDraft(): Draft {
  return { name: '', bodies: [], dirty: false };
}

function bodyDetails(body: CelestialBody) {
  const mass = body.kind === 'star' ? body.mass : body.mass / EARTH_MASS;
  return <dl className="details-grid">
    <div><dt>分類</dt><dd>{bodyKindName(body.kind)}</dd></div>
    <div><dt>柄</dt><dd>{patternNames[body.pattern]}</dd></div>
    <div><dt>大きさ（半径）</dt><dd>{body.radius}</dd></div>
    <div><dt>質量（{body.kind === 'star' ? '太陽' : '地球'} = 1）</dt><dd>{Number(mass.toFixed(2))}</dd></div>
    <div><dt>主星からの距離</dt><dd>{body.distance}</dd></div>
  </dl>;
}

function loadLibrary() {
  try {
    return { records: universeRepository.list(), error: '' };
  } catch (error) {
    return { records: [] as SavedUniverse[], error: error instanceof Error ? error.message : '保存一覧を読み込めませんでした。' };
  }
}

function getSafetyConfirmation() {
  try { return localStorage.getItem(safetyKey) === 'yes'; } catch { return false; }
}

export function App({ onStarOriginChange }: { onStarOriginChange?: (position: Vec3 | null) => void } = {}) {
  const [screen, setScreen] = useState<Screen>('title');
  const [device, setDevice] = useState<Device>('pc');
  const [safetyConfirmed, setSafetyConfirmed] = useState(getSafetyConfirmation);
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [dialogError, setDialogError] = useState('');
  const [arProblem, setArProblem] = useState('');
  const [preparing, setPreparing] = useState(false);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [selectedId, setSelectedId] = useState<string>();
  const [origin, setOrigin] = useState<Vec3 | null>(null);
  const [library, setLibrary] = useState(loadLibrary);
  const [detail, setDetail] = useState<SavedUniverse | typeof sampleUniverse | null>(null);
  const [returnTo, setReturnTo] = useState<'mode' | 'detail'>('mode');
  const [eventDirection, setEventDirection] = useState('');
  const [dismissedEvent, setDismissedEvent] = useState<SimEvent | undefined>();
  const ar = useAr();
  const simulation = useSimulation(draft.bodies, screen === 'play' && !dialog);
  const body = draft.bodies.find((item) => item.id === selectedId);
  const primary = draft.bodies[0];
  const latestEvent = simulation.state?.events.at(-1);
  const visibleEvent = latestEvent !== dismissedEvent ? latestEvent : undefined;
  const simulatedBody = simulation.state?.bodies.find((item) => item.id === selectedId);
  const period = body && body !== primary && simulatedBody?.alive && calcOrbitalPeriod(primary.mass, body.distance, body.speedRatio);
  const sample = detail?.id === sampleUniverse.id;
  const starCount = draft.bodies.filter((item) => item.kind === 'star').length;
  const planetCount = draft.bodies.length - starCount;

  useEffect(() => {
    if (screen !== 'bang') return;
    const timer = window.setTimeout(() => setScreen('star'), 1450);
    return () => window.clearTimeout(timer);
  }, [screen]);

  function showDialog(next: DialogState | null) {
    setDialogError('');
    setDialog(next);
  }

  function changeOrigin(position: Vec3 | null) {
    setOrigin(position);
    onStarOriginChange?.(position);
  }

  function chooseDevice(next: Device) {
    setDevice(next);
    setScreen(safetyConfirmed ? 'ready' : 'safety');
  }

  function confirmSafety() {
    try { localStorage.setItem(safetyKey, 'yes'); } catch { /* 現在のセッションでは確認済みとして扱う。 */ }
    setSafetyConfirmed(true);
    setScreen('ready');
  }

  async function startDevice() {
    showDialog(null);
    if (device === 'pc') {
      setScreen('mode');
      return;
    }
    if (device === 'quest') {
      setArProblem('Quest 3 の空間ARには未接続です。ブラウザの模擬表示で画面と操作を試せます。');
      showDialog({ type: 'ar-error' });
      return;
    }
    setPreparing(true);
    try {
      if (await ar.start()) setScreen('mode');
    } catch (error) {
      setArProblem(error instanceof Error ? error.message : 'ARを開始できませんでした。');
      showDialog({ type: 'ar-error' });
    } finally {
      setPreparing(false);
    }
  }

  function leave(destination: Screen) {
    if (destination === 'device' || destination === 'title') ar.stop();
    if (destination === 'library') setLibrary(loadLibrary());
    changeOrigin(null);
    simulation.reset();
    setDraft(emptyDraft());
    setSelectedId(undefined);
    setDismissedEvent(undefined);
    setEventDirection('');
    showDialog(null);
    setScreen(destination);
  }

  function requestLeave(destination: Screen) {
    if (draft.dirty && ['star', 'place', 'edit', 'play'].includes(screen)) showDialog({ type: 'exit', destination });
    else leave(destination);
  }

  function back() {
    switch (screen) {
      case 'device': requestLeave('title'); break;
      case 'safety': case 'ready': case 'mode': requestLeave('device'); break;
      case 'bang': case 'star': case 'library': requestLeave('mode'); break;
      case 'place': changeOrigin(null); setScreen('star'); break;
      case 'edit': case 'play': requestLeave(returnTo); break;
      case 'detail': requestLeave('library'); break;
    }
  }

  function beginCreation() {
    leave('bang');
    setReturnTo('mode');
  }

  function pickPrimary(next: CelestialBody) {
    setDraft({ ...emptyDraft(), bodies: [next], dirty: true });
    setSelectedId(next.id);
    changeOrigin(null);
    showDialog(null);
    setScreen('place');
  }

  function applyBody(next: CelestialBody, target: 'primary' | 'add' | 'edit') {
    if (target === 'primary') {
      pickPrimary(next);
      return;
    }
    setDraft((current) => ({ ...current, dirty: true, bodies: target === 'add' ? [...current.bodies, next] : current.bodies.map((item) => item.id === next.id ? next : item) }));
    setSelectedId(next.id);
    showDialog(null);
  }

  function startPlayback(next: Draft) {
    setDraft(next);
    setDismissedEvent(undefined);
    setEventDirection('');
    simulation.reset(next.bodies);
    showDialog(null);
    setScreen('play');
  }

  function openDetail(record: SavedUniverse | typeof sampleUniverse) {
    setDetail(record);
    setScreen('detail');
  }

  function openUniverse(forEditing: boolean) {
    if (!detail) return;
    const next: Draft = { name: detail.name, bodies: detail.bodies.map((item) => ({ ...item })), sourceId: sample ? undefined : detail.id, dirty: false };
    setReturnTo('detail');
    changeOrigin(ar.stream ? [0, 0, -PLACE_STAR_AR_DISTANCE_METERS] : [0, 0, 0]);
    setSelectedId(next.bodies[0].id);
    if (forEditing) {
      setDraft(next);
      setScreen('edit');
    } else startPlayback(next);
  }

  function changeSpeed(ratio: number) {
    if (!body || body === primary || body.speedRatio === ratio) return;
    simulation.changeSpeed(body, ratio);
    applyBody({ ...body, speedRatio: ratio }, 'edit');
  }

  function performSave(name: string, overwrite = false) {
    try {
      const settings = { name, bodies: draft.bodies };
      let id = draft.sourceId;
      if (overwrite && id) universeRepository.update(id, settings);
      else id = universeRepository.create(settings).id;
      setDraft({ ...draft, name, sourceId: id, dirty: false });
      const refreshed = loadLibrary();
      setLibrary(refreshed);
      if (returnTo === 'detail' && detail?.id === id) setDetail(refreshed.records.find((record) => record.id === id) ?? detail);
      showDialog({ type: 'saved' });
    } catch (error) {
      setDialogError(error instanceof DOMException ? '端末に保存できませんでした。端末の空き容量やブラウザの設定を確認して、再試行してください。' : error instanceof Error ? error.message : '保存できませんでした。');
    }
  }

  function save() {
    if (draft.sourceId) showDialog({ type: 'save-method' });
    else if (sample && returnTo === 'detail') showDialog({ type: 'save-as' });
    else {
      showDialog({ type: 'save-new' });
      performSave(draft.name);
    }
  }

  function renameUniverse(name: string) {
    if (!detail || sample) return;
    try {
      const updated = universeRepository.rename(detail.id, name);
      if (updated) setDetail(updated);
      setLibrary(loadLibrary());
      showDialog(null);
    } catch (error) { setDialogError(error instanceof Error ? error.message : '名前を変更できませんでした。'); }
  }

  function deleteUniverse() {
    if (!detail || sample) return;
    try {
      universeRepository.remove(detail.id);
      setDetail(null);
      leave('library');
    } catch (error) { setDialogError(error instanceof Error ? error.message : '削除できませんでした。'); }
  }

  function returnToEditing() {
    simulation.reset();
    setDismissedEvent(undefined);
    setEventDirection('');
    showDialog(null);
    setScreen('edit');
  }

  function onEventDirection(direction: string) {
    setEventDirection(direction);
  }

  const close = () => showDialog(null);
  const confirmRow = (label: string, action: () => void, danger = false) => <div className="dialog-actions">
    <button type="button" className="secondary" onClick={close}>取消</button>
    <button type="button" className={danger ? 'danger' : 'primary'} onClick={action}>{label}</button>
  </div>;

  function renderDialog() {
    if (!dialog) return null;
    switch (dialog.type) {
      case 'help': {
        const help = screen === 'edit' ? ['「＋追加」で惑星や恒星を選べます。天体を選ぶと情報を確認でき、「編集」で色や距離を変えられます。', '編集中は時間が止まり、天体は主星からの距離順に並びます。できたら「完成」を押します。'] :
          screen === 'play' ? ['「再生」または「一時停止」で時間を操作し、時間倍率で宇宙全体の進み方を変えます。', '天体を選ぶと個別速度を変えられます。「保存」で設定を残し、「編集に戻る」で初期配置に戻ります。'] :
          screen === 'library' || screen === 'detail' ? ['保存した宇宙を選び、「みる」で再生します。「編集」を選ぶと初期配置から調整できます。', '宇宙の詳細から名前の変更や削除ができます。保存データはこのブラウザに残ります。'] :
          [deviceInstructions[device], '「つくる」で新しい宇宙を作り、「みる」で保存した宇宙を開けます。'];
        return <Dialog title={screen === 'edit' ? '編集の操作説明' : screen === 'play' ? '再生の操作説明' : screen === 'detail' || screen === 'library' ? '閲覧の操作説明' : '操作説明'} onClose={close}>
          {help.map((item) => <p key={item}>{item}</p>)}<div className="dialog-actions"><button type="button" className="primary" onClick={close}>閉じる</button></div>
        </Dialog>;
      }
      case 'ar-error': return <Dialog title="ARを開始できませんでした" onClose={close}>
        <p role="alert">{arProblem}</p>
        <div className="dialog-actions"><button type="button" className="secondary" onClick={() => leave('device')}>戻る</button><button type="button" className="secondary" onClick={close}>再試行</button><button type="button" className="primary" onClick={() => { close(); setScreen('mode'); }}>模擬表示で続行</button></div>
      </Dialog>;
      case 'add': return <Dialog title="天体を追加" onClose={close}><BodyPicker bodies={draft.bodies} onCancel={close} onPick={(next, custom) => custom ? showDialog({ type: 'configure', body: next, target: 'add' }) : applyBody(next, 'add')} /></Dialog>;
      case 'configure': {
        const { body: edited, target } = dialog;
        return <Dialog title={target === 'edit' ? '天体を編集' : 'オリジナル天体の設定'} onClose={close}>
          <BodyEditor body={edited} primary={target === 'primary' || edited.id === primary?.id} onCancel={close} onApply={(next) => applyBody(next, target)} />
        </Dialog>;
      }
      case 'info': return body && <Dialog title={body.name} onClose={close}>
        <div className="info-intro"><PlanetSwatch body={body} /><p>{bodyFeature(body)}</p></div>{bodyDetails(body)}
        <div className="dialog-actions"><button type="button" className="danger" disabled={body === primary} onClick={() => showDialog({ type: 'delete-body' })}>削除</button><button type="button" className="primary" onClick={() => showDialog({ type: 'configure', body, target: 'edit' })}>編集</button></div>
        {body === primary && <p className="small-note">主星は削除できません。</p>}
      </Dialog>;
      case 'delete-body': return body && <Dialog title="天体を削除しますか？" onClose={close}>
        <p>「{body.name}」を宇宙から削除します。</p>{confirmRow('削除', () => { setDraft({ ...draft, dirty: true, bodies: draft.bodies.filter((item) => item.id !== body.id) }); setSelectedId(primary.id); close(); }, true)}
      </Dialog>;
      case 'name': return <Dialog title="宇宙に名前をつける" onClose={close}><NameForm onClose={close} action="決定" onSave={(name) => startPlayback({ ...draft, name, dirty: true })} /></Dialog>;
      case 'exit': return <Dialog title="変更を破棄しますか？" onClose={close}>
        <p>この宇宙に加えた未保存の変更が失われます。</p>{confirmRow('変更を破棄', () => leave(dialog.destination), true)}
      </Dialog>;
      case 'hint': return <Dialog title={eventText[dialog.event.type].title} onClose={close}>
        <p>{dialog.event.bodyIds.map((id) => draft.bodies.find((item) => item.id === id)?.name).filter(Boolean).join('・')}</p>
        <p>{eventText[dialog.event.type].hint}</p>
        <div className="dialog-actions"><button type="button" className="secondary" onClick={close}>閉じる</button><button type="button" className="primary" onClick={() => showDialog({ type: 'return-edit' })}>編集に戻る</button></div>
      </Dialog>;
      case 'return-edit': return <Dialog title="編集に戻りますか？" onClose={close}>
        <p>再生を止めて、天体を最初の一列の配置に戻します。調整した個別速度は引き継ぎます。</p>{confirmRow('編集に戻る', returnToEditing)}
      </Dialog>;
      case 'save-method': return <Dialog title="保存方法を選ぶ" onClose={close}>
        <p>「{draft.name}」をこのブラウザに保存します。</p>{dialogError && <p role="alert" className="inline-error">{dialogError}</p>}
        <div className="dialog-actions"><button type="button" className="secondary" onClick={close}>取消</button><button type="button" className="secondary" onClick={() => showDialog({ type: 'save-as' })}>別名保存</button><button type="button" className="primary" onClick={() => performSave(draft.name, true)}>上書き保存</button></div>
      </Dialog>;
      case 'save-new': return <Dialog title="宇宙を保存" onClose={close}>
        {dialogError && <p role="alert" className="inline-error">{dialogError}</p>}{confirmRow('再試行', () => performSave(draft.name))}
      </Dialog>;
      case 'save-as': return <Dialog title="別名で保存" onClose={close}>
        {dialogError && <p role="alert" className="inline-error">{dialogError}</p>}
        <NameForm initial={`${draft.name.slice(0, 36)}のコピー`} action="保存" onClose={close} onSave={performSave} />
      </Dialog>;
      case 'saved': return <Dialog title="保存しました" onClose={close}>
        <p>「{draft.name}」を端末に保存しました。</p>
        <div className="dialog-actions"><button type="button" className="secondary" onClick={() => leave('mode')}>モード選択</button><button type="button" className="primary" onClick={() => leave('library')}>保存一覧</button></div>
      </Dialog>;
      case 'rename': return detail && <Dialog title="宇宙の名前を変更" onClose={close}>
        {dialogError && <p role="alert" className="inline-error">{dialogError}</p>}<NameForm initial={detail.name} action="変更" onClose={close} onSave={renameUniverse} />
      </Dialog>;
      case 'delete-universe': return detail && <Dialog title="宇宙を削除しますか？" onClose={close}>
        <p>「{detail.name}」をこのブラウザの保存一覧から削除します。</p>{dialogError && <p role="alert" className="inline-error">{dialogError}</p>}{confirmRow('削除', deleteUniverse, true)}
      </Dialog>;
    }
  }

  const labScreen = screen === 'place' || screen === 'edit' || screen === 'play';
  const title = screen === 'play' ? draft.name : screen === 'detail' && detail ? detail.name : headings[screen];

  return (
    <div className="app">
      <header className="app-header">
        <div className="header-inner">
          <button type="button" className="brand" onClick={() => requestLeave('title')} disabled={preparing} aria-label="My宇宙 タイトルへ"><span><Icon name="orbit" size={23} /></span>My宇宙</button>
          <nav className="header-actions" aria-label="画面の操作">
            {screen !== 'title' && <button type="button" className="icon-button" aria-label="ホーム" disabled={preparing} onClick={() => requestLeave('title')}><Icon name="home" size={18} /></button>}
            <button type="button" className="icon-button help-button" aria-label="操作説明" disabled={preparing} onClick={() => showDialog({ type: 'help' })}>?</button>
          </nav>
        </div>
      </header>

      <main className={labScreen ? 'app-main lab-main' : 'app-main'}>
        {screen !== 'title' && <div className="page-heading">
          <button type="button" className="back-button" onClick={back} disabled={preparing}><Icon name="back" size={18} />戻る</button>
          <h1>{title}</h1>
        </div>}

        {screen === 'title' && <section className="hero starfield" aria-labelledby="title">
          <div className="hero-copy">
            <h1 id="title">My<span>宇宙</span></h1>
            <p>恒星を置き、惑星を動かす。<br />自分の宇宙をつくってみよう。</p>
            <button type="button" className="primary hero-start" onClick={() => setScreen('device')}>START <Icon name="arrow" /></button>
          </div>
          <div className="hero-art" aria-hidden="true"><div className="hero-orbit orbit-outer" /><div className="hero-orbit orbit-inner" /><div className="hero-ring" /><div className="hero-planet" /><div className="hero-ring ring-front" /><div className="hero-moon" /><span className="hero-spark" /><span className="hero-spark small" /></div>
        </section>}

        {screen === 'device' && <section className="device-grid" aria-label="デバイスの候補">
          {(['quest', 'phone', 'pc'] as const).map((item) => <button type="button" className="device-card" key={item} onClick={() => chooseDevice(item)}>
            <span className="card-icon"><Icon name={item} size={26} /></span><strong>{deviceNames[item]}</strong><span>{item === 'quest' ? 'Quest 3 の操作を模擬表示で確認' : item === 'phone' ? 'カメラとタップで体験' : 'マウスとキーボードで体験'}</span><Icon name="arrow" size={18} />
          </button>)}
        </section>}

        {screen === 'safety' && <section className="central-card"><span className="card-icon"><Icon name="warning" size={26} /></span>
          <ul className="plain-list"><li>周りに人や家具がないことを確かめ、足元に気をつけてください。</li><li>気分が悪くなったら、すぐに体験をやめて休んでください。</li></ul>
          <button type="button" className="primary" onClick={confirmSafety}><Icon name="check" size={18} />確認しました</button>
        </section>}

        {screen === 'ready' && <section className="central-card"><span className="card-icon"><Icon name={device} size={27} /></span><h2>{deviceNames[device]}</h2><p>{deviceInstructions[device]}</p>
          <button type="button" className="primary" onClick={() => void startDevice()} disabled={preparing}>{preparing ? '準備中…' : 'はじめる'}<Icon name="arrow" size={18} /></button>
        </section>}

        {screen === 'mode' && <section className="mode-grid" aria-label="モード選択">
          <button type="button" className="mode-card mode-create starfield" onClick={beginCreation}><span className="card-icon"><Icon name="plus" size={26} /></span><strong>つくる</strong><span>恒星と惑星を置いて、宇宙をつくる</span><Icon name="arrow" size={20} /></button>
          <button type="button" className="mode-card mode-view starfield" onClick={() => leave('library')}><span className="card-icon"><Icon name="eye" size={26} /></span><strong>みる</strong><span>保存した宇宙を見て、動かす</span><Icon name="arrow" size={20} /></button>
        </section>}

        {screen === 'bang' && <section className="bang-scene starfield" aria-label="ビッグバンの演出"><div className="bang-light" /><button type="button" className="secondary" onClick={() => setScreen('star')}>スキップ <Icon name="arrow" size={18} /></button></section>}

        {screen === 'star' && <section className="surface star-picker"><p>宇宙の中心に置く恒星を選びます。</p><BodyPicker primary bodies={[]} onCancel={() => requestLeave('mode')} onPick={(next, custom) => custom ? showDialog({ type: 'configure', body: next, target: 'primary' }) : pickPrimary(next)} /></section>}

        {labScreen && <section className="lab" aria-label={title}>
          <div className="stage">
            <div className="stage-bar"><span>{screen === 'place' ? '主星の位置' : screen === 'edit' ? '初期配置' : 'シミュレーション'}</span><span className="stage-status"><span />{screen === 'play' && simulation.playing && !dialog ? '再生中' : '時間停止中'}</span></div>
            <Suspense fallback={<div className="scene starfield scene-fallback" role="status">3D表示を準備しています…</div>}>
              <SceneView bodies={draft.bodies} simulated={screen === 'play' ? simulation.state?.bodies : undefined} origin={origin ?? (ar.stream ? [0, 0, -PLACE_STAR_AR_DISTANCE_METERS] : [0, 0, 0])}
                placement={screen === 'place'} onPlace={screen === 'place' && !origin ? changeOrigin : undefined} selectedId={screen === 'place' ? undefined : selectedId} onSelect={setSelectedId}
                stream={ar.stream} orientationEnabled={ar.orientationEnabled} event={screen === 'play' ? latestEvent : undefined} onEventDirection={onEventDirection} />
            </Suspense>
            {screen === 'play' && visibleEvent && <div className="event-toast" role="status"><span className="event-mark">!</span>
              <div><strong>{eventText[visibleEvent.type].title}</strong>{eventDirection && <span className="event-direction">{eventDirection}で発生</span>}</div>
              <button type="button" className="secondary" onClick={() => showDialog({ type: 'hint', event: visibleEvent })}>ヒント</button>
              <button type="button" className="icon-button" aria-label="出来事を閉じる" onClick={() => setDismissedEvent(visibleEvent)}><Icon name="close" size={16} /></button>
            </div>}
          </div>

          {screen === 'place' && <div className="panel placement-panel"><p role="status">{origin ? '恒星の位置を確認してください。' : ar.stream ? '端末を向け、照準をタップして恒星を仮配置します。' : '空間をクリックするか、中央の照準で恒星を仮配置します。'}</p>
            <div className="actions"><button type="button" className="secondary" disabled={!origin} onClick={() => changeOrigin(null)}>置き直す</button><button type="button" className="primary" disabled={!origin} onClick={() => setScreen('edit')}>配置を決定<Icon name="arrow" size={18} /></button></div>
          </div>}

          {screen !== 'place' && <div className="panel work-panel">
            <div className="panel-heading"><h2>天体</h2><span>惑星 {planetCount}/{MAX_PLANETS} <span className="count-divider">·</span> 恒星 {starCount}/{MAX_STARS}</span></div>
            <div className="body-list" aria-label="天体を選択">{[...draft.bodies].sort((a, b) => a.distance - b.distance).map((item) => {
              const alive = screen !== 'play' || simulation.state?.bodies.find((sim) => sim.id === item.id)?.alive !== false;
              return <button key={item.id} type="button" className="body-chip" aria-pressed={selectedId === item.id} onClick={() => setSelectedId(item.id)}><PlanetSwatch body={item} />{item.name}{item === primary && <span>主星</span>}{!alive && <span>消滅</span>}</button>;
            })}</div>
            {screen === 'edit' && <div className="work-actions">
              <div className="actions">
                <button type="button" className="secondary" disabled={draft.bodies.length >= MAX_BODIES} onClick={() => showDialog({ type: 'add' })}><Icon name="plus" size={18} />追加</button>
                <button type="button" className="secondary" disabled={!body} onClick={() => showDialog({ type: 'info' })}>情報</button>
                <button type="button" className="secondary" disabled={!body} onClick={() => body && showDialog({ type: 'configure', body, target: 'edit' })}><Icon name="edit" size={17} />編集</button>
              </div>
              {draft.bodies.length >= MAX_BODIES && <span className="small-note">天体数が上限に達しました。</span>}
              <button type="button" className="primary" onClick={() => draft.name ? startPlayback(draft) : showDialog({ type: 'name' })}>完成<Icon name="arrow" size={18} /></button>
            </div>}

            {screen === 'play' && <>
              <div className="work-actions playback-actions">
                <div className="actions">
                  <button type="button" className="primary" onClick={() => simulation.setPlaying(!simulation.playing)}><Icon name={simulation.playing ? 'pause' : 'play'} size={18} />{simulation.playing ? '一時停止' : simulation.state?.elapsedTime ? '再開' : '再生'}</button>
                  <output aria-label="経過時間" className="elapsed">{(simulation.state?.elapsedTime ?? 0).toFixed(1)} 秒</output>
                  <label className="scale-control">時間倍率<select value={simulation.scale} onChange={(event) => simulation.setScale(Number(event.target.value) as (typeof TIME_SCALES)[number])}>{TIME_SCALES.map((scale) => <option key={scale} value={scale}>×{scale}</option>)}</select></label>
                </div>
                <div className="actions"><button type="button" className="secondary" onClick={() => showDialog({ type: 'return-edit' })}>編集に戻る</button><button type="button" className="secondary" onClick={save}><Icon name="save" size={17} />保存</button></div>
              </div>
              {body && <div className="speed-panel">
                <div><strong>{body.name}</strong><p>主星からの距離 {body.distance}{period ? ` · 周期の目安 ${period.toFixed(1)} 秒` : ''}</p></div>
                {body !== primary ? <div className="speed-controls"><div className="speed-label"><label htmlFor="body-speed">個別速度</label><output htmlFor="body-speed">×{body.speedRatio.toFixed(2)}</output><input id="body-speed" type="range" {...BODY_LIMITS.speed} value={body.speedRatio} onChange={(event) => changeSpeed(Number(event.target.value))} /></div><button type="button" className="secondary" onClick={() => changeSpeed(1)} disabled={body.speedRatio === 1}>自動に戻す</button></div> : <span className="small-note">主星の個別速度は固定です。</span>}
              </div>}
            </>}
          </div>}
        </section>}

        {screen === 'library' && <section aria-label="保存一覧">
          {library.error ? <div className="central-card"><p className="inline-error" role="alert">{library.error}</p><button type="button" className="secondary" onClick={() => setLibrary(loadLibrary())}>再読み込み</button></div> : library.records.length === 0 ?
            <div className="central-card empty-state"><span className="card-icon"><Icon name="orbit" size={28} /></span><h2>保存した宇宙はまだありません</h2><button type="button" className="primary" onClick={beginCreation}>つくる<Icon name="arrow" size={18} /></button></div> :
            <div className="universe-grid">{library.records.map((record) => <button type="button" className="universe-card" key={record.id} onClick={() => openDetail(record)}>
              <UniversePreview bodies={record.bodies} /><span className="universe-card-label"><span><strong>{record.name}</strong><small>天体 {record.bodies.length} 個</small></span><Icon name="arrow" size={18} /></span>
            </button>)}</div>}
          <button type="button" className="secondary sample-link" onClick={() => openDetail(sampleUniverse)}><Icon name="orbit" size={18} />太陽系の見本<Icon name="arrow" size={18} /></button>
        </section>}

        {screen === 'detail' && detail && <section className="surface detail-panel">
          <UniversePreview bodies={detail.bodies} />
          <div className="detail-content"><h2>宇宙の情報</h2><p>天体 {detail.bodies.length} 個 · 主星 {detail.bodies[0].name}</p><p>{sample ? '太陽と地球、火星、木星を観察できます。設定を変える場合はコピーを作ります。' : `配置された天体：${detail.bodies.map((item) => item.name).join('、')}`}</p>
            <div className="actions"><button type="button" className="primary" onClick={() => openUniverse(false)}><Icon name="play" size={18} />みる</button><button type="button" className="secondary" onClick={() => openUniverse(true)}>{sample ? 'コピーして編集' : '編集'}</button>
              {!sample && <><button type="button" className="secondary" onClick={() => showDialog({ type: 'rename' })}>名前変更</button><button type="button" className="danger" onClick={() => showDialog({ type: 'delete-universe' })}>削除</button></>}
            </div>
          </div>
        </section>}
      </main>
      {renderDialog()}
    </div>
  );
}
