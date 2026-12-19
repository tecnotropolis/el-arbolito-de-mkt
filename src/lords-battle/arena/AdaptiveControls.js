/**
 * MÓDULO 6: AdaptiveControls — Controles Adaptativos por Plataforma
 * 1. Móvil / Táctil:
 *    - Joystick analógico izquierdo rastreado EXCLUSIVAMENTE por `Touch.identifier` (sin interferencia multi-touch)
 *    - Botonera ergonómica 95° inferior derecha (`basic`, `q`, `e`, `r`, `heal`) rastreada independientemente
 *    - Anillos SVG de cooldown y contador en segundos
 * 2. Web / Escritorio (`matchMedia('(pointer: fine)')`):
 *    - Oculta por completo el joystick táctil
 *    - Barra inferior central estilo PC MOBA con teclas WASD (8 direcciones normalizadas), Espacio, Q, E, R, F, Esc
 *    - Intercepta `e.preventDefault()` SOLO cuando la Arena está activa y ningún input de texto está enfocado
 */

const GAME_KEYS = new Set([
  'Space',
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'KeyQ',
  'KeyE',
  'KeyR',
  'KeyF',
  'Escape',
]);

export class AdaptiveControls {
  constructor(rootEl, { onAction = null, onEscape = null } = {}) {
    this.rootEl = rootEl;
    this.onAction = onAction;
    this.onEscape = onEscape;

    this.mobileHud = rootEl.querySelector('[data-mobile-hud]');
    this.desktopHud = rootEl.querySelector('[data-desktop-hud]');
    this.joyEl = rootEl.querySelector('[data-touch-joystick]');
    this.joyKnob = rootEl.querySelector('[data-touch-knob]');

    this.isTouchMode = false;
    this.paused = false;
    this.enabled = false;

    // Movement vector (normalized -1..1)
    this.moveX = 0;
    this.moveZ = 0;

    // Multi-touch independent tracking by Touch.identifier
    this.joyTouchId = null;
    this.joyOrigin = { x: 0, y: 0 };
    this.joyMaxRadius = 46;
    this.joyVec = { x: 0, y: 0 };
    this.activeSkillTouches = new Map(); // touchId -> buttonEl

    // Desktop keyboard state
    this.keysDown = new Set();

    this._onKeyDown = (e) => this.handleKeyDown(e);
    this._onKeyUp = (e) => this.handleKeyUp(e);
    this._onBlur = () => this.resetInputs();
    this._onResize = () => this.syncPlatformMode();

    this._onJoyTouchStart = (e) => this.handleJoyTouchStart(e);
    this._onJoyTouchMove = (e) => this.handleJoyTouchMove(e);
    this._onJoyTouchEnd = (e) => this.handleJoyTouchEnd(e);

    this.bindControls();
  }

  detectIsTouchMode() {
    const hasFinePointer = window.matchMedia?.('(pointer: fine)')?.matches;
    const hasCoarse = window.matchMedia?.('(pointer: coarse)')?.matches;
    const isNarrow = Math.min(window.innerWidth, window.innerHeight) <= 920;
    const hasTouch = (navigator.maxTouchPoints || 0) > 0;
    // Desktop with fine pointer hides touch joystick completely!
    if (hasFinePointer && !hasCoarse) return false;
    return Boolean(hasCoarse || (hasTouch && isNarrow));
  }

  syncPlatformMode() {
    this.isTouchMode = this.detectIsTouchMode();
    if (this.mobileHud) this.mobileHud.hidden = !this.isTouchMode;
    if (this.desktopHud) this.desktopHud.hidden = this.isTouchMode;
  }

  enable() {
    this.enabled = true;
    this.syncPlatformMode();
    window.addEventListener('keydown', this._onKeyDown, { passive: false });
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
    window.addEventListener('resize', this._onResize);
  }

  disable() {
    this.enabled = false;
    this.resetInputs();
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
    window.removeEventListener('resize', this._onResize);
  }

  setPaused(paused) {
    this.paused = Boolean(paused);
    if (this.paused) this.resetInputs();
  }

