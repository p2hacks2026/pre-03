import { Canvas, useFrame } from '@react-three/fiber';
import { XR, createXRStore, useXR } from '@react-three/xr';
import { useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { ORBIT_SECONDS, toMeters } from '../../../src/config';
import { sampleUniverse } from '../../../src/sample';
import { GESTURE_LABEL, createHandState, resetHand, updateHand } from './hands';

// Quest 3 で、見本の宇宙を部屋に浮かべて手で触る試作。
// ・ARで見る：パススルー（本物の部屋）に宇宙を重ねる
// ・つまんで動かす：どちらかの手でつまんだまま動かすと、宇宙ごと動く
// ・パーで再生、グーで一時停止
// パソコンで開くと、Quest 3 のエミュレーターが出る（実機がなくても試せる）。

const store = createXRStore({ emulate: 'metaQuest3' });

// 宇宙の最初の位置：床から1.2m、正面に0.8m
const START_POSITION = new THREE.Vector3(0, 1.2, -0.8);

export default function App() {
  const [info, setInfo] = useState(null);
  return (
    <>
      <div className="panel">
        <h1>Quest 3 試作</h1>
        <p>Quest のブラウザで開いて、ボタンを押してください。</p>
        <button onClick={() => store.enterAR()}>ARで見る（部屋に重ねる）</button>
        <button className="sub" onClick={() => store.enterVR()}>
          VRで見る（まわりは真っ暗）
        </button>
        <p className="note">
          つまんで動かす：宇宙ごと動く ／ パー：再生 ／ グー：一時停止
          <br />
          コントローラーは置いて、手だけで操作してください。
        </p>
        {info && <pre>{info}</pre>}
      </div>
      <Canvas camera={{ position: [0, 1.6, 0.6], fov: 60 }}>
        <XR store={store}>
          <Scene onInfo={setInfo} />
        </XR>
      </Canvas>
    </>
  );
}

function Scene({ onInfo }) {
  const mode = useXR((s) => s.mode); // 'immersive-ar' / 'immersive-vr' / null
  const universe = useRef();
  const hud = useMemo(() => createHud(), []);
  const hands = useMemo(() => ({ left: createHandState(), right: createHandState() }), []);
  const drag = useRef(null); // { handedness, from: 手の位置, start: 宇宙の位置 }
  const clock = useRef({ simTime: 0, playing: true, frames: 0, fps: 0, lastFpsAt: 0, lastHudAt: 0 });

  useFrame((state, delta, frame) => {
    const c = clock.current;
    const now = state.clock.elapsedTime;

    // fps
    c.frames++;
    if (now - c.lastFpsAt >= 1) {
      c.fps = c.frames / (now - c.lastFpsAt);
      c.frames = 0;
      c.lastFpsAt = now;
    }

    // 手の判定（XRの中にいるときだけ）
    const session = state.gl.xr.getSession();
    const refSpace = state.gl.xr.getReferenceSpace();
    const seen = { left: false, right: false };
    if (frame && session && refSpace) {
      for (const source of session.inputSources) {
        if (!source.hand || !(source.handedness in hands)) continue;
        updateHand(hands[source.handedness], source.hand, frame, refSpace);
        seen[source.handedness] = true;
      }
    }
    // 見えなくなった手は最初の状態に戻す（前のパー・グーが残らないように）
    for (const side of ['left', 'right']) if (!seen[side]) resetHand(hands[side]);

    // つまんで動かす
    const group = universe.current;
    if (drag.current) {
      const h = hands[drag.current.handedness];
      if (!h.visible || !h.pinching) drag.current = null;
      else {
        const p = h.pinchPoint;
        const { from, start } = drag.current;
        group.position.set(start.x + p.x - from.x, start.y + p.y - from.y, start.z + p.z - from.z);
      }
    } else {
      for (const side of ['right', 'left']) {
        const h = hands[side];
        if (h.visible && h.gesture === 'pinch') {
          drag.current = { handedness: side, from: { ...h.pinchPoint }, start: group.position.clone() };
          break;
        }
      }
    }

    // パーで再生・グーで一時停止（どちらかの手）
    for (const side of ['left', 'right']) {
      const h = hands[side];
      if (!h.visible) continue;
      if (h.gesture === 'open') c.playing = true;
      if (h.gesture === 'fist') c.playing = false;
    }

    // 惑星を動かす（今は円軌道。本番は②の重力の計算に置き換える）
    if (c.playing) c.simTime += delta;
    for (const child of group.children) {
      const body = child.userData.body;
      if (!body || body.distance === 0) continue;
      const period = ORBIT_SECONDS * body.distance ** 1.5;
      const a = (2 * Math.PI * c.simTime) / period;
      const r = toMeters(body.distance);
      child.position.set(Math.cos(a) * r, 0, -Math.sin(a) * r);
    }

    // 表示（1秒に4回だけ書き換える）
    if (now - c.lastHudAt >= 0.25) {
      c.lastHudAt = now;
      const line = (side, name) => {
        const h = hands[side];
        if (!h.visible) return `${name}：見えない`;
        return `${name}：${GESTURE_LABEL[h.gesture]}　まっすぐ度 ${h.straights.map((s) => (s === null ? '--' : s.toFixed(2))).join(' ')}`;
      };
      const text = [
        `${mode ?? 'XRの外'}　${c.fps.toFixed(0)} fps　${c.playing ? '再生中' : '一時停止'}`,
        line('left', '左手'),
        line('right', '右手'),
        drag.current ? `${drag.current.handedness === 'left' ? '左手' : '右手'}で動かしている` : '',
      ];
      hud.draw(text);
      onInfo(text.join('\n'));
    }
  });

  return (
    <>
      <ambientLight intensity={0.2} />
      {mode !== 'immersive-ar' && <color attach="background" args={['#05060f']} />}
      <group ref={universe} position={START_POSITION}>
        {sampleUniverse.bodies.map((body) => (
          <Body key={body.id} body={body} />
        ))}
        <primitive object={hud.mesh} position={[0, 0.35, 0]} />
      </group>
    </>
  );
}

function Body({ body }) {
  const isStar = body.kind === 'star';
  return (
    <group userData={{ body }}>
      <mesh>
        <sphereGeometry args={[body.radius * 0.5, 32, 32]} />
        {isStar ? <meshBasicMaterial color={body.color} /> : <meshStandardMaterial color={body.color} />}
      </mesh>
      {isStar && <pointLight color="#ffffff" intensity={3} distance={0} decay={0} />}
    </group>
  );
}

// XRの中ではHTMLが見えないので、文字をキャンバスに描いて板に貼る
function createHud() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.6, 0.15),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true }),
  );
  return {
    mesh,
    draw(lines) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#fff';
      ctx.font = '36px sans-serif';
      lines.forEach((l, i) => ctx.fillText(l, 20, 50 + i * 56));
      texture.needsUpdate = true;
    },
  };
}
