import { FilesetResolver, GestureRecognizer, HandLandmarker } from '@mediapipe/tasks-vision';
import { flipVideo, initStereo, isRotated, renderStereo, resizeStereo } from './stereo.js';

// 手の認識の試作（No.39 手の認識 / #42）。
// 確かめること：スマホで1秒に何回認識できるか、つまむ・パー・グーを安定して見分けられるか。

const WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0/wasm';
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
// 手の形を学習済みのモデル。手の甲側では曲げた指先が隠れて角度が測れないので、見た目から形を見分けるこちらも試す
const GESTURE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task';
const MODEL_MIN_SCORE = 0.5; // モデルの自信がこれより低ければ「どれでもない」

// モデルが返す形の名前 → 表示・判定・立っている指
const MODEL_GESTURES = {
  None: { label: 'なし', gesture: 'other', up: null },
  Open_Palm: { label: 'パー', gesture: 'open', up: ['親', '人', '中', '薬', '小'] },
  Closed_Fist: { label: 'グー', gesture: 'fist', up: [] },
  Pointing_Up: { label: '人差し指', gesture: 'other', up: ['人'] },
  Thumb_Up: { label: 'グッド', gesture: 'other', up: ['親'] },
  Thumb_Down: { label: '親指を下', gesture: 'other', up: ['親'] },
  Victory: { label: 'ピース', gesture: 'other', up: ['人', '中'] },
  ILoveYou: { label: 'アイラブユー', gesture: 'other', up: ['親', '人', '小'] },
};

// 判定の数字（試してから書き換える）
// 指の伸び縮みは、MediaPipe の3Dの座標（worldLandmarks。手の向きに関係なく、単位はm）で測る。
// 画面上の距離で測ると、手の甲をカメラに向けたときに曲げた指先が隠れて、グーが判定されなかったため。
const PINCH_ON = 0.35; // 親指と人差し指の先の距離 ÷ 手の大きさ がこれより小さいと「つまむ」
const PINCH_OFF = 0.5; // つまんでいる間は、これより大きくなるまで離したことにしない（ちらつき防止）
const EXTENDED_DEG = 40; // 指の曲がりがこれより小さければ「伸びている」
// 親指は曲がり方がほかの指と違うので、まっすぐ度と「親指の先が人差し指の付け根から離れているか」で立っているとみなす
const THUMB_STRAIGHT = 0.9;
const THUMB_AWAY = 0.6; // 親指の先〜人差し指の付け根 ÷ 手の大きさ がこれより大きい
const FOLDED_DEG = 100; // 指の曲がりがこれより大きければ「たたんでいる」
// まっすぐ度 ＝ 付け根→指先の直線の距離 ÷ 付け根から関節をたどった指先までの長さ（伸ばすと1に近い）。
// 指ごとの長さで割るので、短い小指も長い中指も同じ線で判定できる。
// 手の甲側から見たグーでは指先が隠れて曲がりの角度が小さく出る（50〜70度）ので、角度と合わせて使う。
const FOLD_STRAIGHT = 0.75; // これより小さければ、その指をたたんでいる（グー）
const OPEN_STRAIGHT = 0.85; // これより大きければ、その指を伸ばしている（パー）
const PINCH_BLOCK_STRAIGHT = 0.6; // 人差し指がこれより小さければ、つまむにしない（つまむときも人差し指は少し曲がるので低め）
const CONFIRM_COUNT = 3; // 同じ判定が何回続いたら確定にするか

// 手の21点の番号
const WRIST = 0;
const THUMB_TIP = 4;
const INDEX_MCP = 5;
const INDEX_TIP = 8;
const MIDDLE_MCP = 9;
// 指の曲がり ＝ 付け根→第2関節 の向きと、第2関節→指先 の向きのなす角（まっすぐなら0度）
const FINGERS = [
  { name: '人', mcp: 5, pip: 6, dip: 7, tip: 8 }, // 人差し指
  { name: '中', mcp: 9, pip: 10, dip: 11, tip: 12 }, // 中指
  { name: '薬', mcp: 13, pip: 14, dip: 15, tip: 16 }, // 薬指
  { name: '小', mcp: 17, pip: 18, dip: 19, tip: 20 }, // 小指
];
const CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