  resetInputs() {
    this.keysDown.clear();
    this.joyTouchId = null;
    this.joyVec.x = 0;
    this.joyVec.y = 0;
    this.moveX = 0;
    this.moveZ = 0;
    if (this.joyKnob) this.joyKnob.style.transform = 'translate(0px, 0px)';
    for (const btn of this.activeSkillTouches.values()) {
      btn.classList.remove('is-pressed');
    }
    this.activeSkillTouches.clear();
  }

  bindControls() {
    // 1. Mobile Left Analog Joystick (strictly tracked by Touch.identifier)
    if (this.joyEl) {
      this.joyEl.addEventListener('touchstart', this._onJoyTouchStart, { passive: false });
      this.joyEl.addEventListener('touchmove', this._onJoyTouchMove, { passive: false });
      this.joyEl.addEventListener('touchend', this._onJoyTouchEnd, { passive: false });
      this.joyEl.addEventListener('touchcancel', this._onJoyTouchEnd, { passive: false });
    }

    // 2. Mobile Right 95° Ergonomic Skill Arc (independent multi-touch identifiers!)
    const arcBtns = this.rootEl.querySelectorAll('[data-arc-action]');
    arcBtns.forEach((btn) => {
      btn.addEventListener(
        'touchstart',
        (e) => {
          if (!this.enabled || this.paused) return;
          e.preventDefault();
          for (const t of e.changedTouches) {
            this.activeSkillTouches.set(t.identifier, btn);
            btn.classList.add('is-pressed');
            this.onAction?.(btn.dataset.arcAction);
          }
        },
        { passive: false }
      );

      const endSkill = (e) => {
        for (const t of e.changedTouches) {
          const tracked = this.activeSkillTouches.get(t.identifier);
          if (tracked) {
            tracked.classList.remove('is-pressed');
            this.activeSkillTouches.delete(t.identifier);
          }
        }
      };
      btn.addEventListener('touchend', endSkill, { passive: false });
      btn.addEventListener('touchcancel', endSkill, { passive: false });

      // Fallback mouse click if emulated touch device
      btn.addEventListener('mousedown', (e) => {
        if (!this.enabled || this.paused) return;
        e.preventDefault();
        this.onAction?.(btn.dataset.arcAction);
      });
    });

    // 3. Desktop PC MOBA Bottom-Center Skill Buttons (clickable in addition to Q/E/R/F/Space)
    const pcBtns = this.rootEl.querySelectorAll('[data-pc-action]');
    pcBtns.forEach((btn) => {
      btn.addEventListener('click', (e) => {
        if (!this.enabled || this.paused) return;
        e.preventDefault();
        btn.blur();
        this.onAction?.(btn.dataset.pcAction);
      });
    });
  }

  handleJoyTouchStart(e) {
    if (!this.enabled || this.paused) return;
    e.preventDefault();
    if (this.joyTouchId !== null) return;
    const t = e.changedTouches[0];
    if (!t) return;
    this.joyTouchId = t.identifier;
    const rect = this.joyEl.getBoundingClientRect();
    this.joyOrigin.x = rect.left + rect.width / 2;
    this.joyOrigin.y = rect.top + rect.height / 2;
    this.updateJoystickPoint(t.clientX, t.clientY);
  }

  handleJoyTouchMove(e) {
    if (this.joyTouchId === null) return;
    for (const t of e.changedTouches) {
      if (t.identifier === this.joyTouchId) {
        e.preventDefault();
        this.updateJoystickPoint(t.clientX, t.clientY);
        break;
      }
    }
  }

  handleJoyTouchEnd(e) {
    if (this.joyTouchId === null) return;
    for (const t of e.changedTouches) {
      if (t.identifier === this.joyTouchId) {
        e.preventDefault();
        this.joyTouchId = null;
        this.joyVec.x = 0;
        this.joyVec.y = 0;
        if (this.joyKnob) {
          this.joyKnob.style.transition = 'transform 0.14s cubic-bezier(0.22, 1, 0.36, 1)';
          this.joyKnob.style.transform = 'translate(0px, 0px)';
          setTimeout(() => {
            if (this.joyKnob) this.joyKnob.style.transition = '';
          }, 150);
        }
        break;
      }
    }
  }

