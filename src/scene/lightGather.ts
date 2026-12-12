import * as THREE from 'three';

// 新しい天体を作るとき（CreateBodyGesture）の光。まわりから光の粒が渦を巻いて真ん中へ集まり、真ん中の白い球を包む光がだんだん強くなる。
// 粒と光は、このまとまり（group）の中の座標で動く。group を白い球の真ん中に置き、y 軸を回る軸（両手を結ぶ向き）に合わせて使う。

/** 粒の数（同時に見える最大の数） */
const COUNT = 180;
/** 粒が生まれる、真ん中からの距離（m）。白い球の半径にこれを足した所から集まってくる */
const SPAWN_DISTANCE = { min: 0.06, max: 0.16 } as const;
/** 粒が真ん中に着くまでの秒数（集まり始めたばかりのとき）。集まるほど速くなる */
const TRAVEL_SECONDS = 0.9;
/** 1秒に生まれる粒の数（集まり始め → 満ちる直前） */
const SPAWN_RATE = { start: 45, full: 190 } as const;
/** 白い球ができたあと、手を広げている間に生まれる粒の数（1秒あたり） */
const IDLE_RATE = 14;
/** 粒の大きさ（m） */
const PARTICLE_SIZE = 0.005;
/** 粒が着くまでに、軸のまわりを回る角度（ラジアン） */
const SWIRL = Math.PI * 1.4;
/** 光の色（青みのある白） */
const LIGHT_COLOR = new THREE.Color('#d8ecff');

export type LightGather = {
  group: THREE.Group;
  /**
   * 毎フレーム呼ぶ。gathering は集めている間（手を合わせている間）、progress はその進み（0〜1）、
   * holding は白い球ができて手を広げている間、coreRadius は白い球の半径（m）
   */
  update(delta: number, state: { gathering: boolean; progress: number; holding: boolean; coreRadius: number }): void;
  /** 白い球ができた瞬間に、光をぱっと強くする */
  burst(): void;
  dispose(): void;
};

export function createLightGather(): LightGather {
  const group = new THREE.Group();
  group.visible = false;

  const particleMaterial = new THREE.MeshBasicMaterial({
    color: '#ffffff',
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const particles = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), particleMaterial, COUNT);
  particles.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  particles.frustumCulled = false;
  // はじめは全部の粒を見えなくしておく（大きさ 0）
  const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < COUNT; i++) {
    particles.setMatrixAt(i, hidden);
    particles.setColorAt(i, new THREE.Color(0, 0, 0));
  }
  group.add(particles);

  // 白い球を包む光（ふちほど薄くなる、足し合わせの光）
  const haloMaterial = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: LIGHT_COLOR.clone() }, uOpacity: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vView = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        float facing = abs(dot(normalize(vNormal), normalize(vView)));
        float glow = pow(facing, 2.2);
        gl_FragColor = vec4(uColor * glow * uOpacity, 1.0);
      }`,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const halo = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), haloMaterial);
  group.add(halo);

  const direction = new Float32Array(COUNT * 3);
  const start = new Float32Array(COUNT);
  const travel = new Float32Array(COUNT).fill(1);
  const speed = new Float32Array(COUNT);
  const alive = new Uint8Array(COUNT);
  let next = 0;
  let pending = 0;
  let flash = 0;
  let haloLevel = 0;

  const matrix = new THREE.Matrix4();
  const point = new THREE.Vector3();
  const scale = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const color = new THREE.Color();
  const yAxis = new THREE.Vector3(0, 1, 0);

  const spawn = (coreRadius: number, quick: number) => {
    const i = next;
    next = (next + 1) % COUNT;
    // まわりの好きな向きから（軸の向きに寄りすぎないよう、少しだけ横に寄せる）
    const theta = Math.random() * Math.PI * 2;
    const y = (Math.random() * 2 - 1) * 0.8;
    const r = Math.sqrt(1 - y * y);
    direction[i * 3] = r * Math.cos(theta);
    direction[i * 3 + 1] = y;
    direction[i * 3 + 2] = r * Math.sin(theta);
    start[i] = coreRadius + SPAWN_DISTANCE.min + Math.random() * (SPAWN_DISTANCE.max - SPAWN_DISTANCE.min);
    travel[i] = 0;
    speed[i] = (0.8 + Math.random() * 0.4) * quick / TRAVEL_SECONDS;
    alive[i] = 1;
  };

  return {
    group,
    burst() {
      flash = 1;
    },
    update(delta, { gathering, progress, holding, coreRadius }) {
      const p = Math.min(1, Math.max(0, progress));
      const rate = gathering ? SPAWN_RATE.start + (SPAWN_RATE.full - SPAWN_RATE.start) * p : holding ? IDLE_RATE : 0;
      const quick = gathering ? 1 + p * 1.2 : 1;
      pending += rate * delta;
      while (pending >= 1) {
        pending -= 1;
        spawn(coreRadius, quick);
      }

      let any = false;
      for (let i = 0; i < COUNT; i++) {
        if (!alive[i]) {
          matrix.makeScale(0, 0, 0);
          particles.setMatrixAt(i, matrix);
          continue;
        }
        travel[i] += speed[i] * delta;
        if (travel[i] >= 1) {
          alive[i] = 0;
          matrix.makeScale(0, 0, 0);
          particles.setMatrixAt(i, matrix);
          continue;
        }
        any = true;
        const t = travel[i];
        // はじめはゆっくり、真ん中に近づくほど速く吸い込まれる。白い球の表面で消える
        const reach = coreRadius + (start[i] - coreRadius) * (1 - t) * (1 - t);
        const angle = t * SWIRL;
        point.set(direction[i * 3], direction[i * 3 + 1], direction[i * 3 + 2])
          .applyAxisAngle(yAxis, angle)
          .multiplyScalar(reach);
        const size = PARTICLE_SIZE * (1 - 0.4 * t);
        matrix.compose(point, quaternion, scale.setScalar(size));
        particles.setMatrixAt(i, matrix);
        // 生まれてすぐはふわっと現れ、真ん中に着く前に一番明るくなる
        const light = Math.min(1, t / 0.15) * (0.5 + 0.5 * t);
        particles.setColorAt(i, color.copy(LIGHT_COLOR).multiplyScalar(light));
      }
      particles.instanceMatrix.needsUpdate = true;
      if (particles.instanceColor) particles.instanceColor.needsUpdate = true;

      // 白い球を包む光：集まるほど強く、できた瞬間にぱっと広がる
      const target = gathering ? 0.25 + 0.75 * p : holding ? 0.7 : 0;
      haloLevel += (target - haloLevel) * Math.min(1, delta * 8);
      flash = Math.max(0, flash - delta * 2.5);
      haloMaterial.uniforms.uOpacity.value = haloLevel + flash * 1.5;
      halo.scale.setScalar(Math.max(coreRadius, 0.004) * (2.2 + flash * 2.5));

      group.visible = any || haloLevel > 0.01 || flash > 0;
    },
    dispose() {
      particles.geometry.dispose();
      particleMaterial.dispose();
      halo.geometry.dispose();
      haloMaterial.dispose();
    },
  };
}
