import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import type { BodyPattern, CelestialBody, Vec3 } from '../types';
import { EARTH_MASS, toMeters } from '../config';

export type BodyProps = {
  body: CelestialBody;
  position: Vec3;
  selected?: boolean;
  showLabel?: boolean;
  onSelect?: (body: CelestialBody) => void;
};

const starVertexShader = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vPosition;
  varying vec3 vViewDir;

  void main() {
    vPosition = position;
    vNormal = normalize(normalMatrix * normal);
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    vViewDir = normalize(-mvPosition.xyz);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const starFragmentShader = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColor;
  varying vec3 vNormal;
  varying vec3 vPosition;
  varying vec3 vViewDir;

  float hash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }

  float noise(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x),
          mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
      mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
          mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y),
      f.z
    );
  }

  float fbm(vec3 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = p * 2.05 + vec3(0.13, -0.17, 0.21);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 p = normalize(vPosition) * 4.5;
    float n1 = fbm(p + vec3(uTime * 0.25, -uTime * 0.18, uTime * 0.12));
    float n2 = fbm(p * 2.2 - vec3(uTime * 0.35));
    float plasma = smoothstep(0.25, 0.85, n1 * 0.65 + n2 * 0.35);

    float fresnel = pow(1.0 - max(dot(vNormal, vViewDir), 0.0), 2.2);
    vec3 hotCore = mix(uColor, vec3(1.0, 0.98, 0.92), 0.72);
    vec3 rimColor = uColor * 0.85;
    vec3 finalColor = mix(rimColor, hotCore, plasma);
    finalColor += uColor * fresnel * 0.9;

    gl_FragColor = vec4(finalColor * 2.35, 1.0);
  }
`;

const atmosphereVertexShader = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewDir;

  void main() {
    vNormal = normalize(normalMatrix * normal);
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    vViewDir = normalize(-mvPosition.xyz);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const atmosphereFragmentShader = /* glsl */ `
  uniform vec3 uColor;
  varying vec3 vNormal;
  varying vec3 vViewDir;

  void main() {
    float intensity = pow(0.68 - dot(vNormal, vViewDir), 3.2);
    vec3 glow = mix(uColor, vec3(0.75, 0.9, 1.0), 0.45);
    gl_FragColor = vec4(glow * 1.4, clamp(intensity, 0.0, 0.85));
  }