const GESTURE_LABEL = { none: '—', pinch: 'つまむ', open: 'パー', fist: 'グー', other: '…' };

const $ = (id) => document.getElementById(id);
const video = $('video');
const canvas = $('overlay');
const ctx = canvas.getContext('2d');

let landmarker = null;
let rateLimit = 10;
let lastDetectAt = 0;
let lastVideoTime = -1;
let lastLandmarks = null;
let useModel = false; // true: 手の形を学習済みのモデルで判定する
let modelResult = null; // { name, score }

// 認識の前に映像を回す角度（時計回り）。スマホを左に90度倒して持つと、映像の中で手が横に寝て、
// 形の判定（上向きの手で学習されている）が外れる。そこで手がまっすぐ立つように回してから認識させる。
// null は自動：ゴーグル表示で中身を回しているときは -90度（反時計回りに90度）、それ以外は0度
const HAND_ROTATIONS = [null, 0, 90, 180, 270];
let handRotationIndex = 0;
function handRotation() {
  const r = HAND_ROTATIONS[handRotationIndex];
  if (r !== null) return r;
  return stereoOn && isRotated() ? -90 : 0;
}

// 判定の状態
let pinching = false;
let rawGesture = 'none';
let rawCount = 0;
let confirmed = 'none';
let current = null; // 今の判定に使った値（結果のコピーに入れる）

// 手の形を覚える（キャリブレーション）
// 3つの形をそれぞれ2秒ずつ記録し、そろったら「今の値がどの形の平均に一番近いか」で判定する。
const CALIB_LABELS = ['open', 'fist', 'pinch'];
const CALIB_COUNTDOWN_MS = 3000; // 押してから記録を始めるまで（その間に手の形を作る）
const CALIB_RECORD_MS = 2000; // 記録する長さ
const AMBIGUOUS_RATIO = 0.7; // 一番近い形との距離が、2番目に近い形との距離のこれ倍より大きければ「どれでもない」
const FAR_RATIO = 3; // 一番近い形との距離が、その形の記録のばらつきのこれ倍より大きければ「どれでもない」
const calib = { open: null, fist: null, pinch: null }; // { mean, spread, n }
let featureScale = null; // 値ごとのばらつき（距離を測るときに単位をそろえる）
let recording = null; // { label, samples, startAt }

// 計測（1秒ごとに集計し、直近10秒を残す）
const windowStats = { frames: 0, detects: 0, detectMs: 0, renders: 0, renderMs: 0, start: performance.now() };
const history = [];

// ゴーグル（左右2画面）
let stereoOn = false;
let stereoReady = false;
let stereoSession = null; // ゴーグル表示中の1秒ごとの値をためる（戻ったあと結果をコピーするため）

$('start').addEventListener('click', start);
$('goggles').addEventListener('click', enterGoggles);
$('goggles-exit').addEventListener('click', exitGoggles);
$('goggles-flip').addEventListener('click', flipVideo);
$('goggles-hand').addEventListener('click', () => {
  handRotationIndex = (handRotationIndex + 1) % HAND_ROTATIONS.length;
  const r = HAND_ROTATIONS[handRotationIndex];
  $('goggles-hand').textContent = `手の向き：${r === null ? '自動' : `${r}°`}`;
});
$('copy').addEventListener('click', copyResult);
for (const label of CALIB_LABELS) {
  $(`calib-${label}`).addEventListener('click', () => startRecording(label));
}
$('calib-reset').addEventListener('click', resetCalibration);

