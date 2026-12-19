import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { HERO_REGISTRY, getHeroSpec } from '../heroes/HeroRegistry.js';
import { loadHeroModel, disposeHeroObject } from '../heroes/HeroAssetLoader.js';
import { HeroAnimator } from '../animation/HeroAnimator.js';
import { VFXEngine } from '../vfx/VFXEngine.js';
import { ValleyOfIceMap } from './ValleyOfIceMap.js';
import { LandscapeGuard } from './LandscapeGuard.js';
import { AdaptiveControls } from './AdaptiveControls.js';
import { ENVIRONMENT_ASSETS, getHeroVisualAssets } from '../assets/VisualAssetManifest.js';

const LANE_MIN_X = -22.5;
const LANE_MAX_X = 22.5;
const LANE_MIN_Z = -8.6;
const LANE_MAX_Z = 8.6;

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function buildMiniUnitMesh(colorHex, scale = 0.65) {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: colorHex, metalness: 0.45, roughness: 0.45 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.28 * scale, 0.36 * scale, 0.9 * scale, 10), mat);
  body.position.y = 0.45 * scale;
  body.castShadow = true;
  g.add(body);
  const head = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.26 * scale, 1),
    new THREE.MeshStandardMaterial({ color: '#e2e8f0', emissive: colorHex, emissiveIntensity: 0.55 })
  );
  head.position.y = 1.05 * scale;
  g.add(head);
  return g;
}

function buildElfTurretMesh() {
  const g = new THREE.Group();
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(0.45, 0.58, 0.45, 8),
    new THREE.MeshStandardMaterial({ color: '#B45309', metalness: 0.85, roughness: 0.25 })
  );
  base.position.y = 0.22;
  g.add(base);
  const head = new THREE.Mesh(
    new THREE.BoxGeometry(0.5, 0.42, 0.72),
    new THREE.MeshStandardMaterial({ color: '#1E293B', metalness: 0.85, roughness: 0.22 })
  );
  head.position.y = 0.68;
  g.add(head);
  const lens = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 10, 10),
    new THREE.MeshBasicMaterial({ color: '#00E5FF', toneMapped: false })
  );
  lens.position.set(0, 0.7, 0.38);
  g.add(lens);
  return g;
}

function createCdSvgHtml() {
  return `<svg class="lcb-cd-svg" viewBox="0 0 60 60" aria-hidden="true"><circle class="lcb-cd-ring" cx="30" cy="30" r="26" style="opacity:0"></circle></svg>`;
}

/**
 * MÓDULO 5 & 6: Ventana Única Aislada de la Arena MOBA Navideña (`100dvw x 100dvh`)
 * - Pausa totalmente el loop GPU del Árbol principal al abrir y lo reanuda intacto al cerrar
 * - Mapa 3D "Valle de Basalto Helado", 16 héroes articulados, minions, torres con láser, Nexos giroscópicos
 * - Controles adaptativos (Móvil Horizontal Multi-Touch vs. Web Teclado WASD + Espacio/Q/E/R/F/Esc)
 * - Soporte completo tanto para "Jugar Ahora vs IA" como para "Duelo 1v1 en Vivo" (/ws/arena)
 */
export class StandaloneArenaWindow {
  constructor({ onPauseMainTree = null, onResumeMainTree = null, onMatchComplete = null, onClose = null } = {}) {
    this.onPauseMainTree = onPauseMainTree;
    this.onResumeMainTree = onResumeMainTree;
    this.onMatchComplete = onMatchComplete;
    this.onClose = onClose;

    this.isOpen = false;
    this.matchActive = false;
    this.pausedByGuard = false;
    this.exitModalOpen = false;
    this.rafId = null;
    this.lastTime = 0;
    this.elapsed = 0;

    this.mode = 'ai'; // 'ai' | 'pvp'
    this.mySide = 'blue';
    this.playerSpec = HERO_REGISTRY[0];
    this.rivalSpec = HERO_REGISTRY[3];
    this.playerName = 'Jugador';
    this.rivalName = 'IA Navideña';
    this.opponentUserId = null;

    this.ws = null;
    this.lastWsStateSentAt = 0;

    // Entities
    this.player = null;
    this.rival = null;
    this.structures = null;
    this.minions = [];
    this.projectiles = [];
    this.deployedTurrets = [];
    this.hpBarPool = new Map();

    this.firstBloodTaken = false;
    this.kills = { blue: 0, red: 0 };
    this.waveTimer = 3.0;

    this.mountDOM();
    this.landscapeGuard = new LandscapeGuard(this.el.landscapeGuard, {
      onPauseChange: (blocked) => {
        this.pausedByGuard = blocked;
        this.controls?.setPaused(blocked || this.exitModalOpen || !this.matchActive);
      },
    });
    this.controls = new AdaptiveControls(this.el.root, {
      onAction: (slot) => this.handlePlayerAction(slot),
      onEscape: () => this.toggleExitModal(),
    });
  }

