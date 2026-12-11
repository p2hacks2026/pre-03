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
    float radius = length(glowUv * 2.0 - 1.0);
    float inner = smoothstep(0.34, 0.56, radius);
    float outer = 1.0 - smoothstep(0.55, 1.0, radius);
    gl_FragColor = vec4(mix(glowColor, vec3(1.0), 0.28), 0.48 * inner * outer);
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
