import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { AdditiveBlending, Color, type ShaderMaterial } from 'three';

const vertexShader = `
  varying vec2 glowUv;

  void main() {
    glowUv = uv;
    vec4 center = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    vec2 scale = vec2(length(modelViewMatrix[0].xyz), length(modelViewMatrix[1].xyz));
    gl_Position = projectionMatrix * (center + vec4(position.xy * scale, 0.0, 0.0));
  }
`;

const fragmentShader = `
  uniform vec3 glowColor;
  uniform float elapsed;
  varying vec2 glowUv;

  float flare(float angle, float distance, float heading, float reach, float bend) {
    float along = distance / reach;
    float offset = angle - heading - bend * along * along;
    float envelope = 1.0 - smoothstep(0.12, 1.0, along);
    float plume = exp(-(1.0 - cos(offset)) * mix(34.0, 160.0, min(1.0, along)));
    return plume * envelope;
  }

  void main() {
    vec2 centered = glowUv * 2.0 - 1.0;
    float radius = length(centered);
    if (radius < 0.34 || radius >= 1.0) discard;

    float angle = atan(centered.y, centered.x);
    float outsideLimb = max(0.0, radius - 0.42);
    float streams = 0.5 + 0.23 * sin(3.0 * angle + 0.6)
      + 0.15 * sin(7.0 * angle - 1.6)
      + 0.08 * sin(17.0 * angle + 0.7 * sin(5.0 * angle + elapsed * 0.7));
    float brightRim = 0.63 * exp(-outsideLimb * 20.0);
    float corona = (0.07 + 0.22 * streams) * exp(-outsideLimb * mix(12.0, 5.0, streams));
    float flares = 0.92 * flare(angle, outsideLimb, 0.48, 0.48 + 0.07 * sin(elapsed * 1.8), 0.46)
      + 0.75 * flare(angle, outsideLimb, 2.72, 0.35 + 0.06 * sin(elapsed * 2.3 + 1.0), -0.40)
      + 0.65 * flare(angle, outsideLimb, -1.46, 0.31 + 0.05 * sin(elapsed * 1.4 + 2.0), 0.32);
    float opacity = min(1.0, brightRim + corona + flares) * smoothstep(0.34, 0.42, radius)
      * (1.0 - smoothstep(0.90, 1.0, radius));
    vec3 flameColor = mix(vec3(1.0, 0.13, 0.02), vec3(1.0, 0.94, 0.74), exp(-outsideLimb * 9.0));
    vec3 color = mix(flameColor, glowColor, 0.23 * (1.0 - min(1.0, flares)));
    gl_FragColor = vec4(color, opacity);
    #include <colorspace_fragment>
  }
`;

const ignoreRaycast = () => {};

export function StarGlow({ color }: { color: string }) {
  const material = useRef<ShaderMaterial>(null);
  const uniforms = useMemo(() => ({ glowColor: { value: new Color(color) }, elapsed: { value: 0 } }), [color]);

  useFrame(({ clock }) => {
    if (material.current) material.current.uniforms.elapsed.value = clock.elapsedTime;
  });

  return (
    <mesh raycast={ignoreRaycast}>
      <planeGeometry args={[4.8, 4.8]} />
      <shaderMaterial
        ref={material}
        vertexShader={vertexShader}
        fragmentShader={fragmentShader}
        uniforms={uniforms}
        transparent
        blending={AdditiveBlending}
        depthWrite={false}
        toneMapped={false}
      />
    </mesh>
  );
}
