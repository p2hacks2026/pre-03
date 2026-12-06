import * as THREE from 'three';
import { StereoEffect } from 'three/addons/effects/StereoEffect.js';

// VRゴーグル用の左右2画面（No.37 / #40）。手の認識と同時に動かしたときの重さを確かめる。
// アプリと同じくらいの重さにするため、天体を上限の10個（恒星1・惑星9）と星空を描く。
// 背景にはカメラの映像を映す（ゴーグルの中で自分の手が見えるようにするため）。

const BODY_COUNT = 10;
const STAR_POINTS = 2000;
const METERS_PER_DISTANCE = 0.5; // 距離1（地球と太陽の距離）＝ 0.5m（共通ルール）
const EYE_SEPARATION = 0.064; // 左右の目の間（m）

let renderer = null;
let effect = null;
let scene = null;
let camera = null;
let videoTexture = null;
let planets = [];
let startAt = 0;

export function initStereo(container, video) {
  renderer = new THREE.WebGLRenderer({ antialias: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  container.appendChild(renderer.domElement);

  effect = new StereoEffect(renderer);
  effect.setEyeSeparation(EYE_SEPARATION);

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(70, 1, 0.01, 100);

  // 背景：カメラの映像
  videoTexture = new THREE.VideoTexture(video);
  videoTexture.colorSpace = THREE.SRGBColorSpace;
  scene.background = videoTexture;

  // 恒星（正面 1m 先）
  const center = new THREE.Vector3(0, 0, -1);
  const star = new THREE.Mesh(
    new THREE.SphereGeometry(0.06, 32, 32),
    new THREE.MeshBasicMaterial({ color: '#ffcc33' }),
  );
  star.position.copy(center);
  scene.add(star);
  const light = new THREE.PointLight('#ffffff', 3, 0, 0);
  light.position.copy(center);
  scene.add(light);
  scene.add(new THREE.AmbientLight('#ffffff', 0.2));

  // 惑星（地球と同じ条件で1周30秒。距離 r なら周期は 30 × r^1.5 秒）
  const colors = ['#3b82f6', '#ef4444', '#22c55e', '#d4a373', '#a855f7', '#f97316', '#14b8a6', '#e5e7eb', '#facc15'];
  planets = colors.slice(0, BODY_COUNT - 1).map((color, i) => {
    const distance = 0.4 + i * 0.18;
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.015 + (i % 3) * 0.008, 24, 24),
      new THREE.MeshStandardMaterial({ color }),
    );
    scene.add(mesh);
    return { mesh, distance, period: 30 * distance ** 1.5, phase: i * 0.7 };
  });
  planets.center = center;

  // 星空
  const positions = new Float32Array(STAR_POINTS * 3);
  for (let i = 0; i < STAR_POINTS; i++) {
    const v = new THREE.Vector3().randomDirection().multiplyScalar(8 + Math.random() * 4);
    positions.set([v.x, v.y, v.z], i * 3);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  scene.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: '#ffffff', size: 0.03 })));

  startAt = performance.now();
  resizeStereo();
  window.addEventListener('resize', resizeStereo);
}

// 画面が縦向き（回転ロック中など）なら、中身を90度回して横長に描く。
// スマホは左に90度倒して（上の端を左にして）持つ。
let rotated = false;
let videoFlip = 0; // 映像が逆さまに見えるときに 180度足す

export function resizeStereo() {
  if (!renderer) return;
  const w = window.innerWidth;
  const h = window.innerHeight;
  rotated = h > w;
  const W = rotated ? h : w; // 描く横幅（回したあと）
  const H = rotated ? w : h;
  const box = renderer.domElement.parentElement;
  box.style.width = `${W}px`;
  box.style.height = `${H}px`;
  box.style.transformOrigin = 'top left';
  box.style.transform = rotated ? `translateX(${w}px) rotate(90deg)` : '';
  effect.setSize(W, H);
  camera.aspect = W / 2 / H; // 片目の縦横比
  camera.updateProjectionMatrix();
}

/** 中身を90度回して描いているか（縦向きの画面で、スマホを左に倒して持っているか） */
export function isRotated() {
  return rotated;
}

export function flipVideo() {
  videoFlip = videoFlip ? 0 : Math.PI;
}

// カメラの映像を、片目の枠いっぱいに縦横比を保って映す（はみ出た分は切る）。
// 中身を回しているときは、映像も回して、外の景色が正しい向きに見えるようにする。
function fitBackground() {
  const video = videoTexture.image;
  if (!video.videoWidth) return;
  const videoAspect = rotated ? video.videoHeight / video.videoWidth : video.videoWidth / video.videoHeight;
  const eyeAspect = camera.aspect;
  videoTexture.center.set(0.5, 0.5);
  videoTexture.offset.set(0, 0);
  videoTexture.rotation = (rotated ? Math.PI / 2 : 0) + videoFlip;
  // repeat は映像の縦横（回す前）に対して効くので、回しているときは x と y を入れ替える
  let sx = 1;
  let sy = 1;
  if (videoAspect > eyeAspect) sx = eyeAspect / videoAspect; // 画面の横方向を切る
  else sy = videoAspect / eyeAspect; // 画面の縦方向を切る
  if (rotated) videoTexture.repeat.set(sy, sx);
  else videoTexture.repeat.set(sx, sy);
}

/** 1フレーム描く。描くのにかかった時間（ms）を返す */
export function renderStereo(now) {
  const t0 = performance.now();
  const t = (now - startAt) / 1000;
  for (const p of planets) {
    const a = p.phase + (2 * Math.PI * t) / p.period;
    p.mesh.position.set(
      planets.center.x + Math.cos(a) * p.distance * METERS_PER_DISTANCE,
      planets.center.y,
      planets.center.z + Math.sin(a) * p.distance * METERS_PER_DISTANCE,
    );
  }
  fitBackground();
  effect.render(scene, camera);
  return performance.now() - t0;
}