  mountDOM() {
    let existing = document.getElementById('lcb-standalone-arena-window');
    if (existing) existing.remove();

    const root = document.createElement('div');
    root.id = 'lcb-standalone-arena-window';
    root.className = 'lcb-arena-window';
    root.hidden = true;

    root.innerHTML = `
      <canvas class="lcb-arena-canvas" data-arena-canvas></canvas>

      <!-- Floating HP / Shield Bars & Damage Numbers -->
      <div class="lcb-float-layer" data-bars-layer></div>
      <div class="lcb-float-layer" data-float-layer></div>

      <!-- Top-Left Exit Button + Live Minimap -->
      <button type="button" class="lcb-arena-exit-btn" data-exit-btn>✕ Salir</button>
      <canvas class="lcb-arena-minimap" data-minimap width="136" height="66"></canvas>

      <!-- Top-Center Esports Scoreboard -->
      <div class="lcb-esports-scoreboard">
        <span class="lcb-sb-team lcb-sb-team--ally">🔵 <strong data-sb-blue>0</strong></span>
        <span class="lcb-sb-clock" data-sb-clock>00:00</span>
        <span class="lcb-sb-team lcb-sb-team--rival"><strong data-sb-red>0</strong> 🔴</span>
        <span class="lcb-sb-mode" data-sb-mode>VS IA</span>
      </div>

      <!-- Top-Center Epic Announcement Banner -->
      <div class="lcb-epic-banner" data-epic-banner hidden></div>

      <!-- MÓDULO 6A: Mobile Horizontal Multi-Touch HUD -->
      <div class="lcb-mobile-hud" data-mobile-hud hidden>
        <div class="lcb-touch-joystick" data-touch-joystick>
          <div class="lcb-touch-joystick__base"></div>
          <div class="lcb-touch-joystick__knob" data-touch-knob></div>
        </div>

        <div class="lcb-touch-arc">
          <button type="button" class="lcb-arc-btn lcb-arc-btn--basic" data-arc-action="basic" data-cd-slot="basic">
            ${createCdSvgHtml()}
            <span class="lcb-btn-ico">⚔️</span>
            <span class="lcb-btn-lbl">ATAQUE</span>
            <span class="lcb-btn-cd" data-cd-text hidden></span>
          </button>
          <button type="button" class="lcb-arc-btn lcb-arc-btn--q" data-arc-action="q" data-cd-slot="q">
            ${createCdSvgHtml()}
            <span class="lcb-btn-ico" data-ico-q>⚡</span>
            <span class="lcb-btn-lbl">HAB 1</span>
            <span class="lcb-btn-cd" data-cd-text hidden></span>
          </button>
          <button type="button" class="lcb-arc-btn lcb-arc-btn--e" data-arc-action="e" data-cd-slot="e">
            ${createCdSvgHtml()}
            <span class="lcb-btn-ico" data-ico-e>🛡️</span>
            <span class="lcb-btn-lbl">HAB 2</span>
            <span class="lcb-btn-cd" data-cd-text hidden></span>
          </button>
          <button type="button" class="lcb-arc-btn lcb-arc-btn--r" data-arc-action="r" data-cd-slot="r">
            ${createCdSvgHtml()}
            <span class="lcb-btn-ico" data-ico-r>☄️</span>
            <span class="lcb-btn-lbl">ULT</span>
            <span class="lcb-btn-cd" data-cd-text hidden></span>
          </button>
          <button type="button" class="lcb-arc-btn lcb-arc-btn--heal" data-arc-action="heal" data-cd-slot="heal">
            ${createCdSvgHtml()}
            <span class="lcb-btn-ico">💚</span>
            <span class="lcb-btn-lbl">CURAR</span>
            <span class="lcb-btn-cd" data-cd-text hidden></span>
          </button>
        </div>
      </div>

      <!-- MÓDULO 6B: Desktop / Web 100% Keyboard MOBA HUD (Bottom Center) -->
      <div class="lcb-desktop-hud" data-desktop-hud hidden>
        <div class="lcb-pc-hero-chip">
          <div class="lcb-pc-hero-name" data-pc-hero-name>Krampus Rex</div>
          <div class="lcb-pc-hp-bar"><div class="lcb-pc-hp-fill" data-pc-hp-fill style="width:100%"></div></div>
          <div class="lcb-pc-hp-text" data-pc-hp-text>1720 / 1720 HP</div>
        </div>
        <div class="lcb-pc-skills">
          <button type="button" class="lcb-pc-skill" data-pc-action="basic" data-cd-slot="basic" title="Ataque Básico (Espacio)">
            ${createCdSvgHtml()}
            <span class="lcb-pc-key">ESP</span>
            <span class="lcb-btn-ico">⚔️</span>
            <span class="lcb-btn-lbl">Básico</span>
            <span class="lcb-btn-cd" data-cd-text hidden></span>
          </button>
          <button type="button" class="lcb-pc-skill" data-pc-action="q" data-cd-slot="q" title="Habilidad 1 (Q)">
            ${createCdSvgHtml()}
            <span class="lcb-pc-key">Q</span>
            <span class="lcb-btn-ico" data-ico-q>⚡</span>
            <span class="lcb-btn-lbl" data-lbl-q>Hab. 1</span>
            <span class="lcb-btn-cd" data-cd-text hidden></span>
          </button>
          <button type="button" class="lcb-pc-skill" data-pc-action="e" data-cd-slot="e" title="Habilidad 2 (E)">
            ${createCdSvgHtml()}
            <span class="lcb-pc-key">E</span>
            <span class="lcb-btn-ico" data-ico-e>🛡️</span>
            <span class="lcb-btn-lbl" data-lbl-e>Hab. 2</span>
            <span class="lcb-btn-cd" data-cd-text hidden></span>
          </button>
          <button type="button" class="lcb-pc-skill lcb-pc-skill--ult" data-pc-action="r" data-cd-slot="r" title="Ultimate (R)">
            ${createCdSvgHtml()}
            <span class="lcb-pc-key">R</span>
            <span class="lcb-btn-ico" data-ico-r>☄️</span>
            <span class="lcb-btn-lbl" data-lbl-r>ULT</span>
            <span class="lcb-btn-cd" data-cd-text hidden></span>
          </button>
          <button type="button" class="lcb-pc-skill" data-pc-action="heal" data-cd-slot="heal" title="Curar (F)">
            ${createCdSvgHtml()}
            <span class="lcb-pc-key">F</span>
            <span class="lcb-btn-ico">💚</span>
            <span class="lcb-btn-lbl">Curar</span>
            <span class="lcb-btn-cd" data-cd-text hidden></span>
          </button>
        </div>
        <div class="lcb-pc-wasd-hint">
          <div><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> Mover</div>
          <div><kbd>ESC</kbd> Salir</div>
        </div>
      </div>

      <!-- Landscape Guard Overlay (Mobile Portrait Blocker) -->
      <div class="lcb-landscape-guard" data-landscape-guard hidden>
        <div class="lcb-rotate-phone-ico" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <rect x="6" y="2" width="12" height="20" rx="2.5"></rect>
            <line x1="10" y1="18" x2="14" y2="18"></line>
          </svg>
        </div>
        <h3 style="margin:0;font-size:1.25rem;color:#D4AF37;">Gira tu teléfono en horizontal</h3>
        <p style="margin:0;max-width:300px;font-size:0.86rem;color:#cbd5e1;line-height:1.45;">
          La <strong>Arena MOBA Navideña</strong> se juega en pantalla completa horizontal para disfrutar el joystick y los poderes al mismo tiempo.
        </p>
        <button type="button" class="lcb-arena-exit-btn" style="position:static;margin-top:8px;" data-guard-exit>✕ Volver al menú</button>
      </div>

      <!-- Exit Confirmation Modal -->
      <div class="lcb-arena-modal" data-exit-modal hidden>
        <div class="lcb-arena-modal__card">
          <h3>⚔️ ¿Salir de la Arena MOBA?</h3>
          <p>Si abandonas ahora la batalla en curso, regresarás al Árbol de Navidad principal.</p>
          <div class="lcb-arena-modal__btns">
            <button type="button" class="lcb-action-btn" style="padding:10px 18px;" data-exit-cancel>Seguir Peleando</button>
            <button type="button" class="lcb-action-btn lcb-action-btn--ult" style="padding:10px 18px;" data-exit-confirm>Salir de la Arena</button>
          </div>
        </div>
      </div>

      <!-- Epic Pre-Match VS Loading Splash (arena_valle_basalto.jpg + A-Pose portraits) -->
      <div class="lcb-vs-splash" data-vs-splash style="background-image:url('${ENVIRONMENT_ASSETS.arenaValley}')" hidden>
        <div class="lcb-vs-cards">
          <div class="lcb-vs-fighter">
            <img class="lcb-vs-fighter__img" data-vs-ally-img alt="Aliado" />
            <div class="lcb-vs-fighter__meta">
              <div class="lcb-vs-fighter__name" data-vs-ally-name></div>
              <div class="lcb-vs-fighter__sub" data-vs-ally-role></div>
            </div>
          </div>
          <div class="lcb-vs-badge">VS</div>
          <div class="lcb-vs-fighter lcb-vs-fighter--rival">
            <img class="lcb-vs-fighter__img" data-vs-rival-img alt="Rival" />
            <div class="lcb-vs-fighter__meta">
              <div class="lcb-vs-fighter__name" data-vs-rival-name></div>
              <div class="lcb-vs-fighter__sub" data-vs-rival-role></div>
            </div>
          </div>
        </div>
        <div class="lcb-vs-loading-bar"><div class="lcb-vs-loading-fill"></div></div>
        <div style="position:relative;z-index:2;font-size:0.78rem;font-weight:800;color:#D4AF37;letter-spacing:0.1em;">VALLE DE BASALTO HELADO · INICIANDO ARENA 3D...</div>
      </div>

      <!-- Victory / Defeat Result Modal -->
      <div class="lcb-arena-modal" data-result-modal hidden>
        <div class="lcb-arena-modal__card">
          <h3 data-result-title>🏆 ¡VICTORIA!</h3>
          <p data-result-body></p>
          <div class="lcb-arena-modal__btns">
            <button type="button" class="lcb-action-btn" style="padding:10px 18px;" data-result-rematch>⚔️ Revancha</button>
            <button type="button" class="lcb-action-btn lcb-action-btn--ult" style="padding:10px 18px;" data-result-exit>🎄 Volver al Árbol</button>
          </div>
        </div>
      </div>
    `;

    document.body.appendChild(root);

    this.el = {
      root,
      canvas: root.querySelector('[data-arena-canvas]'),
      barsLayer: root.querySelector('[data-bars-layer]'),
      floatLayer: root.querySelector('[data-float-layer]'),
      minimap: root.querySelector('[data-minimap]'),
      exitBtn: root.querySelector('[data-exit-btn]'),
      guardExitBtn: root.querySelector('[data-guard-exit]'),
      sbBlue: root.querySelector('[data-sb-blue]'),
      sbRed: root.querySelector('[data-sb-red]'),
      sbClock: root.querySelector('[data-sb-clock]'),
      sbMode: root.querySelector('[data-sb-mode]'),
      epicBanner: root.querySelector('[data-epic-banner]'),
      pcHeroName: root.querySelector('[data-pc-hero-name]'),
      pcHpFill: root.querySelector('[data-pc-hp-fill]'),
      pcHpText: root.querySelector('[data-pc-hp-text]'),
      landscapeGuard: root.querySelector('[data-landscape-guard]'),
      exitModal: root.querySelector('[data-exit-modal]'),
      exitCancel: root.querySelector('[data-exit-cancel]'),
      exitConfirm: root.querySelector('[data-exit-confirm]'),
      vsSplash: root.querySelector('[data-vs-splash]'),
      vsAllyImg: root.querySelector('[data-vs-ally-img]'),
      vsAllyName: root.querySelector('[data-vs-ally-name]'),
      vsAllyRole: root.querySelector('[data-vs-ally-role]'),
      vsRivalImg: root.querySelector('[data-vs-rival-img]'),
      vsRivalName: root.querySelector('[data-vs-rival-name]'),
      vsRivalRole: root.querySelector('[data-vs-rival-role]'),
      resultModal: root.querySelector('[data-result-modal]'),
      resultTitle: root.querySelector('[data-result-title]'),
      resultBody: root.querySelector('[data-result-body]'),
      resultRematch: root.querySelector('[data-result-rematch]'),
      resultExit: root.querySelector('[data-result-exit]'),
    };

    this.el.exitBtn.addEventListener('click', () => this.toggleExitModal(true));
    this.el.guardExitBtn.addEventListener('click', () => this.close());
    this.el.exitCancel.addEventListener('click', () => this.toggleExitModal(false));
    this.el.exitConfirm.addEventListener('click', () => this.close());
    this.el.resultExit.addEventListener('click', () => this.close());
    this.el.resultRematch.addEventListener('click', () => {
      if (this.mode === 'ai') {
        this.open({
          mode: 'ai',
          heroId: this.playerSpec.id,
          rivalHeroId: this.rivalSpec.id,
          playerName: this.playerName,
          rivalName: this.rivalName,
        });
      } else {
        this.close();
      }
    });
  }

