import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { loadMlbbHero3D, animateHeroBones } from '../scene/elfBuilder.js';
import { createGlowTexture } from '../scene/textures.js';
import { MLBB_HEROES } from '../data/heroCatalog.js';

/**
 * Mobile Legends: Bang Bang–style 3D Hero Showcase Stage.
 * Features a glowing runic energy pedestal, PMREM metallic reflections,
 * hero-colored studio rim light, 360° finger/mouse drag rotation,
 * and live Attack / Skill / Ultimate 3D VFX previews!
 */
export class HeroShowcase3D {
  constructor(canvas) {
    this.canvas = canvas;
    this.disposed = false;
    this.heroGroup = null;
    this.currentHero = null;
    this.bones = null;
    this.rigType = 'biped';
    this.actionState = 'idle';
    this.actionTimer = 0;
    this.actionDuration = 0.65;
    this.loadSeq = 0;
    this.vfxItems = [];
    this.userYaw = 0;
    this.targetYaw = 0;
    this.dragging = false;
    this.lastX = 0;
    this.autoSpin = true;
    this.lastFrameTime = performance.now();
    this.elapsed = 0;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;

    this.scene = new THREE.Scene();

    // PMREM Studio Environment Map for Mobile Legends metallic gold & chrome reflections
    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      this.scene.environment = this.envTex;
      pmrem.dispose();
    } catch {
      this.envTex = null;
    }

    this.camera = new THREE.PerspectiveCamera(36, 1, 0.1, 45);
    this.camera.position.set(0, 1.48, 4.35);
    this.camera.lookAt(0, 1.02, 0);

    // Dramatic 3-point MLBB Hero Studio Lighting
    this.hemi = new THREE.HemisphereLight(0xdceaff, 0x1a1e34, 0.95);
    this.scene.add(this.hemi);

    this.keyLight = new THREE.DirectionalLight(0xfff1dc, 2.35);
    this.keyLight.position.set(3.2, 5.2, 4.5);
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(0xff8c38, 2.1);
    this.rimLight.position.set(-3.4, 3.2, -3.4);
    this.scene.add(this.rimLight);

    this.accentLight = new THREE.PointLight(0xff8c38, 3.2, 8.5);
    this.accentLight.position.set(0, 0.65, 1.2);
    this.scene.add(this.accentLight);

