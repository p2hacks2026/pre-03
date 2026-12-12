import { useLayoutEffect, useMemo, useRef } from 'react';
import { Color, type ShaderMaterial, type Texture } from 'three';

const vertexShader = `
  varying vec3 surfacePosition;
  varying vec3 surfaceNormal;
  varying vec3 directionToEye;
  varying vec2 surfaceUv;

  void main() {
    vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
    surfacePosition = position;
    surfaceNormal = normalMatrix * normal;
    directionToEye = -viewPosition.xyz;
    surfaceUv = uv;
    gl_Position = projectionMatrix * viewPosition;
  }
`;

const fragmentShader = `
  uniform vec3 starColor;
  uniform sampler2D surfaceMap;
  uniform bool hasSurfaceMap;
  varying vec3 surfacePosition;
  varying vec3 surfaceNormal;
  varying vec3 directionToEye;
  varying vec2 surfaceUv;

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
    vec3 color = hasSurfaceMap
      ? texture2D(surfaceMap, surfaceUv).rgb
      : mix(starColor, vec3(1.0), 0.5 * facing);
    color *= limbDarkening;
    gl_FragColor = vec4(color * (1.0 + 0.2 * mottling + 0.24 * granules * detail), 1.0);
    #include <colorspace_fragment>
  }
`;

export function StarSurfaceMaterial({ color, map }: { color: string; map: Texture | null }) {
  const material = useRef<ShaderMaterial>(null);
  const uniforms = useMemo(() => ({
    starColor: { value: new Color() },
    surfaceMap: { value: null as Texture | null },
    hasSurfaceMap: { value: false },
  }), []);

  useLayoutEffect(() => {
    const shader = material.current;
    if (!shader) return;
    uniforms.starColor.value.set(color);
    // R3F は uniform の入れ物をコピーするため、参照の差し替えは材質側の value に反映する。
    shader.uniforms.surfaceMap.value = map;
    shader.uniforms.hasSurfaceMap.value = map !== null;
    shader.uniformsNeedUpdate = true;
  }, [color, map, uniforms]);

  return (
    <shaderMaterial ref={material} vertexShader={vertexShader} fragmentShader={fragmentShader}
      uniforms={uniforms} toneMapped={false} />
  );
}
