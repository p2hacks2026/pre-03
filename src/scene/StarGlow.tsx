import { useMemo } from 'react';
import { AdditiveBlending, Color } from 'three';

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
  varying vec2 glowUv;

  void main() {
    vec2 centered = glowUv * 2.0 - 1.0;
    float radius = length(centered);
    if (radius < 0.47 || radius >= 1.0) discard;

    float angle = atan(centered.y, centered.x);
    float streams = 0.5 + 0.23 * sin(3.0 * angle + 0.6)
      + 0.15 * sin(7.0 * angle - 1.6)
      + 0.08 * sin(17.0 * angle + 0.7 * sin(5.0 * angle));
    float outsideLimb = max(0.0, radius - 0.55);
    float brightRim = 0.33 * exp(-outsideLimb * 24.0);
    float corona = (0.06 + 0.17 * streams) * exp(-outsideLimb * mix(13.0, 5.5, streams));
    float opacity = (brightRim + corona) * smoothstep(0.47, 0.55, radius)
      * (1.0 - smoothstep(0.90, 1.0, radius));
    vec3 color = mix(glowColor, vec3(1.0), 0.48 * exp(-outsideLimb * 12.0));
    gl_FragColor = vec4(color, opacity);
    #include <colorspace_fragment>
  }
`;

const ignoreRaycast = () => {};

export function StarGlow({ color }: { color: string }) {
  const uniforms = useMemo(() => ({ glowColor: { value: new Color(color) } }), [color]);

  return (
    <mesh raycast={ignoreRaycast}>
      <planeGeometry args={[3.6, 3.6]} />
      <shaderMaterial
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