  /**
   * Opens the Standalone Fullscreen Arena Window (`100dvw x 100dvh`), pauses the main 3D Christmas Tree GPU loop,
   * loads the selected articulated 3D heroes and starts the real-time match.
   */
  async open({
    mode = 'ai',
    heroId = '01_krampus_rex',
    rivalHeroId = '04_klaus_vanguardia',
    playerName = 'Jugador',
    rivalName = 'IA Navideña',
    side = 'blue',
    ws = null,
    opponentUserId = null,
  } = {}) {
    // Clean any previous session
    this.cleanupSession(false);

    this.mode = mode;
    this.mySide = side === 'red' ? 'red' : 'blue';
    this.playerSpec = getHeroSpec(heroId);
    this.rivalSpec = getHeroSpec(rivalHeroId);
    this.playerName = playerName || 'Jugador';
    this.rivalName = rivalName || (mode === 'ai' ? `${this.rivalSpec.name} (IA)` : 'Rival');
    this.opponentUserId = opponentUserId;
    this.ws = ws || null;

    this.isOpen = true;
    this.matchActive = true;
    this.exitModalOpen = false;
    this.firstBloodTaken = false;
    this.elapsed = 0;
    this.waveTimer = 2.0;
    this.kills = { blue: 0, red: 0 };

    // 1. TOTAL GPU ISOLATION: Pause main Christmas Tree render loop!
    this.onPauseMainTree?.();

    this.el.root.hidden = false;
    this.el.exitModal.hidden = true;
    this.el.resultModal.hidden = true;
    this.el.sbMode.textContent = mode === 'pvp' ? '⚡ 1v1 EN VIVO' : '⚔️ VS IA';
    this.el.sbBlue.textContent = '0';
    this.el.sbRed.textContent = '0';
    this.el.sbClock.textContent = '00:00';
    this.syncSkillIconsToHero(this.playerSpec);

    // Populate Epic VS Pre-Match Splash + Preload Minimap A-Pose Avatars
    const allyVis = getHeroVisualAssets(this.playerSpec.id);
    const rivalVis = getHeroVisualAssets(this.rivalSpec.id);
    this.minimapAvatars = { player: null, rival: null };
    const loadMiniImg = (key, url) => {
      const img = new Image();
      img.onload = () => {
        if (this.minimapAvatars) this.minimapAvatars[key] = img;
      };
      img.src = url;
    };
    loadMiniImg('player', allyVis.aposeUrl);
    loadMiniImg('rival', rivalVis.aposeUrl);

    if (this.el.vsSplash) {
      this.el.vsAllyImg.src = allyVis.aposeUrl;
      this.el.vsAllyImg.style.objectPosition = allyVis.aposeObjectPosition;
      this.el.vsAllyImg.onerror = () => { this.el.vsAllyImg.src = allyVis.fallbackUrl; };
      this.el.vsAllyName.textContent = this.playerSpec.name;
      this.el.vsAllyRole.textContent = `${this.playerName} · ${this.playerSpec.role}`;

      this.el.vsRivalImg.src = rivalVis.aposeUrl;
      this.el.vsRivalImg.style.objectPosition = rivalVis.aposeObjectPosition;
      this.el.vsRivalImg.onerror = () => { this.el.vsRivalImg.src = rivalVis.fallbackUrl; };
      this.el.vsRivalName.textContent = this.rivalSpec.name;
      this.el.vsRivalRole.textContent = `${this.rivalName} · ${this.rivalSpec.role}`;

      this.el.vsSplash.style.opacity = '1';
      this.el.vsSplash.hidden = false;
    }

    // 2. Init WebGL Renderer + Valley of Basalt Ice 3D Map
    this.initThreeArena();

    // 3. Init Structures, Heroes & VFX
    this.initStructures();
    await this.spawnHeroes();

    // 4. Activate LandscapeGuard (mobile horizontal) & AdaptiveControls (multi-touch vs keyboard)
    await this.landscapeGuard.activate();
    this.controls.enable();
    this.controls.setPaused(this.pausedByGuard);

    // Dismiss VS splash smoothly after brief dramatic beat (650ms)
    setTimeout(() => {
      if (!this.el?.vsSplash) return;
      this.el.vsSplash.style.opacity = '0';
      setTimeout(() => {
        if (this.el?.vsSplash) this.el.vsSplash.hidden = true;
      }, 360);
    }, 650);

    this.vfx.showBanner(`⚔️ ${this.playerSpec.name.toUpperCase()} VS ${this.rivalSpec.name.toUpperCase()}`, '#D4AF37');

    // 5. Start dedicated 60fps Arena Loop
    this.lastTime = performance.now();
    this.loop(this.lastTime);
  }

  syncSkillIconsToHero(spec) {
    this.el.pcHeroName.textContent = `${spec.name} · ${spec.role}`;
    const q = spec.skills.q;
    const e = spec.skills.e;
    const r = spec.skills.r;
    this.el.root.querySelectorAll('[data-ico-q]').forEach((n) => (n.textContent = q.icon));
    this.el.root.querySelectorAll('[data-ico-e]').forEach((n) => (n.textContent = e.icon));
    this.el.root.querySelectorAll('[data-ico-r]').forEach((n) => (n.textContent = r.icon));
    const lblQ = this.el.root.querySelector('[data-lbl-q]');
    const lblE = this.el.root.querySelector('[data-lbl-e]');
    const lblR = this.el.root.querySelector('[data-lbl-r]');
    if (lblQ) lblQ.textContent = q.name.split(' ')[0];
    if (lblE) lblE.textContent = e.name.split(' ')[0];
    if (lblR) lblR.textContent = 'ULT';
  }

  initThreeArena() {
    const w = Math.max(320, window.innerWidth);
    const h = Math.max(240, window.innerHeight);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(40, w / h, 0.2, 160);
    this.camera.position.set(-14, 11.0, 12.2);

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.el.canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setSize(w, h, false);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;

    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRT = this.pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.78;

    // Dramatic MOBA Studio Lighting (bright key + arctic fill so ultra-realistic PBR heroes pop!)
    const hemi = new THREE.HemisphereLight('#b5dcff', '#111829', 0.96);
    this.scene.add(hemi);

    const dir = new THREE.DirectionalLight('#fff5e4', 2.45);
    dir.position.set(10, 22, 18);
    dir.castShadow = true;
    dir.shadow.mapSize.set(512, 512);
    dir.shadow.camera.left = -28;
    dir.shadow.camera.right = 28;
    dir.shadow.camera.top = 18;
    dir.shadow.camera.bottom = -18;
    this.scene.add(dir);

    const frontFill = new THREE.DirectionalLight('#93c5fd', 0.85);
    frontFill.position.set(-8, 12, 20);
    this.scene.add(frontFill);

    this.map = new ValleyOfIceMap(this.scene);
    this.vfx = new VFXEngine(this.scene, {
      floatLayer: this.el.floatLayer,
      bannerEl: this.el.epicBanner,
      camera: this.camera,
    });

    this._onResize = () => {
      if (!this.renderer || !this.camera) return;
      const nw = Math.max(320, window.innerWidth);
      const nh = Math.max(240, window.innerHeight);
      this.camera.aspect = nw / nh;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(nw, nh, false);
    };
    window.addEventListener('resize', this._onResize);
  }