  updateJoystickPoint(cx, cy) {
    let dx = cx - this.joyOrigin.x;
    let dy = cy - this.joyOrigin.y;
    const dist = Math.hypot(dx, dy);
    if (dist > this.joyMaxRadius) {
      dx = (dx / dist) * this.joyMaxRadius;
      dy = (dy / dist) * this.joyMaxRadius;
    }
    this.joyVec.x = dx / this.joyMaxRadius;
    this.joyVec.y = dy / this.joyMaxRadius;
    if (this.joyKnob) {
      this.joyKnob.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
    }
  }

  isTextInputFocused() {
    const el = document.activeElement;
    if (!el) return false;
    const tag = el.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
  }

  handleKeyDown(e) {
    if (!this.enabled) return;
    if (this.isTextInputFocused()) return;

    if (GAME_KEYS.has(e.code)) {
      e.preventDefault();
    }

    if (e.code === 'Escape') {
      if (!e.repeat) this.onEscape?.();
      return;
    }

    if (this.paused) return;

    this.keysDown.add(e.code);

    if (e.repeat) return;
    if (e.code === 'Space') this.onAction?.('basic');
    else if (e.code === 'KeyQ') this.onAction?.('q');
    else if (e.code === 'KeyE') this.onAction?.('e');
    else if (e.code === 'KeyR') this.onAction?.('r');
    else if (e.code === 'KeyF') this.onAction?.('heal');
  }

  handleKeyUp(e) {
    this.keysDown.delete(e.code);
  }

  /**
   * Returns normalized movement vector `{ x, z }` in arena coordinates.
   * Diagonal WASD movement is strictly normalized so diagonal speed never exceeds cardinal speed.
   */
  getMovementVector() {
    if (!this.enabled || this.paused) return { x: 0, z: 0 };

    let x = this.joyVec.x;
    let z = this.joyVec.y;

    if (this.keysDown.has('KeyA') || this.keysDown.has('ArrowLeft')) x -= 1;
    if (this.keysDown.has('KeyD') || this.keysDown.has('ArrowRight')) x += 1;
    if (this.keysDown.has('KeyW') || this.keysDown.has('ArrowUp')) z -= 1;
    if (this.keysDown.has('KeyS') || this.keysDown.has('ArrowDown')) z += 1;

    const mag = Math.hypot(x, z);
    if (mag > 1) {
      x /= mag;
      z /= mag;
    }
    this.moveX = Math.abs(x) < 0.08 ? 0 : x;
    this.moveZ = Math.abs(z) < 0.08 ? 0 : z;
    return { x: this.moveX, z: this.moveZ };
  }

  /**
   * Updates SVG circular cooldown sweep & seconds counter on BOTH Mobile Arc and PC Dock.
   */
  updateCooldownVisuals(cooldowns, maxCooldowns) {
    const keys = ['basic', 'q', 'e', 'r', 'heal'];
    const circ = 2 * Math.PI * 26;
    for (const k of keys) {
      const rem = Math.max(0, cooldowns[k] || 0);
      const max = Math.max(0.1, maxCooldowns[k] || 1);
      const ratio = Math.min(1, rem / max);

      const els = this.rootEl.querySelectorAll(`[data-cd-slot="${k}"]`);
      els.forEach((btn) => {
        btn.classList.toggle('is-cooldown', rem > 0.05);
        const cdTxt = btn.querySelector('[data-cd-text]');
        if (cdTxt) {
          cdTxt.hidden = rem <= 0.05;
          if (rem > 0.05) cdTxt.textContent = rem >= 1 ? Math.ceil(rem) : rem.toFixed(1);
        }
        const ring = btn.querySelector('.lcb-cd-ring');
        if (ring) {
          ring.style.strokeDasharray = `${circ}`;
          ring.style.strokeDashoffset = `${circ * (1 - ratio)}`;
          ring.style.opacity = rem > 0.05 ? '1' : '0';
        }
      });
    }
  }
}
