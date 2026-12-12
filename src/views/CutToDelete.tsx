import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type RefObject } from 'react';
import * as THREE from 'three';
import { CUT_CHARGE_SECONDS, CUT_LASER_LENGTH_METERS, FRAME_FLICKER_SECONDS } from '../config';
import { removeBody } from '../core/bodyEdits';
import { twoFingersPointing, type Handedness, type HandInfo, type HandLockOwner, type Hands } from '../input/hands';
import type { SimulationState } from '../physics/simulation';
import type { CelestialBody, Universe } from '../types';
import { bodyCenterInRoom, bodyViewRadius, type ForegroundBodyTarget } from './bodyInRoom';
import { selectedPreviewNow } from './SelectedPreview';
import { HotParticles, randomDirection } from '../scene/heat';

// 編集中、人差し指と中指の2本で光線を出して、天体を切ると消す（パネルの「削除」と同じ）。Quest のモード（xr）で置く。
// 1. 人差し指と中指を立てたまま CUT_CHARGE_SECONDS 続ける（指先の玉が大きくなっていく）と、指先から光線が出る
// 2. 光線で天体を横切る（光線が天体に入って、反対側へ抜ける）と、その天体が消える。向けただけでは消えない
//    一列の中の天体のほか、パネルの横の見本（SelectedPreview）を切っても消える
// 3. 2本の指をくずすと、光線が消える
// 主星は消せない。L字（大きさを変える）の形のときと、ほかの操作が手を使っている間は始めない。
// パネルを手の上に出したとき（PalmToEdit）は、パネルを出していない側の手からだけ光線を出す。

type Props = {
  /** 編集中の天体の一覧（下書きを含む） */
  universe: Universe;
  hands: Hands;
  simRef: RefObject<SimulationState>;
  handLock: RefObject<HandLockOwner | null>;
  editing: boolean;
  draft: ForegroundBodyTarget | null;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onBodiesChange: (change: (bodies: CelestialBody[]) => CelestialBody[]) => void;
  /** パネルを出した手（手のひらを上に向けた手）。この手からは光線を出さない。null ならどちらの手でもよい */
  panelSide: Handedness | null;
};

type Phase = 'idle' | 'charging' | 'laser';

const SIDES: Handedness[] = ['left', 'right'];
const Y_AXIS = new THREE.Vector3(0, 1, 0);
/** 光線の色（外側の光）。芯は白に近く光らせる */
const BEAM_COLOR = '#ff3d5e';
/** 切ったときの閃光が広がって消えるまでの秒数 */
const FLASH_SECONDS = 0.35;
/** 焼け跡の粒を置く間隔（m）。光線が当たっている所がこれだけ動くたびに1つ置く */
const SCAR_SPACING = 0.0035;
/** 焼け跡が冷えて消えるまでの秒数 */
const SCAR_SECONDS = 2.6;
/** 切ったときに飛び散るマグマのしずくの数 */
const DROPLET_COUNT = 36;

/**
 * 光って見える材質。面がこちらを向いているほど濃く、ふちほど薄くする（円柱なら真ん中が明るい線、球なら丸い光）。
 * 足し合わせて描くので、AR の部屋の映像の上でも光って見える
 */
