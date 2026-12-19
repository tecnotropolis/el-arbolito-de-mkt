import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { HERO_REGISTRY, getHeroSpec } from '../heroes/HeroRegistry.js';
import { loadHeroModel, disposeHeroObject } from '../heroes/HeroAssetLoader.js';
import { HeroAnimator } from '../animation/HeroAnimator.js';
import { VFXEngine } from '../vfx/VFXEngine.js';
import { ROLE_ORDER, renderRoleBadgeHtml } from '../ui/roleBadges.js';
import { ENVIRONMENT_ASSETS, fetchHeroIntroUrl, getHeroVisualAssets } from '../assets/VisualAssetManifest.js';

/**
 * MÓDULO 4: Escaparate 360° AAA — "✨ Héroes 3D"
 * - Pedestal circular de obsidiana y cristal escarchado con anillo rúnico dorado giratorio y partículas ascendentes
 * - Iluminación PBR de 3 puntos + PMREM RoomEnvironment + Rim Light elemental dinámica + UnrealBloomPass
 * - OrbitControls con límites seguros + dolly/zoom cinematográfico en Ultimate
 * - Interfaz Dark Premium MOBA: selector filtrable de los 16 héroes, stats animados, skills Q/E/R y pruebas en vivo
 */
export class HeroShowcase360 {
  constructor(container, { initialHeroId = '01_krampus_rex', onSelectHero = null, onLaunchArena = null } = {}) {
    this.container = container;
    this.onSelectHero = onSelectHero;
    this.onLaunchArena = onLaunchArena;
    this.selectedHeroId = initialHeroId || HERO_REGISTRY[0].id;
    this.activeRoleFilter = 'Todos';

    this.disposed = false;
    this.isActive = false;
    this.rafId = null;
    this.lastTime = 0;

    this.heroBundle = null;
    this.heroAnimator = null;
    this.loadNonce = 0;
    this.dollyState = { active: false, elapsed: 0, duration: 1.5 };

    this.baseCamPos = new THREE.Vector3(0, 1.65, 4.15);
    this.baseTarget = new THREE.Vector3(0, 1.18, 0);

    this.renderShell();
    this.initThreeStage();
    this.bindUIEvents();
    this.renderRoster();
    this.selectHero(this.selectedHeroId);
    this.setActive(true);
  }

