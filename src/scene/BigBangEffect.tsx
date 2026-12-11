import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { AdditiveBlending, DynamicDrawUsage, type BufferAttribute, type ShaderMaterial } from 'three';

const convergenceSeconds = 1.8;
const flashSeconds = 0.18;
const expansionSeconds = 1.5;
const expansionStart = convergenceSeconds + flashSeconds;
const duration = expansionStart + expansionSeconds;

const rays = Array.from({ length: 128 }, (_, index) => {
  const angle = (index + 0.38 * Math.sin(index * 2.41)) * Math.PI * 2 / 128;
  return {
    x: Math.cos(angle),
    y: Math.sin(angle),
    z: 0.22 * Math.sin(index * 1.73),
    distance: 0.88 + 0.36 * (0.5 + 0.5 * Math.sin(index * 3.13)),
    delay: 0.34 * (0.5 + 0.5 * Math.cos(index * 2.73)),
    length: 0.06 + 0.14 * (0.5 + 0.5 * Math.sin(index * 4.3)),
    brightness: 0.45 + 0.55 * (0.5 + 0.5 * Math.cos(index * 1.29)),
  };
});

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

export function BigBangEffect({ radius, onComplete }: { radius: number; onComplete: () => void }) {
  const positions = useMemo(() => new Float32Array(rays.length * 6), []);
  const colors = useMemo(() => new Float32Array(rays.length * 6), []);
  const glow = useMemo(() => ({ brightness: { value: 0 } }), []);
  const glowMaterial = useRef<ShaderMaterial>(null);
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
    glowMaterial.current.uniforms.brightness.value = time < convergenceSeconds
      ? 0.7 * (time / convergenceSeconds) ** 5
      : time < expansionStart
        ? 1
        : (1 - spread) ** 5;

    rays.forEach((ray, index) => {
      const gather = Math.min(1, Math.max(0, (time - ray.delay) / (convergenceSeconds - ray.delay)));
      const head = expanding
        ? ray.distance * (1 - (1 - spread) ** 2.2)
        : 0.006 + ray.distance * (1 - gather ** 1.4);
      const tail = expanding
        ? Math.max(0, head - ray.length * (0.4 + spread))
        : head + ray.length * (1 - gather) ** 0.55;
      const light = ray.brightness * (expanding
        ? (1 - spread) ** 0.8
        : Math.min(1, Math.max(0, (time - ray.delay) / 0.16)) * (1 - gather) ** 0.1);
      const offset = index * 6;
      positions[offset] = ray.x * head;
      positions[offset + 1] = ray.y * head;
      positions[offset + 2] = ray.z * head;
      positions[offset + 3] = ray.x * tail;
      positions[offset + 4] = ray.y * tail;
      positions[offset + 5] = ray.z * tail;
      colors.fill(light, offset, offset + 3);
      colors.fill(light * 0.12, offset + 3, offset + 6);
    });

    positionAttribute.current.needsUpdate = true;
    colorAttribute.current.needsUpdate = true;
  });

  return (
    <group scale={radius}>
      <lineSegments frustumCulled={false}>
        <bufferGeometry>
          <bufferAttribute ref={positionAttribute} attach="attributes-position" args={[positions, 3]} usage={DynamicDrawUsage} />
          <bufferAttribute ref={colorAttribute} attach="attributes-color" args={[colors, 3]} usage={DynamicDrawUsage} />
        </bufferGeometry>
        <lineBasicMaterial vertexColors transparent blending={AdditiveBlending} depthWrite={false} toneMapped={false} />
      </lineSegments>
      <mesh>
        <planeGeometry args={[0.32, 0.32]} />
        <shaderMaterial ref={glowMaterial} vertexShader={glowVertex} fragmentShader={glowFragment} uniforms={glow}
          transparent blending={AdditiveBlending} depthWrite={false} />
      </mesh>
    </group>
  );
}