async function start() {
  const status = $('status');
  $('start').disabled = true;
  rateLimit = Number($('rate').value);

  let stream = null;
  try {
    status.textContent = 'カメラを開いています…';
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 640 }, height: { ideal: 480 } },
    });
    video.srcObject = stream;
    await video.play();
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    $('s-cam').textContent = `${video.videoWidth}×${video.videoHeight}`;

    status.textContent = 'MediaPipe を読み込んでいます…（初回は数秒かかる）';
    const fileset = await FilesetResolver.forVisionTasks(WASM_URL);
    useModel = $('method').value === 'model';
    const Task = useModel ? GestureRecognizer : HandLandmarker;
    landmarker = await Task.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: useModel ? GESTURE_MODEL_URL : MODEL_URL, delegate: $('delegate').value },
      runningMode: 'VIDEO',
      numHands: 1,
    });

    $('start-box').hidden = true;
    $('stats').hidden = false;
    $('actions').hidden = false;
    requestAnimationFrame(loop);
  } catch (err) {
    console.error(err);
    // カメラを取ったあとに MediaPipe の読み込みで失敗したとき、カメラが動き続けないよう止めて、もう一度押せるようにする
    if (stream) for (const track of stream.getTracks()) track.stop();
    video.pause();
    video.srcObject = null;
    landmarker?.close();
    landmarker = null;
    status.textContent = `開始できなかった：${err.name ?? ''} ${err.message ?? err}`;
    if (!window.isSecureContext) status.textContent += '（HTTPS で開いていないため、カメラが使えない）';
    $('start').disabled = false;
  }
}

function loop(now) {
  windowStats.frames++;

  // 認識は間引く（毎フレームだと 3D 表示が重くなるため）
  const due = rateLimit === 0 || now - lastDetectAt >= 1000 / rateLimit;
  if (due && video.currentTime !== lastVideoTime) {
    lastDetectAt = now;
    lastVideoTime = video.currentTime;
    const t0 = performance.now();
    const options = { rotationDegrees: handRotation() };
    const result = useModel
      ? landmarker.recognizeForVideo(video, t0, options)
      : landmarker.detectForVideo(video, t0, options);
    const top = useModel ? result.gestures[0]?.[0] : null;
    modelResult = top ? { name: top.categoryName, score: top.score } : null;
    windowStats.detectMs += performance.now() - t0;
    windowStats.detects++;
    lastLandmarks = result.landmarks[0] ?? null;
    updateGesture(result.worldLandmarks[0] ?? null);
  }

  if (stereoOn) {
    windowStats.renderMs += renderStereo(now);
    windowStats.renders++;
  } else {
    draw(lastLandmarks);
  }
  updateStats(now);
  requestAnimationFrame(loop);
}

function enterGoggles() {
  if (!stereoReady) {
    initStereo($('vr'), video);
    stereoReady = true;
  }
  stereoSession = { seconds: 0, fps: 0, rate: 0, ms: 0, renderMs: 0 };
  document.body.classList.add('goggles');
  resizeStereo();
  stereoOn = true;
  resetStats();
}

function exitGoggles() {
  stereoOn = false;
  document.body.classList.remove('goggles');
  resetStats();
}

// 表示を切り替えたら計測をやり直す（通常表示とゴーグル表示のフレームが混ざらないように）
function resetStats() {
  windowStats.frames = 0;
  windowStats.detects = 0;
  windowStats.detectMs = 0;
  windowStats.renders = 0;
  windowStats.renderMs = 0;
  windowStats.start = performance.now();
  history.length = 0;
}

function updateHud(cls, text) {
  for (const el of document.querySelectorAll(cls)) el.textContent = text;
}

