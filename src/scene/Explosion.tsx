import { useFrame } from '@react-three/fiber';
import { memo, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { toMeters } from '../config';
import type { Vec3 } from '../types';
import { HotParticles, NOISE_GLSL, randomDirection } from './heat';

/** 全部が消えるまでの秒数（終わったら onComplete） */
const DURATION_SECONDS = 2.6;
/** 火の玉の大きさ（m）：はじめ → いちばん広がったとき */
const START_RADIUS = toMeters(0.04);
const END_RADIUS = toMeters(0.75);
/** はじめの白い閃光が消えるまでの秒数 */
const FLASH_SECONDS = 0.25;
/** 衝撃波の輪が広がって消えるまでの秒数 */
const SHOCK_SECONDS = 1.1;
/** 飛び散る破片の数（スマホでも重くならない数） */
const DEBRIS_COUNT = 90;
/** 細かく速く飛ぶ火花の数 */
const SPARK_COUNT = 70;

const SPHERE = new THREE.SphereGeometry(1, 24, 16);
const RING = new THREE.RingGeometry(0.9, 1, 64).rotateX(-Math.PI / 2);

/** 光を足し合わせて描く材質の共通の設定 */
const additive = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false } as const;

/**
 * 火の玉の材質。ノイズで炎のゆらぎを作り、真ん中ほど熱く（白〜黄）、ふちと時間がたつほど冷える（オレンジ〜赤〜消える）
 */
