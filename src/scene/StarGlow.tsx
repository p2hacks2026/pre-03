import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import { AdditiveBlending, Color, type ShaderMaterial } from 'three';

const glowRadius = 2.4;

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

  void main() {
    vec2 centered = glowUv * 2.0 - 1.0;
    float radius = length(centered) * ${glowRadius};
    if (radius < 0.85 || radius >= ${glowRadius}) discard;

    float angle = atan(centered.y, centered.x);
    float streams = 0.5 + 0.23 * sin(3.0 * angle + 0.6)
      + 0.15 * sin(7.0 * angle - 1.6)
      + 0.08 * sin(17.0 * angle + 0.7 * sin(5.0 * angle));
    float outsideLimb = max(0.0, radius - 1.0);
    float curl = 0.19 * sin(5.0 * angle + 7.0 * outsideLimb - 1.6 * elapsed);
    float filaments = pow(0.5 + 0.5 * sin(13.0 * (angle + curl) - 7.0 * outsideLimb), 4.0);
    float outwardPulse = 0.5 + 0.5 * sin(12.0 * outsideLimb - 4.2 * elapsed + 3.0 * angle);
    float flames = 0.36 * filaments * (0.32 + 0.68 * outwardPulse)
      * smoothstep(0.01, 0.16, outsideLimb) * exp(-outsideLimb * mix(4.8, 1.9, streams));
    float brightRim = 0.42 * exp(-outsideLimb * 13.3);
    float corona = (0.08 + 0.21 * streams) * exp(-outsideLimb * mix(5.0, 2.0, streams));
    float opacity = (brightRim + corona + flames) * smoothstep(0.85, 1.0, radius)
      * (1.0 - smoothstep(2.0, ${glowRadius}, radius));
    vec3 color = mix(glowColor, vec3(1.0), 0.48 * exp(-outsideLimb * 6.7));
    gl_FragColor = vec4(color, opacity);
    #include <colorspace_fragment>
  }
`;

const ignoreRaycast = () => {};

export function StarGlow({ color }: { color: string }) {
  const material = useRef<ShaderMaterial>(null);
  const uniforms = useMemo(() => ({ glowColor: { value: new Color() }, elapsed: { value: 0 } }), []);

  useFrame(({ clock }) => {
    if (material.current) material.current.uniforms.elapsed.value = clock.elapsedTime;
  });

  useLayoutEffect(() => {
    uniforms.glowColor.value.set(color);
    if (material.current) material.current.uniformsNeedUpdate = true;
  }, [color, uniforms]);

  return (
    <mesh raycast={ignoreRaycast}>
      <planeGeometry args={[glowRadius * 2, glowRadius * 2]} />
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
