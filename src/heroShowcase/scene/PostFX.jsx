import React from 'react';
import { EffectComposer, Bloom } from '@react-three/postprocessing';

/**
 * 2. Post-procesado AAA:
 * EffectComposer con Bloom selectivo (luminanceThreshold > 1.0) para que solo
 * materiales emisivos (toneMapped=false / emissiveIntensity > 1) y partículas
 * brillen con halo cinematográfico sin quemar nunca la escena.
 */
export function PostFX({ isMobile = false }) {
  return (
    <EffectComposer multisampling={isMobile ? 0 : 4}>
      <Bloom
        mipmapBlur
        luminanceThreshold={1.06}
        luminanceSmoothing={0.24}
        intensity={0.74}
        radius={0.62}
      />
    </EffectComposer>
  );
}
