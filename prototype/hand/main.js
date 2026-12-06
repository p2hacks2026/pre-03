import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';

// 手の認識の試作（No.39 手の認識 / #42）。
// 確かめること：スマホで1秒に何回認識できるか、つまむ・パー・グーを安定して見分けられるか。

const WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0/wasm';
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

// 判定の数字（試してから書き換える）
const PINCH_ON = 0.35; // 親指と人差し指の先の距離 ÷ 手の大きさ がこれより小さいと「つまむ」
const PINCH_OFF = 0.5; // つまんでいる間は、これより大きくなるまで離したことにしない（ちらつき防止）
const FINGER_EXTENDED = 1.1; // 手首→指先 が 手首→第2関節 の何倍より長ければ「伸びている」
const CONFIRM_COUNT = 3; // 同じ判定が何回続いたら確定にするか

// 手の21点の番号
const WRIST = 0;
const THUMB_TIP = 4;
const INDEX_TIP = 8;
const MIDDLE_MCP = 9;
const FINGERS = [
  { tip: 8, pip: 6 }, // 人差し指
  { tip: 12, pip: 10 }, // 中指
  { tip: 16, pip: 14 }, // 薬指
  { tip: 20, pip: 18 }, // 小指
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

// 判定の状態
let pinching = false;
let rawGesture = 'none';
let rawCount = 0;
let confirmed = 'none';

// 計測（1秒ごとに集計し、直近10秒を残す）
const windowStats = { frames: 0, detects: 0, detectMs: 0, start: performance.now() };
const history = [];

$('start').addEventListener('click', start);
$('copy').addEventListener('click', copyResult);

async function start() {
  const status = $('status');
  $('start').disabled = true;
  rateLimit = Number($('rate').value);

  try {
    status.textContent = 'カメラを開いています…';
    const stream = await navigator.mediaDevices.getUserMedia({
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
    landmarker = await HandLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: MODEL_URL, delegate: $('delegate').value },
      runningMode: 'VIDEO',
      numHands: 1,
    });

    $('start-box').hidden = true;
    $('stats').hidden = false;
    $('actions').hidden = false;
    requestAnimationFrame(loop);
  } catch (err) {
    console.error(err);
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
    const result = landmarker.detectForVideo(video, t0);
    windowStats.detectMs += performance.now() - t0;
    windowStats.detects++;
    lastLandmarks = result.landmarks[0] ?? null;
    updateGesture(lastLandmarks);
  }

  draw(lastLandmarks);
  updateStats(now);
  requestAnimationFrame(loop);
}

// 画面上の距離（縦横の比を合わせる）
function dist(a, b) {
  const dx = (a.x - b.x) * canvas.width;
  const dy = (a.y - b.y) * canvas.height;
  return Math.hypot(dx, dy);
}

function updateGesture(lm) {
  let gesture = 'none';
  let pinchRatio = null;
  let extended = null;

  if (lm) {
    const handSize = dist(lm[WRIST], lm[MIDDLE_MCP]);
    pinchRatio = dist(lm[THUMB_TIP], lm[INDEX_TIP]) / handSize;
    pinching = pinching ? pinchRatio < PINCH_OFF : pinchRatio < PINCH_ON;

    extended = FINGERS.filter(
      ({ tip, pip }) => dist(lm[WRIST], lm[tip]) > dist(lm[WRIST], lm[pip]) * FINGER_EXTENDED,
    ).length;

    if (pinching) gesture = 'pinch';
    else if (extended === 4) gesture = 'open';
    else if (extended === 0) gesture = 'fist';
    else gesture = 'other';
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
  el.textContent = GESTURE_LABEL[confirmed];
  el.className = `gesture ${confirmed}`;
  $('s-hand').textContent = lm ? 'あり' : 'なし';
  $('s-pinch').textContent = pinchRatio === null ? '—' : `${pinchRatio.toFixed(2)}（${PINCH_ON}未満でつまむ）`;
  $('s-fingers').textContent = extended === null ? '—' : `${extended} / 4`;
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
  history.push({ fps, rate, ms });
  if (history.length > 10) history.shift();

  $('s-fps').textContent = `${fps.toFixed(0)} 回/秒`;
  $('s-rate').textContent = `${rate.toFixed(1)} 回/秒${rateLimit ? `（上限 ${rateLimit}）` : ''}`;
  $('s-ms').textContent = `${ms.toFixed(1)} ms`;

  windowStats.frames = 0;
  windowStats.detects = 0;
  windowStats.detectMs = 0;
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
