import React, { Suspense, useMemo } from 'react';
import { Canvas } from '@react-three/fiber';
import * as THREE from 'three';
import { StudioStage } from './StudioStage.jsx';
import { HeroModel } from './HeroModel.jsx';
import { CameraRig } from './CameraRig.jsx';
import { UltimateVFX } from './UltimateVFX.jsx';
import { PostFX } from './PostFX.jsx';

export function ShowcaseCanvas({
  hero,
  actionRequest,
  impactEvent,
  actionDoneToken,
  onImpact,
  onActionComplete,
}) {
  const isMobile = useMemo(() => window.innerWidth <= 768, []);

  return (
    <Canvas
      className="r3f-showcase-canvas"
      shadows="percentage"
      dpr={isMobile ? [1, 1.35] : [1, 1.6]}
      camera={{ position: [0, 1.56, 4.45], fov: 36, near: 0.1, far: 45 }}
      gl={{
        antialias: !isMobile,
        powerPreference: 'high-performance',
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: 1.12,
      }}
    >
      <StudioStage accentHex={hero.accentHex} isMobile={isMobile} />

      <Suspense fallback={null}>
        <HeroModel
          key={hero.id}
          hero={hero}
          actionRequest={actionRequest}
          onImpact={onImpact}
          onActionComplete={onActionComplete}
        />
      </Suspense>

      <UltimateVFX impactEvent={impactEvent} />

      <CameraRig
        heroId={hero.id}
        actionRequest={actionRequest}
        impactEvent={impactEvent}
        actionDoneToken={actionDoneToken}
      />

      <PostFX isMobile={isMobile} />
    </Canvas>
  );
}