// 3Dの距離（worldLandmarks は m 単位）
function dist3(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

// 指の曲がり（度）。付け根→第2関節 と 第2関節→指先 の向きのなす角
function bendDeg(lm, { mcp, pip, tip }) {
  const u = [lm[pip].x - lm[mcp].x, lm[pip].y - lm[mcp].y, lm[pip].z - lm[mcp].z];
  const v = [lm[tip].x - lm[pip].x, lm[tip].y - lm[pip].y, lm[tip].z - lm[pip].z];
  const dot = u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  const cos = dot / (Math.hypot(...u) * Math.hypot(...v));
  return (Math.acos(Math.min(1, Math.max(-1, cos))) * 180) / Math.PI;
}

// まっすぐ度（伸ばすと1に近く、丸めるほど小さい）
function straightness(lm, { mcp, pip, dip, tip }) {
  const path = dist3(lm[mcp], lm[pip]) + dist3(lm[pip], lm[dip]) + dist3(lm[dip], lm[tip]);
  return dist3(lm[mcp], lm[tip]) / path;
}

// 判定に使う値の並び（覚えた形との距離を測るのに使う）
// 親指の先〜人差し指の付け根：つまむと親指の先は人差し指の先の方にあり、グーでは人差し指の付け根の近くにある
// 人差し指の先〜手のひらの中心：グーでは手のひらに付き、つまむでは離れている
function features(world, straights, bends, handSize) {
  const d = (a, b) => dist3(world[a], world[b]) / handSize;
  return [
    ...straights,
    ...bends.map((b) => b / 90),
    d(THUMB_TIP, INDEX_TIP),
    d(THUMB_TIP, INDEX_MCP),
    d(INDEX_TIP, MIDDLE_MCP),
  ];
}

function distance(a, b) {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += ((a[i] - b[i]) / featureScale[i]) ** 2;
  return Math.sqrt(sum);
}

// 覚えた3つの形のうち、一番近いものを返す。どれとも決めきれなければ 'other'
function classify(f) {
  const ranked = CALIB_LABELS.map((label) => ({ label, d: distance(f, calib[label].mean) })).sort(
    (a, b) => a.d - b.d,
  );
  const [best, second] = ranked;
  const tooFar = best.d > Math.max(FAR_RATIO * calib[best.label].spread, 1.5);
  const ambiguous = best.d > AMBIGUOUS_RATIO * second.d;
  return { gesture: tooFar || ambiguous ? 'other' : best.label, ranked };
}

function updateGesture(world) {
  let gesture = 'none';
  let pinchRatio = null;
  let bends = null;
  let straights = null;
  let indexFolded = false;
  let ranked = null;
  let upFingers = null; // 立っている指の名前
  const wasPinching = pinching; // つまむの線（PINCH_ON / PINCH_OFF）を切り替えるため、前回の判定を取っておく

  if (world) {
    const handSize = dist3(world[WRIST], world[MIDDLE_MCP]);
    bends = FINGERS.map((f) => bendDeg(world, f));
    straights = FINGERS.map((f) => straightness(world, f));
    const f = features(world, straights, bends, handSize);
    const now = performance.now();
    if (recording && now >= recording.startAt && now < recording.startAt + CALIB_RECORD_MS) {
      recording.samples.push(f);
    }
    const isFolded = FINGERS.map((_, i) => bends[i] > FOLDED_DEG || straights[i] < FOLD_STRAIGHT);
    const isExtended = FINGERS.map(
      (_, i) => !isFolded[i] && (bends[i] < EXTENDED_DEG || straights[i] > OPEN_STRAIGHT),
    );
    const extended = isExtended.filter(Boolean).length;
    const folded = isFolded.filter(Boolean).length;

    // 立っている指（親指を含めて0〜5本）
    const thumbStraight = straightness(world, { mcp: 1, pip: 2, dip: 3, tip: THUMB_TIP });
    const thumbAway = dist3(world[THUMB_TIP], world[INDEX_MCP]) / handSize;
    const thumbUp = thumbStraight > THUMB_STRAIGHT && thumbAway > THUMB_AWAY;
    upFingers = [
      ...(thumbUp ? ['親'] : []),
      ...FINGERS.filter((_, i) => isExtended[i]).map((fg) => fg.name),
    ];
    indexFolded = bends[0] > FOLDED_DEG || straights[0] < PINCH_BLOCK_STRAIGHT;

    // つまむは、人差し指がたたまれていないときだけ（グーで親指と人差し指が近くても、つまむにしない）
    pinchRatio = dist3(world[THUMB_TIP], world[INDEX_TIP]) / handSize;
    pinching = !indexFolded && (wasPinching ? pinchRatio < PINCH_OFF : pinchRatio < PINCH_ON);

    if (pinching) gesture = 'pinch';
    else if (extended === 4) gesture = 'open';
    else if (folded === 4) gesture = 'fist';
    else gesture = 'other';

    if (useModel) {
      // 学習済みのモデルで判定する。つまむはモデルにないので指先の距離で決め、モデルがグーと言うときはつまむにしない
      const m = modelResult && MODEL_GESTURES[modelResult.name];
      const sure = m && modelResult.score >= MODEL_MIN_SCORE;
      const isFist = sure && modelResult.name === 'Closed_Fist';
      pinching = !isFist && (wasPinching ? pinchRatio < PINCH_OFF : pinchRatio < PINCH_ON);
      gesture = pinching ? 'pinch' : sure ? m.gesture : 'other';
      if (sure && m.up) upFingers = m.up;
    } else if (CALIB_LABELS.every((l) => calib[l])) {
      // 3つの形を覚えていれば、覚えた形との近さで判定する（上の決まった線より優先）
      ({ gesture, ranked } = classify(f));
      pinching = gesture === 'pinch';
    }
  } else {
    pinching = false;
  }

  // 同じ判定が続いたら確定する
  if (gesture === rawGesture) rawCount++;
  else {
    rawGesture = gesture;
    rawCount = 1;
  }
  if (rawCount >= CONFIRM_COUNT || gesture === 'none') confirmed = gesture;

  const el = $('gesture');
  el.textContent = upFingers
    ? `${GESTURE_LABEL[confirmed]}・${upFingers.length}本`
    : GESTURE_LABEL[confirmed];
  el.className = `gesture ${confirmed}`;
  if (stereoOn) updateHud('.hud-g', el.textContent);
  current = world
    ? {
        gesture: GESTURE_LABEL[confirmed],
        up: `${upFingers.length}本（${upFingers.join('・') || 'なし'}）`,
        pinch: pinchRatio.toFixed(2),
        straight: FINGERS.map((f, i) => `${f.name}${straights[i].toFixed(2)}`).join(' '),
        bends: FINGERS.map((f, i) => `${f.name}${bends[i].toFixed(0)}°`).join(' '),
      }
    : null;

  $('s-hand').textContent = world ? 'あり' : 'なし';
  $('s-up').textContent = current ? current.up : '—';
  $('s-model').textContent = !useModel
    ? '（使っていない）'
    : modelResult
      ? `${MODEL_GESTURES[modelResult.name]?.label ?? modelResult.name}（${modelResult.name}）自信 ${modelResult.score.toFixed(2)}`
      : '—';
  if (current && useModel) current.model = $('s-model').textContent;
  $('s-pinch').textContent =
    pinchRatio === null
      ? '—'
      : `${pinchRatio.toFixed(2)}（${PINCH_ON}未満でつまむ${indexFolded ? '・人差し指をたたんでいるので無効' : ''}）`;
  $('s-reach').textContent = current
    ? `${current.straight}（${FOLD_STRAIGHT}未満でたたむ・${OPEN_STRAIGHT}より大で伸ばす）`
    : '—';
  $('s-fingers').textContent = current ? current.bends : '—';
  $('s-near').textContent = ranked
    ? ranked.map((r) => `${GESTURE_LABEL[r.label]} ${r.d.toFixed(2)}`).join('、')
    : '（3つの形を覚えると出る）';
}

function startRecording(label) {
  if (recording) return;
  recording = { label, samples: [], startAt: performance.now() + CALIB_COUNTDOWN_MS };
  const status = $('calib-status');
  const tick = () => {
    const left = recording.startAt - performance.now();
    if (left > 0) {
      status.textContent = `${GESTURE_LABEL[label]}の形を作って待つ… ${Math.ceil(left / 1000)}`;
      setTimeout(tick, 100);
    } else if (left > -CALIB_RECORD_MS) {
      status.textContent = `記録中…（${recording.samples.length}回分）`;
      setTimeout(tick, 100);
    } else {
      finishRecording();
    }
  };
  tick();
}

function finishRecording() {
  const { label, samples } = recording;
  recording = null;
  const status = $('calib-status');
  if (samples.length < 5) {
    status.textContent = `手が映っていなかったので、${GESTURE_LABEL[label]}を覚えられなかった（${samples.length}回分）。もう一度押す`;
    return;
  }
  const n = samples.length;
  const mean = samples[0].map((_, i) => samples.reduce((s, x) => s + x[i], 0) / n);
  calib[label] = { mean, samples, n };
  recomputeScale();
  const done = CALIB_LABELS.filter((l) => calib[l]).map((l) => GESTURE_LABEL[l]);
  status.textContent = `${GESTURE_LABEL[label]}を覚えた（${n}回分）。覚えた形：${done.join('・')}${
    done.length === 3 ? '。覚えた形で判定している' : ''
  }`;
  $(`calib-${label}`).classList.add('done');
}

// 値ごとのばらつき（全部の記録をまとめた標準偏差）で単位をそろえ、形ごとの記録のばらつきを求め直す
function recomputeScale() {
  const all = CALIB_LABELS.filter((l) => calib[l]).flatMap((l) => calib[l].samples);
  const dims = all[0].length;
  featureScale = Array.from({ length: dims }, (_, i) => {
    const m = all.reduce((s, x) => s + x[i], 0) / all.length;
    const sd = Math.sqrt(all.reduce((s, x) => s + (x[i] - m) ** 2, 0) / all.length);
    return Math.max(sd, 0.05);
  });
  for (const l of CALIB_LABELS) {
    const c = calib[l];
    if (!c) continue;
    c.spread = Math.sqrt(c.samples.reduce((s, x) => s + distance(x, c.mean) ** 2, 0) / c.n);
  }
}

function resetCalibration() {
  for (const l of CALIB_LABELS) {
    calib[l] = null;
    $(`calib-${l}`).classList.remove('done');
  }
  featureScale = null;
  $('calib-status').textContent = '覚えた形を消した。決まった線で判定している';
}

function draw(lm) {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!lm) return;
  const p = (i) => [lm[i].x * canvas.width, lm[i].y * canvas.height];

  ctx.lineWidth = 3;
  ctx.strokeStyle = '#a5b4fc';
  for (const [a, b] of CONNECTIONS) {
    ctx.beginPath();
    ctx.moveTo(...p(a));
    ctx.lineTo(...p(b));
    ctx.stroke();
  }
  for (let i = 0; i < lm.length; i++) {
    ctx.fillStyle = i === THUMB_TIP || i === INDEX_TIP ? (pinching ? '#e11d48' : '#fbbf24') : '#fff';
    ctx.beginPath();
    ctx.arc(...p(i), i === THUMB_TIP || i === INDEX_TIP ? 7 : 4, 0, Math.PI * 2);
    ctx.fill();
  }
}

