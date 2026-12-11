import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { AdditiveBlending, DynamicDrawUsage, type BufferAttribute, type Mesh, type MeshBasicMaterial, type ShaderMaterial } from 'three';

const convergenceSeconds = 2.1;
const flashSeconds = 0.15;
const expansionSeconds = 1.75;
const expansionStart = convergenceSeconds + flashSeconds;
const duration = expansionStart + expansionSeconds;

const rayCount = 640;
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
    speed: 1.4 + 1.5 * (0.5 + 0.5 * Math.cos(index * 4.17)),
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
    const flash = Math.min(1, Math.max(0, (time - convergenceSeconds) / 0.7));
    glowMaterial.current.uniforms.brightness.value = time < convergenceSeconds
      ? 0.7 * (time / convergenceSeconds) ** 5
      : time < expansionStart
        ? 1.7
        : (1 - spread) ** 5;
    if (wave.current && waveMaterial.current) {
      wave.current.visible = flash > 0 && flash < 1;
      wave.current.scale.setScalar(0.04 + 1.22 * (1 - (1 - flash) ** 2));
      waveMaterial.current.opacity = 0.48 * (1 - flash) ** 2;
    }

    rays.forEach((ray, index) => {
      const gather = Math.min(1, Math.max(0, (time - ray.delay) / (convergenceSeconds - ray.delay)));
      const head = expanding
        ? ray.distance * (1 - (1 - spread) ** ray.speed)
        : 0.006 + ray.distance * (1 - gather ** 1.4);
      const tail = expanding
        ? Math.max(0, head - ray.length * (0.5 + spread))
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
