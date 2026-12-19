/**
 * MÓDULO 6: LandscapeGuard — Obliga orientación horizontal (landscape) en teléfonos/tablets táctiles.
 * - Al entrar a la Arena ejecuta `requestFullscreen?.()` y `screen.orientation?.lock?.('landscape')` de forma segura
 * - Si el dispositivo táctil está en vertical (`window.innerHeight > window.innerWidth`), muestra overlay Dark Premium
 *   animado y pausa los controles de combate hasta que el usuario gire el teléfono.
 */
export class LandscapeGuard {
  constructor(guardEl, { onPauseChange = null } = {}) {
    this.guardEl = guardEl;
    this.onPauseChange = onPauseChange;
    this.active = false;
    this.isPortraitBlocked = false;
    this.isTouchDevice = false;

    this._onResize = () => this.evaluate();
  }

  detectTouchMobile() {
    const coarse = window.matchMedia?.('(pointer: coarse)')?.matches;
    const noFine = !window.matchMedia?.('(pointer: fine)')?.matches;
    const smallViewport = Math.min(window.innerWidth, window.innerHeight) <= 920;
    const touchPoints = (navigator.maxTouchPoints || 0) > 0;
    return Boolean((coarse || (touchPoints && noFine)) && smallViewport);
  }

  async activate() {
    this.active = true;
    this.isTouchDevice = this.detectTouchMobile();
    window.addEventListener('resize', this._onResize);
    window.addEventListener('orientationchange', this._onResize);

    if (this.isTouchDevice) {
      try {
        await document.documentElement.requestFullscreen?.();
      } catch {
        // Unsupported (e.g. iOS Safari) — handled gracefully by LandscapeGuard overlay
      }
      try {
        await screen.orientation?.lock?.('landscape');
      } catch {
        // Unsupported or requires fullscreen — handled gracefully
      }
    }

    this.evaluate();
  }

  evaluate() {
    if (!this.active) return;
    this.isTouchDevice = this.detectTouchMobile();
    const portrait = this.isTouchDevice && window.innerHeight > window.innerWidth;
    this.isPortraitBlocked = portrait;
    if (this.guardEl) {
      this.guardEl.hidden = !portrait;
    }
    this.onPauseChange?.(portrait);
  }

  deactivate() {
    this.active = false;
    this.isPortraitBlocked = false;
    window.removeEventListener('resize', this._onResize);
    window.removeEventListener('orientationchange', this._onResize);
    if (this.guardEl) {
      this.guardEl.hidden = true;
    }
    try {
      screen.orientation?.unlock?.();
    } catch {}
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch?.(() => {});
    }
    this.onPauseChange?.(false);
  }
}
