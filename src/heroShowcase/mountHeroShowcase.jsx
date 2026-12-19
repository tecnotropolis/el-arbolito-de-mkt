import React from 'react';
import { createRoot } from 'react-dom/client';
import { HeroShowcaseApp } from './HeroShowcaseApp.jsx';

/**
 * Lazy-loaded mount bridge so our React Three Fiber + Drei + Postprocessing
 * Hero Showcase mounts cleanly inside the Vanilla Vite Battle dialog and releases
 * its WebGL context cleanly when switching tabs or closing the modal.
 */
export function mountHeroShowcase(container, initialProps = {}) {
  if (!container) return { update: () => {}, unmount: () => {} };
  const root = createRoot(container);
  let currentProps = { ...initialProps };

  const render = () => {
    root.render(React.createElement(HeroShowcaseApp, currentProps));
  };
  render();

  return {
    update(nextProps = {}) {
      currentProps = { ...currentProps, ...nextProps };
      render();
    },
    unmount() {
      try {
        root.unmount();
      } catch {}
    },
  };
}