`;

function createPlanetTexture(
  hexColor: string,
  pattern: BodyPattern,
  seed: number,
  bodyId: string
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new THREE.CanvasTexture(canvas);

  const base = new THREE.Color(hexColor);
  const dark = base.clone().multiplyScalar(0.5);
  const light = base.clone().lerp(new THREE.Color('#ffffff'), 0.38);

  const baseGrad = ctx.createLinearGradient(0, 0, 0, canvas.height);
  baseGrad.addColorStop(0, `#${dark.getHexString()}`);
  baseGrad.addColorStop(0.5, `#${base.getHexString()}`);
  baseGrad.addColorStop(1, `#${dark.getHexString()}`);
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  if (pattern === 'stripe') {
    const bands = 14;
    const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
    for (let i = 0; i <= bands; i++) {
      const t = i / bands;
      const wave = Math.sin(i * 2.1 + seed * 10) * 0.5 + 0.5;
      const c = dark.clone().lerp(light, wave);
      grad.addColorStop(t, `#${c.getHexString()}`);
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    for (let i = 0; i < 90; i++) {
      const y = (((Math.sin(i * 12.9898 + seed) * 43758.5453) % 1) + 1) % 1 * canvas.height;
      const x = (((Math.cos(i * 78.233 + seed) * 29471.1234) % 1) + 1) % 1 * canvas.width;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.11)';
      ctx.beginPath();
      ctx.ellipse(x, y, 55 + (i % 6) * 20, 3 + (i % 3) * 2, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (pattern === 'spot') {
    const isEarthLike = bodyId === 'earth';
    for (let i = 0; i < 48; i++) {
      const rx = (((Math.sin(i * 19.13 + seed) * 19341.23) % 1) + 1) % 1;
      const ry = (((Math.cos(i * 47.71 + seed) * 83491.17) % 1) + 1) % 1;
      const x = rx * canvas.width;
      const y = ry * canvas.height;
      const r = 6 + (i % 5) * 5;

      if (isEarthLike) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(34, 197, 94, 0.42)' : 'rgba(255, 255, 255, 0.28)';
      } else {
        ctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.22)';
      }
      ctx.beginPath();
      ctx.ellipse(x, y, r * 1.35, r, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    for (let i = 0; i < 40; i++) {
      const y = (((Math.sin(i * 12.9898 + seed) * 43758.5453) % 1) + 1) % 1 * canvas.height;
      const x = (((Math.cos(i * 78.233 + seed) * 29471.1234) % 1) + 1) % 1 * canvas.width;
      ctx.fillStyle = 'rgba(255,255,255,0.05)';
      ctx.beginPath();
      ctx.ellipse(x, y, 45, 8, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function Body({
  body,
  position,
  selected = false,
  showLabel = true,
  onSelect,
}: BodyProps) {
  const meshRef = useRef<THREE.Mesh>(null);
  const [hovered, setHovered] = useState(false);
  const isStar = body.kind === 'star';

  const [x, y, z] = position;
  const posMeters: [number, number, number] = [
    toMeters(x),
    toMeters(y),
    toMeters(z),
  ];
  const radiusMeters = Math.max(toMeters(body.radius), 0.01);

  // シェーダーuniformはインスタンス固定にし、色変更時は値のみ更新
  const starUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(body.color) },
    }),
    []
  );

  const atmosphereUniforms = useMemo(
    () => ({
      uColor: { value: new THREE.Color(body.color) },
    }),
    []
  );

  useEffect(() => {
    starUniforms.uColor.value.set(body.color);
    atmosphereUniforms.uColor.value.set(body.color);
  }, [body.color, starUniforms, atmosphereUniforms]);

  const planetTexture = useMemo(() => {
    if (isStar) return null;
    return createPlanetTexture(body.color, body.pattern, body.radius, body.id);
  }, [isStar, body.color, body.pattern, body.radius, body.id]);

  // GPUメモリリーク防止
  useEffect(() => {
    return () => {
      planetTexture?.dispose();
    };
  }, [planetTexture]);

  useEffect(() => {
    document.body.style.cursor = hovered ? 'pointer' : 'auto';
    return () => {
      document.body.style.cursor = 'auto';
    };
  }, [hovered]);

  useFrame((_, delta) => {
    if (isStar) {
      starUniforms.uTime.value += delta;
    }
    if (meshRef.current) {
      meshRef.current.rotation.y += delta * (isStar ? 0.1 : 0.4);
    }
  });

  // 土星・天王星クラスの氷・ガス惑星にリングを付与
  const hasRing =
    !isStar &&
    (body.id === 'saturn' ||
      body.id === 'uranus' ||
      (body.pattern === 'stripe' && body.mass >= EARTH_MASS * 50 && body.id !== 'jupiter'));

  const ringTilt: [number, number, number] =
    body.id === 'uranus' ? [0.2, 0, Math.PI * 0.46] : [Math.PI * 0.37, 0.18, 0];

  return (
    <group position={posMeters}>
      {isStar ? (
        <>
          <mesh
            ref={meshRef}
            onClick={(e) => {
              e.stopPropagation();
              onSelect?.(body);
            }}
            onPointerOver={(e) => {
              e.stopPropagation();
              setHovered(true);
            }}
            onPointerOut={() => setHovered(false)}
          >
            <sphereGeometry args={[radiusMeters, 64, 64]} />
            <shaderMaterial
              vertexShader={starVertexShader}
              fragmentShader={starFragmentShader}
              uniforms={starUniforms}
              toneMapped={false}
            />
          </mesh>

          <mesh scale={1.18}>
            <sphereGeometry args={[radiusMeters, 32, 32]} />
            <meshBasicMaterial
              color={body.color}
              transparent
              opacity={0.28}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>

          <mesh scale={1.45}>
            <sphereGeometry args={[radiusMeters, 32, 32]} />
            <meshBasicMaterial
              color={body.color}
              transparent
              opacity={0.1}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>

          <pointLight
            color={body.color}
            intensity={4.2}
            distance={35}
            decay={1.2}
          />
        </>
      ) : (
        <>
          <mesh
            ref={meshRef}
            onClick={(e) => {
              e.stopPropagation();
              onSelect?.(body);
            }}
            onPointerOver={(e) => {
              e.stopPropagation();
              setHovered(true);
            }}
            onPointerOut={() => setHovered(false)}
          >
            <sphereGeometry args={[radiusMeters, 48, 48]} />
            <meshStandardMaterial
              map={planetTexture}
              roughness={0.62}
              metalness={0.08}
            />
          </mesh>

          <mesh scale={1.065}>
            <sphereGeometry args={[radiusMeters, 48, 48]} />
            <shaderMaterial
              vertexShader={atmosphereVertexShader}
              fragmentShader={atmosphereFragmentShader}
              uniforms={atmosphereUniforms}
              transparent
              blending={THREE.AdditiveBlending}
              side={THREE.FrontSide}
              depthWrite={false}
            />
          </mesh>

          {hasRing && (
            <mesh rotation={ringTilt}>
              <ringGeometry args={[radiusMeters * 1.35, radiusMeters * 2.15, 64]} />
              <meshStandardMaterial
                color={body.color}
                transparent
                opacity={body.id === 'uranus' ? 0.22 : 0.48}
                roughness={0.75}
                side={THREE.DoubleSide}
              />
            </mesh>
          )}
        </>
      )}

      {/* 選択・ホバー時のターゲットインジケーター */}
      {(selected || hovered) && (
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <ringGeometry args={[radiusMeters * 1.35, radiusMeters * 1.45, 48]} />
          <meshBasicMaterial
            color={selected ? '#38bdf8' : '#ffffff'}
            transparent
            opacity={0.85}
            side={THREE.DoubleSide}
          />
        </mesh>
      )}

      {/* 天体ラベル */}
      {(showLabel || selected || hovered) && (
        <Html
          position={[0, radiusMeters + 0.025, 0]}
          center
          distanceFactor={2.2}
          style={{ pointerEvents: 'none' }}
        >
          <div
            style={{
              padding: '2px 7px',
              borderRadius: '999px',
              fontSize: '11px',
              fontWeight: 600,
              whiteSpace: 'nowrap',
              color: selected ? '#0f172a' : '#f8fafc',
              background: selected
                ? 'rgba(56, 189, 248, 0.95)'
                : 'rgba(15, 23, 42, 0.68)',
              border: '1px solid rgba(255, 255, 255, 0.2)',
              backdropFilter: 'blur(4px)',
            }}
          >
            {body.name}
          </div>
        </Html>
      )}
    </group>
  );
}