  renderShell() {
    this.container.innerHTML = `
      <div class="lcb-showcase-root" data-lcb-showcase>
        <!-- Left Panel: 16 Heroes Filterable by Role -->
        <aside class="lcb-roster-panel">
          <div class="lcb-roster-head">
            <span>⚔️ 16 HÉROES 3D</span>
            <span data-roster-count>16</span>
          </div>
          <div class="lcb-role-filters" data-role-filters>
            ${ROLE_ORDER.map(
              (role) => `<button type="button" class="lcb-filter-chip ${role === 'Todos' ? 'is-active' : ''}" data-role="${role}">${role}</button>`
            ).join('')}
          </div>
          <div class="lcb-hero-grid" data-hero-grid></div>
        </aside>

        <!-- Center Column: 360° PBR Studio Stage -->
        <section class="lcb-stage-col" data-stage-col>
          <div class="lcb-stage-preload-bg" data-stage-preload style="background-image:url('${ENVIRONMENT_ASSETS.showcasePedestal}')"></div>
          <canvas class="lcb-showcase-canvas" data-stage-canvas></canvas>

          <!-- Optional 3D Intro Cinematic Overlay (.webm / .mp4) with smooth crossfade -->
          <div class="lcb-intro-overlay" data-intro-overlay hidden>
            <video class="lcb-intro-video" data-intro-video muted playsinline preload="auto"></video>
            <div class="lcb-intro-controls">
              <button type="button" class="lcb-intro-mute-btn" data-intro-mute title="Activar/Silenciar audio">🔇</button>
              <button type="button" class="lcb-intro-skip-btn" data-intro-skip>⏭ Saltar / Ver 3D 360°</button>
            </div>
          </div>

          <button type="button" class="lcb-stage-replay-btn" data-intro-replay hidden>🎬 Ver Intro</button>

          <div class="lcb-stage-top-badge">
            <span>🌀 Arrastra 360°</span>
            <span style="opacity:0.45">•</span>
            <span data-stage-status>Estudio PBR Activo</span>
          </div>
          <div class="lcb-stage-action-bar">
            <button type="button" class="lcb-action-btn" data-preview-action="Attack_01">⚔️ Ataque</button>
            <button type="button" class="lcb-action-btn" data-preview-action="Skill_01">⚡ Hab. 1</button>
            <button type="button" class="lcb-action-btn" data-preview-action="Skill_02">🛡️ Hab. 2</button>
            <button type="button" class="lcb-action-btn lcb-action-btn--ult" data-preview-action="Ultimate">🔥 Ultimate</button>
          </div>
        </section>

        <!-- Right Panel: Hero Details, Animated Stat Bars, Official PBR Weapon/Attack Plates & Skills -->
        <aside class="lcb-details-panel" data-details-panel>
          <div>
            <div data-detail-badge></div>
            <h3 class="lcb-hero-name" data-detail-name>Krampus Rex</h3>
            <p class="lcb-hero-title" data-detail-title>Coloso del Solsticio</p>
            <p class="lcb-hero-weapon" data-detail-weapon></p>
          </div>

          <div class="lcb-visual-strip">
            <div class="lcb-visual-card">
              <div class="lcb-visual-card__label">⚔️ Arma PBR</div>
              <div class="lcb-visual-card__media" data-detail-weapon-media></div>
            </div>
            <div class="lcb-visual-card">
              <div class="lcb-visual-card__label">🔥 Ataque 3D</div>
              <div class="lcb-visual-card__media" data-detail-attack-media></div>
            </div>
          </div>

          <div class="lcb-stat-list">
            <div class="lcb-stat-row">
              <span>Durabilidad</span>
              <div class="lcb-stat-track"><div class="lcb-stat-fill lcb-stat-fill--dur" data-stat-dur style="width:0%"></div></div>
              <span class="lcb-stat-val" data-val-dur>0</span>
            </div>
            <div class="lcb-stat-row">
              <span>Ataque</span>
              <div class="lcb-stat-track"><div class="lcb-stat-fill lcb-stat-fill--atk" data-stat-atk style="width:0%"></div></div>
              <span class="lcb-stat-val" data-val-atk>0</span>
            </div>
            <div class="lcb-stat-row">
              <span>Poder de Habilidad</span>
              <div class="lcb-stat-track"><div class="lcb-stat-fill lcb-stat-fill--ap" data-stat-ap style="width:0%"></div></div>
              <span class="lcb-stat-val" data-val-ap>0</span>
            </div>
            <div class="lcb-stat-row">
              <span>Dificultad</span>
              <div class="lcb-stat-track"><div class="lcb-stat-fill lcb-stat-fill--dif" data-stat-dif style="width:0%"></div></div>
              <span class="lcb-stat-val" data-val-dif>0</span>
            </div>
          </div>

          <div class="lcb-skills-cards" data-skills-cards></div>

          <button type="button" class="lcb-launch-arena-btn" data-launch-arena>
            ⚔️ Entrar a la Arena MOBA con este Héroe
          </button>
        </aside>
      </div>
    `;

    this.el = {
      root: this.container.querySelector('[data-lcb-showcase]'),
      roleFilters: this.container.querySelector('[data-role-filters]'),
      heroGrid: this.container.querySelector('[data-hero-grid]'),
      rosterCount: this.container.querySelector('[data-roster-count]'),
      stageCol: this.container.querySelector('[data-stage-col]'),
      stagePreload: this.container.querySelector('[data-stage-preload]'),
      introOverlay: this.container.querySelector('[data-intro-overlay]'),
      introVideo: this.container.querySelector('[data-intro-video]'),
      introSkip: this.container.querySelector('[data-intro-skip]'),
      introMute: this.container.querySelector('[data-intro-mute]'),
      introReplay: this.container.querySelector('[data-intro-replay]'),
      canvas: this.container.querySelector('[data-stage-canvas]'),
      stageStatus: this.container.querySelector('[data-stage-status]'),
      detailBadge: this.container.querySelector('[data-detail-badge]'),
      detailName: this.container.querySelector('[data-detail-name]'),
      detailTitle: this.container.querySelector('[data-detail-title]'),
      detailWeapon: this.container.querySelector('[data-detail-weapon]'),
      detailWeaponMedia: this.container.querySelector('[data-detail-weapon-media]'),
      detailAttackMedia: this.container.querySelector('[data-detail-attack-media]'),
      statDur: this.container.querySelector('[data-stat-dur]'),
      statAtk: this.container.querySelector('[data-stat-atk]'),
      statAp: this.container.querySelector('[data-stat-ap]'),
      statDif: this.container.querySelector('[data-stat-dif]'),
      valDur: this.container.querySelector('[data-val-dur]'),
      valAtk: this.container.querySelector('[data-val-atk]'),
      valAp: this.container.querySelector('[data-val-ap]'),
      valDif: this.container.querySelector('[data-val-dif]'),
      skillsCards: this.container.querySelector('[data-skills-cards]'),
      launchBtn: this.container.querySelector('[data-launch-arena]'),
    };
  }

