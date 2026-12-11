import { useMemo } from 'react';
import { Color } from 'three';

const vertexShader = `
  varying vec3 surfacePosition;
  varying vec3 surfaceNormal;
  varying vec3 directionToEye;

  void main() {
    vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
    surfacePosition = position;
    surfaceNormal = normalMatrix * normal;
    directionToEye = -viewPosition.xyz;
    gl_Position = projectionMatrix * viewPosition;
  }
`;

const fragmentShader = `
  uniform vec3 starColor;
  varying vec3 surfacePosition;
  varying vec3 surfaceNormal;
  varying vec3 directionToEye;

  float gradientValue(vec3 cell) {
    vec3 p = fract(cell * 0.3183099 + vec3(0.1, 0.17, 0.31)) * 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }

  float surfaceNoise(vec3 point) {
    vec3 cell = floor(point);
    vec3 f = smoothstep(vec3(0.0), vec3(1.0), fract(point));
    vec2 lower = mix(
      vec2(gradientValue(cell), gradientValue(cell + vec3(0, 1, 0))),
      vec2(gradientValue(cell + vec3(1, 0, 0)), gradientValue(cell + vec3(1, 1, 0))), f.x);
    vec2 upper = mix(
      vec2(gradientValue(cell + vec3(0, 0, 1)), gradientValue(cell + vec3(0, 1, 1))),
      vec2(gradientValue(cell + vec3(1, 0, 1)), gradientValue(cell + vec3(1, 1, 1))), f.x);
    return mix(mix(lower.x, lower.y, f.y), mix(upper.x, upper.y, f.y), f.z);
  }

  void main() {
    float facing = max(0.0, dot(normalize(surfaceNormal), normalize(directionToEye)));
    float limbDarkening = 0.45 + 0.55 * pow(facing, 0.55);
    float detail = 1.0 - smoothstep(0.025, 0.08, length(fwidth(surfacePosition)));
    float granules = surfaceNoise(surfacePosition * 16.0) - 0.5;
    float mottling = surfaceNoise(surfacePosition * 5.0) - 0.5;
    vec3 color = mix(starColor, vec3(1.0), 0.5 * facing) * limbDarkening;
    gl_FragColor = vec4(color * (1.0 + 0.2 * mottling + 0.24 * granules * detail), 1.0);
    #include <colorspace_fragment>
  }
`;

export function StarSurfaceMaterial({ color }: { color: string }) {
  const uniforms = useMemo(() => ({ starColor: { value: new Color(color) } }), [color]);

  return <shaderMaterial vertexShader={vertexShader} fragmentShader={fragmentShader} uniforms={uniforms} toneMapped={false} />;
}
