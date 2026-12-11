import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { AdditiveBlending, DoubleSide, DynamicDrawUsage, type BufferAttribute, type Mesh, type MeshBasicMaterial, type ShaderMaterial } from 'three';

const convergenceSeconds = 2.1;
const holdSeconds = 0.45;
const expansionSeconds = 2.15;
const expansionStart = convergenceSeconds + holdSeconds;
const duration = expansionStart + expansionSeconds;

const rayCount = 640;
const sections = [0, 0.4, 1] as const;
const verticesPerRay = sections.length * 2;
const goldenAngle = Math.PI * (3 - Math.sqrt(5));
const rays = Array.from({ length: rayCount }, (_, index) => {
  const angle = index * goldenAngle;
  const prominent = index % 5 === 0;
  return {
    x: Math.cos(angle),
    y: Math.sin(angle),
    z: 0.28 * Math.sin(index * 1.73),
    distance: 0.6 + 0.75 * (0.5 + 0.5 * Math.sin(index * 3.13)),
    delay: 0.58 * (0.5 + 0.5 * Math.cos(index * 2.73)),
    length: (prominent ? 0.17 : 0.04) + 0.15 * (0.5 + 0.5 * Math.sin(index * 4.3)),
    brightness: (prominent ? 0.62 : 0.19) + 0.32 * (0.5 + 0.5 * Math.cos(index * 1.29)),
    burstEase: 3 + 2 * (0.5 + 0.5 * Math.cos(index * 4.17)),
    tipWidth: (prominent ? 0.0025 : 0.00045) + (prominent ? 0.003 : 0.0015) * (0.5 + 0.5 * Math.cos(index * 2.09)),
  };
});
const ribbonIndices = new Uint16Array(rayCount * (sections.length - 1) * 6);
for (let ray = 0; ray < rayCount; ray++) {
  for (let section = 0; section < sections.length - 1; section++) {
    const vertex = ray * verticesPerRay + section * 2;
    ribbonIndices.set([vertex, vertex + 1, vertex + 2, vertex + 1, vertex + 3, vertex + 2],
      (ray * (sections.length - 1) + section) * 6);
  }
}

const glowVertex = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const glowFragment = `
  varying vec2 vUv;
  uniform float brightness;
  void main() {
    float distanceFromCenter = length(vUv * 2.0 - 1.0);
    float glow = pow(1.0 - smoothstep(0.0, 1.0, distanceFromCenter), 3.0);
    gl_FragColor = vec4(vec3(1.0), glow * brightness);
  }
`;

function convergenceProgress(progress: number) {
  const drift = Math.min(1, progress / 0.55);
  return 0.3 * drift ** 2 * (3 - 2 * drift) + 0.7 * progress ** 4;
}

function expansionProgress(progress: number, ease: number) {
  return 1 - (1 - progress) ** ease;
}