function glowMaterial(color: string, { power, intensity, flow = false, tipFade = false }: {
  /** ふちへ向かって薄くなる速さ。大きいほど細く鋭い光 */
  power: number;
  /** 明るさ（1 より大きいと白に近づく） */
  intensity: number;
  /** 光が先端へ流れるように揺らす（光線用） */
  flow?: boolean;
  /** 先端へ向かって消えていく（光線用） */
  tipFade?: boolean;
}) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uIntensity: { value: intensity },
      uOpacity: { value: 1 },
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vView;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vView = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uIntensity;
      uniform float uOpacity;
      uniform float uTime;
      varying vec3 vNormal;
      varying vec3 vView;
      varying vec2 vUv;
      void main() {
        float facing = abs(dot(normalize(vNormal), normalize(vView)));
        float a = pow(facing, ${power.toFixed(2)});
        ${flow ? 'a *= 0.8 + 0.2 * sin(vUv.y * 120.0 - uTime * 30.0) + 0.08 * sin(uTime * 53.0);' : ''}
        ${tipFade ? 'a *= smoothstep(1.0, 0.6, vUv.y) * smoothstep(0.0, 0.02, vUv.y);' : ''}
        gl_FragColor = vec4(uColor * uIntensity, clamp(a * uOpacity, 0.0, 1.0));
      }`,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
}

export function CutToDelete({ universe, hands, simRef, handLock, editing, draft, selectedId, onSelect, onBodiesChange, panelSide }: Props) {
  const anchor = useRef<THREE.Group>(null);
  const beam = useRef<THREE.Group>(null);
  const charge = useRef<THREE.Group>(null);
  const muzzle = useRef<THREE.Mesh>(null);
  const impact = useRef<THREE.Mesh>(null);
  const flash = useRef<THREE.Mesh>(null);
  /** 光線が天体に当たっている所（宇宙の置き場所の中の位置）。当たっていなければ null */
  const impactAt = useRef<THREE.Vector3 | null>(null);
  /** 切ったときの閃光：場所・天体の半径・経過秒数 */
  const flashState = useRef<{ at: THREE.Vector3; radius: number; seconds: number } | null>(null);
  const materials = useMemo(() => ({
    beamCore: glowMaterial('#ffd6dd', { power: 0.6, intensity: 2.2, flow: true, tipFade: true }),
    beamGlow: glowMaterial(BEAM_COLOR, { power: 2.2, intensity: 1.1, flow: true, tipFade: true }),
    orbCore: glowMaterial('#fff0f2', { power: 0.5, intensity: 2 }),
    orbGlow: glowMaterial(BEAM_COLOR, { power: 2.5, intensity: 1.2 }),
    spark: glowMaterial('#ffb3c0', { power: 1.6, intensity: 1.8 }),
    flash: glowMaterial('#ff8a2b', { power: 1.2, intensity: 1.6 }),
  }), []);
  useEffect(() => () => Object.values(materials).forEach((material) => material.dispose()), [materials]);
  /** 焼け跡・火の粉・マグマのしずく（白熱から冷えて消える粒） */
  const molten = useMemo(() => new HotParticles(320), []);
  useEffect(() => () => molten.dispose(), [molten]);
  /** 最後に焼け跡を置いた所（離れたら次を置く） */
  const lastScar = useRef<THREE.Vector3 | null>(null);
  const scratch = useRef(new THREE.Vector3());

  /** 光線が当たっている所を焼く：溶けた跡を残し、ときどき火の粉を飛ばす */
  const burn = (at: THREE.Vector3, center: THREE.Vector3) => {
    if (!lastScar.current || lastScar.current.distanceTo(at) >= SCAR_SPACING) {
      lastScar.current = at.clone();
      molten.spawn({ position: at, life: SCAR_SECONDS * (0.8 + 0.4 * Math.random()), size: 0.0028 + 0.0016 * Math.random() });
    }
    if (Math.random() < 0.35) {
      // 火の粉：表面から外向きに飛んで、少し落ちる
      const out = at.clone().sub(center).normalize().add(randomDirection(scratch.current).multiplyScalar(0.7)).normalize();
      molten.spawn({ position: at, velocity: out.multiplyScalar(0.12 + 0.25 * Math.random()),
        life: 0.35 + 0.35 * Math.random(), size: 0.0012 + 0.0008 * Math.random(), gravity: 0.8, drag: 0.2 });
    }
  };

  /** 切れた天体からマグマのしずくを飛び散らせる */
  const splash = (center: THREE.Vector3, radius: number) => {
    for (let i = 0; i < DROPLET_COUNT; i++) {
      const dir = randomDirection(new THREE.Vector3());
      molten.spawn({
        position: center.clone().addScaledVector(dir, radius * 0.8),
        velocity: dir.multiplyScalar(0.12 + 0.35 * Math.random()),
        life: 0.8 + 0.9 * Math.random(),
        size: radius * (0.08 + 0.12 * Math.random()) + 0.0015,
        gravity: 0.6,
        drag: 0.35,
      });
    }
  };

  const phase = useRef<Phase>('idle');
  const side = useRef<Handedness | null>(null);
  const seconds = useRef(0);
  const flickerSeconds = useRef(0);
  /** 光線が今入っている天体と、入ったときの向き（天体の真ん中から光線への向き）。抜けた向きが反対なら、切った */
  const inside = useRef(new Map<string, THREE.Vector3>());
  const start = useRef(new THREE.Vector3());
  const end = useRef(new THREE.Vector3());

  const stop = () => {
    phase.current = 'idle';
    side.current = null;
    seconds.current = 0;
    flickerSeconds.current = 0;
    inside.current.clear();
    if (handLock.current === 'cut') handLock.current = null;
  };

  /** 光線や玉に使える手か（人差し指と中指を立てていて、L字ではない） */
  const pointing = (hand: HandInfo) => hand.visible && !!hand.indexTip && !hand.lCorner && twoFingersPointing(hand);

  /**
   * 消したあと、一覧（universe）が新しくなるまでは、次を消さない。
   * 同じフレームで2つ切ると、2回目が古い一覧から作り直して1回目を打ち消し、下書きが戻るなど食い違うため
   */
  const waiting = useRef(false);
  useEffect(() => {
    waiting.current = false;
  }, [universe]);

  const remove = (id: string) => {
    const index = universe.bodies.findIndex((b) => b.id === id);
    if (index <= 0 || waiting.current) return; // 主星は消せない
    waiting.current = true;
    onBodiesChange((current) => removeBody(current, id));
    if (selectedId === id) onSelect(universe.bodies[index - 1]?.id ?? null);
  };

  useFrame((_, delta) => {
    const root = anchor.current;
    if (!editing || !root) {
      if (phase.current !== 'idle') stop();
    } else if (phase.current === 'idle' || phase.current === 'charging') {
      // 人差し指と中指を立て続けている手（ためている途中の手を続けて使う）
      // パネルを出した手は使わない
      const keep = phase.current === 'charging' && side.current && side.current !== panelSide && pointing(hands[side.current]) ? side.current : null;
      const found = handLock.current ? null : (keep ?? SIDES.find((s) => s !== panelSide && pointing(hands[s])) ?? null);
      if (found) {
        if (found !== side.current) seconds.current = 0;
        side.current = found;
        phase.current = 'charging';
        seconds.current += delta;
        flickerSeconds.current = 0;
        if (seconds.current >= CUT_CHARGE_SECONDS) {
          phase.current = 'laser';
          inside.current.clear();
          handLock.current = 'cut';
        }
      } else if (phase.current === 'charging' && (flickerSeconds.current += delta) < FRAME_FLICKER_SECONDS) {
        // 一瞬途切れただけなら、数え直さずに待つ
      } else {
        stop();
      }
    } else if (phase.current === 'laser' && side.current) {
      const hand = hands[side.current];
      if (!pointing(hand) || !hand.indexDirection) {
        // 指をくずしたら（一瞬なら待つ）、光線を消す
        if ((flickerSeconds.current += delta) >= FRAME_FLICKER_SECONDS) stop();
      } else {
        flickerSeconds.current = 0;
        // 光線：指先から、指の向きに CUT_LASER_LENGTH_METERS（宇宙の置き場所の中の m）
        root.updateWorldMatrix(true, false);
        const t = hand.indexTip!;
        const d = hand.indexDirection;
        root.worldToLocal(start.current.set(t.x, t.y, t.z));
        root.worldToLocal(end.current.set(t.x + d.x * CUT_LASER_LENGTH_METERS, t.y + d.y * CUT_LASER_LENGTH_METERS, t.z + d.z * CUT_LASER_LENGTH_METERS));
        const segment = new THREE.Line3(start.current, end.current);
        const closest = new THREE.Vector3();
        impactAt.current = null;
        /** 光線が球（key で見分ける）を横切ったか調べ、横切ったら id の天体を消す。center がなければ見えていない */
        const check = (key: string, id: string, center: THREE.Vector3 | null, radius: number) => {
          if (!center) {
            inside.current.delete(key);
            return;
          }
          segment.closestPointToPoint(center, true, closest);
          const offset = closest.clone().sub(center); // 球の真ん中から光線への向き
          const hit = offset.length() < radius;
          // 当たっている所に火花を出す：光線が天体の表面に入る点（光線の始まりに近い側）
          if (hit) {
            const depth = Math.sqrt(Math.max(0, radius * radius - offset.lengthSq()));
            const dir = end.current.clone().sub(start.current).normalize();
            impactAt.current = closest.clone().addScaledVector(dir, -depth);
            burn(impactAt.current, center);
          }
          const entered = inside.current.get(key);
          if (hit && !entered) {
            inside.current.set(key, offset);
          } else if (!hit && entered) {
            inside.current.delete(key);
            // 入ったときと反対側へ抜けた：切った
            if (entered.dot(offset) < 0) {
              flashState.current = { at: center.clone(), radius, seconds: 0 };
              splash(center, radius);
              remove(id);
            }
          }
        };
        // 主星のほかの天体（一列の中の本物と、パネルの横の見本 SelectedPreview）
        for (const body of universe.bodies.slice(1)) {
          check(body.id, body.id, bodyCenterInRoom(body.id, draft, simRef), bodyViewRadius(body, body.id === draft?.id));
        }
        const preview = selectedPreviewNow();
        if (preview && universe.bodies.findIndex((b) => b.id === preview.id) > 0) {
          check(`preview:${preview.id}`, preview.id, root.worldToLocal(preview.center.clone()), preview.radius);
        } else {
          for (const key of inside.current.keys()) if (key.startsWith('preview:')) inside.current.delete(key);
        }
      }
    }

    // 見た目：ためている間は指先に光の玉がふくらみ、光線が出たら指先から伸びる。天体に当たると火花、切ると閃光
    if (phase.current !== 'laser') impactAt.current = null;
    if (!impactAt.current) lastScar.current = null;
    molten.update(delta);
    const time = performance.now() / 1000;
    for (const material of Object.values(materials)) material.uniforms.uTime.value = time;
    const hand = side.current ? hands[side.current] : null;
    const tip = hand?.indexTip && root
      ? (root.updateWorldMatrix(true, false), root.worldToLocal(new THREE.Vector3(hand.indexTip.x, hand.indexTip.y, hand.indexTip.z)))
      : null;
    if (charge.current) {
      charge.current.visible = phase.current === 'charging' && !!tip;
      if (charge.current.visible && tip) {
        const amount = Math.min(1, seconds.current / CUT_CHARGE_SECONDS);
        charge.current.position.copy(tip);
        // ためるほど大きく、速く脈打つ
        const pulse = 1 + 0.12 * Math.sin(time * (8 + 16 * amount));
        charge.current.scale.setScalar((0.004 + 0.008 * amount) * pulse);
        materials.orbGlow.uniforms.uOpacity.value = 0.4 + 0.6 * amount;
      }
    }
    const laserShown = phase.current === 'laser' && flickerSeconds.current === 0;
    if (beam.current) {
      beam.current.visible = laserShown;
      if (laserShown) {
        const dir = end.current.clone().sub(start.current);
        beam.current.position.copy(start.current).addScaledVector(dir, 0.5);
        beam.current.quaternion.setFromUnitVectors(Y_AXIS, dir.clone().normalize());
        beam.current.scale.set(1, dir.length(), 1);
      }
    }
    if (muzzle.current) {
      muzzle.current.visible = laserShown;
      if (laserShown) {
        muzzle.current.position.copy(start.current);
        muzzle.current.scale.setScalar(0.011 * (1 + 0.15 * Math.sin(time * 40)));
      }
    }
    if (impact.current) {
      const at = laserShown ? impactAt.current : null;
      impact.current.visible = !!at;
      if (at) {
        impact.current.position.copy(at);
        impact.current.scale.setScalar(0.012 * (0.8 + 0.4 * Math.random()));
      }
    }
    if (flash.current) {
      const f = flashState.current;
      if (f) f.seconds += delta;
      const active = !!f && f.seconds < FLASH_SECONDS;
      flash.current.visible = active;
      if (active && f) {
        const progress = f.seconds / FLASH_SECONDS;
        flash.current.position.copy(f.at);
        flash.current.scale.setScalar(Math.max(f.radius, 0.02) * (1 + 1.5 * progress));
        materials.flash.uniforms.uOpacity.value = 1 - progress;
      } else if (f) {
        flashState.current = null;
      }
    }
  });

  return (
    <group ref={anchor}>
      {/* ためている間の光の玉（白い芯と、まわりのにじんだ光） */}
      <group ref={charge} visible={false}>
        <mesh material={materials.orbCore}><sphereGeometry args={[0.55, 16, 12]} /></mesh>
        <mesh material={materials.orbGlow}><sphereGeometry args={[1.6, 20, 14]} /></mesh>
      </group>
      {/* 光線：白い芯と、外側のにじんだ光（長さ 1 の円柱を、指先から先端まで伸ばす） */}
      <group ref={beam} visible={false}>
        <mesh material={materials.beamCore}><cylinderGeometry args={[0.0015, 0.0015, 1, 10, 1, true]} /></mesh>
        <mesh material={materials.beamGlow}><cylinderGeometry args={[0.009, 0.009, 1, 16, 1, true]} /></mesh>
      </group>
      {/* 指先の光・天体に当たっている所の火花・切ったときの閃光 */}
      <mesh ref={muzzle} visible={false} material={materials.orbGlow}><sphereGeometry args={[1, 16, 12]} /></mesh>
      <mesh ref={impact} visible={false} material={materials.spark}><sphereGeometry args={[1, 12, 8]} /></mesh>
      <mesh ref={flash} visible={false} material={materials.flash}><sphereGeometry args={[1, 24, 16]} /></mesh>
      {/* 焼け跡・火の粉・マグマのしずく */}
      <primitive object={molten.mesh} />
    </group>
  );
}