  initStructures() {
    this.structures = {
      blueTower: { id: 'blueTower', team: 'blue', label: 'Torre Aliada', x: -10.5, z: 0.9, hp: 1800, maxHp: 1800, alive: true, cd: 0, lockedTargetPos: null },
      redTower: { id: 'redTower', team: 'red', label: 'Torre Rival', x: 10.5, z: -0.9, hp: 1800, maxHp: 1800, alive: true, cd: 0, lockedTargetPos: null },
      blueNexus: { id: 'blueNexus', team: 'blue', label: 'Nexo Azul', x: -20.0, z: 2.2, hp: 2800, maxHp: 2800, alive: true },
      redNexus: { id: 'redNexus', team: 'red', label: 'Nexo Rojo', x: 20.0, z: -2.2, hp: 2800, maxHp: 2800, alive: true },
    };
  }

  computeHeroVisualYaw(bundle, logicalYaw) {
    if (bundle?.isVolumetricPhotoRig) {
      // Dramatic 3/4 heroic presentation angle toward the MOBA camera so armor, face & weapon always shine
      return Math.atan2(Math.sin(logicalYaw) * 0.85, Math.abs(Math.cos(logicalYaw)) * 0.42 + 0.65);
    }
    return logicalYaw;
  }

  async spawnHeroes() {
    const pSpawn = this.mySide === 'blue' ? { x: -16.5, z: 1.8, yaw: Math.PI / 2 } : { x: 16.5, z: -1.8, yaw: -Math.PI / 2 };
    const rSpawn = this.mySide === 'blue' ? { x: 16.5, z: -1.8, yaw: -Math.PI / 2 } : { x: -16.5, z: 1.8, yaw: Math.PI / 2 };

    const [pBundle, rBundle] = await Promise.all([
      loadHeroModel(this.playerSpec.id),
      loadHeroModel(this.rivalSpec.id),
    ]);
    if (!this.isOpen) {
      disposeHeroObject(pBundle.object);
      disposeHeroObject(rBundle.object);
      return;
    }

    if (pBundle.isVolumetricPhotoRig) pBundle.object.scale.setScalar(1.16);
    if (rBundle.isVolumetricPhotoRig) rBundle.object.scale.setScalar(1.16);

    pBundle.object.position.set(pSpawn.x, 0, pSpawn.z);
    pBundle.object.rotation.y = this.computeHeroVisualYaw(pBundle, pSpawn.yaw);
    rBundle.object.position.set(rSpawn.x, 0, rSpawn.z);
    rBundle.object.rotation.y = this.computeHeroVisualYaw(rBundle, rSpawn.yaw);
    this.scene.add(pBundle.object, rBundle.object);

    // Subtle Team Selection Ring + Elemental Rim Aura Light under hero
    const addTeamRing = (obj, colorHex, elementHex) => {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.75, 0.94, 32),
        new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.78, side: THREE.DoubleSide, depthWrite: false })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.05;
      obj.add(ring);

      const auraLight = new THREE.PointLight(elementHex || colorHex, 2.4, 5.5, 1.5);
      auraLight.position.set(0, 1.35, 0.85);
      obj.add(auraLight);
    };
    addTeamRing(pBundle.object, this.mySide === 'blue' ? '#00E5FF' : '#FF3B00', this.playerSpec.elementHex);
    addTeamRing(rBundle.object, this.mySide === 'blue' ? '#FF3B00' : '#00E5FF', this.rivalSpec.elementHex);

    this.player = {
      id: 'player',
      isPlayer: true,
      team: this.mySide,
      name: this.playerName,
      spec: this.playerSpec,
      bundle: pBundle,
      animator: new HeroAnimator(pBundle),
      x: pSpawn.x,
      z: pSpawn.z,
      yaw: pSpawn.yaw,
      spawnX: pSpawn.x,
      spawnZ: pSpawn.z,
      hp: this.playerSpec.combat.maxHp,
      maxHp: this.playerSpec.combat.maxHp,
      shield: 0,
      stunTimer: 0,
      respawnTimer: 0,
      alive: true,
      cooldowns: { basic: 0, q: 0, e: 0, r: 0, heal: 0 },
      maxCooldowns: {
        basic: this.playerSpec.combat.basicCd,
        q: this.playerSpec.skills.q.cd,
        e: this.playerSpec.skills.e.cd,
        r: this.playerSpec.skills.r.cd,
        heal: 11.0,
      },
    };

    this.rival = {
      id: 'rival',
      isPlayer: false,
      team: this.mySide === 'blue' ? 'red' : 'blue',
      name: this.rivalName,
      spec: this.rivalSpec,
      bundle: rBundle,
      animator: new HeroAnimator(rBundle),
      x: rSpawn.x,
      z: rSpawn.z,
      yaw: rSpawn.yaw,
      targetX: rSpawn.x,
      targetZ: rSpawn.z,
      spawnX: rSpawn.x,
      spawnZ: rSpawn.z,
      hp: this.rivalSpec.combat.maxHp,
      maxHp: this.rivalSpec.combat.maxHp,
      shield: 0,
      stunTimer: 0,
      respawnTimer: 0,
      alive: true,
      cooldowns: { basic: 0, q: 0, e: 0, r: 0, heal: 0 },
    };
  }

  /**
   * Receives live PvP packets relayed from `server/wsArena.js` (preserves 100% existing protocol!).
   */
  handleWsPacket(msg) {
    if (!this.isOpen || this.mode !== 'pvp' || !this.rival || !msg) return;
    if (msg.type === 'state') {
      if (typeof msg.x === 'number') this.rival.targetX = clamp(msg.x, LANE_MIN_X, LANE_MAX_X);
      if (typeof msg.z === 'number') this.rival.targetZ = clamp(msg.z, LANE_MIN_Z, LANE_MAX_Z);
      if (typeof msg.yaw === 'number') this.rival.yaw = msg.yaw;
      if (typeof msg.hp === 'number') this.rival.hp = clamp(msg.hp, 0, this.rival.maxHp);
      if (typeof msg.shield === 'number') this.rival.shield = Math.max(0, msg.shield);
      this.rival.alive = this.rival.hp > 0;
      this.rival.bundle.object.visible = this.rival.alive;
    } else if (msg.type === 'skill') {
      const slot = msg.slot || 'basic';
      this.executeCombatAction(this.rival, slot, true);
    } else if (msg.type === 'hit') {
      if (this.player && this.player.alive && typeof msg.dmg === 'number') {
        this.applyDamage(this.player, msg.dmg, this.rival, msg.stun || 0);
      }
    } else if (msg.type === 'objective' && msg.targetId && this.structures?.[msg.targetId]) {
      const st = this.structures[msg.targetId];
      if (st.alive) this.damageStructure(st, msg.dmg || 0, this.rival.team);
    } else if (msg.type === 'peer_left') {
      this.vfx.showBanner('⚡ TU RIVAL ABANDONÓ — ¡VICTORIA!', '#4ADE80');
      this.finishMatch(true, 'Tu rival abandonó el duelo en vivo.');
    }
  }

  sendWs(obj) {
    if (this.mode !== 'pvp' || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    try {
      this.ws.send(JSON.stringify(obj));
    } catch {}
  }

  handlePlayerAction(slot) {
    if (!this.matchActive || this.pausedByGuard || this.exitModalOpen) return;
    if (!this.player || !this.player.alive || this.player.stunTimer > 0) return;
    if ((this.player.cooldowns[slot] || 0) > 0.02) return;

    this.executeCombatAction(this.player, slot, false);
    if (this.mode === 'pvp') {
      this.sendWs({ type: 'skill', slot });
    }
  }

  findNearestHostile(actor, maxRange) {
    let best = null;
    let bestDist = maxRange;

    // 1. Enemy Hero
    const enemyHero = actor === this.player ? this.rival : this.player;
    if (enemyHero && enemyHero.alive) {
      const d = Math.hypot(enemyHero.x - actor.x, enemyHero.z - actor.z);
      if (d <= bestDist) {
        best = { kind: 'hero', ref: enemyHero, x: enemyHero.x, z: enemyHero.z };
        bestDist = d;
      }
    }

    // 2. Enemy Minions
    for (const m of this.minions) {
      if (!m.alive || m.team === actor.team) continue;
      const d = Math.hypot(m.x - actor.x, m.z - actor.z);
      if (d <= bestDist) {
        best = { kind: 'minion', ref: m, x: m.x, z: m.z };
        bestDist = d;
      }
    }

    // 3. Enemy Tower & Nexus
    const enemyTower = actor.team === 'blue' ? this.structures.redTower : this.structures.blueTower;
    const enemyNexus = actor.team === 'blue' ? this.structures.redNexus : this.structures.blueNexus;
    for (const st of [enemyTower, enemyNexus]) {
      if (!st.alive) continue;
      // Nexus protected while outer tower stands (unless close siege)
      if (st === enemyNexus && enemyTower.alive) continue;
      const d = Math.hypot(st.x - actor.x, st.z - actor.z) - 1.5;
      if (d <= bestDist) {
        best = { kind: 'structure', ref: st, x: st.x, z: st.z };
        bestDist = d;
      }
    }
    return best;
  }

  executeCombatAction(actor, slot, isRemoteVisualOnly = false) {
    const spec = actor.spec;

    if (slot === 'heal') {
      actor.cooldowns.heal = 11.0;
      const healAmt = Math.round(actor.maxHp * 0.24);
      actor.hp = Math.min(actor.maxHp, actor.hp + healAmt);
      this.vfx.spawnFresnelShield(actor.bundle.object, '#4ADE80', 1.4);
      this.vfx.spawnFloatingText({ x: actor.x, y: 2.2, z: actor.z }, `+${healAmt} HP`, '#4ADE80', this.el.canvas);
      return;
    }

    const isBasic = slot === 'basic';
    const sk = isBasic ? null : spec.skills[slot];
    const range = isBasic ? spec.combat.basicRange : sk.range;
    const dmg = isBasic ? spec.combat.basicDmg : sk.dmg;
    const cd = isBasic ? spec.combat.basicCd : sk.cd;
    actor.cooldowns[slot] = cd;

    // Auto-orient toward nearest enemy in range (mobile & PC Space feel!)
    const target = this.findNearestHostile(actor, Math.max(range + 1.2, 6.2));
    if (target) {
      actor.yaw = Math.atan2(target.x - actor.x, target.z - actor.z);
    }

    const animState = isBasic ? 'Attack_01' : slot === 'q' ? 'Skill_01' : slot === 'e' ? 'Skill_02' : 'Ultimate';
    actor.animator.playAction(animState);

    const fxColor = sk?.color || spec.elementHex;
    const forwardX = actor.x + Math.sin(actor.yaw) * Math.min(range, 3.6);
    const forwardZ = actor.z + Math.cos(actor.yaw) * Math.min(range, 3.6);
    const impactPos = target ? { x: target.x, z: target.z } : { x: forwardX, z: forwardZ };

    // Movement dashes / blinks / shields / Gizmo turret
    if (sk) {
      if (sk.shield) {
        actor.shield = Math.min(600, actor.shield + sk.shield);
        this.vfx.spawnFresnelShield(actor.bundle.object, fxColor, 2.5);
      }
      if (sk.heal) {
        actor.hp = Math.min(actor.maxHp, actor.hp + sk.heal);
        this.vfx.spawnFloatingText({ x: actor.x, y: 2.3, z: actor.z }, `+${sk.heal}`, '#4ADE80', this.el.canvas);
      }
      if (sk.kind === 'dash_knock' || sk.kind === 'pierce_dash' || sk.kind === 'ice_skate' || sk.kind === 'star_dash' || sk.kind === 'spin_advance') {
        actor.x = clamp(actor.x + Math.sin(actor.yaw) * 3.0, LANE_MIN_X, LANE_MAX_X);
        actor.z = clamp(actor.z + Math.cos(actor.yaw) * 3.0, LANE_MIN_Z, LANE_MAX_Z);
      } else if (sk.kind === 'backflip_mine') {
        actor.x = clamp(actor.x - Math.sin(actor.yaw) * 3.2, LANE_MIN_X, LANE_MAX_X);
        actor.z = clamp(actor.z - Math.cos(actor.yaw) * 3.2, LANE_MIN_Z, LANE_MAX_Z);
      } else if (sk.kind === 'shadow_blink' && target) {
        actor.x = clamp(target.x - Math.sin(actor.yaw) * 1.1, LANE_MIN_X, LANE_MAX_X);
        actor.z = clamp(target.z - Math.cos(actor.yaw) * 1.1, LANE_MIN_Z, LANE_MAX_Z);
      } else if (sk.kind === 'deploy_turret') {
        const mesh = buildElfTurretMesh();
        mesh.position.set(forwardX, 0, forwardZ);
        this.scene.add(mesh);
        this.deployedTurrets.push({
          team: actor.team,
          owner: actor,
          x: forwardX,
          z: forwardZ,
          mesh,
          life: 6.0,
          fireCd: 0.4,
        });
      }
      this.vfx.spawnSkillSpectacle(sk.kind, { x: actor.x, y: 0, z: actor.z }, impactPos, actor.yaw, fxColor, actor.bundle.object);
    } else {
      this.vfx.spawnSlashRibbon({ x: actor.x, y: 0, z: actor.z }, actor.yaw, fxColor, 1.0);
    }

    if (isRemoteVisualOnly) return;

    // Apply damage (ranged projectile or melee/AoE hit)
    const isRanged = range >= 4.2 && (isBasic || sk?.kind?.includes('bolt') || sk?.kind?.includes('orb') || sk?.kind?.includes('shot') || sk?.kind?.includes('arrow') || sk?.kind?.includes('bomb'));
    if (isRanged) {
      this.spawnProjectile(actor, impactPos.x, impactPos.z, dmg, fxColor, sk?.radius || 1.2, sk?.stun || 0);
    } else {
      this.applyAreaDamage(actor, impactPos.x, impactPos.z, sk?.radius || 2.5, dmg, sk?.stun || 0, sk?.kind);
    }
  }

  spawnProjectile(owner, tx, tz, dmg, colorHex, radius = 1.2, stun = 0) {
    const dx = tx - owner.x;
    const dz = tz - owner.z;
    const dist = Math.max(0.1, Math.hypot(dx, dz));
    const vx = (dx / dist) * 17.5;
    const vz = (dz / dist) * 17.5;
    const mesh = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.28, 1),
      new THREE.MeshBasicMaterial({ color: colorHex, toneMapped: false })
    );
    mesh.position.set(owner.x, 1.15, owner.z);
    this.scene.add(mesh);
    this.projectiles.push({
      owner,
      team: owner.team,
      x: owner.x,
      z: owner.z,
      vx,
      vz,
      dmg,
      radius,
      stun,
      colorHex,
      life: 1.05,
      mesh,
    });
  }

  applyAreaDamage(attacker, cx, cz, radius, dmg, stun = 0, skillKind = '') {
    const enemyHero = attacker === this.player ? this.rival : this.player;
    if (enemyHero && enemyHero.alive) {
      const d = Math.hypot(enemyHero.x - cx, enemyHero.z - cz);
      if (d <= radius + 0.9) {
        if (skillKind === 'hook_pull' || skillKind === 'gravity_pull') {
          enemyHero.x = clamp(enemyHero.x + (attacker.x - enemyHero.x) * 0.52, LANE_MIN_X, LANE_MAX_X);
          enemyHero.z = clamp(enemyHero.z + (attacker.z - enemyHero.z) * 0.52, LANE_MIN_Z, LANE_MAX_Z);
        }
        this.applyDamage(enemyHero, dmg, attacker, stun);
        if (this.mode === 'pvp' && attacker === this.player) {
          this.sendWs({ type: 'hit', dmg, stun });
        }
      }
    }

    for (const m of this.minions) {
      if (!m.alive || m.team === attacker.team) continue;
      if (Math.hypot(m.x - cx, m.z - cz) <= radius + 0.7) {
        m.hp -= dmg;
        if (m.hp <= 0) {
          m.alive = false;
          this.scene.remove(m.mesh);
          this.vfx.spawnRunicAoE(m.x, m.z, 1.0, attacker.spec?.elementHex || '#D4AF37', 0.35);
        }
      }
    }

    const enemyTower = attacker.team === 'blue' ? this.structures.redTower : this.structures.blueTower;
    const enemyNexus = attacker.team === 'blue' ? this.structures.redNexus : this.structures.blueNexus;
    for (const st of [enemyTower, enemyNexus]) {
      if (!st.alive) continue;
      if (st === enemyNexus && enemyTower.alive) continue;
      if (Math.hypot(st.x - cx, st.z - cz) <= radius + 2.1) {
        this.damageStructure(st, dmg, attacker.team);
        if (this.mode === 'pvp' && attacker === this.player) {
          this.sendWs({ type: 'objective', targetId: st.id, dmg });
        }
      }
    }
  }

  applyDamage(victim, rawDmg, attacker, stun = 0) {
    if (!victim.alive) return;
    let dmg = Math.max(10, Math.round(rawDmg));
    if (victim.shield > 0) {
      const absorbed = Math.min(victim.shield, dmg);
      victim.shield -= absorbed;
      dmg -= absorbed;
    }
    victim.hp = Math.max(0, victim.hp - dmg);
    if (stun > 0) victim.stunTimer = Math.max(victim.stunTimer, stun);

    // 90ms White Hit-Flash + Floating Damage Number!
    this.vfx.triggerHitFlash(victim.bundle.object, 0.09);
    this.vfx.spawnFloatingText(
      { x: victim.x, y: 2.35, z: victim.z },
      `-${Math.round(rawDmg)}`,
      victim === this.player ? '#FF5252' : '#FACC15',
      this.el.canvas
    );

    if (victim.hp <= 0) {
      victim.alive = false;
      victim.respawnTimer = 6.5;
      victim.bundle.object.visible = false;
      this.vfx.spawnOrbitalPillar(victim.x, victim.z, 2.2, '#FF3B00', 0.85);
      this.vfx.triggerShake(0.28, 0.22);

      const killerTeam = attacker?.team || (victim.team === 'blue' ? 'red' : 'blue');
      this.kills[killerTeam] += 1;
      this.el.sbBlue.textContent = String(this.kills.blue);
      this.el.sbRed.textContent = String(this.kills.red);

      if (!this.firstBloodTaken) {
        this.firstBloodTaken = true;
        this.vfx.showBanner('🔥 ¡PRIMERA BAJA!', '#FF3B00');
      } else {
        this.vfx.showBanner(`⚔️ ${victim.name.toUpperCase()} ELIMINADO`, killerTeam === this.mySide ? '#00E5FF' : '#FF3B00');
      }
    }
  }

  damageStructure(st, dmg, attackerTeam) {
    if (!st.alive) return;
    st.hp = Math.max(0, st.hp - Math.round(dmg));
    this.vfx.spawnFloatingText({ x: st.x, y: 3.4, z: st.z }, `-${Math.round(dmg)}`, '#F59E0B', this.el.canvas);

    if (st.hp <= 0) {
      st.alive = false;
      this.vfx.spawnOrbitalPillar(st.x, st.z, 4.4, '#FF3B00', 1.4);
      this.vfx.triggerShake(0.42, 0.36);

      if (st.id === 'blueTower' || st.id === 'redTower') {
        this.vfx.showBanner('🏰 ¡TORRE DESTRUIDA!', '#D4AF37');
      } else {
        // Nexus Shatter Explosion -> Victory or Defeat!
        const playerWon = (st.id === 'redNexus' && this.mySide === 'blue') || (st.id === 'blueNexus' && this.mySide === 'red');
        this.vfx.showBanner(playerWon ? '🏆 ¡VICTORIA!' : '💀 DERROTA', playerWon ? '#4ADE80' : '#FF3B00');
        if (this.mode === 'pvp') {
          this.sendWs({ type: 'match_end', winnerSide: playerWon ? this.mySide : this.rival.team });
        }
        this.finishMatch(
          playerWon,
          playerWon
            ? `¡Destruiste el Nexo enemigo con ${this.playerSpec.name}!`
            : `El Nexo aliado cayó ante ${this.rivalSpec.name}.`
        );
      }
    }
  }

  spawnMinionWave() {
    for (const team of ['blue', 'red']) {
      const startX = team === 'blue' ? -17.8 : 17.8;
      const baseZ = team === 'blue' ? 1.4 : -1.4;
      for (let i = 0; i < 2; i++) {
        const z = baseZ + (i === 0 ? -1.1 : 1.1);
        const mesh = buildMiniUnitMesh(team === 'blue' ? '#1E5EFF' : '#9A272B', 0.72);
        mesh.position.set(startX, 0, z);
        this.scene.add(mesh);
        this.minions.push({
          id: `m-${team}-${Date.now()}-${i}`,
          team,
          x: startX,
          z,
          hp: 260,
          maxHp: 260,
          alive: true,
          cd: 0,
          mesh,
        });
      }
    }
  }

  updateAI(dt) {
    const ai = this.rival;
    if (!ai || !ai.alive || ai.stunTimer > 0) return;

    const target = this.findNearestHostile(ai, 18.0);
    const enemyNexus = ai.team === 'blue' ? this.structures.redNexus : this.structures.blueNexus;
    const goalX = ai.hp < ai.maxHp * 0.25 ? ai.spawnX : target ? target.x : enemyNexus.x;
    const goalZ = ai.hp < ai.maxHp * 0.25 ? ai.spawnZ : target ? target.z : enemyNexus.z;

    const dx = goalX - ai.x;
    const dz = goalZ - ai.z;
    const dist = Math.hypot(dx, dz);
    const desiredDist = target ? Math.max(1.8, ai.spec.combat.basicRange * 0.88) : 0.8;

    let moving = false;
    if (dist > desiredDist) {
      const sp = ai.spec.combat.moveSpeed * 0.88;
      ai.x = clamp(ai.x + (dx / dist) * sp * dt, LANE_MIN_X, LANE_MAX_X);
      ai.z = clamp(ai.z + (dz / dist) * sp * dt, LANE_MIN_Z, LANE_MAX_Z);
      ai.yaw = Math.atan2(dx, dz);
      moving = true;
    }
    ai.animator.setMovementState(moving);

    if (ai.hp < ai.maxHp * 0.45 && ai.cooldowns.heal <= 0) {
      this.executeCombatAction(ai, 'heal', false);
    } else if (target && dist <= ai.spec.skills.r.range && ai.cooldowns.r <= 0 && target.kind === 'hero') {
      this.executeCombatAction(ai, 'r', false);
    } else if (target && dist <= ai.spec.skills.q.range && ai.cooldowns.q <= 0) {
      this.executeCombatAction(ai, 'q', false);
    } else if (target && dist <= ai.spec.skills.e.range && ai.cooldowns.e <= 0) {
      this.executeCombatAction(ai, 'e', false);
    } else if (target && dist <= ai.spec.combat.basicRange + 0.5 && ai.cooldowns.basic <= 0) {
      this.executeCombatAction(ai, 'basic', false);
    }
  }

  updateMinionsAndTurrets(dt) {
    // Minion waves
    this.waveTimer -= dt;
    if (this.waveTimer <= 0) {
      this.waveTimer = 14.0;
      if (this.minions.length < 14) this.spawnMinionWave();
    }

    for (let i = this.minions.length - 1; i >= 0; i--) {
      const m = this.minions[i];
      if (!m.alive) {
        this.minions.splice(i, 1);
        continue;
      }
      m.cd = Math.max(0, m.cd - dt);
      const target = this.findNearestHostile(m, 9.0);
      const enemyNexus = m.team === 'blue' ? this.structures.redNexus : this.structures.blueNexus;
      const gx = target ? target.x : enemyNexus.x;
      const gz = target ? target.z : enemyNexus.z;
      const dx = gx - m.x;
      const dz = gz - m.z;
      const dist = Math.hypot(dx, dz);

      if (dist > 1.75) {
        m.x += (dx / dist) * 2.55 * dt;
        m.z += (dz / dist) * 2.55 * dt;
        m.mesh.position.set(m.x, 0, m.z);
        m.mesh.rotation.y = Math.atan2(dx, dz);
      } else if (target && m.cd <= 0) {
        m.cd = 1.15;
        if (target.kind === 'hero') this.applyDamage(target.ref, 24, m, 0);
        else if (target.kind === 'minion') {
          target.ref.hp -= 32;
          if (target.ref.hp <= 0) {
            target.ref.alive = false;
            this.scene.remove(target.ref.mesh);
          }
        } else if (target.kind === 'structure') {
          this.damageStructure(target.ref, 28, m.team);
        }
      }
    }

    // Defense Turrets (lock-on laser + pulsing red range ring!)
    for (const t of [this.structures.blueTower, this.structures.redTower]) {
      t.lockedTargetPos = null;
      if (!t.alive) continue;
      t.cd = Math.max(0, t.cd - dt);

      const range = 6.8;
      // Prefer enemy minion first, else lock onto enemy hero!
      let chosen = null;
      for (const m of this.minions) {
        if (!m.alive || m.team === t.team) continue;
        if (Math.hypot(m.x - t.x, m.z - t.z) <= range) {
          chosen = { kind: 'minion', ref: m, x: m.x, z: m.z };
          break;
        }
      }
      if (!chosen) {
        const enemyHero = t.team === this.player.team ? this.rival : this.player;
        if (enemyHero && enemyHero.alive && Math.hypot(enemyHero.x - t.x, enemyHero.z - t.z) <= range) {
          chosen = { kind: 'hero', ref: enemyHero, x: enemyHero.x, z: enemyHero.z };
          t.lockedTargetPos = { x: enemyHero.x, z: enemyHero.z };
        }
      }
      if (chosen && t.cd <= 0) {
        t.cd = 1.25;
        if (chosen.kind === 'hero') {
          this.applyDamage(chosen.ref, 135, { team: t.team }, 0);
        } else {
          chosen.ref.hp -= 120;
          if (chosen.ref.hp <= 0) {
            chosen.ref.alive = false;
            this.scene.remove(chosen.ref.mesh);
          }
        }
      }
    }

    // Gizmo's Deployed 3D Elf Turrets (fires for 6 seconds!)
    for (let i = this.deployedTurrets.length - 1; i >= 0; i--) {
      const dtTurret = this.deployedTurrets[i];
      dtTurret.life -= dt;
      dtTurret.fireCd -= dt;
      if (dtTurret.life <= 0) {
        this.scene.remove(dtTurret.mesh);
        this.deployedTurrets.splice(i, 1);
        continue;
      }
      if (dtTurret.fireCd <= 0) {
        dtTurret.fireCd = 0.72;
        const tgt = this.findNearestHostile({ team: dtTurret.team, x: dtTurret.x, z: dtTurret.z }, 7.0);
        if (tgt) {
          dtTurret.mesh.rotation.y = Math.atan2(tgt.x - dtTurret.x, tgt.z - dtTurret.z);
          this.spawnProjectile(dtTurret.owner, tgt.x, tgt.z, 55, '#00E5FF', 1.1, 0);
        }
      }
    }

    // Active Projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.life -= dt;
      pr.x += pr.vx * dt;
      pr.z += pr.vz * dt;
      pr.mesh.position.set(pr.x, 1.15, pr.z);
      pr.mesh.rotation.y += dt * 9;

      const enemyHero = pr.owner === this.player ? this.rival : this.player;
      let hit = false;
      if (enemyHero && enemyHero.alive && Math.hypot(enemyHero.x - pr.x, enemyHero.z - pr.z) <= 1.25) {
        hit = true;
      } else {
        for (const m of this.minions) {
          if (m.alive && m.team !== pr.team && Math.hypot(m.x - pr.x, m.z - pr.z) <= 1.05) {
            hit = true;
            break;
          }
        }
      }

      if (hit || pr.life <= 0) {
        if (hit) {
          this.applyAreaDamage(pr.owner, pr.x, pr.z, pr.radius, pr.dmg, pr.stun);
          this.vfx.spawnRunicAoE(pr.x, pr.z, pr.radius, pr.colorHex, 0.45);
        }
        this.scene.remove(pr.mesh);
        pr.mesh.geometry?.dispose?.();
        pr.mesh.material?.dispose?.();
        this.projectiles.splice(i, 1);
      }
    }
  }

  updateFloatingBars() {
    const rect = this.el.canvas.getBoundingClientRect();
    const entries = [
      { id: 'player', x: this.player.x, y: 2.55, z: this.player.z, hp: this.player.hp, maxHp: this.player.maxHp, shield: this.player.shield, label: this.player.name, team: this.player.team, alive: this.player.alive },
      { id: 'rival', x: this.rival.x, y: 2.55, z: this.rival.z, hp: this.rival.hp, maxHp: this.rival.maxHp, shield: this.rival.shield, label: this.rival.name, team: this.rival.team, alive: this.rival.alive },
      { id: 'blueTower', x: this.structures.blueTower.x, y: 4.5, z: this.structures.blueTower.z, hp: this.structures.blueTower.hp, maxHp: this.structures.blueTower.maxHp, shield: 0, label: 'Torre Azul', team: 'blue', alive: this.structures.blueTower.alive },
      { id: 'redTower', x: this.structures.redTower.x, y: 4.5, z: this.structures.redTower.z, hp: this.structures.redTower.hp, maxHp: this.structures.redTower.maxHp, shield: 0, label: 'Torre Roja', team: 'red', alive: this.structures.redTower.alive },
      { id: 'blueNexus', x: this.structures.blueNexus.x, y: 4.6, z: this.structures.blueNexus.z, hp: this.structures.blueNexus.hp, maxHp: this.structures.blueNexus.maxHp, shield: 0, label: 'Nexo Azul', team: 'blue', alive: this.structures.blueNexus.alive },
      { id: 'redNexus', x: this.structures.redNexus.x, y: 4.6, z: this.structures.redNexus.z, hp: this.structures.redNexus.hp, maxHp: this.structures.redNexus.maxHp, shield: 0, label: 'Nexo Rojo', team: 'red', alive: this.structures.redNexus.alive },
    ];

    for (const e of entries) {
      let node = this.hpBarPool.get(e.id);
      if (!node) {
        node = document.createElement('div');
        node.style.cssText = 'position:absolute;transform:translate(-50%,-100%);pointer-events:none;width:88px;text-align:center;';
        node.innerHTML = `
          <div style="font-size:10px;font-weight:900;color:#fff;text-shadow:0 1px 4px #000;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;" data-b-lbl></div>
          <div style="height:7px;border-radius:999px;background:rgba(7,9,14,0.88);border:1px solid rgba(212,175,55,0.65);overflow:hidden;position:relative;">
            <div data-b-hp style="height:100%;transition:width 0.08s linear;"></div>
            <div data-b-sh style="position:absolute;top:0;right:0;height:100%;background:rgba(255,255,255,0.8);"></div>
          </div>
        `;
        this.el.barsLayer.appendChild(node);
        this.hpBarPool.set(e.id, node);
      }

      if (!e.alive) {
        node.style.display = 'none';
        continue;
      }
      const v = new THREE.Vector3(e.x, e.y, e.z).project(this.camera);
      if (v.z > 1) {
        node.style.display = 'none';
        continue;
      }
      const sx = ((v.x + 1) / 2) * rect.width;
      const sy = ((-v.y + 1) / 2) * rect.height;
      node.style.display = 'block';
      node.style.left = `${Math.round(sx)}px`;
      node.style.top = `${Math.round(sy)}px`;
      node.querySelector('[data-b-lbl]').textContent = e.label;
      const hpBar = node.querySelector('[data-b-hp]');
      hpBar.style.width = `${clamp((e.hp / Math.max(1, e.maxHp)) * 100, 0, 100)}%`;
      hpBar.style.background = e.team === this.mySide ? 'linear-gradient(90deg,#16a34a,#00E5FF)' : 'linear-gradient(90deg,#9A272B,#FF3B00)';
      const shBar = node.querySelector('[data-b-sh]');
      shBar.style.width = `${clamp((e.shield / Math.max(1, e.maxHp)) * 100, 0, 45)}%`;
    }
  }

  drawMinimap() {
    const ctx = this.el.minimap.getContext('2d');
    const w = this.el.minimap.width;
    const h = this.el.minimap.height;
    ctx.fillStyle = 'rgba(7, 9, 14, 0.9)';
    ctx.fillRect(0, 0, w, h);

    // Bridge lane
    ctx.fillStyle = '#182235';
    ctx.fillRect(8, 12, w - 16, h - 24);
    ctx.strokeStyle = 'rgba(212, 175, 55, 0.45)';
    ctx.strokeRect(8, 12, w - 16, h - 24);

    const mx = (x) => ((x - LANE_MIN_X) / (LANE_MAX_X - LANE_MIN_X)) * (w - 20) + 10;
    const mz = (z) => ((z - LANE_MIN_Z) / (LANE_MAX_Z - LANE_MIN_Z)) * (h - 24) + 12;

    for (const st of Object.values(this.structures)) {
      if (!st.alive) continue;
      ctx.fillStyle = st.team === 'blue' ? '#1E5EFF' : '#FF3B00';
      ctx.fillRect(mx(st.x) - 3, mz(st.z) - 3, 6, 6);
    }
    for (const m of this.minions) {
      if (!m.alive) continue;
      ctx.fillStyle = m.team === 'blue' ? '#60a5fa' : '#f87171';
      ctx.beginPath();
      ctx.arc(mx(m.x), mz(m.z), 2, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const hero of [this.player, this.rival]) {
      if (!hero || !hero.alive) continue;
      const hx = mx(hero.x);
      const hy = mz(hero.z);
      const r = 6.5;
      const img = hero === this.player ? this.minimapAvatars?.player : this.minimapAvatars?.rival;
      ctx.save();
      ctx.beginPath();
      ctx.arc(hx, hy, r, 0, Math.PI * 2);
      ctx.clip();
      if (img && img.complete && img.naturalWidth > 0) {
        const sw = img.naturalWidth;
        const sh = img.naturalHeight;
        const crop = Math.min(sw, sh) * 0.52;
        ctx.drawImage(img, (sw - crop) / 2, sh * 0.05, crop, crop, hx - r, hy - r, r * 2, r * 2);
      } else {
        ctx.fillStyle = hero === this.player ? '#00E5FF' : '#FF3B00';
        ctx.fillRect(hx - r, hy - r, r * 2, r * 2);
      }
      ctx.restore();
      ctx.strokeStyle = hero === this.player ? '#00E5FF' : '#FF3B00';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(hx, hy, r, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  toggleExitModal(forceState) {
    if (!this.isOpen) return;
    this.exitModalOpen = typeof forceState === 'boolean' ? forceState : !this.exitModalOpen;
    this.el.exitModal.hidden = !this.exitModalOpen;
    this.controls.setPaused(this.exitModalOpen || this.pausedByGuard || !this.matchActive);
    if (this.exitModalOpen) {
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
    } else if (this.isOpen && !this.rafId) {
      this.lastTime = performance.now();
      this.loop(this.lastTime);
    }
  }

  finishMatch(victory, message) {
    if (!this.matchActive) return;
    this.matchActive = false;
    this.controls.setPaused(true);

    this.el.resultTitle.textContent = victory ? '🏆 ¡VICTORIA EN EL VALLE DE BASALTO!' : '💀 DERROTA EN LA ARENA';
    this.el.resultTitle.style.color = victory ? '#4ADE80' : '#FF6B6B';
    this.el.resultBody.textContent = `${message} Marcador final: Azul ${this.kills.blue} - ${this.kills.red} Rojo.`;
    this.el.resultModal.hidden = false;

    this.onMatchComplete?.({
      victory,
      kills: this.kills[this.mySide],
      deaths: this.kills[this.mySide === 'blue' ? 'red' : 'blue'],
      heroId: this.playerSpec.id,
      mode: this.mode,
      opponentUserId: this.opponentUserId,
    });
  }

  loop = (now) => {
    if (!this.isOpen) {
      this.rafId = null;
      return;
    }
    this.rafId = requestAnimationFrame(this.loop);

    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;

    if (this.matchActive && !this.pausedByGuard && !this.exitModalOpen && this.player && this.rival) {
      this.elapsed += dt;
      const mins = String(Math.floor(this.elapsed / 60)).padStart(2, '0');
      const secs = String(Math.floor(this.elapsed % 60)).padStart(2, '0');
      this.el.sbClock.textContent = `${mins}:${secs}`;

      // Cooldowns & respawns
      for (const h of [this.player, this.rival]) {
        h.stunTimer = Math.max(0, h.stunTimer - dt);
        for (const k of Object.keys(h.cooldowns)) {
          h.cooldowns[k] = Math.max(0, h.cooldowns[k] - dt);
        }
        if (!h.alive) {
          h.respawnTimer -= dt;
          if (h.respawnTimer <= 0) {
            h.alive = true;
            h.hp = h.maxHp;
            h.shield = 0;
            h.x = h.spawnX;
            h.z = h.spawnZ;
            h.bundle.object.visible = true;
            this.vfx.spawnFresnelShield(h.bundle.object, '#00E5FF', 1.4);
          }
        }
      }

      // Player Movement (Multi-Touch Joystick OR Normalized 8-way WASD!)
      if (this.player.alive && this.player.stunTimer <= 0) {
        const mv = this.controls.getMovementVector();
        const moving = mv.x !== 0 || mv.z !== 0;
        if (moving) {
          const sp = this.playerSpec.combat.moveSpeed;
          this.player.x = clamp(this.player.x + mv.x * sp * dt, LANE_MIN_X, LANE_MAX_X);
          this.player.z = clamp(this.player.z + mv.z * sp * dt, LANE_MIN_Z, LANE_MAX_Z);
          const targetYaw = Math.atan2(mv.x, mv.z);
          let diff = targetYaw - this.player.yaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          this.player.yaw += diff * Math.min(1, dt * 14);
        }
        this.player.animator.setMovementState(moving);
      }

      // Sync Player 3D Transform
      this.player.bundle.object.position.set(this.player.x, 0, this.player.z);
      this.player.bundle.object.rotation.y = this.computeHeroVisualYaw(this.player.bundle, this.player.yaw);

      // Update Rival (AI or Smooth PvP Interpolation)
      if (this.mode === 'ai') {
        this.updateAI(dt);
      } else if (this.rival.alive) {
        const dx = this.rival.targetX - this.rival.x;
        const dz = this.rival.targetZ - this.rival.z;
        this.rival.x += dx * Math.min(1, dt * 12);
        this.rival.z += dz * Math.min(1, dt * 12);
        this.rival.animator.setMovementState(Math.hypot(dx, dz) > 0.12);
      }
      this.rival.bundle.object.position.set(this.rival.x, 0, this.rival.z);
      this.rival.bundle.object.rotation.y = this.computeHeroVisualYaw(this.rival.bundle, this.rival.yaw);

      // Send PvP sync at 18 Hz
      if (this.mode === 'pvp' && now - this.lastWsStateSentAt > 55) {
        this.lastWsStateSentAt = now;
        this.sendWs({
          type: 'state',
          x: Number(this.player.x.toFixed(2)),
          z: Number(this.player.z.toFixed(2)),
          yaw: Number(this.player.yaw.toFixed(2)),
          hp: Math.round(this.player.hp),
          shield: Math.round(this.player.shield),
        });
      }

      this.updateMinionsAndTurrets(dt);

      // Update PC HUD HP + SVG Cooldowns
      const hpPct = clamp((this.player.hp / Math.max(1, this.player.maxHp)) * 100, 0, 100);
      this.el.pcHpFill.style.width = `${hpPct}%`;
      this.el.pcHpText.textContent = `${Math.round(this.player.hp)} / ${this.player.maxHp} HP${this.player.shield > 0 ? ` (+${Math.round(this.player.shield)})` : ''}`;
      this.controls.updateCooldownVisuals(this.player.cooldowns, this.player.maxCooldowns);

      // Update 3D Animators, Map & Pooled VFX
      this.player.animator.update(dt);
      this.rival.animator.update(dt);
      this.map.update(dt, this.elapsed, this.structures);
      this.vfx.update(dt);

      // Smooth MOBA Follow Camera + Damped Micro Camera-Shake (Punchy Mobile Legends close-up framing)
      const camTargetX = clamp(this.player.x * 0.84, -15.5, 15.5);
      const camTargetZ = clamp(this.player.z * 0.55, -4.4, 4.4);
      const shake = this.vfx.getShakeOffset(dt);
      this.camera.position.x += (camTargetX + shake.x - this.camera.position.x) * Math.min(1, dt * 6.5);
      this.camera.position.y += (10.6 + shake.y - this.camera.position.y) * Math.min(1, dt * 6.5);
      this.camera.position.z += (camTargetZ + 11.4 - this.camera.position.z) * Math.min(1, dt * 6.5);
      this.camera.lookAt(camTargetX, 1.0, camTargetZ);

      this.updateFloatingBars();
      this.drawMinimap();
      this.renderer?.render(this.scene, this.camera);
    }
  };

  cleanupSession(resumeMainTree = true) {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.controls?.disable();
    this.landscapeGuard?.deactivate();
    if (this._onResize) {
      window.removeEventListener('resize', this._onResize);
      this._onResize = null;
    }

    if (this.player?.bundle) {
      this.scene?.remove(this.player.bundle.object);
      disposeHeroObject(this.player.bundle.object);
    }
    if (this.rival?.bundle) {
      this.scene?.remove(this.rival.bundle.object);
      disposeHeroObject(this.rival.bundle.object);
    }
    for (const m of this.minions) {
      this.scene?.remove(m.mesh);
      disposeHeroObject(m.mesh);
    }
    this.minions = [];
    for (const dtT of this.deployedTurrets) {
      this.scene?.remove(dtT.mesh);
      disposeHeroObject(dtT.mesh);
    }
    this.deployedTurrets = [];
    for (const pr of this.projectiles) {
      this.scene?.remove(pr.mesh);
      pr.mesh.geometry?.dispose?.();
      pr.mesh.material?.dispose?.();
    }
    this.projectiles = [];

    this.vfx?.dispose();
    this.vfx = null;
    this.map?.dispose();
    this.map = null;
    this.envRT?.dispose();
    this.pmrem?.dispose();
    this.renderer?.dispose();
    this.renderer = null;
    this.scene = null;
    this.camera = null;

    this.hpBarPool.forEach((n) => n.remove());
    this.hpBarPool.clear();
    if (this.el?.barsLayer) this.el.barsLayer.innerHTML = '';
    if (this.el?.floatLayer) this.el.floatLayer.innerHTML = '';

    if (resumeMainTree) {
      this.onResumeMainTree?.();
    }
  }

  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.matchActive = false;
    this.el.root.hidden = true;
    this.el.exitModal.hidden = true;
    this.el.resultModal.hidden = true;
    this.cleanupSession(true);
    this.onClose?.();
  }
}