function updateStats(now) {
  const elapsed = now - windowStats.start;
  if (elapsed < 1000) return;
  const fps = (windowStats.frames * 1000) / elapsed;
  const rate = (windowStats.detects * 1000) / elapsed;
  const ms = windowStats.detects ? windowStats.detectMs / windowStats.detects : 0;
  const renderMs = windowStats.renders ? windowStats.renderMs / windowStats.renders : 0;
  history.push({ fps, rate, ms });
  if (history.length > 10) history.shift();

  $('s-fps').textContent = `${fps.toFixed(0)} 回/秒`;
  $('s-rate').textContent = `${rate.toFixed(1)} 回/秒${rateLimit ? `（上限 ${rateLimit}）` : ''}`;
  $('s-ms').textContent = `${ms.toFixed(1)} ms`;

  if (stereoOn) {
    stereoSession.seconds++;
    stereoSession.fps += fps;
    stereoSession.rate += rate;
    stereoSession.ms += ms;
    stereoSession.renderMs += renderMs;
    updateHud(
      '.hud-s',
      `描画 ${fps.toFixed(0)}/秒　認識 ${ms.toFixed(0)}ms　3D ${renderMs.toFixed(1)}ms　回転 ${handRotation()}°`,
    );
  }

  windowStats.frames = 0;
  windowStats.detects = 0;
  windowStats.detectMs = 0;
  windowStats.renders = 0;
  windowStats.renderMs = 0;
  windowStats.start = now;
}

