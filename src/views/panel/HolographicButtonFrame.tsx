import { useMemo } from 'react';
import { Color } from 'three';

const MODEL_HEIGHT = 62;
const PADDING = 24;
export const HOLOGRAPHIC_CORNER_RATIO = 14 / MODEL_HEIGHT;

const vertexShader = /* glsl */ `
  varying vec2 frameUv;

  void main() {
    frameUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  uniform vec2 frameSize;
  uniform vec2 planeSize;
  uniform float radius;
  uniform vec3 glowColor;
  uniform float intensity;
  varying vec2 frameUv;

  void main() {
    vec2 position = (frameUv - 0.5) * planeSize;
    vec2 corner = abs(position) - (frameSize * 0.5 - radius);
    float signedDistance = length(max(corner, 0.0))
      + min(max(corner.x, corner.y), 0.0) - radius;
    float distanceToEdge = abs(signedDistance);
    float antialias = max(fwidth(signedDistance) * 0.65, 0.001);
    float core = 1.0 - smoothstep(0.8 - antialias, 0.8 + antialias, distanceToEdge);

    float closeGlow = exp(-pow(distanceToEdge / 3.8, 2.0));
    float mist = exp(-pow(distanceToEdge / 11.0, 2.0));
    float variation = 0.88 + 0.12 * sin(position.x * 0.12 + position.y * 0.17);
    float halo = (closeGlow * 0.5 + mist * 0.28 * variation)
      * (1.0 - smoothstep(17.0, 23.0, distanceToEdge));

    gl_FragColor = vec4(mix(glowColor, vec3(1.0), core), intensity * (core + halo * (1.0 - core)));
    #include <colorspace_fragment>
  }
`;

/** 添付モデルの発光枠を、パネル上のボタンの大きさ（m）に合わせて描く。 */
export function HolographicButtonFrame({ width, height, color, intensity }: {
  width: number;
  height: number;
  color: string;
  intensity: number;
}) {
  const modelWidth = width * MODEL_HEIGHT / height;
  const modelRadius = Math.min(14, modelWidth / 2);
  const uniforms = useMemo(() => ({
    frameSize: { value: [modelWidth, MODEL_HEIGHT] },
    planeSize: { value: [modelWidth + 2 * PADDING, MODEL_HEIGHT + 2 * PADDING] },
    radius: { value: modelRadius },
    glowColor: { value: new Color(color) },
    intensity: { value: intensity },
  }), [modelWidth, modelRadius, color, intensity]);
  const padding = PADDING * height / MODEL_HEIGHT;

  return (
    // 光がはみ出す範囲は描画専用。手や光線の入力はボタン本体で受ける。
    <mesh name="ボタンの発光枠" position-z={0.0005} raycast={() => null}>
      <planeGeometry args={[width + 2 * padding, height + 2 * padding]} />
      <shaderMaterial vertexShader={vertexShader} fragmentShader={fragmentShader} uniforms={uniforms}
        transparent depthWrite={false} toneMapped={false} />
    </mesh>
  );
}