  initThreeStage() {
    const canvas = this.el.canvas;
    const width = Math.max(320, this.el.stageCol.clientWidth || 440);
    const height = Math.max(320, this.el.stageCol.clientHeight || 480);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#07090E');
    this.scene.fog = new THREE.FogExp2('#07090E', 0.055);

    this.camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 60);
    this.camera.position.copy(this.baseCamPos);

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setSize(width, height, false);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;

    // Procedural HDRI Studio Reflections (PMREMGenerator + RoomEnvironment)
    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.envRenderTarget = this.pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRenderTarget.texture;
    this.scene.environmentIntensity = 0.72;

    // Selective AAA Post-Processing: RenderPass + UnrealBloomPass + OutputPass
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.42, 0.55, 0.82);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    // Bounded OrbitControls (never clips beneath pedestal floor)
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.target.copy(this.baseTarget);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.075;
    this.controls.enablePan = false;
    this.controls.minDistance = 2.7;
    this.controls.maxDistance = 6.4;
    this.controls.minPolarAngle = Math.PI * 0.18;
    this.controls.maxPolarAngle = Math.PI * 0.485;
    this.controls.autoRotate = true;
    this.controls.autoRotateSpeed = 0.75;
    this.controls.update();

    // 3-Point PBR Studio Lighting
    this.hemiLight = new THREE.HemisphereLight('#88c9ff', '#0b0e18', 0.48);
    this.scene.add(this.hemiLight);

    // 1. Warm Key Light with soft shadows
    this.keyLight = new THREE.DirectionalLight('#fff2dd', 2.45);
    this.keyLight.position.set(3.8, 6.2, 4.4);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(512, 512);
    this.keyLight.shadow.camera.near = 1;
    this.keyLight.shadow.camera.far = 18;
    this.keyLight.shadow.camera.left = -3.2;
    this.keyLight.shadow.camera.right = 3.2;
    this.keyLight.shadow.camera.top = 3.6;
    this.keyLight.shadow.camera.bottom = -1.2;
    this.keyLight.shadow.bias = -0.0005;
    this.scene.add(this.keyLight);

    // 2. Arctic Lateral Fill Light
    this.fillLight = new THREE.DirectionalLight('#38bdf8', 0.95);
    this.fillLight.position.set(-4.8, 3.0, 2.2);
    this.scene.add(this.fillLight);

    // 3. Intense Dynamic Elemental Rear Rim Light (updates per hero!)
    this.rimLight = new THREE.SpotLight('#FF3B00', 22, 16, Math.PI * 0.36, 0.65, 1.3);
    this.rimLight.position.set(0, 3.4, -3.6);
    this.rimLight.target.position.set(0, 1.1, 0);
    this.scene.add(this.rimLight);
    this.scene.add(this.rimLight.target);

    // Floor Under-Glow Point Light (elemental reflection on obsidian)
    this.underLight = new THREE.PointLight('#FF3B00', 3.4, 7.5, 1.6);
    this.underLight.position.set(0, 0.35, 0.4);
    this.scene.add(this.underLight);

    this.buildStudioPedestal();

    this.heroRoot = new THREE.Group();
    this.scene.add(this.heroRoot);

    this.vfx = new VFXEngine(this.scene, { camera: this.camera });

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.el.stageCol);
  }

  buildStudioPedestal() {
    this.pedestalGroup = new THREE.Group();

    // Matte Obsidian Main Base
    const baseGeo = new THREE.CylinderGeometry(1.58, 1.88, 0.24, 48);
    const baseMat = new THREE.MeshStandardMaterial({
      color: '#0e131e',
      metalness: 0.78,
      roughness: 0.22,
    });
    const baseMesh = new THREE.Mesh(baseGeo, baseMat);
    baseMesh.position.y = -0.12;
    baseMesh.receiveShadow = true;
    this.pedestalGroup.add(baseMesh);

    // Frosted Crystal Top Disc (subtle mirror sheen)
    const crystalGeo = new THREE.CylinderGeometry(1.42, 1.46, 0.05, 48);
    const crystalMat = new THREE.MeshPhysicalMaterial({
      color: '#1b2b44',
      metalness: 0.35,
      roughness: 0.14,
      clearcoat: 1.0,
      clearcoatRoughness: 0.12,
      reflectivity: 0.9,
    });
    const crystalDisc = new THREE.Mesh(crystalGeo, crystalMat);
    crystalDisc.position.y = -0.015;
    crystalDisc.receiveShadow = true;
    this.pedestalGroup.add(crystalDisc);

    // Imperial Gold Beveled Rim
    const rimGeo = new THREE.TorusGeometry(1.56, 0.036, 12, 64);
    const rimMat = new THREE.MeshStandardMaterial({
      color: '#D4AF37',
      metalness: 0.94,
      roughness: 0.2,
      emissive: '#6e5210',
      emissiveIntensity: 0.35,
    });
    const rimMesh = new THREE.Mesh(rimGeo, rimMat);
    rimMesh.rotation.x = Math.PI / 2;
    rimMesh.position.y = 0.01;
    this.pedestalGroup.add(rimMesh);

    // Rotating Golden Runic Ring Texture
    const runeCanvas = document.createElement('canvas');
    runeCanvas.width = 512;
    runeCanvas.height = 512;
    const ctx = runeCanvas.getContext('2d');
    ctx.clearRect(0, 0, 512, 512);
    ctx.strokeStyle = '#D4AF37';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(256, 256, 232, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(256, 256, 198, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      ctx.save();
      ctx.translate(256 + Math.cos(a) * 215, 256 + Math.sin(a) * 215);
      ctx.rotate(a + Math.PI / 2);
      ctx.fillStyle = i % 2 === 0 ? '#FDE68A' : '#D4AF37';
      ctx.fillRect(-3, -10, 6, 20);
      if (i % 3 === 0) {
        ctx.beginPath();
        ctx.moveTo(0, -14);
        ctx.lineTo(7, 0);
        ctx.lineTo(0, 14);
        ctx.lineTo(-7, 0);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
    this.runeTexture = new THREE.CanvasTexture(runeCanvas);
    const runePlaneGeo = new THREE.PlaneGeometry(3.85, 3.85);
    const runePlaneMat = new THREE.MeshBasicMaterial({
      map: this.runeTexture,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.runeRingMesh = new THREE.Mesh(runePlaneGeo, runePlaneMat);
    this.runeRingMesh.rotation.x = -Math.PI / 2;
    this.runeRingMesh.position.y = 0.015;
    this.pedestalGroup.add(this.runeRingMesh);

    // Subtle Infinite Obsidian Studio Floor
    const studioFloorGeo = new THREE.CircleGeometry(14, 48);
    const studioFloorMat = new THREE.MeshStandardMaterial({
      color: '#07090E',
      metalness: 0.5,
      roughness: 0.45,
    });
    const studioFloor = new THREE.Mesh(studioFloorGeo, studioFloorMat);
    studioFloor.rotation.x = -Math.PI / 2;
    studioFloor.position.y = -0.24;
    studioFloor.receiveShadow = true;
    this.pedestalGroup.add(studioFloor);

    // Rising Elemental Embers / Frost Particles
    const pCount = 85;
    const positions = new Float32Array(pCount * 3);
    this.particleSpeeds = new Float32Array(pCount);
    for (let i = 0; i < pCount; i++) {
      const r = 0.65 + Math.random() * 1.95;
      const a = Math.random() * Math.PI * 2;
      positions[i * 3] = Math.cos(a) * r;
      positions[i * 3 + 1] = Math.random() * 3.2;
      positions[i * 3 + 2] = Math.sin(a) * r;
      this.particleSpeeds[i] = 0.25 + Math.random() * 0.55;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.particleMat = new THREE.PointsMaterial({
      color: '#00E5FF',
      size: 0.055,
      transparent: true,
      opacity: 0.75,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.embers = new THREE.Points(pGeo, this.particleMat);
    this.pedestalGroup.add(this.embers);

    this.scene.add(this.pedestalGroup);
  }

  bindUIEvents() {
    this.el.roleFilters.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-role]');
      if (!btn) return;
      this.activeRoleFilter = btn.dataset.role;
      this.el.roleFilters.querySelectorAll('.lcb-filter-chip').forEach((c) => {
        c.classList.toggle('is-active', c.dataset.role === this.activeRoleFilter);
      });
      this.renderRoster();
    });

    this.el.heroGrid.addEventListener('click', (e) => {
      const tile = e.target.closest('[data-hero-id]');
      if (!tile) return;
      this.selectHero(tile.dataset.heroId);
    });

    this.el.stageCol.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-preview-action]');
      if (!btn) return;
      this.triggerPreviewAction(btn.dataset.previewAction);
    });

    this.el.skillsCards.addEventListener('click', (e) => {
      const card = e.target.closest('[data-skill-action]');
      if (!card) return;
      this.triggerPreviewAction(card.dataset.skillAction);
    });

    this.el.launchBtn.addEventListener('click', () => {
      this.dismissHeroIntro(true);
      this.onLaunchArena?.(this.selectedHeroId);
    });

    this.el.introSkip?.addEventListener('click', () => {
      this.dismissHeroIntro(false);
    });

    this.el.introMute?.addEventListener('click', () => {
      if (!this.el.introVideo) return;
      this.el.introVideo.muted = !this.el.introVideo.muted;
      this.el.introMute.textContent = this.el.introVideo.muted ? '🔇' : '🔊';
    });

    this.el.introReplay?.addEventListener('click', () => {
      if (this.activeIntroUrl) this.playHeroIntro(this.activeIntroUrl);
    });

    this.el.introVideo?.addEventListener('ended', () => {
      this.dismissHeroIntro(false);
    });
    this.el.introVideo?.addEventListener('error', () => {
      this.dismissHeroIntro(true);
    });
  }

  playHeroIntro(videoUrl) {
    if (!this.el.introOverlay || !this.el.introVideo || !videoUrl) return;
    clearTimeout(this._introFadeTimer);
    this.el.introOverlay.classList.remove('is-fading');
    this.el.introOverlay.hidden = false;
    if (this.el.introReplay) this.el.introReplay.hidden = true;

    this.el.introVideo.muted = true;
    if (this.el.introMute) this.el.introMute.textContent = '🔇';
    this.el.introVideo.src = videoUrl;
    this.el.introVideo.currentTime = 0;
    const playPromise = this.el.introVideo.play?.();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        // Autoplay blocked -> gracefully transition straight to 360° WebGL pedestal
        this.dismissHeroIntro(true);
      });
    }
  }

  dismissHeroIntro(immediate = false) {
    clearTimeout(this._introFadeTimer);
    const overlay = this.el?.introOverlay;
    const video = this.el?.introVideo;
    if (!overlay || overlay.hidden) return;

    const finalize = () => {
      if (video) {
        try {
          video.pause();
          video.removeAttribute('src');
          video.load();
        } catch {}
      }
      overlay.hidden = true;
      overlay.classList.remove('is-fading');
      if (this.el?.introReplay && this.activeIntroUrl) {
        this.el.introReplay.hidden = false;
      }
    };

    if (immediate) {
      finalize();
      return;
    }
    overlay.classList.add('is-fading');
    this._introFadeTimer = setTimeout(finalize, 460);
  }

  renderRoster() {
    const list =
      this.activeRoleFilter === 'Todos'
        ? HERO_REGISTRY
        : HERO_REGISTRY.filter((h) => h.role === this.activeRoleFilter);
    this.el.rosterCount.textContent = `${list.length}`;
    this.el.heroGrid.innerHTML = list
      .map((h) => {
        const vis = getHeroVisualAssets(h.id);
        return `
        <button type="button" class="lcb-hero-tile lcb-hero-tile--portrait ${h.id === this.selectedHeroId ? 'is-selected' : ''}" data-hero-id="${h.id}" style="--h-col:${h.elementHex}">
          <div class="lcb-hero-tile__portrait-wrap">
            <img class="lcb-hero-tile__portrait" src="${vis.aposeUrl}" alt="${h.name}" loading="lazy" style="object-position:${vis.aposeObjectPosition}" onerror="this.onerror=null;this.src='${vis.fallbackUrl}'" />
            <span class="lcb-hero-tile__num-pill">#${h.num}</span>
          </div>
          <span class="lcb-hero-tile__name">${h.name}</span>
          <span class="lcb-hero-tile__role">${h.role} · ${h.subrole}</span>
        </button>
      `;
      })
      .join('');
  }

  updateDetailsPanel(spec) {
    this.el.detailBadge.innerHTML = renderRoleBadgeHtml(spec.role, spec.subrole);
    this.el.detailName.textContent = spec.name;
    this.el.detailTitle.textContent = spec.title;
    this.el.detailWeapon.textContent = `Arma: ${spec.weaponLabel}`;

    // Official PBR Weapon Plate (single, dual, or exact 4x2 CSS sprite cell on weapons_09_16.jpg)
    const vis = getHeroVisualAssets(spec.id);
    if (this.el.detailWeaponMedia) {
      const w = vis.weapon;
      this.el.detailWeaponMedia.style.backgroundImage = '';
      this.el.detailWeaponMedia.style.backgroundSize = '';
      this.el.detailWeaponMedia.style.backgroundPosition = '';
      if (w.type === 'dual') {
        this.el.detailWeaponMedia.innerHTML = `<div class="lcb-visual-card__dual"><img src="${w.url}" alt="${spec.weaponLabel}" loading="lazy" onerror="this.onerror=null;this.src='${vis.fallbackUrl}'" /><img src="${w.secondaryUrl}" alt="${spec.weaponLabel}" loading="lazy" onerror="this.onerror=null;this.src='${vis.fallbackUrl}'" /></div>`;
      } else if (w.type === 'single') {
        this.el.detailWeaponMedia.innerHTML = `<img src="${w.url}" alt="${spec.weaponLabel}" loading="lazy" onerror="this.onerror=null;this.src='${vis.fallbackUrl}'" />`;
      } else {
        this.el.detailWeaponMedia.innerHTML = '';
        this.el.detailWeaponMedia.style.backgroundImage = `url('${w.sheet}')`;
        this.el.detailWeaponMedia.style.backgroundSize = w.bgSize;
        this.el.detailWeaponMedia.style.backgroundPosition = w.bgPos;
      }
    }

    // Official 3D Attack & VFX Choreography Plate (left half for odd hero, right half for even hero)
    if (this.el.detailAttackMedia) {
      this.el.detailAttackMedia.innerHTML = '';
      this.el.detailAttackMedia.style.backgroundImage = `url('${vis.attack.sheet}')`;
      this.el.detailAttackMedia.style.backgroundSize = vis.attack.bgSize;
      this.el.detailAttackMedia.style.backgroundPosition = vis.attack.bgPos;
    }

    const s = spec.stats;
    this.el.statDur.style.width = `${s.durability}%`;
    this.el.statAtk.style.width = `${s.attack}%`;
    this.el.statAp.style.width = `${s.abilityPower}%`;
    this.el.statDif.style.width = `${s.difficulty}%`;
    this.el.valDur.textContent = s.durability;
    this.el.valAtk.textContent = s.attack;
    this.el.valAp.textContent = s.abilityPower;
    this.el.valDif.textContent = s.difficulty;

    const sk = spec.skills;
    this.el.skillsCards.innerHTML = [
      { key: 'Q', action: 'Skill_01', data: sk.q },
      { key: 'E', action: 'Skill_02', data: sk.e },
      { key: 'R · ULT', action: 'Ultimate', data: sk.r },
    ]
      .map(
        (entry) => `
        <div class="lcb-skill-card" data-skill-action="${entry.action}" role="button" tabindex="0">
          <div class="lcb-skill-card__head">
            <span>${entry.data.icon} ${entry.data.name}</span>
            <span class="lcb-skill-key">${entry.key} · ${entry.data.cd}s</span>
          </div>
          <p>${entry.data.desc}</p>
        </div>
      `
      )
      .join('');
  }

  async selectHero(heroId) {
    const spec = getHeroSpec(heroId);
    this.selectedHeroId = spec.id;
    this.onSelectHero?.(spec.id);

    // Highlight tile
    this.el.heroGrid.querySelectorAll('.lcb-hero-tile').forEach((tile) => {
      tile.classList.toggle('is-selected', tile.dataset.heroId === spec.id);
    });

    this.updateDetailsPanel(spec);

    // Dynamically tune Rear Rim Light + Floor Glow + Rising Embers to hero's elemental color
    const elemCol = new THREE.Color(spec.elementHex);
    this.rimLight.color.copy(elemCol);
    this.underLight.color.copy(elemCol);
    this.particleMat.color.copy(elemCol);
    this.el.stageStatus.textContent = `Cargando ${spec.name}...`;

    // Stop any previous hero intro cinematic cleanly & probe optional intro clip (.webm/.mp4)
    this.activeIntroUrl = null;
    this.dismissHeroIntro(true);
    if (this.el.introReplay) this.el.introReplay.hidden = true;

    const nonce = ++this.loadNonce;
    const [bundle, introUrl] = await Promise.all([
      loadHeroModel(spec.id),
      fetchHeroIntroUrl(spec.id),
    ]);
    if (this.disposed || nonce !== this.loadNonce) {
      disposeHeroObject(bundle.object);
      return;
    }

    // Dispose previous hero cleanly (zero GPU leaks)
    if (this.heroBundle) {
      this.heroRoot.remove(this.heroBundle.object);
      disposeHeroObject(this.heroBundle.object);
    }

    this.heroBundle = bundle;
    bundle.object.position.set(0, 0, 0);
    bundle.object.rotation.set(0, 0, 0);
    this.heroRoot.add(bundle.object);

    this.heroAnimator = new HeroAnimator(bundle, {
      onImpact: (meta) => this.handleShowcaseImpact(meta),
    });

    if (this.el.stagePreload) {
      this.el.stagePreload.classList.add('is-ready');
    }

    // Play optional 3D entrance cinematic with smooth crossfade into 360° WebGL pedestal
    if (introUrl) {
      this.activeIntroUrl = introUrl;
      this.playHeroIntro(introUrl);
    }

    this.vfx.spawnRunicAoE(0, 0, 1.55, spec.elementHex, 0.72);
    const glbNote = bundle.isGlb
      ? `${spec.name} · GLB PBR${bundle.attachedWeaponsCount ? ` (+${bundle.attachedWeaponsCount} Arma)` : ''}`
      : bundle.isVolumetricPhotoRig
        ? `${spec.name} · Modelo 3D Ultra-Realista PBR`
        : `${spec.name} · Rig 14 Pivotes`;
    this.el.stageStatus.textContent = glbNote;
  }

  triggerPreviewAction(actionName) {
    if (!this.heroAnimator || !this.heroBundle) return;
    const spec = this.heroBundle.spec;

    this.el.skillsCards.querySelectorAll('.lcb-skill-card').forEach((c) => {
      c.classList.toggle('is-active', c.dataset.skillAction === actionName);
    });

    this.heroAnimator.playAction(actionName, { actionName, spec });

    if (actionName === 'Ultimate') {
      this.dollyState.active = true;
      this.dollyState.elapsed = 0;
      this.dollyState.duration = 1.48;
    }
  }

  handleShowcaseImpact(meta) {
    const spec = meta?.spec || this.heroBundle?.spec;
    if (!spec) return;
    const origin = { x: 0, y: 0, z: 0 };
    const target = { x: 0, y: 0, z: 1.55 };

    if (meta.stateName === 'Attack_01') {
      this.vfx.spawnSlashRibbon(origin, 0, spec.elementHex, 1.1);
      return;
    }
    const skKey = meta.stateName === 'Skill_01' ? 'q' : meta.stateName === 'Skill_02' ? 'e' : 'r';
    const sk = spec.skills[skKey];
    if (sk) {
      this.vfx.spawnSkillSpectacle(sk.kind, origin, target, 0, sk.color || spec.elementHex, this.heroBundle.object);
    }
  }

  handleResize() {
    if (this.disposed || !this.renderer) return;
    const w = Math.max(260, this.el.stageCol.clientWidth);
    const h = Math.max(260, this.el.stageCol.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.bloomPass.setSize(w, h);
  }

  setActive(active) {
    if (this.disposed) return;
    this.isActive = Boolean(active);
    if (this.isActive && !this.rafId) {
      this.handleResize();
      this.lastTime = performance.now();
      this.loop(this.lastTime);
    } else if (!this.isActive && this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  loop = (now) => {
    if (this.disposed || !this.isActive) {
      this.rafId = null;
      return;
    }
    this.rafId = requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;

    // Rotate golden runic ring & animate rising embers
    if (this.runeRingMesh) {
      this.runeRingMesh.rotation.z += dt * 0.34;
    }
    if (this.embers) {
      const pos = this.embers.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        let y = pos.getY(i) + this.particleSpeeds[i] * dt;
        if (y > 3.25) y = 0.05;
        pos.setY(i, y);
      }
      pos.needsUpdate = true;
    }

    // Update Hero Skeleton + VFX
    this.heroAnimator?.update(dt);
    this.vfx?.update(dt);

    // Cinematic Dolly/Zoom during Ultimate preview + micro camera-shake on impact
    if (this.dollyState.active) {
      this.dollyState.elapsed += dt;
      const p = Math.min(1, this.dollyState.elapsed / this.dollyState.duration);
      const zoomWave = Math.sin(p * Math.PI);
      const dir = this.camera.position.clone().sub(this.controls.target).normalize();
      const desiredDist = 4.35 - zoomWave * 1.15;
      this.camera.position.copy(this.controls.target).addScaledVector(dir, desiredDist);
      if (p >= 1) this.dollyState.active = false;
    }

    this.controls.update();

    const shake = this.vfx.getShakeOffset(dt);
    if (shake.x !== 0 || shake.y !== 0) {
      this.camera.position.x += shake.x * 0.45;
      this.camera.position.y += shake.y * 0.45;
    }

    this.composer.render();
  };

  dispose() {
    this.disposed = true;
    this.dismissHeroIntro(true);
    this.setActive(false);
    this.resizeObserver?.disconnect();
    if (this.heroBundle) {
      this.heroRoot.remove(this.heroBundle.object);
      disposeHeroObject(this.heroBundle.object);
      this.heroBundle = null;
    }
    this.vfx?.dispose();
    this.controls?.dispose();
    this.runeTexture?.dispose();
    this.envRenderTarget?.dispose();
    this.pmremGenerator?.dispose();
    this.composer?.dispose();
    this.renderer?.dispose();
    this.container.innerHTML = '';
  }
}