    this.glowTex = createGlowTexture();
    this.buildStage();
    this.bindInput();
    this.resize();
  }

  buildStage() {
    this.stageRoot = new THREE.Group();
    this.scene.add(this.stageRoot);

    // Sculpted obsidian-gold hexagonal pedestal
    const pedBase = new THREE.Mesh(
      new THREE.CylinderGeometry(1.18, 1.38, 0.24, 6),
      new THREE.MeshStandardMaterial({
        color: 0x131a2c,
        metalness: 0.78,
        roughness: 0.28,
      })
    );
    pedBase.position.y = -0.12;
    this.stageRoot.add(pedBase);

    const pedTop = new THREE.Mesh(
      new THREE.CylinderGeometry(1.06, 1.12, 0.06, 36),
      new THREE.MeshStandardMaterial({
        color: 0x1c2640,
        metalness: 0.85,
        roughness: 0.2,
      })
    );
    pedTop.position.y = 0.01;
    this.stageRoot.add(pedTop);

    // Glowing inner & outer energy rings
    this.ringMat = new THREE.MeshBasicMaterial({
      color: 0xff8c38,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.outerRing = new THREE.Mesh(new THREE.RingGeometry(1.05, 1.17, 48), this.ringMat);
    this.outerRing.rotation.x = -Math.PI / 2;
    this.outerRing.position.y = 0.045;
    this.stageRoot.add(this.outerRing);

    this.innerRing = new THREE.Mesh(
      new THREE.RingGeometry(0.68, 0.74, 6),
      new THREE.MeshBasicMaterial({
        color: 0xffe49e,
        transparent: true,
        opacity: 0.65,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.innerRing.rotation.x = -Math.PI / 2;
    this.innerRing.position.y = 0.05;
    this.stageRoot.add(this.innerRing);

    // Soft hero aura backdrop glow
    this.backdropGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.glowTex,
        color: 0xff8c38,
        transparent: true,
        opacity: 0.48,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.backdropGlow.position.set(0, 1.15, -0.75);
    this.backdropGlow.scale.set(3.8, 3.8, 1);
    this.stageRoot.add(this.backdropGlow);

    // Rising magic ember particles
    const count = 42;
    const pos = new Float32Array(count * 3);
    this.emberSpeeds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 0.35 + Math.random() * 1.15;
      pos[i * 3] = Math.cos(a) * r;
      pos[i * 3 + 1] = Math.random() * 2.4;
      pos[i * 3 + 2] = Math.sin(a) * r;
      this.emberSpeeds[i] = 0.35 + Math.random() * 0.65;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.emberMat = new THREE.PointsMaterial({
      color: 0xffb85c,
      size: 0.085,
      map: this.glowTex,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.embers = new THREE.Points(geo, this.emberMat);
    this.stageRoot.add(this.embers);

    // Rotating hero pedestal pivot
    this.heroPivot = new THREE.Group();
    this.heroPivot.position.y = 0.04;
    this.stageRoot.add(this.heroPivot);

    // VFX container
    this.vfxRoot = new THREE.Group();
    this.stageRoot.add(this.vfxRoot);
  }

  bindInput() {
    const onDown = (e) => {
      this.dragging = true;
      this.autoSpin = false;
      this.lastX = e.clientX ?? e.touches?.[0]?.clientX ?? 0;
    };
    const onMove = (e) => {
      if (!this.dragging) return;
      const x = e.clientX ?? e.touches?.[0]?.clientX ?? this.lastX;
      const dx = x - this.lastX;
      this.lastX = x;
      this.targetYaw += dx * 0.014;
    };
    const onUp = () => {
      this.dragging = false;
    };
    this.canvas.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    this._cleanupInput = () => {
      this.canvas.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }

  setHero(heroId) {
    const hero = MLBB_HEROES.find((h) => h.id === heroId) || MLBB_HEROES[0];
    if (this.currentHero?.id === hero.id && this.heroGroup) return;
    this.currentHero = hero;
    const seq = ++this.loadSeq;

    const accent = new THREE.Color(hero.rimHex || 0xff9426);
    this.rimLight.color.copy(accent);
    this.accentLight.color.copy(accent);
    this.ringMat.color.copy(accent);
    this.backdropGlow.material.color.copy(accent);
    this.emberMat.color.copy(accent);

    this.targetYaw = 0.12;
    this.userYaw = -0.55;
    this.autoSpin = true;

    loadMlbbHero3D(hero, { targetHeight: 1.88 * (hero.scale ? Math.min(1.12, hero.scale) : 1), rimStrength: 0.92 })
      .then(({ container, bones, rigType }) => {
        if (this.disposed || seq !== this.loadSeq) return;
        if (this.heroGroup) {
          this.heroPivot.remove(this.heroGroup);
        }
        this.heroGroup = container;
        this.bones = bones;
        this.rigType = rigType;
        this.heroPivot.add(container);
        this.triggerDemo('skill', hero.rimHex);
      })
      .catch(() => {});
  }

  triggerDemo(kind = 'attack', colorHex = null) {
    const hex = colorHex || this.currentHero?.rimHex || 0xff9426;
    this.actionState = kind === 'ult' ? 'ult' : kind === 'skill' ? 'skill' : 'attack';
    this.actionDuration = kind === 'ult' ? 1.15 : kind === 'skill' ? 0.78 : 0.52;
    this.actionTimer = 0.001;

    // Expanding shockwave ring on pedestal
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.18, 0.32, 32),
      new THREE.MeshBasicMaterial({
        color: hex,
        transparent: true,
        opacity: 0.95,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.09;
    this.vfxRoot.add(ring);
    this.vfxItems.push({ mesh: ring, age: 0, maxAge: kind === 'ult' ? 0.95 : 0.6, kind: 'ring', maxScale: kind === 'ult' ? 6.2 : 3.8 });

    // Energy pillar for Ultimate preview
    if (kind === 'ult') {
      const pillar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.42, 0.95, 3.2, 20, 1, true),
        new THREE.MeshBasicMaterial({
          color: hex,
          transparent: true,
          opacity: 0.55,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      pillar.position.y = 1.65;
      this.vfxRoot.add(pillar);
      this.vfxItems.push({ mesh: pillar, age: 0, maxAge: 0.9, kind: 'pillar' });
    }
  }

  resize() {
    if (this.disposed || !this.canvas) return;
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(240, Math.floor(rect.width || this.canvas.clientWidth || 320));
    const h = Math.max(220, Math.floor(rect.height || this.canvas.clientHeight || 280));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  renderFrame(nowMs) {
    if (this.disposed) return;
    const dt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastFrameTime) / 1000));
    this.lastFrameTime = nowMs;
    this.elapsed += dt;

    // Resize smoothly if container changed
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width > 40 && (Math.abs(rect.width - this.canvas.width / this.renderer.getPixelRatio()) > 4)) {
      this.resize();
    }

    if (this.autoSpin && !this.dragging) {
      this.targetYaw += dt * 0.42;
    }
    this.userYaw += (this.targetYaw - this.userYaw) * Math.min(1, dt * 8);
    this.heroPivot.rotation.y = this.userYaw;

    // Spin runic rings
    this.outerRing.rotation.z = this.elapsed * 0.55;
    this.innerRing.rotation.z = -this.elapsed * 0.85;

    // Rise embers
    const pos = this.embers.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      let y = pos.getY(i) + this.emberSpeeds[i] * dt;
      if (y > 2.5) y = 0.05;
      pos.setY(i, y);
    }
    pos.needsUpdate = true;

    // Hero 8-bone animation
    let progress = 0;
    if (this.actionTimer > 0) {
      this.actionTimer += dt;
      progress = Math.min(1, this.actionTimer / this.actionDuration);
      if (this.actionTimer >= this.actionDuration) {
        this.actionTimer = 0;
        this.actionState = 'idle';
      }
    }
    if (this.bones) {
      animateHeroBones(this.bones, this.rigType, this.actionState, this.elapsed, progress);
    }

    // Update VFX
    for (let i = this.vfxItems.length - 1; i >= 0; i--) {
      const v = this.vfxItems[i];
      v.age += dt;
      const p = v.age / v.maxAge;
      if (p >= 1) {
        this.vfxRoot.remove(v.mesh);
        v.mesh.geometry?.dispose?.();
        v.mesh.material?.dispose?.();
        this.vfxItems.splice(i, 1);
        continue;
      }
      if (v.kind === 'ring') {
        const sc = 1 + p * v.maxScale;
        v.mesh.scale.set(sc, sc, 1);
        v.mesh.material.opacity = (1 - p) * 0.92;
      } else if (v.kind === 'pillar') {
        v.mesh.rotation.y += dt * 5;
        v.mesh.scale.set(1 + p * 0.65, 1, 1 + p * 0.65);
        v.mesh.material.opacity = (1 - p) * 0.58;
      }
    }

    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.disposed = true;
    this._cleanupInput?.();
    this.envTex?.dispose?.();
    this.glowTex?.dispose?.();
    this.renderer.dispose();
  }
}
