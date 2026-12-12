import * as THREE from 'three';

// 熱い物の見た目（光線で焼けた跡・マグマのしずく・爆発の火の玉と破片）で共通に使う色と粒。
// どれも足し合わせて描く（AdditiveBlending）ので、黒に近づくほど見えなくなる＝冷えて消える。

/** 熱さの色の段階：白熱 → 黄 → オレンジ → 赤 → 暗い赤 → 黒（消える） */
const HEAT_STOPS: [number, THREE.Color][] = [
  [0, new THREE.Color(2.2, 2.0, 1.7)],
  [0.12, new THREE.Color(1.8, 1.25, 0.35)],
  [0.35, new THREE.Color(1.2, 0.45, 0.06)],
  [0.65, new THREE.Color(0.55, 0.08, 0.02)],
  [1, new THREE.Color(0, 0, 0)],
];

/** 冷え具合 t（0 = できたて、1 = 冷えきった）の色を target に入れる */
export function heatColor(t: number, target: THREE.Color): THREE.Color {
  const x = THREE.MathUtils.clamp(t, 0, 1);
  for (let i = 1; i < HEAT_STOPS.length; i++) {
    const [end, to] = HEAT_STOPS[i];
    if (x <= end) {
      const [begin, from] = HEAT_STOPS[i - 1];
      return target.copy(from).lerp(to, (x - begin) / (end - begin));
    }
  }
  return target.copy(HEAT_STOPS[HEAT_STOPS.length - 1][1]);
}

/** 3次元のなめらかなノイズ（GLSL）。火の玉のゆらぎに使う */
export const NOISE_GLSL = /* glsl */ `
  float hash3(vec3 p) {
    p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }
  float noise3(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash3(i), hash3(i + vec3(1, 0, 0)), f.x),
                   mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x),
                   mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }
  float fbm3(vec3 p) {
    float sum = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 4; i++) {
      sum += amp * noise3(p);
      p *= 2.03;
      amp *= 0.5;
    }
    return sum;
  }
`;

/** 熱い粒を出すときの指定 */
export type HotParticleSpawn = {
  position: THREE.Vector3;
  velocity?: THREE.Vector3;
  /** 冷えて消えるまでの秒数 */
  life: number;
  /** 大きさ（半径 m） */
  size: number;
  /** 下向きの加速度（m/s²）。しずくは落ち、焼け跡はその場に残る */
  gravity?: number;
  /** 速さが毎秒どれだけ残るか（0〜1）。小さいほどすぐ止まる */
  drag?: number;
  /** 冷え具合をどこから始めるか（0〜1）。マグマは白熱ではなく、オレンジから始める */
  heatStart?: number;
};

/**
 * 熱い粒をまとめて1回で描く（InstancedMesh）。出した粒は、動きながら白熱から冷えて消える。
 * 粒が上限を超えたら、いちばん古い粒から使い回す
 */
export class HotParticles {
  readonly mesh: THREE.InstancedMesh;
  private readonly count: number;
  private next = 0;
  private readonly position: Float32Array;
  private readonly velocity: Float32Array;
  private readonly age: Float32Array;
  private readonly life: Float32Array;
  private readonly size: Float32Array;
  private readonly gravity: Float32Array;
  private readonly drag: Float32Array;
  private readonly matrix = new THREE.Matrix4();
  private readonly color = new THREE.Color();
  private readonly scale = new THREE.Vector3();
  private readonly quaternion = new THREE.Quaternion();
  private readonly point = new THREE.Vector3();

  constructor(count: number, segments = 8) {
    this.count = count;
    this.position = new Float32Array(count * 3);
    this.velocity = new Float32Array(count * 3);
    this.age = new Float32Array(count).fill(1);
    this.life = new Float32Array(count).fill(1);
    this.size = new Float32Array(count);
    this.gravity = new Float32Array(count);
    this.drag = new Float32Array(count).fill(1);
    // 粒ごとの色（instanceColor）で、真ん中ほど明るく、ふちがにじむ光の粒にする
    const material = new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `
        varying vec3 vColor;
        varying float vFacing;
        void main() {
          vColor = instanceColor;
          vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
          vec3 n = normalize(normalMatrix * mat3(instanceMatrix) * normal);
          vFacing = abs(dot(n, normalize(-mv.xyz)));
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        varying float vFacing;
        void main() {
          float core = pow(vFacing, 3.0);
          gl_FragColor = vec4(vColor * (1.1 + 1.4 * core), clamp(pow(vFacing, 0.7), 0.0, 1.0));
        }`,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    });
    this.mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, segments, Math.max(4, segments - 2)), material, count);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < count; i++) {
      this.mesh.setMatrixAt(i, this.matrix.makeScale(0, 0, 0));
      this.mesh.setColorAt(i, this.color.setRGB(0, 0, 0));
    }
  }

  spawn({ position, velocity, life, size, gravity = 0, drag = 1, heatStart = 0 }: HotParticleSpawn) {
    const i = this.next;
    this.next = (this.next + 1) % this.count;
    this.position.set([position.x, position.y, position.z], i * 3);
    this.velocity.set(velocity ? [velocity.x, velocity.y, velocity.z] : [0, 0, 0], i * 3);
    this.age[i] = life * heatStart;
    this.life[i] = life;
    this.size[i] = size;
    this.gravity[i] = gravity;
    this.drag[i] = drag;
  }

  update(delta: number) {
    for (let i = 0; i < this.count; i++) {
      if (this.age[i] >= this.life[i]) continue;
      this.age[i] += delta;
      const t = this.age[i] / this.life[i];
      const k = i * 3;
      const keep = Math.pow(this.drag[i], delta);
      this.velocity[k] *= keep;
      this.velocity[k + 1] = this.velocity[k + 1] * keep - this.gravity[i] * delta;
      this.velocity[k + 2] *= keep;
      this.position[k] += this.velocity[k] * delta;
      this.position[k + 1] += this.velocity[k + 1] * delta;
      this.position[k + 2] += this.velocity[k + 2] * delta;
      const alive = t < 1;
      this.point.set(this.position[k], this.position[k + 1], this.position[k + 2]);
      // 冷えるにつれて少し縮む
      this.scale.setScalar(alive ? this.size[i] * (1 - 0.45 * t) : 0);
      this.mesh.setMatrixAt(i, this.matrix.compose(this.point, this.quaternion, this.scale));
      this.mesh.setColorAt(i, alive ? heatColor(t, this.color) : this.color.setRGB(0, 0, 0));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

/** 半径1の球の中から、ばらばらの向きの単位ベクトルを1つ */
export function randomDirection(target = new THREE.Vector3()): THREE.Vector3 {
  const u = Math.random() * 2 - 1;
  const angle = Math.random() * Math.PI * 2;
  const r = Math.sqrt(1 - u * u);
  return target.set(r * Math.cos(angle), u, r * Math.sin(angle));
}