async function copyResult() {
  const avg = (key) => history.reduce((s, h) => s + h[key], 0) / Math.max(history.length, 1);
  const text = [
    '### 手の認識の試作の結果',
    `- 端末：${navigator.userAgent}`,
    `- カメラ：${canvas.width}×${canvas.height}`,
    `- 設定：認識 ${rateLimit ? `${rateLimit}回/秒まで` : '毎フレーム'}、${$('delegate').value}`,
    `- 直近${history.length}秒の平均：描画 ${avg('fps').toFixed(0)} 回/秒、認識 ${avg('rate').toFixed(1)} 回/秒、認識1回 ${avg('ms').toFixed(1)} ms`,
    stereoSession?.seconds
      ? `- ゴーグル表示（左右2画面・天体10個・星2000個・背景にカメラ映像）の${stereoSession.seconds}秒の平均：描画 ${(stereoSession.fps / stereoSession.seconds).toFixed(0)} 回/秒、認識 ${(stereoSession.rate / stereoSession.seconds).toFixed(1)} 回/秒、認識1回 ${(stereoSession.ms / stereoSession.seconds).toFixed(1)} ms、3D描画1回 ${(stereoSession.renderMs / stereoSession.seconds).toFixed(1)} ms、画面 ${window.innerWidth}×${window.innerHeight}`
      : '- ゴーグル表示：まだ試していない',
    current
      ? `- 今の値：判定 ${current.gesture}、立っている指 ${current.up}、つまみ ${current.pinch}、まっすぐ度 ${current.straight}、指の曲がり ${current.bends}`
      : '- 今の値：手が映っていない',
    '- 今の手の形：（手のひら側のパー／手の甲側のグー／つまむ などを書く）',
    `- 判定のしかた：${
      useModel ? '学習済みのモデル（Gesture Recognizer）' : CALIB_LABELS.every((l) => calib[l]) ? '覚えた形との近さ' : '決まった線'
    }`,
    ...(useModel && current?.model ? [`- モデルの判定：${current.model}`] : []),
    ...CALIB_LABELS.filter((l) => calib[l]).map(
      (l) =>
        `- 覚えた${GESTURE_LABEL[l]}（${calib[l].n}回分の平均）：まっすぐ度 ${calib[l].mean
          .slice(0, 4)
          .map((v) => v.toFixed(2))
          .join(' ')}、曲がり ${calib[l].mean
          .slice(4, 8)
          .map((v) => `${(v * 90).toFixed(0)}°`)
          .join(' ')}、親指〜人差し指の先 ${calib[l].mean[8].toFixed(2)}、親指の先〜人差し指の付け根 ${calib[l].mean[9].toFixed(2)}、人差し指の先〜手のひら ${calib[l].mean[10].toFixed(2)}`,
    ),
    '- つまむ：（安定した／ちらつく などを書く）',
    '- パー・グー：（安定した／ちらつく などを書く）',
  ].join('\n');
  try {
    await navigator.clipboard.writeText(text);
    $('copy').textContent = 'コピーした';
  } catch {
    window.prompt('コピーして Issue に貼る', text);
  }
}