export function BigBangEffect({ radius, onComplete }: { radius: number; onComplete: () => void }) {
  const positions = useMemo(() => new Float32Array(rayCount * verticesPerRay * 3), []);
  const colors = useMemo(() => new Float32Array(rayCount * verticesPerRay * 3), []);
  const glow = useMemo(() => ({ brightness: { value: 0 } }), []);
  const glowMaterial = useRef<ShaderMaterial>(null);
  const wave = useRef<Mesh>(null);
  const waveMaterial = useRef<MeshBasicMaterial>(null);
  const positionAttribute = useRef<BufferAttribute>(null);
  const colorAttribute = useRef<BufferAttribute>(null);
  const elapsed = useRef(0);
  const finished = useRef(false);

  useEffect(() => {
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = window.setTimeout(onComplete, 0);
    return () => window.clearTimeout(timer);
  }, [onComplete]);

  useFrame((_, delta) => {
    if (finished.current || !positionAttribute.current || !colorAttribute.current || !glowMaterial.current) return;
    elapsed.current += delta;
    const time = elapsed.current;
    if (time >= duration) {
      finished.current = true;
      onComplete();
      return;
    }

    const expanding = time >= expansionStart;
    const spread = expanding ? (time - expansionStart) / expansionSeconds : 0;
    const waveProgress = Math.min(1, Math.max(0, (time - expansionStart) / 0.85));
    glowMaterial.current.uniforms.brightness.value = time < convergenceSeconds
      ? 0.7 * (time / convergenceSeconds) ** 5
      : time < expansionStart
        ? 0.7 + 0.3 * (time - convergenceSeconds) / holdSeconds
        : 1.7 * (1 - spread) ** 5;
    if (wave.current && waveMaterial.current) {
      wave.current.visible = waveProgress > 0 && waveProgress < 1;
      wave.current.scale.setScalar(0.04 + 1.22 * (1 - (1 - waveProgress) ** 2));
      waveMaterial.current.opacity = 0.48 * (1 - waveProgress) ** 2;
    }

    rays.forEach((ray, index) => {
      const gather = Math.min(1, Math.max(0, (time - ray.delay) / (convergenceSeconds - ray.delay)));
      const motion = expanding ? expansionProgress(spread, ray.burstEase) : convergenceProgress(gather);
      const earlierMotion = expanding
        ? expansionProgress(Math.max(0, spread - ray.length * 0.45), ray.burstEase)
        : convergenceProgress(Math.max(0, gather - ray.length * 0.45));
      const head = ray.distance * (expanding ? motion : 1 - motion);
      // 尾を少し前の位置に置くと、加速時は光の筋が伸び、減速時は短くなる。
      const tail = ray.distance * (expanding ? earlierMotion : 1 - earlierMotion);
      const light = ray.brightness * (expanding
        ? (1 - spread) ** 0.8
        : Math.min(1, Math.max(0, (time - ray.delay) / 0.16)) * (1 - gather) ** 0.1);
      for (let section = 0; section < sections.length; section++) {
        const along = sections[section];
        const distance = head + (tail - head) * along;
        const { x, y, z } = ray;
        const halfWidth = ray.tipWidth * (1 - 0.96 * along) * Math.min(1, distance * 12);
        const offset = (index * verticesPerRay + section * 2) * 3;
        positions[offset] = x * distance - y * halfWidth;
        positions[offset + 1] = y * distance + x * halfWidth;
        positions[offset + 2] = z * distance;
        positions[offset + 3] = x * distance + y * halfWidth;
        positions[offset + 4] = y * distance - x * halfWidth;
        positions[offset + 5] = z * distance;
        colors.fill(light * (1 - 0.94 * along), offset, offset + 6);
      }
    });

    positionAttribute.current.needsUpdate = true;
    colorAttribute.current.needsUpdate = true;
  });

  return (
    <group scale={radius}>
      <mesh frustumCulled={false}>
        <bufferGeometry>
          <bufferAttribute attach="index" args={[ribbonIndices, 1]} />
          <bufferAttribute ref={positionAttribute} attach="attributes-position" args={[positions, 3]} usage={DynamicDrawUsage} />
          <bufferAttribute ref={colorAttribute} attach="attributes-color" args={[colors, 3]} usage={DynamicDrawUsage} />
        </bufferGeometry>
        <meshBasicMaterial vertexColors side={DoubleSide} transparent forceSinglePass blending={AdditiveBlending}
          depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh>
        <planeGeometry args={[0.46, 0.46]} />
        <shaderMaterial ref={glowMaterial} vertexShader={glowVertex} fragmentShader={glowFragment} uniforms={glow}
          transparent blending={AdditiveBlending} depthWrite={false} />
      </mesh>
      <mesh ref={wave} visible={false}>
        <ringGeometry args={[0.99, 1, 96]} />
        <meshBasicMaterial ref={waveMaterial} color="#fff" transparent blending={AdditiveBlending} depthWrite={false} toneMapped={false} />
      </mesh>
    </group>
  );
}
