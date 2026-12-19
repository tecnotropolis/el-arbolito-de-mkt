import React from 'react';
import { useProgress } from '@react-three/drei';

/**
 * Pantalla de precarga elegante conectada al <Suspense> de React Three Fiber
 * mediante useProgress() de @react-three/drei con barra de progreso animada.
 */
export function ShowcaseLoader({ heroName }) {
  const { active, progress } = useProgress();
  if (!active && progress >= 100) return null;

  const pct = Math.max(4, Math.min(100, Math.round(progress || 0)));
  return (
    <div className="r3f-loader-overlay" role="status" aria-live="polite">
      <div className="r3f-loader-card">
        <span className="r3f-loader-eyebrow">⚡ CARGANDO HÉROE 3D PBR</span>
        <strong className="r3f-loader-name">{heroName}</strong>
        <div className="r3f-loader-track">
          <div className="r3f-loader-fill" style={{ width: `${pct}%` }} />
        </div>
        <span className="r3f-loader-pct">{pct}%</span>
      </div>
    </div>
  );
}