function fireballMaterial() {
  return new THREE.ShaderMaterial({
    ...additive,
    uniforms: { uProgress: { value: 0 }, uTime: { value: 0 }, uSeed: { value: Math.random() * 100 } },
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vView;
      varying vec3 vLocal;
      void main() {
        vLocal = position;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vView = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uProgress;
      uniform float uTime;
      uniform float uSeed;
      varying vec3 vNormal;
      varying vec3 vView;
      varying vec3 vLocal;
      ${NOISE_GLSL}
      vec3 heat(float h) {
        vec3 c = mix(vec3(0.0), vec3(0.6, 0.06, 0.01), smoothstep(0.0, 0.25, h));
        c = mix(c, vec3(1.3, 0.42, 0.05), smoothstep(0.2, 0.5, h));
        c = mix(c, vec3(1.9, 1.3, 0.4), smoothstep(0.5, 0.8, h));
        return mix(c, vec3(2.4, 2.2, 1.9), smoothstep(0.85, 1.0, h));
      }
      void main() {
        float facing = abs(dot(normalize(vNormal), normalize(vView)));
        // 炎のゆらぎ：外へ流れていくノイズ
        float n = fbm3(vLocal * 2.6 + vec3(0.0, -uTime * 0.9, uSeed) - normalize(vLocal) * uTime * 0.6);
        // 時間がたつほどノイズを強くして、炎がちぎれていくようにする
        float h = facing * (1.3 - uProgress * 1.15) + (n - 0.5) * (0.9 + uProgress * 0.9);
        h *= 1.0 - smoothstep(0.55, 1.0, uProgress);
        float a = smoothstep(0.02 + uProgress * 0.15, 0.35, h) * pow(facing, 0.7);
        gl_FragColor = vec4(heat(clamp(h, 0.0, 1.0)), clamp(a, 0.0, 1.0));
      }`,
  });
}

type ExplosionProps = {
  position: Vec3;
  onComplete: () => void;
};

/**
 * 衝突地点の爆発。白い閃光 → 炎がゆらぐ火の玉が広がって冷える・衝撃波の輪・白熱して飛び散り冷えていく破片。
 * 2 秒で全部消えて onComplete を呼ぶ
 */
export const Explosion = memo(function Explosion({ position: [x, y, z], onComplete }: ExplosionProps) {
  const flash = useRef<THREE.Mesh>(null);
  const fireball = useRef<THREE.Mesh>(null);
  const shock = useRef<THREE.Mesh>(null);
  const shock2 = useRef<THREE.Mesh>(null);
  const elapsed = useRef(0);
  const done = useRef(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const metersPosition = useMemo<[number, number, number]>(
    () => [toMeters(x), toMeters(y), toMeters(z)],
    [x, y, z],
  );

  const parts = useMemo(() => {
    const debris = new HotParticles(DEBRIS_COUNT + SPARK_COUNT, 6);
    // 破片：真ん中から、ばらばらの向きと速さで飛び散る（大きい破片ほどゆっくり）
    for (let i = 0; i < DEBRIS_COUNT; i++) {
      const dir = randomDirection(new THREE.Vector3());
      const big = Math.random() ** 2;
      debris.spawn({
        position: dir.clone().multiplyScalar(START_RADIUS * 0.5),
        velocity: dir.multiplyScalar((END_RADIUS / 0.6) * (0.5 + 1.1 * (1 - big)) * (0.6 + 0.4 * Math.random())),
        life: 0.9 + 1.0 * Math.random(),
        size: toMeters(0.006 + 0.02 * big),
        drag: 0.25,
      });
    }
    // 火花：小さく速く、遠くまで飛んで消える
    for (let i = 0; i < SPARK_COUNT; i++) {
      const dir = randomDirection(new THREE.Vector3());
      debris.spawn({
        position: dir.clone().multiplyScalar(START_RADIUS * 0.3),
        velocity: dir.multiplyScalar((END_RADIUS / 0.35) * (0.7 + 0.6 * Math.random())),
        life: 0.5 + 0.7 * Math.random(),
        size: toMeters(0.003 + 0.004 * Math.random()),
        drag: 0.4,
      });
    }
    return {
      debris,
      flash: new THREE.MeshBasicMaterial({ ...additive, color: new THREE.Color(3, 2.7, 2.2) }),
      fire: fireballMaterial(),
      shock: new THREE.MeshBasicMaterial({ ...additive, color: new THREE.Color(1.8, 0.95, 0.35), side: THREE.DoubleSide }),
      shock2: new THREE.MeshBasicMaterial({ ...additive, color: new THREE.Color(1.2, 0.5, 0.2), side: THREE.DoubleSide }),
    };
  }, []);
  useEffect(() => () => {
    parts.debris.dispose();
    parts.flash.dispose();
    parts.fire.dispose();
    parts.shock.dispose();
    parts.shock2.dispose();
  }, [parts]);

  useFrame((_, delta) => {
    if (done.current) return;
    elapsed.current += delta;
    const t = elapsed.current;
    const progress = Math.min(t / DURATION_SECONDS, 1);

    // 閃光：一瞬で広がって消える
    if (flash.current) {
      const f = Math.min(t / FLASH_SECONDS, 1);
      flash.current.visible = f < 1;
      flash.current.scale.setScalar(START_RADIUS + END_RADIUS * 0.6 * f);
      parts.flash.opacity = (1 - f) ** 2;
    }
    // 火の玉：はじめ速く、だんだんゆっくり広がる
    if (fireball.current) {
      const grow = Math.min(t / (DURATION_SECONDS * 0.75), 1);
      fireball.current.scale.setScalar(START_RADIUS + (END_RADIUS - START_RADIUS) * (1 - (1 - grow) ** 3));
      fireball.current.rotation.y += delta * 0.4;
      parts.fire.uniforms.uProgress.value = progress;
      parts.fire.uniforms.uTime.value = t;
    }
    // 衝撃波：公転の面に沿って、薄い輪が速く広がる
    if (shock.current) {
      const s = Math.min(t / SHOCK_SECONDS, 1);
      shock.current.visible = s < 1;
      shock.current.scale.setScalar(START_RADIUS + END_RADIUS * 1.6 * (1 - (1 - s) ** 2));
      parts.shock.opacity = 0.8 * (1 - s) ** 1.5;
    }
    // 2つ目の衝撃波：少し遅れて、斜めの面に広がる
    if (shock2.current) {
      const s = Math.min(Math.max(0, t - 0.08) / (SHOCK_SECONDS * 1.2), 1);
      shock2.current.visible = s > 0 && s < 1;
      shock2.current.scale.setScalar(START_RADIUS + END_RADIUS * 1.3 * (1 - (1 - s) ** 2));
      parts.shock2.opacity = 0.6 * (1 - s) ** 1.5;
    }
    parts.debris.update(delta);

    if (progress >= 1) {
      done.current = true;
      if (fireball.current) fireball.current.visible = false;
      parts.debris.mesh.visible = false;
      onCompleteRef.current();
    }
  });

  return (
    <group position={metersPosition}>
      <mesh ref={fireball} geometry={SPHERE} material={parts.fire} scale={START_RADIUS} />
      <mesh ref={flash} geometry={SPHERE} material={parts.flash} scale={START_RADIUS} />
      <mesh ref={shock} geometry={RING} material={parts.shock} scale={START_RADIUS} />
      <mesh ref={shock2} geometry={RING} material={parts.shock2} scale={START_RADIUS} rotation={[0.9, 0, 0.5]} visible={false} />
      <primitive object={parts.debris.mesh} />
    </group>
  );
});
