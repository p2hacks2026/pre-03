import { EffectComposer, Bloom } from '@react-three/postprocessing';

export function SpaceEffects() {
  return (
    <EffectComposer multisampling={4}>
      <Bloom
        mipmapBlur
        luminanceThreshold={1.05}
        luminanceSmoothing={0.25}
        intensity={1.15}
      />
    </EffectComposer>
  );
}