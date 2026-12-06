import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';

// 手の認識の試作（No.39 手の認識 / #42）。
// 確かめること：スマホで1秒に何回認識できるか、つまむ・パー・グーを安定して見分けられるか。

const WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0/wasm';
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

// 判定の数字（試してから書き換える）
// 指の伸び縮みは、MediaPipe の3Dの座標（worldLandmarks。手の向きに関係なく、単位はm）で測る。
// 画面上の距離で測ると、手の甲をカメラに向けたときに曲げた指先が隠れて、グーが判定されなかったため。
const PINCH_ON = 0.35; // 親指と人差し指の先の距離 ÷ 手の大きさ がこれより小さいと「つまむ」
const PINCH_OFF = 0.5; // つまんでいる間は、これより大きくなるまで離したことにしない（ちらつき防止）
const EXTENDED_DEG = 40; // 指の曲がりがこれより小さければ「伸びている」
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

// 判定の状態
let pinching = false;
let rawGesture = 'none';
let rawCount = 0;
let confirmed = 'none';
let current = null; // 今の判定に使った値（結果のコピーに入れる）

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
    updateGesture(result.worldLandmarks[0] ?? null);
  }

  draw(lastLandmarks);
  updateStats(now);
  requestAnimationFrame(loop);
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

function updateGesture(world) {
  let gesture = 'none';
  let pinchRatio = null;
  let bends = null;
  let straights = null;
  let indexFolded = false;

  if (world) {
    const handSize = dist3(world[WRIST], world[MIDDLE_MCP]);
    bends = FINGERS.map((f) => bendDeg(world, f));
    straights = FINGERS.map((f) => straightness(world, f));
    const isFolded = FINGERS.map((_, i) => bends[i] > FOLDED_DEG || straights[i] < FOLD_STRAIGHT);
    const isExtended = FINGERS.map(
      (_, i) => !isFolded[i] && (bends[i] < EXTENDED_DEG || straights[i] > OPEN_STRAIGHT),
    );
    const extended = isExtended.filter(Boolean).length;
    const folded = isFolded.filter(Boolean).length;
    indexFolded = bends[0] > FOLDED_DEG || straights[0] < PINCH_BLOCK_STRAIGHT;

    // つまむは、人差し指がたたまれていないときだけ（グーで親指と人差し指が近くても、つまむにしない）
    pinchRatio = dist3(world[THUMB_TIP], world[INDEX_TIP]) / handSize;
    pinching = !indexFolded && (pinching ? pinchRatio < PINCH_OFF : pinchRatio < PINCH_ON);

    if (pinching) gesture = 'pinch';
    else if (extended === 4) gesture = 'open';
    else if (folded === 4) gesture = 'fist';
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
  current = world
    ? {
        gesture: GESTURE_LABEL[confirmed],
        pinch: pinchRatio.toFixed(2),
        straight: FINGERS.map((f, i) => `${f.name}${straights[i].toFixed(2)}`).join(' '),
        bends: FINGERS.map((f, i) => `${f.name}${bends[i].toFixed(0)}°`).join(' '),
      }
    : null;

  $('s-hand').textContent = world ? 'あり' : 'なし';
  $('s-pinch').textContent =
    pinchRatio === null
      ? '—'
      : `${pinchRatio.toFixed(2)}（${PINCH_ON}未満でつまむ${indexFolded ? '・人差し指をたたんでいるので無効' : ''}）`;
  $('s-reach').textContent = current
    ? `${current.straight}（${FOLD_STRAIGHT}未満でたたむ・${OPEN_STRAIGHT}より大で伸ばす）`
    : '—';
  $('s-fingers').textContent = current ? current.bends : '—';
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
    current
      ? `- 今の値：判定 ${current.gesture}、つまみ ${current.pinch}、まっすぐ度 ${current.straight}、指の曲がり ${current.bends}`
      : '- 今の値：手が映っていない',
    '- 今の手の形：（手のひら側のパー／手の甲側のグー／つまむ などを書く）',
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
