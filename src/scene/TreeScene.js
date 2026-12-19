import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { buildTreeAssembly } from './treeBuilder.js';
import { buildGiftMesh, computeGiftPlacement } from './giftBuilder.js';
import { buildArticulatedElf, buildKrampusElf, buildShopCompanion, ELF_ROSTER } from './elfBuilder.js';
import {
  buildAntiAirTurret3D,
  buildFireDragon3D,
  buildGroundBastion3D,
  buildMedievalPlane3D,
  buildPoopElf3D,
  buildProjectile3D,
  buildSiegeTroop3D,
} from './battle3DBuilder.js';
import { createGlowTexture, createSnowflakeTexture } from './textures.js';

const DAY_CYCLE_MS = 15 * 60 * 1000; // 15 real minutes = 1 full 24-hour day in the app!
const houseGltfLoader = new GLTFLoader();
const houseModelCache = new Map();

let cachedContactShadowTex = null;
function createSoftContactShadowTexture() {
  if (cachedContactShadowTex) return cachedContactShadowTex;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(22, 16, 36, 0.48)');
  grad.addColorStop(0.55, 'rgba(22, 16, 36, 0.18)');
  grad.addColorStop(1, 'rgba(22, 16, 36, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  cachedContactShadowTex = new THREE.CanvasTexture(canvas);
  return cachedContactShadowTex;
}

export class TreeScene {
  constructor(canvas, { onGiftClick, onTreeInteract, onElfClick, onFirstDrag, backdropEl } = {}) {
    this.canvas = canvas;
    this.backdropEl = backdropEl || null;
    this.onGiftClick = onGiftClick || (() => {});
    this.onTreeInteract = onTreeInteract || (() => {});
    this.onElfClick = onElfClick || (() => {});
    this.onFirstDrag = onFirstDrag || (() => {});

    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.isPaused = false;
    this.hasDragged = false;
    this.drawerOpen = false;
    this.previewActive = false;
    this.currentAtmosphere = 'sunset_snow';
    this.dayNightMode = 'auto'; // 'auto' (15-min cycle) | 'day' | 'night'
    this.nightFactor = 0;
    this.baseAtmoLights = {
      hemiInt: 0.78,
      keyInt: 1.48,
      rimInt: 0.88,
      exposure: 0.96,
      envInt: 0.78,
      keyHex: 0xffdfc0,
      hemiHex: 0xffe4d6,
    };

    this.treeAssembly = null;
    this.giftsGroup = new THREE.Group();
    this.elvesGroup = new THREE.Group();
    this.housesGroup = new THREE.Group();
    this.houseEntries = [];
    this.housesKey = '';
    this.celestialGroup = new THREE.Group();
    this.battleGroup = new THREE.Group();
    this.battleFxGroup = new THREE.Group();
    this.treeFireGroup = new THREE.Group();
    this.treeFireGroup.visible = false;
    this.isTreeDestroyed = false;
    this.fireFlames = [];
    this.fireSmoke = [];
    this.fireEmbers = [];
    this.cryBubbleTex = null;
    this.battleGarrisonKey = '';
    this.battleUnits3D = { aa: [], groundDef: [], siege: [], poop: [], planes: [], dragons: [] };
    this.activeDefenseBattle3D = null;
    this.giftMeshes = new Map();
    this.giftAnimations = new Map();
    this.hoveredGiftId = null;
    this.externalHighlightId = null;
    this.targetOrbitAngle = null;

    this.previewGroup = new THREE.Group();
    this.previewGiftMesh = null;

    this.burstParticles = [];
    this.snowWakeParticles = [];
    this.treeRipples = [];
    this.livingElves = [];
    this.elfCounter = 0;
    this.magicWaveAge = 0;
    this.lastAzimuth = null;
    this.spinEnergy = 0;
    this.snowWakeCooldown = 0;
    this.clock = new THREE.Clock();

    this.pointer = new THREE.Vector2(-99, -99);
    this.pointerDownPos = { x: 0, y: 0 };
    this.raycaster = new THREE.Raycaster();

    this.initRenderer();
    this.initSceneAndLights();
    this.initCelestialSky();
    this.initTreeFireFX();
    this.initLivingElves();
    this.initAtmosphereParticles();
    this.initControls();
    this.bindEvents();
    this.animate();
  }

  initRenderer() {
    const isMobile =
      window.innerWidth < 900 || /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');
    this.isMobile = isMobile;
    this._lastBackdropPx = null;

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: !isMobile,
      alpha: true,
      powerPreference: 'high-performance',
    });
    const gl = this.renderer.getContext();
    const dbg = gl?.getExtension('WEBGL_debug_renderer_info');
    const gpuStr = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : '';
    const isSoftGL = /SwiftShader|llvmpipe|Software/i.test(gpuStr);
    this.isSoftGL = isSoftGL;
    this.lastRenderAt = 0;
    this.lastRenderMs = 0;
    const maxDpr = isSoftGL ? 1 : isMobile ? 1.15 : 1.35;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.shadowMap.enabled = false;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
  }

  initSceneAndLights() {
    this.scene = new THREE.Scene();

    // Studio PBR environment reflections on desktop GPU only (saves heavy mobile GPU fill-rate!)
    if (!this.isMobile && !this.isSoftGL) {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      this.scene.environment = this.envTex;
      this.scene.environmentIntensity = 0.78;
      pmrem.dispose();
    }

    this.camera = new THREE.PerspectiveCamera(
      38,
      window.innerWidth / window.innerHeight,
      0.1,
      60
    );
    this.camera.position.set(0.55, 2.75, 9.2);

    this.hemiLight = new THREE.HemisphereLight(0xfae2f4, 0xcab6d6, 1.12);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xffe8d2, 2.15);
    this.keyLight.position.set(4.5, 7.2, 5.4);
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(0xffb8cc, 1.25);
    this.rimLight.position.set(-4.6, 4.2, -4.0);
    this.scene.add(this.rimLight);

    // Warm golden candlelight shining from inside the snow-flocked tree & crown
    this.crownLight = new THREE.PointLight(0xffd788, 2.6, 8, 1.5);
    this.crownLight.position.set(0, 3.8, 0.25);
    this.scene.add(this.crownLight);

    this.warmCoreLight = new THREE.PointLight(0xffbe64, 2.8, 6.2, 1.6);
    this.warmCoreLight.position.set(0, 1.75, 0.5);
    this.scene.add(this.warmCoreLight);

    // Dramatic flickering orange firelight when a kingdom's tree is destroyed (0% HP!)
    this.fireLight = new THREE.PointLight(0xff5e18, 0, 10, 1.4);
    this.fireLight.position.set(0, 2.2, 0.65);
    this.scene.add(this.fireLight);

    this.stageGroup = new THREE.Group();
    this.scene.add(this.stageGroup);
    this.stageGroup.add(this.giftsGroup);
    this.stageGroup.add(this.elvesGroup);
    this.stageGroup.add(this.battleGroup);
    this.stageGroup.add(this.battleFxGroup);
    this.stageGroup.add(this.treeFireGroup);
    this.scene.add(this.housesGroup);
    this.scene.add(this.celestialGroup);

    // Live floating 3D gift preview (shown only while customizing a new gift in "Dejar un regalo")
    this.previewGroup.visible = false;
    this.scene.add(this.previewGroup);

    const previewHalo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: createGlowTexture(),
        color: 0xffe4a8,
        transparent: true,
        opacity: 0.42,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    previewHalo.scale.set(1.8, 1.8, 1);
    previewHalo.position.set(0, 0.22, -0.15);
    this.previewGroup.add(previewHalo);
  }

  initAtmosphereParticles() {
    // 1. Soft 3D Multi-Depth Bokeh Snowfall (adaptive count for smooth 60fps on mobile & web)
    const snowCount = this.isMobile ? 90 : 135;
    const snowPos = new Float32Array(snowCount * 3);
    this.snowSpeeds = new Float32Array(snowCount);
    this.snowPhases = new Float32Array(snowCount);

    for (let i = 0; i < snowCount; i++) {
      snowPos[i * 3] = (Math.random() - 0.5) * 14;
      snowPos[i * 3 + 1] = Math.random() * 8 - 0.5;
      snowPos[i * 3 + 2] = (Math.random() - 0.5) * 12;
      this.snowSpeeds[i] = 0.22 + Math.random() * 0.42;
      this.snowPhases[i] = Math.random() * Math.PI * 2;
    }

    const snowGeom = new THREE.BufferGeometry();
    snowGeom.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));

    this.snowMat = new THREE.PointsMaterial({
      map: createSnowflakeTexture(),
      color: 0xffffff,
      size: 0.13,
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.snowPoints = new THREE.Points(snowGeom, this.snowMat);
    this.scene.add(this.snowPoints);

    // 2. Floating Golden Fireflies / Stardust gently orbiting around the tree
    const fireflyCount = this.isMobile ? 16 : 26;
    const ffPos = new Float32Array(fireflyCount * 3);
    this.fireflyMeta = [];

    for (let i = 0; i < fireflyCount; i++) {
      const r = 1.5 + Math.random() * 2.2;
      const angle = Math.random() * Math.PI * 2;
      const y = 0.25 + Math.random() * 3.8;
      ffPos[i * 3] = Math.cos(angle) * r;
      ffPos[i * 3 + 1] = y;
      ffPos[i * 3 + 2] = Math.sin(angle) * r;
      this.fireflyMeta.push({
        angle,
        radius: r,
        baseY: y,
        speed: 0.14 + Math.random() * 0.22,
        phase: Math.random() * Math.PI * 2,
      });
    }

    const ffGeom = new THREE.BufferGeometry();
    ffGeom.setAttribute('position', new THREE.BufferAttribute(ffPos, 3));
    this.fireflyMat = new THREE.PointsMaterial({
      map: createGlowTexture(),
      color: 0xffe49e,
      size: 0.22,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.fireflyPoints = new THREE.Points(ffGeom, this.fireflyMat);
    this.scene.add(this.fireflyPoints);
  }

  initControls() {
    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.enablePan = false;
    this.controls.minDistance = 5.6;
    this.controls.maxDistance = 14.5;
    this.controls.minPolarAngle = Math.PI * 0.16;
    this.controls.maxPolarAngle = Math.PI * 0.48;
    this.controls.target.set(-0.68, 1.88, 0);
    this.controls.autoRotate = !this.reducedMotion;
    this.controls.autoRotateSpeed = 0.45;

    this.controls.addEventListener('start', () => {
      if (!this.hasDragged) {
        this.hasDragged = true;
        this.onFirstDrag();
      }
      this.targetOrbitAngle = null;
      this.controls.autoRotate = false;
      clearTimeout(this.resumeRotateTimer);
    });

    this.controls.addEventListener('end', () => {
      if (this.reducedMotion) return;
      clearTimeout(this.resumeRotateTimer);
      this.resumeRotateTimer = setTimeout(() => {
        if (!this.previewActive) {
          this.controls.autoRotate = true;
        }
      }, 4800);
    });

    this.desiredTarget = new THREE.Vector3(-0.68, 1.88, 0);
    this.desiredDistance = 9.4;
  }

  bindEvents() {
    this.onResize = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h, false);
      this.updateCameraFraming(true);
    };
    window.addEventListener('resize', this.onResize);

    this.onVisibility = () => {
      if (this.externallyPaused) return;
      this.isPaused = document.hidden;
      if (!this.isPaused) {
        this.clock.getDelta();
        if (!this.rafId) this.animate();
      }
    };
    document.addEventListener('visibilitychange', this.onVisibility);

    this.canvas.addEventListener('pointermove', (e) => {
      const rect = this.canvas.getBoundingClientRect();
      this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      this.checkHover();
    });

    this.canvas.addEventListener('pointerdown', (e) => {
      this.pointerDownPos = { x: e.clientX, y: e.clientY };
    });

    this.canvas.addEventListener('click', (e) => {
      const dx = e.clientX - this.pointerDownPos.x;
      const dy = e.clientY - this.pointerDownPos.y;
      if (Math.hypot(dx, dy) > 8) return;
      if (this.previewActive) return;

      const rect = this.canvas.getBoundingClientRect();
      this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      const hitElfId = this.raycastElf();
      if (hitElfId) {
        this.interactWithElf(hitElfId);
        return;
      }

      const hitId = this.raycastGift();
      if (hitId) {
        this.onGiftClick(hitId);
        return;
      }

      const treeHit = this.raycastTree();
      if (treeHit) {
        if (treeHit.part === 'topper') {
          this.triggerMagicWave();
          this.spawnSparkleBurst(new THREE.Vector3(0, 4.1, 0), 64, 0xffe89e);
          this.onTreeInteract('topper', 1.0);
        } else {
          const normY = THREE.MathUtils.clamp((treeHit.point.y - 0.6) / 3.3, 0, 1);
          this.triggerBranchRipple(treeHit.point);
          this.onTreeInteract('branch', normY);
        }
      }
    });
  }

  raycastElf() {
    if (this.elvesGroup.children.length === 0) return null;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.elvesGroup.children, true);
    for (const hit of hits) {
      if (hit.object.userData?.elfId) {
        return hit.object.userData.elfId;
      }
    }
    return null;
  }

  raycastGift() {
    if (this.giftsGroup.children.length === 0) return null;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.giftsGroup.children, true);
    for (const hit of hits) {
      if (hit.object.userData?.giftId) {
        return hit.object.userData.giftId;
      }
    }
    return null;
  }

  raycastTree() {
    if (!this.treeAssembly?.hitTargets?.length) return null;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.treeAssembly.hitTargets, true);
    for (const hit of hits) {
      if (hit.object.userData?.treePart) {
        return { part: hit.object.userData.treePart, point: hit.point };
      }
    }
    return null;
  }

  checkHover() {
    if (this.previewActive) {
      this.hoveredGiftId = null;
      this.canvas.style.cursor = 'grab';
      return;
    }
    if (this.raycastElf()) {
      this.hoveredGiftId = null;
      this.canvas.style.cursor = 'pointer';
      return;
    }
    const hitId = this.raycastGift();
    this.hoveredGiftId = hitId;
    if (hitId) {
      this.canvas.style.cursor = 'pointer';
      return;
    }
    const treeHit = this.raycastTree();
    this.canvas.style.cursor = treeHit ? 'pointer' : 'grab';
  }

  setAtmosphere(atmosphere, snowEnabled = true) {
    const worldId = ['sunset_snow', 'velada', 'nordic', 'aurora'].includes(atmosphere)
      ? atmosphere
      : 'sunset_snow';
    this.currentAtmosphere = worldId;

    if (worldId === 'sunset_snow') {
      this.scene.environmentIntensity = 0.78;
      this.hemiLight.color.setHex(0xffe4d6);
      this.hemiLight.groundColor.setHex(0x6e749e);
      this.hemiLight.intensity = 0.78;
      this.keyLight.color.setHex(0xffdfc0);
      this.keyLight.intensity = 1.48;
      this.rimLight.color.setHex(0xffb2c6);
      this.rimLight.intensity = 0.88;
      this.crownLight.color.setHex(0xffd272);
      this.crownLight.intensity = 2.4;
      this.warmCoreLight.color.setHex(0xffb44c);
      this.warmCoreLight.intensity = 2.25;
      this.renderer.toneMappingExposure = 0.96;
      this.fireflyPoints.visible = true;
      this.fireflyMat.color.setHex(0xffe49c);
      this.snowMat.opacity = 0.88;
    } else if (worldId === 'velada') {
      this.scene.environmentIntensity = 0.72;
      this.hemiLight.color.setHex(0xffe2be);
      this.hemiLight.groundColor.setHex(0x3a1c12);
      this.hemiLight.intensity = 0.76;
      this.keyLight.color.setHex(0xffe0ad);
      this.keyLight.intensity = 1.65;
      this.rimLight.color.setHex(0xffa662);
      this.rimLight.intensity = 1.15;
      this.crownLight.color.setHex(0xffd478);
      this.crownLight.intensity = 2.8;
      this.warmCoreLight.color.setHex(0xffb255);
      this.warmCoreLight.intensity = 2.5;
      this.renderer.toneMappingExposure = 1.02;
      this.fireflyPoints.visible = true;
      this.fireflyMat.color.setHex(0xffdf8e);
      this.snowMat.opacity = 0.84;
    } else if (worldId === 'nordic') {
      this.scene.environmentIntensity = 0.85;
      this.hemiLight.color.setHex(0xf4f9ff);
      this.hemiLight.groundColor.setHex(0x889cb8);
      this.hemiLight.intensity = 0.88;
      this.keyLight.color.setHex(0xfff5e0);
      this.keyLight.intensity = 1.58;
      this.rimLight.color.setHex(0xf8d5a8);
      this.rimLight.intensity = 0.75;
      this.crownLight.color.setHex(0xffd888);
      this.crownLight.intensity = 1.6;
      this.warmCoreLight.color.setHex(0xffc978);
      this.warmCoreLight.intensity = 1.75;
      this.renderer.toneMappingExposure = 0.94;
      this.fireflyPoints.visible = false;
      this.snowMat.opacity = 0.72;
    } else {
      // Aurora Boreal
      this.scene.environmentIntensity = 0.7;
      this.hemiLight.color.setHex(0x9ac8f0);
      this.hemiLight.groundColor.setHex(0x162b42);
      this.hemiLight.intensity = 0.8;
      this.keyLight.color.setHex(0xdcefff);
      this.keyLight.intensity = 1.8;
      this.rimLight.color.setHex(0x76f0d2);
      this.rimLight.intensity = 1.35;
      this.crownLight.color.setHex(0xffe096);
      this.crownLight.intensity = 3.0;
      this.warmCoreLight.color.setHex(0xffc268);
      this.warmCoreLight.intensity = 3.1;
      this.renderer.toneMappingExposure = 1.14;
      this.fireflyPoints.visible = true;
      this.fireflyMat.color.setHex(0xb8fce8);
      this.snowMat.opacity = 0.9;
    }

    this.baseCrownIntensity = this.crownLight.intensity;
    this.baseCoreIntensity = this.warmCoreLight.intensity;
    this.baseAtmoLights = {
      hemiInt: this.hemiLight.intensity,
      keyInt: this.keyLight.intensity,
      rimInt: this.rimLight.intensity,
      exposure: this.renderer.toneMappingExposure,
      envInt: this.scene.environmentIntensity,
      keyHex: this.keyLight.color.getHex(),
      hemiHex: this.hemiLight.color.getHex(),
    };
    this.snowPoints.visible = Boolean(snowEnabled);
    this.updateDayNightCycle(this.clock.elapsedTime);
  }

  initCelestialSky() {
    const glowTex = createGlowTexture();

    // 1. Warm Radiant 3D Sun (orbits overhead during Daytime!)
    const sunGroup = new THREE.Group();
    const sunCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.55, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0xfff4c2 })
    );
    sunGroup.add(sunCore);
    const sunHalo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTex,
        color: 0xffd27a,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    sunHalo.scale.set(4.6, 4.6, 1);
    sunGroup.add(sunHalo);
    this.sunObj = sunGroup;
    this.celestialGroup.add(sunGroup);

    // 2. Luminous Silver-Blue 3D Moon (glides overhead during Nighttime!)
    const moonGroup = new THREE.Group();
    const moonCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.42, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0xeaf4ff })
    );
    moonGroup.add(moonCore);
    const moonHalo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTex,
        color: 0x8cc8ff,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    moonHalo.scale.set(3.4, 3.4, 1);
    moonGroup.add(moonHalo);
    this.moonObj = moonGroup;
    this.celestialGroup.add(moonGroup);

    // 3. Twinkling 3D Winter Night Starfield across the upper sky dome!
    const starCount = this.isMobile ? 220 : 380;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = 0.12 + Math.random() * 1.15;
      const r = 24 + Math.random() * 6;
      starPos[i * 3] = Math.cos(theta) * Math.sin(phi) * r;
      starPos[i * 3 + 1] = 2.5 + Math.cos(phi) * r * 0.72;
      starPos[i * 3 + 2] = Math.sin(theta) * Math.sin(phi) * r;
    }
    const starGeom = new THREE.BufferGeometry();
    starGeom.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    this.starFieldMat = new THREE.PointsMaterial({
      map: glowTex,
      color: 0xeef7ff,
      size: 0.34,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.starFieldPoints = new THREE.Points(starGeom, this.starFieldMat);
    this.celestialGroup.add(this.starFieldPoints);
  }

  setDayNightMode(mode = 'auto') {
    if (['auto', 'day', 'night'].includes(mode)) {
      this.dayNightMode = mode;
      this.updateDayNightCycle(this.clock.elapsedTime);
    }
  }

  getDayNightState() {
    const rawPhase = (Date.now() % DAY_CYCLE_MS) / DAY_CYCLE_MS; // 0..1 every 15 minutes!
    const effectivePhase =
      this.dayNightMode === 'day' ? 0.5 : this.dayNightMode === 'night' ? 0.0 : rawPhase;
    // Map phase: 0.0 = 00:00 Midnight, 0.25 = 06:00 Dawn, 0.50 = 12:00 Noon, 0.75 = 18:00 Sunset
    const totalMinutes = Math.floor(effectivePhase * 24 * 60) % (24 * 60);
    const hh = String(Math.floor(totalMinutes / 60)).padStart(2, '0');
    const mm = String(totalMinutes % 60).padStart(2, '0');

    // Smooth daylight factor: 1 at noon (0.5), 0 at midnight (0.0 / 1.0)
    const sunElev = -Math.cos(effectivePhase * Math.PI * 2); // -1 at midnight, +1 at noon
    const nightFactor = THREE.MathUtils.clamp((0.18 - sunElev) / 0.85, 0, 1);
    const duskFactor = Math.exp(-Math.pow((sunElev + 0.05) / 0.26, 2));

    let phaseLabel = 'Día nevado';
    let icon = '☀️';
    if (nightFactor > 0.68) {
      phaseLabel = 'Noche mágica';
      icon = '🌙';
    } else if (duskFactor > 0.45) {
      phaseLabel = effectivePhase < 0.5 ? 'Amanecer' : 'Atardecer';
      icon = '🌅';
    }

    return {
      mode: this.dayNightMode,
      phase: effectivePhase,
      rawPhase,
      sunElev,
      nightFactor,
      duskFactor,
      isNight: nightFactor > 0.52,
      clockLabel: `${hh}:${mm}`,
      phaseLabel,
      icon,
      cycleMinutes: 15,
    };
  }

  updateDayNightCycle(elapsed = 0, force = false) {
    const now = performance.now();
    if (!force && this._lastDayNightUpdateMs && now - this._lastDayNightUpdateMs < 250) {
      return;
    }
    this._lastDayNightUpdateMs = now;

    const dn = this.getDayNightState();
    this.nightFactor = dn.nightFactor;
    const n = dn.nightFactor;
    const dusk = dn.duskFactor;
    const base = this.baseAtmoLights;

    // 1. Orbit 3D Sun & 3D Moon smoothly across the winter sky
    const skyAngle = (dn.phase - 0.25) * Math.PI * 2; // 0 at dawn, PI/2 at noon, PI at sunset
    const orbitR = 22;
    if (this.sunObj) {
      const sy = Math.sin(skyAngle) * 14 + 1.5;
      this.sunObj.position.set(Math.cos(skyAngle) * orbitR, sy, -16);
      this.sunObj.visible = sy > -1.2;
      const sunScale = 0.85 + Math.max(0, Math.sin(skyAngle)) * 0.3;
      this.sunObj.scale.setScalar(sunScale);
    }
    if (this.moonObj) {
      const my = -Math.sin(skyAngle) * 14 + 1.8;
      this.moonObj.position.set(-Math.cos(skyAngle) * orbitR, my, -16);
      this.moonObj.visible = my > -1.2;
    }
    if (this.starFieldMat) {
      this.starFieldMat.opacity = n * (0.72 + Math.sin(elapsed * 2.2) * 0.14);
      this.starFieldPoints.rotation.y = elapsed * 0.008;
    }

    // 2. Smooth 3D Key Light, Hemisphere Light, & Exposure transition (Day -> Golden Sunset -> Starry Night)
    if (!this._dnDayCol) {
      this._dnDayCol = new THREE.Color();
      this._dnDuskCol = new THREE.Color(0xff9c62);
      this._dnNightCol = new THREE.Color(0x6e9de6);
      this._dnWarmWhite = new THREE.Color(0xfff6e4);
      this._dnHemiNight = new THREE.Color(0x283e72);
      this._dnHemiDusk = new THREE.Color(0xffb48a);
    }
    this._dnDayCol.setHex(base.keyHex).lerp(this._dnWarmWhite, 0.35).lerp(this._dnNightCol, n).lerp(this._dnDuskCol, dusk * 0.65);

    this.keyLight.color.copy(this._dnDayCol);
    this.keyLight.intensity = base.keyInt * (1.28 - n * 0.62);
    this.hemiLight.color
      .setHex(base.hemiHex)
      .lerp(this._dnHemiNight, n * 0.72)
      .lerp(this._dnHemiDusk, dusk * 0.35);
    this.hemiLight.intensity = base.hemiInt * (1.25 - n * 0.56);
    this.scene.environmentIntensity = base.envInt * (1.18 - n * 0.54);
    this.renderer.toneMappingExposure = base.exposure * (1.08 - n * 0.16);

    // 3. Boost warm glowing lights at Night (tree crown, core candlelight, train headlamp/windows, elf lanterns!)
    this.crownLight.intensity = this.baseCrownIntensity * (0.78 + n * 0.75);
    this.warmCoreLight.intensity = this.baseCoreIntensity * (0.76 + n * 0.85);

    // 4. Smooth panoramic sky backdrop filter (2 decimals to eliminate GPU filter thrashing!)
    if (this.backdropEl) {
      const bright = (1.16 - n * 0.68).toFixed(2);
      const sat = (1.04 + dusk * 0.22 + n * 0.12).toFixed(2);
      const contrast = (1.0 + n * 0.14).toFixed(2);
      const hue = Math.round(dusk * -8 + n * 10);
      const filterStr = `brightness(${bright}) saturate(${sat}) contrast(${contrast}) hue-rotate(${hue}deg)`;
      if (this._lastDayNightFilter !== filterStr) {
        this._lastDayNightFilter = filterStr;
        this.backdropEl.style.filter = filterStr;
      }
    }
  }

  /**
   * Loads and places purchased Hyper-Realistic 3D Christmas Houses in a scenic snowy alpine
   * village arc behind/around the tree, complete with snow-drift foundations, warm glowing
   * windows (brighter at night!), and softly rising 3D chimney smoke puffs!
   */
  syncBackgroundHouses(houseIds = []) {
    const validOrder = ['cabin_nordic', 'gingerbread_mansion', 'victorian_manor', 'alpine_palace'];
    const clean = Array.from(
      new Set((Array.isArray(houseIds) ? houseIds : []).map(String).filter((id) => validOrder.includes(id)))
    );
    const key = clean.join(',');
    if (key === this.housesKey) return;
    this.housesKey = key;

    while (this.housesGroup.children.length > 0) {
      this.housesGroup.remove(this.housesGroup.children[0]);
    }
    this.houseEntries = [];
    if (clean.length === 0) return;

    // Small, charming 3D cottages grounded directly on the snowy floor (y=0) behind the tree — NEVER floating!
    const slots = {
      cabin_nordic: {
        url: './houses/cabin_nordic.glb',
        x: -3.15,
        y: -0.03,
        z: -2.85,
        rotY: 0.36,
        height: 0.96,
        smokeOffset: [0.24, 0.86, 0.02],
        glowY: 0.38,
      },
      gingerbread_mansion: {
        url: './houses/gingerbread_mansion.glb',
        x: -1.85,
        y: -0.03,
        z: -3.75,
        rotY: 0.18,
        height: 0.92,
        smokeOffset: [0.16, 0.84, 0.02],
        glowY: 0.36,
      },
      victorian_manor: {
        url: './houses/victorian_manor.glb',
        x: 2.05,
        y: -0.03,
        z: -3.55,
        rotY: -0.22,
        height: 0.96,
        smokeOffset: [-0.08, 0.88, 0.02],
        glowY: 0.38,
      },
      alpine_palace: {
        url: './houses/alpine_palace.glb',
        x: 3.35,
        y: -0.03,
        z: -2.75,
        rotY: -0.38,
        height: 1.08,
        smokeOffset: [0.2, 0.96, 0.02],
        glowY: 0.44,
      },
    };

    const glowTex = createGlowTexture();
    const shadowTex = createSoftContactShadowTexture();

    clean.forEach((houseId, idx) => {
      const slot = slots[houseId];
      if (!slot) return;

      const root = new THREE.Group();
      root.position.set(slot.x, slot.y, slot.z);
      root.rotation.y = slot.rotY;

      // Soft transparent snow-ambient contact shadow so the house integrates seamlessly into the snow floor (ZERO solid white disc!)
      const contactShadow = new THREE.Mesh(
        new THREE.PlaneGeometry(slot.height * 1.48, slot.height * 1.05),
        new THREE.MeshBasicMaterial({
          map: shadowTex,
          color: 0x3b4d6b,
          transparent: true,
          opacity: 0.52,
          depthWrite: false,
        })
      );
      contactShadow.rotation.x = -Math.PI / 2;
      contactShadow.position.y = 0.015;
      root.add(contactShadow);

      const modelHolder = new THREE.Group();
      modelHolder.position.y = 0.0;
      root.add(modelHolder);

      // Warm cozy amber window glow halo (intensifies dramatically at night!)
      const winGlow = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: glowTex,
          color: 0xffc86b,
          transparent: true,
          opacity: 0.24,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      winGlow.position.set(0, slot.glowY, 0.2);
      winGlow.scale.set(0.95, 0.76, 1);
      root.add(winGlow);

      // Soft rising 3D chimney smoke puffs scaled proportionally to small cottages
      const smokePuffs = [];
      for (let s = 0; s < 4; s++) {
        const puff = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: glowTex,
            color: 0xeef4ff,
            transparent: true,
            opacity: 0.26,
            depthWrite: false,
          })
        );
        puff.scale.set(0.12, 0.12, 1);
        root.add(puff);
        smokePuffs.push({ mesh: puff, phase: (s / 4) + idx * 0.17 });
      }

      if (!houseModelCache.has(slot.url)) {
        houseModelCache.set(
          slot.url,
          new Promise((resolve, reject) => {
            houseGltfLoader.load(slot.url, (gltf) => resolve(gltf.scene), undefined, reject);
          })
        );
      }

      const mats = [];
      houseModelCache
        .get(slot.url)
        .then((tpl) => {
          const clone = tpl.clone(true);
          clone.scale.setScalar(slot.height);
          clone.traverse((child) => {
            if (!child.isMesh) return;
            child.castShadow = true;
            child.receiveShadow = true;
            if (child.material) {
              const mat = child.material.clone();
              if (mat.map) {
                mat.map.colorSpace = THREE.SRGBColorSpace;
                mat.map.anisotropy = 4;
                mat.emissive = new THREE.Color(0xfff0d4);
                mat.emissiveMap = mat.map;
                mat.emissiveIntensity = 0.26;
              }
              mat.needsUpdate = true;
              child.material = mat;
              mats.push(mat);
            }
          });
          modelHolder.add(clone);
        })
        .catch(() => {});

      this.housesGroup.add(root);
      this.houseEntries.push({
        id: houseId,
        root,
        winGlow,
        smokePuffs,
        smokeOrigin: slot.smokeOffset,
        mats,
      });
    });
  }

  updateBackgroundHouses(dt, elapsed) {
    if (!this.houseEntries.length) return;
    const n = this.nightFactor;
    for (let i = 0; i < this.houseEntries.length; i++) {
      const h = this.houseEntries[i];
      // Cozy amber window glow pulses gently and blooms brightly at Night!
      const flicker = 0.92 + Math.sin(elapsed * 2.4 + i * 1.9) * 0.08;
      h.winGlow.material.opacity = (0.22 + n * 0.58) * flicker;
      const glowSc = 1.15 + n * 0.48;
      h.winGlow.scale.set(glowSc, glowSc * 0.78, 1);

      // Keep house facades warmly legible at night while glowing golden from inside
      const targetEmissive = 0.22 + n * 0.28;
      for (let m = 0; m < h.mats.length; m++) {
        h.mats[m].emissiveIntensity = targetEmissive;
      }

      // Lazy rising winter chimney smoke puffs scaled for small background cottages
      const [ox, oy, oz] = h.smokeOrigin;
      for (let s = 0; s < h.smokePuffs.length; s++) {
        const sp = h.smokePuffs[s];
        const p = (elapsed * 0.22 + sp.phase) % 1;
        sp.mesh.position.set(
          ox + Math.sin(p * 4 + i) * 0.1 + p * 0.16,
          oy + p * 0.68,
          oz + Math.cos(p * 3 + i) * 0.06
        );
        const sc = 0.13 + p * 0.36;
        sp.mesh.scale.set(sc, sc, 1);
        sp.mesh.material.opacity = Math.sin(p * Math.PI) * (0.42 - n * 0.14);
      }
    }
  }

  updateTree(config) {
    if (this.treeAssembly) {
      this.stageGroup.remove(this.treeAssembly.group);
    }
    this.trainActive = Boolean(config.trainEnabled);
    this.treeAssembly = buildTreeAssembly(config);
    this.stageGroup.add(this.treeAssembly.group);
    this.setAtmosphere(config.atmosphere, config.snowEnabled);
    this.syncShopCompanions(Array.isArray(config.companions) ? config.companions : []);
    this.syncBackgroundHouses(Array.isArray(config.houses) ? config.houses : []);
  }

  updateGifts(gifts, newlyAddedId = null) {
    while (this.giftsGroup.children.length > 0) {
      this.giftsGroup.remove(this.giftsGroup.children[0]);
    }
    this.giftMeshes.clear();

    const contactShadowMat = new THREE.MeshBasicMaterial({
      map: createSoftContactShadowTexture(),
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    });
    const contactShadowGeom = new THREE.PlaneGeometry(0.76, 0.76);
    contactShadowGeom.rotateX(-Math.PI / 2);

    gifts.forEach((gift, index) => {
      const mesh = buildGiftMesh(gift);
      const pos = computeGiftPlacement(index, gifts.length);

      if (pos.crowdScale && pos.crowdScale < 1) {
        mesh.scale.multiplyScalar(pos.crowdScale);
      }

      // Soft radial contact shadow on ground-level boxes (skip on upper stacked tiers)
      if (!pos.isStacked) {
        const shadow = new THREE.Mesh(contactShadowGeom, contactShadowMat);
        shadow.position.y = 0.004;
        mesh.add(shadow);
      }

      mesh.position.set(pos.x, pos.y, pos.z);
      mesh.rotation.y = pos.rotY;
      mesh.userData.restPos = new THREE.Vector3(pos.x, pos.y, pos.z);
      mesh.userData.restRotY = pos.rotY;
      this.giftsGroup.add(mesh);
      this.giftMeshes.set(gift.id, mesh);

      if (newlyAddedId && gift.id === newlyAddedId) {
        this.focusGift(gift.id);
        this.spawnElfDelivery(gift.id, mesh, pos);
      }
    });

    // Keep elves comfortably patrolling outside even 45+ gift rings!
    const minElfRadius = gifts.length > 24 ? 2.74 : gifts.length > 10 ? 2.48 : 2.26;
    this.livingElves.forEach((elf, i) => {
      if (elf.radius < minElfRadius) {
        elf.radius = minElfRadius + (i % 2) * 0.14;
        elf.targetRadius = elf.radius;
      }
    });
  }

  initLivingElves() {
    const startAngles = [0.58, -1.55, 2.38];
    const startRadii = [2.28, 2.24, 2.34];

    ELF_ROSTER.forEach((spec, idx) => {
      const elf = buildArticulatedElf(spec);
      const a = startAngles[idx % startAngles.length];
      const r = startRadii[idx % startRadii.length];

      // Soft contact shadow directly under the elf's boots
      const shadowGeom = new THREE.PlaneGeometry(0.56, 0.56);
      shadowGeom.rotateX(-Math.PI / 2);
      const shadow = new THREE.Mesh(
        shadowGeom,
        new THREE.MeshBasicMaterial({
          map: createSoftContactShadowTexture(),
          transparent: true,
          opacity: 0.46,
          depthWrite: false,
        })
      );
      shadow.position.y = 0.008;
      elf.root.add(shadow);

      elf.root.position.set(Math.cos(a) * r, 0.036, Math.sin(a) * r);
      elf.root.rotation.y = Math.atan2(-Math.sin(a), Math.cos(a));
      this.elvesGroup.add(elf.root);

      this.livingElves.push({
        ...elf,
        angle: a,
        radius: r,
        targetAngle: a + (idx % 2 === 0 ? 0.9 : -0.85),
        targetRadius: r,
        state: idx === 1 ? 'walk' : 'sit',
        stateTimer: idx === 1 ? 5.2 : 6.0 + idx * 2.4,
        walkPhase: idx * 2.1,
        facingY: elf.root.rotation.y,
        chatPartnerId: null,
        inspectGiftId: null,
        quoteIndex: 0,
        delivery: null,
        lastFootPuff: 0,
      });
    });
  }

  /**
   * Synchronizes purchased 3D Boutique companions (Duende Cyborg, Hada de Batalla, Reno Zombie)
   * into the living village around the active tree so they share the exact same interactive AI,
   * walking/floating patrol, gift collision avoidance, chatting, and gift delivery dynamics!
   */
  syncShopCompanions(companionTypes = []) {
    const desired = new Set(
      (Array.isArray(companionTypes) ? companionTypes : []).filter((t) =>
        ['cyborg_elf', 'battle_fairy', 'zombie_reindeer'].includes(t)
      )
    );

    // Remove shop companions that do not belong to the currently viewed tree
    for (let i = this.livingElves.length - 1; i >= 0; i--) {
      const e = this.livingElves[i];
      if (e.isShopCompanion && !desired.has(e.spec.companionType)) {
        this.elvesGroup.remove(e.root);
        this.livingElves.splice(i, 1);
      }
    }

    const existingTypes = new Set(
      this.livingElves.filter((e) => e.isShopCompanion).map((e) => e.spec.companionType)
    );

    const startAngles = {
      cyborg_elf: 1.45,
      battle_fairy: -0.55,
      zombie_reindeer: -2.55,
    };

    desired.forEach((type) => {
      if (existingTypes.has(type)) return;
      const comp = buildShopCompanion(type);
      if (!comp) return;

      const a = startAngles[type] ?? Math.random() * Math.PI * 2;
      const r = this.trainActive ? 2.52 : 2.34;

      const shadowGeom = new THREE.PlaneGeometry(0.58, 0.58);
      shadowGeom.rotateX(-Math.PI / 2);
      const shadow = new THREE.Mesh(
        shadowGeom,
        new THREE.MeshBasicMaterial({
          map: createSoftContactShadowTexture(),
          transparent: true,
          opacity: comp.hoverOffset ? 0.34 : 0.46,
          depthWrite: false,
        })
      );
      shadow.position.y = 0.008;
      comp.root.add(shadow);

      comp.root.position.set(Math.cos(a) * r, 0.036, Math.sin(a) * r);
      comp.root.rotation.y = Math.atan2(-Math.sin(a), Math.cos(a));
      this.elvesGroup.add(comp.root);

      this.livingElves.push({
        ...comp,
        isShopCompanion: true,
        angle: a,
        radius: r,
        targetAngle: a + 1.1,
        targetRadius: r,
        state: 'walk',
        stateTimer: 5.5,
        walkPhase: Math.random() * Math.PI * 2,
        facingY: comp.root.rotation.y,
        chatPartnerId: null,
        inspectGiftId: null,
        quoteIndex: 0,
        delivery: null,
        lastFootPuff: 0,
      });

      this.spawnSparkleBurst(
        comp.root.position.clone().add(new THREE.Vector3(0, 0.5, 0)),
        26,
        comp.spec.sparkleHex || 0xffe49a
      );
    });
  }

  /**
   * Direct click interaction on any 3D elf or Boutique companion: turns toward the viewer, leaps in a joyful twirl,
   * waves, scatters themed stardust, and emits a playful character quote!
   */
  interactWithElf(elfId) {
    const elf = this.livingElves.find((e) => e.spec.id === elfId);
    if (!elf) return;
    if (elf.delivery) return;

    elf.state = 'celebrate';
    elf.stateTimer = 2.4;
    elf.chatPartnerId = null;
    this.spawnSparkleBurst(
      elf.root.position.clone().add(new THREE.Vector3(0, 0.52 + (elf.hoverOffset || 0), 0)),
      34,
      elf.spec.sparkleHex || 0xffe49a
    );

    const quotes = elf.spec.quotes || [];
    const quote = quotes[elf.quoteIndex % quotes.length] || `🎅 ${elf.spec.name}: ¡Felices fiestas! ✨`;
    elf.quoteIndex += 1;
    this.onElfClick(elf.spec, quote);
  }

  /**
   * Dispatches one of the 3 articulated 3D elves to sprint joyfully around the snowy pavilion
   * holding the user's actual 3D gift box with both arms, bend gently to set it down on the snow,
   * celebrate with a happy leap & wave, and rejoin the snowy village!
   */
  spawnElfDelivery(giftId, giftMesh, destPos) {
    if (this.livingElves.length === 0) return;
    const elf =
      this.livingElves.find((e) => !e.delivery) ||
      this.livingElves[this.elfCounter % this.livingElves.length];
    this.elfCounter += 1;

    const destAngle = Math.atan2(destPos.z, destPos.x);
    const destRadius = Math.hypot(destPos.x, destPos.z);
    const startAngle = destAngle - 1.15;
    const startRadius = Math.min(2.14, destRadius + 0.14);

    elf.angle = startAngle;
    elf.radius = startRadius;
    elf.root.position.set(Math.cos(startAngle) * startRadius, 0.036, Math.sin(startAngle) * startRadius);
    elf.lanternGroup.visible = false;
    elf.state = 'deliver_carry';
    elf.stateTimer = 2.05;
    elf.chatPartnerId = null;

    giftMesh.position.copy(elf.root.position);
    giftMesh.position.y += 0.34;
    giftMesh.scale.setScalar(0.82);
    this.giftAnimations.set(giftId, { type: 'elf_carried', t: 0 });
    this.spawnSparkleBurst(elf.root.position.clone().add(new THREE.Vector3(0, 0.45, 0)), 28, 0xffe8a6);

    elf.delivery = {
      giftId,
      giftMesh,
      destPos: new THREE.Vector3(destPos.x, destPos.y, destPos.z),
      destRotY: destPos.rotY,
      startAngle,
      startRadius,
      destAngle,
      destRadius,
      age: 0,
      placed: false,
    };
  }

  /**
   * Spawns the mischievous 3D Krampus Elf in a burst of crimson-gold sparks to deliver
   * a stolen gift box onto the buyer's tree, then vanish back into the winter night!
   */
  triggerKrampusDelivery(giftId) {
    const giftMesh = this.giftMeshes.get(giftId);
    const destPos = giftMesh ? giftMesh.userData.restPos : null;
    if (!giftMesh || !destPos) return;

    const krampus = buildKrampusElf();
    const destAngle = Math.atan2(destPos.z, destPos.x);
    const destRadius = Math.hypot(destPos.x, destPos.z);
    const startAngle = destAngle - 1.5;
    const startRadius = 2.48;

    krampus.root.position.set(Math.cos(startAngle) * startRadius, 0.036, Math.sin(startAngle) * startRadius);
    krampus.lanternGroup.visible = false;
    this.elvesGroup.add(krampus.root);

    giftMesh.position.copy(krampus.root.position);
    giftMesh.position.y += 0.36;
    giftMesh.scale.setScalar(0.84);
    this.giftAnimations.set(giftId, { type: 'elf_carried', t: 0 });
    this.spawnSparkleBurst(krampus.root.position.clone().add(new THREE.Vector3(0, 0.48, 0)), 38, 0xff4632);

    this.livingElves.push({
      ...krampus,
      isTemporaryKrampus: true,
      angle: startAngle,
      radius: startRadius,
      targetAngle: destAngle,
      targetRadius: destRadius,
      state: 'deliver_carry',
      stateTimer: 2.15,
      walkPhase: 0,
      facingY: 0,
      chatPartnerId: null,
      inspectGiftId: null,
      quoteIndex: 0,
      lastFootPuff: 0,
      delivery: {
        giftId,
        giftMesh,
        destPos: new THREE.Vector3(destPos.x, destPos.y, destPos.z),
        destRotY: destPos.rotY,
        startAngle,
        startRadius,
        destAngle,
        destRadius,
        age: 0,
        placed: false,
      },
    });
  }

  setDrawerState(isOpen, showPreviewGift = false) {
    this.drawerOpen = isOpen;
    this.previewActive = showPreviewGift;
    this.previewGroup.visible = showPreviewGift;
    document.body.classList.toggle('is-drawer-open', isOpen);
    if (showPreviewGift) {
      this.controls.autoRotate = false;
    } else if (!this.reducedMotion) {
      this.controls.autoRotate = true;
    }
    this.updateCameraFraming(false);
  }

  updatePreviewGift(draftGift) {
    if (this.previewGiftMesh) {
      this.previewGroup.remove(this.previewGiftMesh);
    }
    const mesh = buildGiftMesh({ ...draftGift, id: 'preview-gift' });
    mesh.scale.setScalar(1.85);
    mesh.position.set(0, -0.2, 0);
    this.previewGiftMesh = mesh;
    this.previewGroup.add(mesh);
  }

  updateCameraFraming(snap = false) {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const aspect = w / Math.max(h, 1);
    const isDesktop = w >= 900;

    if (this.drawerOpen && isDesktop) {
      this.desiredTarget.set(1.18, 1.88, 0);
      this.desiredDistance = 9.5;
    } else if (isDesktop) {
      this.desiredTarget.set(-0.68, 1.88, 0);
      this.desiredDistance = 9.4;
    } else {
      const minDistForWidth =
        6.1 / (2 * Math.tan(THREE.MathUtils.degToRad(19)) * Math.max(aspect, 0.42));
      this.desiredDistance = THREE.MathUtils.clamp(minDistForWidth, 12.8, 16.2);
      this.desiredTarget.set(0, 1.25, 0);
    }

    if (snap) {
      this.controls.target.copy(this.desiredTarget);
      const offset = this.camera.position.clone().sub(this.controls.target);
      if (offset.lengthSq() < 0.01) offset.set(0.6, 1.2, this.desiredDistance);
      offset.setLength(this.desiredDistance);
      this.camera.position.copy(this.controls.target).add(offset);
      this.controls.update();
    }
  }

  highlightGift(giftId) {
    this.externalHighlightId = giftId || null;
  }

  focusGift(giftId) {
    const mesh = this.giftMeshes.get(giftId);
    if (!mesh) return;
    const p = mesh.userData.restPos;
    this.targetOrbitAngle = Math.atan2(p.x, p.z);
    this.controls.autoRotate = false;
    clearTimeout(this.resumeRotateTimer);
    this.resumeRotateTimer = setTimeout(() => {
      if (!this.previewActive && !this.reducedMotion) {
        this.controls.autoRotate = true;
      }
    }, 6500);
  }

  triggerMagicWave() {
    this.magicWaveAge = 0.001;
    this.treeRipples.push({ originY: 0.65, age: 0, speed: 3.1, strength: 1.5 });
    if (this.treeAssembly?.hangingOrnaments) {
      this.treeAssembly.hangingOrnaments.forEach((o, i) => {
        o.swayVel += (i % 2 === 0 ? 1 : -1) * 1.45;
      });
    }
    [0.9, 1.8, 2.75, 3.85].forEach((y, idx) => {
      setTimeout(() => {
        this.spawnSparkleBurst(new THREE.Vector3(0, y, 0.2), idx === 3 ? 52 : 24);
      }, idx * 140);
    });
  }

  /**
   * Clicking any branch on the 3D tree fires an expanding golden light cascade from that exact height,
   * shakes fresh snow & golden sparkles loose, and swings nearby hanging ornaments!
   */
  triggerBranchRipple(hitPoint) {
    this.treeRipples.push({ originY: hitPoint.y, age: 0, speed: 2.6, strength: 1.35 });
    // Shower of powdery white snow + warm gold sparkles right at the touched branch
    this.spawnSparkleBurst(hitPoint, 22, 0xffffff, 0.2);
    this.spawnSparkleBurst(hitPoint, 18, 0xffe494, 0.24);

    if (this.treeAssembly?.hangingOrnaments) {
      this.treeAssembly.hangingOrnaments.forEach((o) => {
        const dy = Math.abs(o.y - hitPoint.y);
        if (dy < 0.95) {
          const impulse = (1 - dy / 0.95) * 2.4;
          o.swayVel += (Math.random() > 0.5 ? 1 : -1) * impulse;
        }
      });
    }
  }

  /**
   * Kicks up tangential powdery snow puffs & icy frost crystals right around the pavilion perimeter
   * whenever the user spins/rotates the tree over the snow!
   */
  spawnSnowWake(signedAngVel) {
    const speedMag = Math.min(3.5, Math.abs(signedAngVel));
    const count = Math.min(26, Math.max(8, Math.round(speedMag * 9)));
    const positions = new Float32Array(count * 3);
    const velocities = [];
    const dirSign = signedAngVel >= 0 ? -1 : 1; // physical inertia opposite to spin direction

    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 2.24 + Math.random() * 0.42;
      positions[i * 3] = Math.cos(a) * r;
      positions[i * 3 + 1] = 0.06 + Math.random() * 0.08;
      positions[i * 3 + 2] = Math.sin(a) * r;

      // Tangential snow spray + gentle outward & upward puff
      const tx = -Math.sin(a) * dirSign;
      const tz = Math.cos(a) * dirSign;
      const tangentSpeed = (0.45 + Math.random() * 0.65) * Math.min(2.2, speedMag);
      const radialSpeed = 0.22 + Math.random() * 0.38;
      velocities.push(
        new THREE.Vector3(
          tx * tangentSpeed + Math.cos(a) * radialSpeed,
          0.42 + Math.random() * 0.55 * Math.min(1.8, speedMag),
          tz * tangentSpeed + Math.sin(a) * radialSpeed
        )
      );
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      map: createSnowflakeTexture(),
      color: 0xffffff,
      size: 0.22,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });
    const points = new THREE.Points(geom, mat);
    this.stageGroup.add(points);
    this.snowWakeParticles.push({ points, geom, mat, velocities, age: 0, maxAge: 1.05 });
  }

  /**
   * Summons the frontmost articulated 3D elf to run up toward the viewer, leap joyfully,
   * wave warmly with both arms, and shower golden sparkles across the snow!
   */
  summonElfVisit() {
    if (this.livingElves.length === 0) return;
    const camAngle = Math.atan2(this.camera.position.z, this.camera.position.x);
    const elf = this.livingElves[this.elfCounter % this.livingElves.length];
    this.elfCounter += 1;
    if (elf.delivery) return;

    elf.targetAngle = camAngle + (this.elfCounter % 2 === 0 ? 0.24 : -0.24);
    elf.targetRadius = 2.08;
    elf.state = 'run_to_greet';
    elf.stateTimer = 2.8;
    elf.chatPartnerId = null;
    this.spawnSparkleBurst(elf.root.position.clone().add(new THREE.Vector3(0, 0.48, 0)), 26, 0xffe8a2);
  }

  wiggleGift(giftId) {
    this.giftAnimations.set(giftId, { type: 'wiggle', t: 0 });
    const mesh = this.giftMeshes.get(giftId);
    if (mesh) {
      const p = mesh.userData.restPos;
      this.spawnSparkleBurst(new THREE.Vector3(p.x, p.y + 0.38, p.z), 18);
    }
  }

  unwrapGift(giftId) {
    this.giftAnimations.set(giftId, { type: 'unwrap', t: 0 });
    const mesh = this.giftMeshes.get(giftId);
    if (mesh) {
      const p = mesh.userData.restPos;
      this.spawnSparkleBurst(new THREE.Vector3(p.x, p.y + 0.42, p.z), 52);
    }
  }

  resetGiftLid(giftId) {
    const mesh = this.giftMeshes.get(giftId);
    if (!mesh) return;
    this.giftAnimations.delete(giftId);
    const lid = mesh.userData.lidGroup;
    if (lid) {
      lid.position.set(0, 0, 0);
      lid.rotation.set(0, 0, 0);
    }
  }

  spawnSparkleBurst(origin, count = 32, colorHex = 0xffe494, size = 0.24) {
    const positions = new Float32Array(count * 3);
    const velocities = [];
    for (let i = 0; i < count; i++) {
      positions[i * 3] = origin.x;
      positions[i * 3 + 1] = origin.y;
      positions[i * 3 + 2] = origin.z;
      const theta = Math.random() * Math.PI * 2;
      const speed = 0.55 + Math.random() * 1.45;
      velocities.push(
        new THREE.Vector3(
          Math.cos(theta) * speed,
          0.95 + Math.random() * 1.75,
          Math.sin(theta) * speed
        )
      );
    }
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      map: createGlowTexture(),
      color: colorHex,
      size,
      transparent: true,
      opacity: 1,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const points = new THREE.Points(geom, mat);
    this.scene.add(points);
    this.burstParticles.push({ points, geom, mat, velocities, age: 0, maxAge: 1.35 });
  }

  pauseRenderLoop() {
    this.externallyPaused = true;
    this.isPaused = true;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  resumeRenderLoop() {
    this.externallyPaused = false;
    this.isPaused = document.hidden;
    this.clock.getDelta();
    if (!this.rafId && !document.hidden) {
      this.animate();
    }
  }

  animate() {
    if (this.externallyPaused) {
      this.rafId = null;
      return;
    }
    this.rafId = requestAnimationFrame(() => this.animate());
    if (this.isPaused || document.hidden) return;
    const now = performance.now();
    // Keep scrolling/typing silky-smooth on phones while a drawer covers the screen
    const drawerThrottleMs = this.isMobile && this.drawerOpen && !this.previewActive ? 55 : 0;
    const minInterval = Math.max(
      drawerThrottleMs,
      this.lastRenderMs > 20 ? Math.min(85, this.lastRenderMs * 1.55) : 0
    );
    if (minInterval > 0 && now - this.lastRenderAt < minInterval) {
      return;
    }

    const dt = Math.min(this.clock.getDelta(), 0.05);
    const elapsed = this.clock.elapsedTime;

    this.controls.target.lerp(this.desiredTarget, 0.075);

    // Smoothly orbit 360° toward a focused gift selected from the left interactive rail
    if (this.targetOrbitAngle !== null) {
      const offset = this.camera.position.clone().sub(this.controls.target);
      const currAngle = Math.atan2(offset.x, offset.z);
      let diff = this.targetOrbitAngle - currAngle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      if (Math.abs(diff) < 0.02) {
        this.targetOrbitAngle = null;
      } else {
        const step = diff * 0.09;
        const cos = Math.cos(step);
        const sin = Math.sin(step);
        const nx = offset.x * cos + offset.z * sin;
        const nz = -offset.x * sin + offset.z * cos;
        offset.x = nx;
        offset.z = nz;
        this.camera.position.copy(this.controls.target).add(offset);
      }
    }

    this.controls.update();

    // Track rotational angular velocity so spinning the tree physically moves & kicks up snow around the base!
    const az = this.controls.getAzimuthalAngle();
    let signedAngVel = 0;
    if (this.lastAzimuth !== null && dt > 0.0001) {
      let dAz = az - this.lastAzimuth;
      while (dAz > Math.PI) dAz -= Math.PI * 2;
      while (dAz < -Math.PI) dAz += Math.PI * 2;
      signedAngVel = dAz / dt;
    }
    this.lastAzimuth = az;

    const absSpin = Math.abs(signedAngVel);
    this.spinEnergy = THREE.MathUtils.lerp(this.spinEnergy, Math.min(1.6, absSpin * 0.55), 0.14);

    if (!this.reducedMotion && absSpin > 0.18) {
      this.snowWakeCooldown -= dt;
      if (this.snowWakeCooldown <= 0) {
        this.spawnSnowWake(signedAngVel);
        this.snowWakeCooldown = absSpin > 1.2 ? 0.055 : 0.11;
      }
    }

    // Subtle panoramic parallax synced with 360° camera azimuth (only mutate DOM when moved!)
    if (this.backdropEl && !this.reducedMotion) {
      const px = Math.round(Math.sin(az) * 180) / 10;
      if (this._lastBackdropPx === null || Math.abs(px - this._lastBackdropPx) >= 0.3) {
        this._lastBackdropPx = px;
        this.backdropEl.style.setProperty('--px', `${px}px`);
      }
    }

    let magicBoost = 0;
    if (this.magicWaveAge > 0) {
      this.magicWaveAge += dt;
      magicBoost = Math.sin(Math.min(1, this.magicWaveAge / 1.4) * Math.PI) * 1.4;
      if (this.magicWaveAge >= 1.4) this.magicWaveAge = 0;
    }

    // Advance active interactive branch light ripples
    for (let i = this.treeRipples.length - 1; i >= 0; i--) {
      this.treeRipples[i].age += dt;
      if (this.treeRipples[i].age > 1.8) {
        this.treeRipples.splice(i, 1);
      }
    }

    if (!this.reducedMotion && this.baseCrownIntensity !== undefined) {
      this.crownLight.intensity =
        this.baseCrownIntensity * (0.92 + 0.1 * Math.sin(elapsed * 1.9)) + magicBoost;
      this.warmCoreLight.intensity =
        this.baseCoreIntensity * (0.9 + 0.12 * Math.sin(elapsed * 1.35 + 1.1)) + magicBoost * 0.8;
    }

    if (this.treeAssembly) {
      const { fairyLights, hangingOrnaments, topperGroup, snowSkirt, magicSpiral } = this.treeAssembly;

      // Dynamic Snowdrift Skirt Ripple: spinning the tree disturbs the surrounding snow ridge!
      if (snowSkirt && this.spinEnergy > 0.015 && !this.reducedMotion) {
        const pos = snowSkirt.mesh.geometry.attributes.position;
        const amp = Math.min(0.085, this.spinEnergy * 0.052);
        for (let i = 0; i < pos.count; i++) {
          const r = snowSkirt.radii[i];
          if (r > 2.1 && r < 3.7) {
            const band = Math.exp(-Math.pow((r - 2.65) / 0.55, 2));
            const wave = Math.sin(snowSkirt.angles[i] * 6 - az * 4 + elapsed * 4.5) * amp * band;
            pos.setY(i, snowSkirt.baseY[i] + wave);
          }
        }
        pos.needsUpdate = true;
      }

      if (fairyLights && !this.reducedMotion) {
        for (let lIdx = 0; lIdx < fairyLights.length; lIdx++) {
          const layer = fairyLights[lIdx];
          const colAttr = layer.geom.getAttribute('color');
          const arr = colAttr.array;
          for (let i = 0; i < layer.baseColors.length; i++) {
            const pulse = 0.65 + 0.35 * Math.sin(elapsed * layer.speeds[i] + layer.phases[i]);
            let rippleBoost = 0;
            for (let rIdx = 0; rIdx < this.treeRipples.length; rIdx++) {
              const rip = this.treeRipples[rIdx];
              const frontDist = Math.abs(Math.abs(layer.ys[i] - rip.originY) - rip.age * rip.speed);
              if (frontDist < 0.55) {
                const fade = Math.max(0, 1 - rip.age / 1.8);
                rippleBoost += (1 - frontDist / 0.55) * rip.strength * fade;
              }
            }
            const gain = Math.min(2.2, pulse + magicBoost * 0.45 + rippleBoost * 0.85);
            const bc = layer.baseColors[i];
            arr[i * 3] = Math.min(1, bc.r * gain);
            arr[i * 3 + 1] = Math.min(1, bc.g * gain);
            arr[i * 3 + 2] = Math.min(1, bc.b * gain);
          }
          colAttr.needsUpdate = true;
        }
      }

      // Physically swaying 3D hanging ornaments (reacting to both spin inertia & branch clicks!)
      if (hangingOrnaments && !this.reducedMotion) {
        for (let i = 0; i < hangingOrnaments.length; i++) {
          const o = hangingOrnaments[i];
          if (absSpin > 0.15) {
            o.swayVel += -signedAngVel * 0.045 * dt * 20;
          }
          const spring = -14.0 * o.swayAngle;
          o.swayVel = (o.swayVel + spring * dt) * Math.pow(0.22, dt);
          o.swayAngle = THREE.MathUtils.clamp(o.swayAngle + o.swayVel * dt, -0.45, 0.45);
          const idleSway = Math.sin(elapsed * 1.4 + o.phase) * 0.035;
          o.pivot.rotation.z = o.swayAngle + idleSway;
          o.pivot.rotation.x = Math.cos(elapsed * 1.15 + o.phase) * 0.025;
        }
      }

      if (topperGroup) {
        if (!this.reducedMotion) {
          topperGroup.rotation.y = Math.sin(elapsed * 0.55) * 0.28 + az * 0.12;
        }
        const halo = topperGroup.getObjectByName('topperHalo');
        if (halo) {
          const p = 1.48 + 0.22 * Math.sin(elapsed * 1.8) + magicBoost * 0.5;
          halo.scale.set(p, p, 1);
        }
      }
      if (magicSpiral && magicSpiral.points.visible && !this.reducedMotion) {
        const posAttr = magicSpiral.points.geometry.getAttribute('position');
        const arr = posAttr.array;
        const speed = magicBoost > 0 ? 0.24 : 0.065;
        for (let i = 0; i < magicSpiral.meta.length; i++) {
          const m = magicSpiral.meta[i];
          const t = (m.t + elapsed * speed) % 1;
          const y = THREE.MathUtils.lerp(0.35, 3.92, t);
          const r =
            magicSpiral.outerRadiusAtY(Math.max(magicSpiral.treeBaseY, y)) + 0.22 + m.radialJitter;
          const angle = t * Math.PI * 2 * 3.4 + elapsed * 0.35 + m.offsetAngle;
          arr[i * 3] = Math.cos(angle) * r;
          arr[i * 3 + 1] = y;
          arr[i * 3 + 2] = Math.sin(angle) * r;
        }
        posAttr.needsUpdate = true;
      }
    }

    // Update Spin-Snow Wake Particles kicked up around the pavilion perimeter
    for (let i = this.snowWakeParticles.length - 1; i >= 0; i--) {
      const w = this.snowWakeParticles[i];
      w.age += dt;
      if (w.age >= w.maxAge) {
        this.stageGroup.remove(w.points);
        w.geom.dispose();
        w.mat.dispose();
        this.snowWakeParticles.splice(i, 1);
        continue;
      }
      const posAttr = w.geom.getAttribute('position');
      const arr = posAttr.array;
      for (let j = 0; j < w.velocities.length; j++) {
        const v = w.velocities[j];
        v.y -= 1.85 * dt;
        v.x *= Math.pow(0.45, dt);
        v.z *= Math.pow(0.45, dt);
        arr[j * 3] += v.x * dt;
        arr[j * 3 + 1] = Math.max(0.03, arr[j * 3 + 1] + v.y * dt);
        arr[j * 3 + 2] += v.z * dt;
      }
      posAttr.needsUpdate = true;
      w.mat.opacity = Math.max(0, 0.85 * (1 - w.age / w.maxAge));
    }

    // Snowfall drift
    if (this.snowPoints.visible && !this.reducedMotion) {
      const posAttr = this.snowPoints.geometry.getAttribute('position');
      const arr = posAttr.array;
      for (let i = 0; i < this.snowSpeeds.length; i++) {
        arr[i * 3 + 1] -= this.snowSpeeds[i] * dt;
        arr[i * 3] += Math.sin(elapsed * 0.7 + this.snowPhases[i]) * 0.12 * dt;
        if (arr[i * 3 + 1] < -0.5) {
          arr[i * 3 + 1] = 7.4;
          arr[i * 3] = (Math.random() - 0.5) * 14;
        }
      }
      posAttr.needsUpdate = true;
    }

    // Golden fireflies gentle orbital rise
    if (this.fireflyPoints.visible && !this.reducedMotion) {
      const posAttr = this.fireflyPoints.geometry.getAttribute('position');
      const arr = posAttr.array;
      for (let i = 0; i < this.fireflyMeta.length; i++) {
        const m = this.fireflyMeta[i];
        m.angle += m.speed * dt;
        const y = m.baseY + Math.sin(elapsed * 1.1 + m.phase) * 0.24;
        arr[i * 3] = Math.cos(m.angle) * m.radius;
        arr[i * 3 + 1] = y;
        arr[i * 3 + 2] = Math.sin(m.angle) * m.radius;
      }
      posAttr.needsUpdate = true;
    }

    // Floating live gift preview inside "Dejar un regalo"
    if (this.previewActive && this.previewGiftMesh) {
      const dir = new THREE.Vector3();
      this.camera.getWorldDirection(dir);
      const right = new THREE.Vector3().crossVectors(dir, this.camera.up).normalize();
      const up = new THREE.Vector3().crossVectors(right, dir).normalize();

      const isDesktop = window.innerWidth >= 900;
      const dist = isDesktop ? 2.65 : 2.8;
      const offsetX = isDesktop ? -0.38 : 0;
      const offsetY = isDesktop ? -0.04 : 0.36;

      this.previewGroup.position
        .copy(this.camera.position)
        .addScaledVector(dir, dist)
        .addScaledVector(right, offsetX)
        .addScaledVector(up, offsetY + Math.sin(elapsed * 2.1) * 0.045);

      this.previewGiftMesh.rotation.y = elapsed * 0.72;
      this.previewGiftMesh.rotation.x = 0.22 + Math.sin(elapsed * 1.4) * 0.06;
    }

    // Animate grounded pedestal gifts: hover lift + wiggle/drop/unwrap!
    this.giftMeshes.forEach((mesh, id) => {
      const restPos = mesh.userData.restPos;
      const anim = this.giftAnimations.get(id);

      if (anim) {
        anim.t += dt;
        if (anim.type === 'wiggle') {
          const p = anim.t / 0.65;
          if (p >= 1) {
            mesh.position.copy(restPos);
            mesh.rotation.z = 0;
            mesh.rotation.x = 0;
            this.giftAnimations.delete(id);
          } else {
            const decay = 1 - p;
            mesh.rotation.z = Math.sin(p * Math.PI * 6) * 0.2 * decay;
            mesh.position.y = restPos.y + Math.sin(p * Math.PI) * 0.14;
          }
        } else if (anim.type === 'drop') {
          const p = Math.min(1, anim.t / 0.85);
          const easeOut = 1 - Math.pow(1 - p, 3);
          const bounce = p > 0.6 ? Math.sin(((p - 0.6) / 0.4) * Math.PI) * 0.14 : 0;
          mesh.position.y = THREE.MathUtils.lerp(restPos.y + 2.2, restPos.y, easeOut) + bounce;
          mesh.scale.setScalar(THREE.MathUtils.lerp(0.25, 1.0, easeOut));
          if (p >= 1) {
            mesh.position.copy(restPos);
            mesh.scale.setScalar(1);
            this.giftAnimations.delete(id);
          }
        } else if (anim.type === 'unwrap') {
          const p = Math.min(1, anim.t / 0.55);
          const ease = 1 - Math.pow(1 - p, 3);
          const lid = mesh.userData.lidGroup;
          if (lid) {
            lid.position.y = ease * 0.24;
            lid.position.z = -ease * 0.08;
            lid.rotation.x = -ease * 0.55;
            lid.rotation.z = ease * 0.18;
          }
          mesh.position.y = restPos.y + Math.sin(p * Math.PI) * 0.08;
        }
      } else {
        const isHovered = this.hoveredGiftId === id || this.externalHighlightId === id;
        const targetY = isHovered ? restPos.y + 0.09 : restPos.y;
        const targetScale = isHovered ? 1.09 : 1.0;
        mesh.position.y = THREE.MathUtils.lerp(mesh.position.y, targetY, 0.15);
        mesh.scale.setScalar(THREE.MathUtils.lerp(mesh.scale.x, targetScale, 0.15));
      }
    });

    // Update golden sparkle bursts
    for (let i = this.burstParticles.length - 1; i >= 0; i--) {
      const b = this.burstParticles[i];
      b.age += dt;
      if (b.age >= b.maxAge) {
        this.scene.remove(b.points);
        b.geom.dispose();
        b.mat.dispose();
        this.burstParticles.splice(i, 1);
        continue;
      }
      const posAttr = b.geom.getAttribute('position');
      const arr = posAttr.array;
      for (let j = 0; j < b.velocities.length; j++) {
        const v = b.velocities[j];
        v.y -= 2.4 * dt;
        arr[j * 3] += v.x * dt;
        arr[j * 3 + 1] += v.y * dt;
        arr[j * 3 + 2] += v.z * dt;
      }
      posAttr.needsUpdate = true;
      b.mat.opacity = Math.max(0, 1 - b.age / b.maxAge);
    }

    // 15-minute synchronized Day/Night sky, Sun/Moon orbit, twinkling stars & dynamic world lighting!
    this.updateDayNightCycle(elapsed);
    // Animate purchased 3D background Christmas Houses (cozy night window glow + rising chimney smoke!)
    this.updateBackgroundHouses(dt, elapsed);

    // Animate Hyper-Realistic 3D Polar Express Train gliding smoothly around its circular rails!
    if (this.treeAssembly?.train) {
      const tr = this.treeAssembly.train;
      const headAngle = elapsed * 0.42;
      tr.placeAtPhase(headAngle);
      for (let w = 0; w < tr.wheels.length; w++) {
        tr.wheels[w].rotation.x = elapsed * 7.8;
      }
      if (tr.nightGlowSprites) {
        const nf = this.nightFactor || 0;
        for (let g = 0; g < tr.nightGlowSprites.length; g++) {
          const item = tr.nightGlowSprites[g];
          item.obj.material.opacity = THREE.MathUtils.lerp(item.baseOpacity, item.nightOpacity, nf);
        }
      }
      for (let s = 0; s < tr.steamPuffs.length; s++) {
        const sp = tr.steamPuffs[s];
        const p = (elapsed * 0.85 + sp.phase) % 1;
        sp.mesh.position.set(Math.sin(p * 5 + s) * 0.032, 0.38 + p * 0.48, 0.2 - p * 0.28);
        const sc = 0.1 + p * 0.24;
        sp.mesh.scale.set(sc, sc, 1);
        sp.mesh.material.opacity = Math.sin(p * Math.PI) * 0.72;
      }
    }

    // Animate all living skeletal-articulated 3D characters + Boutique companions!
    this.updateLivingElves(dt, elapsed);
    // Animate 3D Burning Tree Flames, Rising Smoke & Embers when kingdom HP === 0!
    this.updateTreeFireFX(dt, elapsed);
    // Animate 3D Battle Garrison (AA turrets, ground cannons, siege knights, poop elves, planes, dragons) & live self-defense interception!
    this.updateBattle3D(dt, elapsed);

    const renderStart = performance.now();
    this.renderer.render(this.scene, this.camera);
    this.lastRenderAt = performance.now();
    this.lastRenderMs = this.lastRenderAt - renderStart;
  }

  initTreeFireFX() {
    // 1. Painterly tapered fire-tongue CanvasTexture
    const fc = document.createElement('canvas');
    fc.width = 128;
    fc.height = 160;
    const fg = fc.getContext('2d');
    const flameGrad = fg.createRadialGradient(64, 118, 6, 64, 96, 66);
    flameGrad.addColorStop(0, 'rgba(255, 255, 224, 1)');
    flameGrad.addColorStop(0.28, 'rgba(255, 214, 72, 0.96)');
    flameGrad.addColorStop(0.58, 'rgba(255, 102, 22, 0.85)');
    flameGrad.addColorStop(0.84, 'rgba(208, 28, 12, 0.42)');
    flameGrad.addColorStop(1, 'rgba(120, 0, 0, 0)');
    fg.fillStyle = flameGrad;
    fg.beginPath();
    fg.moveTo(64, 6);
    fg.bezierCurveTo(106, 56, 120, 118, 92, 148);
    fg.quadraticCurveTo(64, 162, 36, 148);
    fg.bezierCurveTo(8, 118, 22, 56, 64, 6);
    fg.closePath();
    fg.fill();
    const flameTex = new THREE.CanvasTexture(fc);

    // 2. Soft dark billowing smoke puff CanvasTexture
    const sc = document.createElement('canvas');
    sc.width = 128;
    sc.height = 128;
    const sg = sc.getContext('2d');
    const smokeGrad = sg.createRadialGradient(64, 64, 10, 64, 64, 58);
    smokeGrad.addColorStop(0, 'rgba(42, 38, 44, 0.66)');
    smokeGrad.addColorStop(0.55, 'rgba(56, 50, 58, 0.34)');
    smokeGrad.addColorStop(1, 'rgba(30, 28, 34, 0)');
    sg.fillStyle = smokeGrad;
    sg.fillRect(0, 0, 128, 128);
    const smokeTex = new THREE.CanvasTexture(sc);

    // 3. Cute glossy floating 😭 crying bubble CanvasTexture for sobbing elves
    const cc = document.createElement('canvas');
    cc.width = 128;
    cc.height = 128;
    const cg = cc.getContext('2d');
    cg.fillStyle = 'rgba(240, 248, 255, 0.94)';
    cg.beginPath();
    cg.arc(64, 56, 42, 0, Math.PI * 2);
    cg.fill();
    cg.beginPath();
    cg.moveTo(52, 92);
    cg.lineTo(64, 114);
    cg.lineTo(76, 92);
    cg.closePath();
    cg.fill();
    cg.strokeStyle = '#58c4ff';
    cg.lineWidth = 4;
    cg.stroke();
    cg.font = '56px sans-serif';
    cg.textAlign = 'center';
    cg.textBaseline = 'middle';
    cg.fillText('😭', 64, 58);
    this.cryBubbleTex = new THREE.CanvasTexture(cc);

    // Build 26 blazing 3D flame tongues wrapping the burning tree silhouette
    const tiers = [
      { y: 0.95, r: 1.08, count: 9, sx: 0.88, sy: 1.25 },
      { y: 1.85, r: 0.82, count: 8, sx: 0.78, sy: 1.15 },
      { y: 2.75, r: 0.52, count: 6, sx: 0.66, sy: 1.02 },
      { y: 3.55, r: 0.24, count: 3, sx: 0.58, sy: 0.92 },
    ];
    tiers.forEach((tier, tIdx) => {
      for (let k = 0; k < tier.count; k++) {
        const ang = (k / tier.count) * Math.PI * 2 + tIdx * 0.45;
        const mat = new THREE.SpriteMaterial({
          map: flameTex,
          color: k % 2 === 0 ? 0xffd27a : 0xff8c42,
          transparent: true,
          opacity: 0.92,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const sp = new THREE.Sprite(mat);
        const bx = Math.cos(ang) * tier.r;
        const bz = Math.sin(ang) * tier.r;
        sp.position.set(bx, tier.y, bz);
        sp.scale.set(tier.sx, tier.sy, 1);
        this.treeFireGroup.add(sp);
        this.fireFlames.push({
          sprite: sp,
          baseX: bx,
          baseY: tier.y,
          baseZ: bz,
          baseSX: tier.sx,
          baseSY: tier.sy,
          phase: Math.random() * Math.PI * 2,
          speed: 7.5 + Math.random() * 5.5,
        });
      }
    });

    // Build 12 rising billowing smoke puffs
    for (let i = 0; i < 12; i++) {
      const mat = new THREE.SpriteMaterial({
        map: smokeTex,
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
      });
      const sp = new THREE.Sprite(mat);
      this.treeFireGroup.add(sp);
      this.fireSmoke.push({
        sprite: sp,
        age: (i / 12) * 3.6,
        life: 3.6,
        ang: (i / 12) * Math.PI * 2,
        rad: 0.25 + (i % 4) * 0.2,
      });
    }

    // Build 22 glowing rising fire embers
    const emberGeo = new THREE.SphereGeometry(0.032, 6, 6);
    const emberMat = new THREE.MeshBasicMaterial({ color: 0xffd466 });
    for (let i = 0; i < 22; i++) {
      const m = new THREE.Mesh(emberGeo, emberMat);
      this.treeFireGroup.add(m);
      this.fireEmbers.push({
        mesh: m,
        age: (i / 22) * 2.4,
        life: 2.0 + (i % 4) * 0.35,
        ang: (i * 1.9) % (Math.PI * 2),
        rad: 0.35 + (i % 5) * 0.24,
      });
    }
  }

  setTreeDestroyed(destroyed) {
    const next = Boolean(destroyed);
    if (this.isTreeDestroyed === next) return;
    this.isTreeDestroyed = next;
    this.treeFireGroup.visible = next;
    if (!next && this.fireLight) {
      this.fireLight.intensity = 0;
    }
    // Hide crying teardrops & bubbles cleanly when fire is extinguished
    for (const e of this.livingElves) {
      if (e.tearRig) e.tearRig.visible = next;
      if (e.cryBubble) e.cryBubble.visible = next;
      if (!next && e.state === 'cry') {
        e.state = 'celebrate';
        e.stateTimer = 2.0;
      }
    }
  }

  updateTreeFireFX(dt, elapsed) {
    if (!this.isTreeDestroyed || !this.treeFireGroup.visible) {
      if (this.fireLight) this.fireLight.intensity = 0;
      return;
    }

    // Flickering dramatic orange firelight across snow & crying elves
    if (this.fireLight) {
      this.fireLight.intensity = 4.2 + Math.sin(elapsed * 16.5) * 1.1 + Math.cos(elapsed * 27.3) * 0.65;
    }

    // Animate dancing blazing flames
    for (let i = 0; i < this.fireFlames.length; i++) {
      const f = this.fireFlames[i];
      const flick = Math.sin(elapsed * f.speed + f.phase);
      const flick2 = Math.cos(elapsed * (f.speed * 1.37) + f.phase);
      f.sprite.position.set(
        f.baseX + flick2 * 0.055,
        f.baseY + Math.max(0, flick) * 0.14,
        f.baseZ + flick * 0.055
      );
      f.sprite.scale.set(
        f.baseSX * (0.86 + flick2 * 0.18),
        f.baseSY * (0.82 + flick * 0.32),
        1
      );
      f.sprite.material.opacity = 0.72 + Math.abs(flick) * 0.26;
    }

    // Animate rising billowing smoke
    for (let i = 0; i < this.fireSmoke.length; i++) {
      const sm = this.fireSmoke[i];
      sm.age = (sm.age + dt) % sm.life;
      const p = sm.age / sm.life;
      const swirl = sm.ang + p * 1.2;
      const r = sm.rad + p * 0.65;
      sm.sprite.position.set(Math.cos(swirl) * r, 1.8 + p * 3.8, Math.sin(swirl) * r);
      const sc = 0.75 + p * 2.1;
      sm.sprite.scale.set(sc, sc, 1);
      sm.sprite.material.opacity = Math.sin(p * Math.PI) * 0.56;
    }

    // Animate rising fire embers
    for (let i = 0; i < this.fireEmbers.length; i++) {
      const em = this.fireEmbers[i];
      em.age = (em.age + dt) % em.life;
      const p = em.age / em.life;
      const a = em.ang + p * 2.4;
      const r = em.rad * (1 - p * 0.25) + Math.sin(elapsed * 5 + i) * 0.12;
      em.mesh.position.set(Math.cos(a) * r, 0.8 + p * 4.2, Math.sin(a) * r);
      em.mesh.scale.setScalar(Math.max(0.15, (1 - p) * 1.15));
    }
  }

  ensureElfCryVisuals(e) {
    if (!e.tearRig && e.head) {
      const tearRig = new THREE.Group();
      const tearMat = new THREE.MeshBasicMaterial({ color: 0x62dcff, transparent: true, opacity: 0.92 });
      const tearGeo = new THREE.SphereGeometry(0.017, 6, 6);
      const drops = [];
      for (let side of [-1, 1]) {
        for (let k = 0; k < 3; k++) {
          const drop = new THREE.Mesh(tearGeo, tearMat);
          drop.scale.set(0.85, 1.35, 0.85);
          tearRig.add(drop);
          drops.push({ mesh: drop, side, phase: k / 3 });
        }
      }
      tearRig.userData.drops = drops;
      e.head.add(tearRig);
      e.tearRig = tearRig;
    }
    if (!e.cryBubble && this.cryBubbleTex) {
      const bubble = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.cryBubbleTex,
          transparent: true,
          opacity: 0.96,
          depthWrite: false,
        })
      );
      bubble.position.set(0, 0.96, 0);
      bubble.scale.set(0.42, 0.42, 1);
      e.root.add(bubble);
      e.cryBubble = bubble;
    }
  }

  /**
   * Movie-style articulated character animation & autonomous AI for all 3 resident 3D elves:
   * - Smooth bipedal stride (alternating legs, counter-swinging arms, hip bob, swaying hat pom-pom)
   * - Curious gift box inspection (walks up to a box, leans in, tilts head, taps bow with sparkles)
   * - Two-elf conversations (when near another elf, both turn to face each other, gesture & nod!)
   * - Warm waves & celebratory jumps when clicked, summoned, or after delivering a new 3D gift box!
   * - Heartbroken crying & sobbing animation with 3D blue teardrops when the tree is burning (0% HP)!
   */
  updateLivingElves(dt, elapsed) {
    if (!this.livingElves.length) return;

    const lerpAngle = (current, target, alpha) => {
      let diff = target - current;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      return current + diff * alpha;
    };

    for (let i = 0; i < this.livingElves.length; i++) {
      const e = this.livingElves[i];
      e.stateTimer -= dt;

      // Smoothly reset limb defaults before state-specific motion
      let lLegX = 0;
      let rLegX = 0;
      let lArmX = 0;
      let rArmX = 0;
      let lArmZ = 0.14;
      let rArmZ = -0.14;
      let torsoPitch = 0;
      let torsoRoll = 0;
      let headYaw = 0;
      let headPitch = 0;
      let headRoll = 0;
      let hopY = 0;
      let desiredFacing = e.facingY;

      const isCryingNow =
        this.isTreeDestroyed &&
        e.state !== 'deliver_carry' &&
        e.state !== 'deliver_place' &&
        e.state !== 'krampus_steal';

      if (isCryingNow) {
        // Heartbroken sobbing pose: seated slumped on snow, rubbing eyes with BOTH hands, streaming 3D blue teardrops!
        this.ensureElfCryVisuals(e);
        if (e.tearRig) {
          e.tearRig.visible = true;
          const drops = e.tearRig.userData.drops || [];
          for (let d = 0; d < drops.length; d++) {
            const dr = drops[d];
            const p = (elapsed * 1.45 + dr.phase + i * 0.27) % 1;
            dr.mesh.position.set(
              dr.side * (0.048 + p * 0.11),
              0.02 + Math.sin(p * Math.PI) * 0.05 - p * 0.22,
              0.085 + p * 0.14
            );
            dr.mesh.scale.setScalar(0.55 + Math.sin(p * Math.PI) * 0.75);
          }
        }
        if (e.cryBubble) {
          e.cryBubble.visible = true;
          e.cryBubble.position.y = 0.94 + Math.sin(elapsed * 5.2 + i) * 0.05;
        }
        e.state = 'cry';
        desiredFacing = Math.atan2(
          this.camera.position.x - e.root.position.x,
          this.camera.position.z - e.root.position.z
        );
        const sob = Math.sin(elapsed * 8.5 + i * 1.7);
        hopY = -0.14 + Math.abs(sob) * 0.018;
        lLegX = -1.28;
        rLegX = -1.28;
        // Both hands raised to eyes wiping tears back and forth!
        lArmX = -1.92 + sob * 0.26;
        rArmX = -1.92 - sob * 0.26;
        lArmZ = -0.44;
        rArmZ = 0.44;
        torsoPitch = 0.22 + Math.abs(sob) * 0.09;
        torsoRoll = Math.sin(elapsed * 4.2 + i) * 0.08;
        headPitch = 0.26 + Math.abs(sob) * 0.1;
        headYaw = Math.sin(elapsed * 3.8 + i * 2) * 0.24;
        headRoll = Math.cos(elapsed * 4.2 + i) * 0.14;
      } else if (e.state === 'deliver_carry' && e.delivery) {
        if (e.tearRig) e.tearRig.visible = false;
        if (e.cryBubble) e.cryBubble.visible = false;
        // Sprinting joyfully while holding the new 3D Chanel gift box with BOTH arms!
        const d = e.delivery;
        d.age += dt;
        const p = Math.min(1, d.age / 1.95);
        const ease = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
        const nextAngle = THREE.MathUtils.lerp(d.startAngle, d.destAngle - 0.24, ease);
        const nextRadius = THREE.MathUtils.lerp(d.startRadius, d.destRadius + 0.06, ease);

        const prevX = e.root.position.x;
        const prevZ = e.root.position.z;
        e.angle = nextAngle;
        e.radius = nextRadius;
        e.root.position.set(Math.cos(nextAngle) * nextRadius, 0.036, Math.sin(nextAngle) * nextRadius);
        const vx = e.root.position.x - prevX;
        const vz = e.root.position.z - prevZ;
        if (Math.hypot(vx, vz) > 0.0005) desiredFacing = Math.atan2(vx, vz);

        e.walkPhase += dt * 13.5;
        const stride = Math.sin(e.walkPhase);
        lLegX = stride * 0.78;
        rLegX = -stride * 0.78;
        // Both arms lifted forward carrying the gift box!
        lArmX = -1.22 + Math.sin(e.walkPhase * 2) * 0.08;
        rArmX = -1.22 + Math.sin(e.walkPhase * 2) * 0.08;
        lArmZ = -0.22;
        rArmZ = 0.22;
        torsoPitch = 0.14;
        torsoRoll = stride * 0.08;
        hopY = Math.abs(stride) * 0.075;

        // Position the actual 3D gift box smoothly in the elf's hands
        if (d.giftMesh) {
          const worldCarry = new THREE.Vector3();
          e.carryAnchor.getWorldPosition(worldCarry);
          d.giftMesh.position.lerp(worldCarry, 0.55);
          d.giftMesh.rotation.y = e.facingY;
          d.giftMesh.scale.setScalar(THREE.MathUtils.lerp(0.76, 0.92, ease));
        }

        if (elapsed - e.lastFootPuff > 0.26) {
          e.lastFootPuff = elapsed;
          this.spawnSparkleBurst(e.root.position.clone().add(new THREE.Vector3(0, 0.15, 0)), 6, 0xfff0c8);
        }

        if (p >= 1) {
          // Place the gift gently on the snow & celebrate!
          if (!d.placed) {
            d.placed = true;
            if (d.giftMesh) {
              d.giftMesh.position.copy(d.destPos);
              d.giftMesh.rotation.set(0, d.destRotY, 0);
              d.giftMesh.scale.setScalar(1);
              this.giftAnimations.set(d.giftId, { type: 'wiggle', t: 0 });
            }
            this.spawnSparkleBurst(d.destPos.clone().add(new THREE.Vector3(0, 0.38, 0)), 52, 0xffe49e);
          }
          e.lanternGroup.visible = true;
          e.delivery = null;
          e.state = 'celebrate';
          e.stateTimer = 2.4;
        }
      } else if (e.state === 'celebrate') {
        // Joyful mid-air victory jump, arms waving high, turning to smile at the viewer!
        desiredFacing = Math.atan2(
          this.camera.position.x - e.root.position.x,
          this.camera.position.z - e.root.position.z
        );
        const t = Math.max(0, 2.4 - e.stateTimer);
        hopY = Math.abs(Math.sin(t * Math.PI * 2.5)) * 0.2;
        lArmX = -2.45 + Math.sin(t * 14) * 0.28;
        rArmX = -2.45 - Math.sin(t * 14) * 0.28;
        lArmZ = 0.42;
        rArmZ = -0.42;
        lLegX = Math.sin(t * Math.PI * 2.5) * 0.35;
        rLegX = -Math.sin(t * Math.PI * 2.5) * 0.35;
        headRoll = Math.sin(t * 8) * 0.16;
        headPitch = -0.1;

        if (e.stateTimer <= 0) {
          if (e.isTemporaryKrampus) {
            this.spawnSparkleBurst(e.root.position.clone().add(new THREE.Vector3(0, 0.45, 0)), 36, 0xff4632);
            this.elvesGroup.remove(e.root);
            e._removeMe = true;
            continue;
          }
          e.state = 'walk';
          e.targetAngle = e.angle + (Math.random() > 0.5 ? 1.15 : -1.15);
          e.targetRadius = 2.14 + Math.random() * 0.2;
          e.stateTimer = 4.5;
        }
      } else if (e.state === 'run_to_greet') {
        // Running briskly around the snow to greet the user face-to-face
        let diff = e.targetAngle - e.angle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        const step = Math.sign(diff) * Math.min(Math.abs(diff), dt * 1.35);
        const prevX = e.root.position.x;
        const prevZ = e.root.position.z;
        e.angle += step;
        e.radius = THREE.MathUtils.lerp(e.radius, e.targetRadius, dt * 3);
        e.root.position.set(Math.cos(e.angle) * e.radius, 0.036, Math.sin(e.angle) * e.radius);
        const vx = e.root.position.x - prevX;
        const vz = e.root.position.z - prevZ;
        if (Math.hypot(vx, vz) > 0.0005) desiredFacing = Math.atan2(vx, vz);

        e.walkPhase += dt * 14;
        const s = Math.sin(e.walkPhase);
        lLegX = s * 0.78;
        rLegX = -s * 0.78;
        lArmX = -s * 0.65;
        rArmX = s * 0.65;
        torsoPitch = 0.14;
        hopY = Math.abs(s) * 0.07;

        if (Math.abs(diff) < 0.06 || e.stateTimer <= 0) {
          e.state = 'celebrate';
          e.stateTimer = 2.3;
          this.spawnSparkleBurst(e.root.position.clone().add(new THREE.Vector3(0, 0.52, 0)), 32, 0xffe49a);
        }
      } else if (e.state === 'wave_camera') {
        // Warm friendly wave directly to the viewer!
        desiredFacing = Math.atan2(
          this.camera.position.x - e.root.position.x,
          this.camera.position.z - e.root.position.z
        );
        rArmX = -2.35;
        rArmZ = -0.35 + Math.sin(elapsed * 9.5 + i) * 0.28;
        lArmX = -0.25;
        headRoll = Math.sin(elapsed * 3.5 + i) * 0.12;
        headPitch = -0.08;
        hopY = Math.max(0, Math.sin(elapsed * 4.5 + i)) * 0.035;

        if (e.stateTimer <= 0) {
          e.state = 'walk';
          e.targetAngle = e.angle + (i % 2 === 0 ? 1.1 : -1.25);
          e.targetRadius = 1.92 + Math.random() * 0.22;
          e.stateTimer = 4.2 + Math.random() * 2.5;
        }
      } else if (e.state === 'sit') {
        // Cozy resting pose: seated peacefully on the snowdrift, legs kicked forward, gently swinging boots!
        desiredFacing = Math.atan2(
          this.camera.position.x - e.root.position.x,
          this.camera.position.z - e.root.position.z
        );
        hopY = -0.145;
        lLegX = -1.32 + Math.sin(elapsed * 2.4 + i) * 0.14;
        rLegX = -1.28 - Math.sin(elapsed * 2.4 + i) * 0.14;
        lArmX = -0.52 + Math.sin(elapsed * 1.6 + i) * 0.08;
        rArmX = -0.46 + Math.cos(elapsed * 1.4 + i) * 0.1;
        lArmZ = 0.14;
        rArmZ = -0.14;
        torsoPitch = -0.06;
        headYaw = Math.sin(elapsed * 0.9 + i * 2.1) * 0.28;
        headPitch = -0.08 + Math.sin(elapsed * 1.5 + i) * 0.06;
        headRoll = Math.sin(elapsed * 1.1 + i) * 0.09;

        if (e.stateTimer <= 0) {
          e.state = 'walk';
          e.targetAngle = e.angle + (i % 2 === 0 ? 1.15 : -1.2);
          e.targetRadius = 2.16 + Math.random() * 0.22;
          e.stateTimer = 4.5 + Math.random() * 2.5;
        }
      } else if (e.state === 'inspect_gift') {
        // Leaning curiously over a Chanel gift box, tilting head & tapping the bow!
        const gift = this.giftMeshes.get(e.inspectGiftId);
        if (gift) {
          desiredFacing = Math.atan2(
            gift.position.x - e.root.position.x,
            gift.position.z - e.root.position.z
          );
        }
        torsoPitch = 0.22 + Math.sin(elapsed * 2.6 + i) * 0.05;
        headRoll = Math.sin(elapsed * 2.2 + i) * 0.2;
        headPitch = 0.14;
        rArmX = -0.85 + Math.sin(elapsed * 5.2 + i) * 0.24;
        lArmX = -0.32;

        if (e.stateTimer <= 0) {
          e.state = 'walk';
          e.inspectGiftId = null;
          e.targetAngle = e.angle + (Math.random() > 0.5 ? 1.2 : -1.2);
          e.targetRadius = 2.12 + Math.random() * 0.24;
          e.stateTimer = 4.5 + Math.random() * 2.5;
        }
      } else if (e.state === 'chat') {
        // Two elves chatting animatedly face-to-face with gestures & head nods!
        const partner = this.livingElves.find((o) => o.spec.id === e.chatPartnerId);
        if (partner) {
          desiredFacing = Math.atan2(
            partner.root.position.x - e.root.position.x,
            partner.root.position.z - e.root.position.z
          );
        }
        const talk = Math.sin(elapsed * 7.5 + i * 1.7);
        lArmX = -0.75 + talk * 0.38;
        rArmX = -0.75 - talk * 0.38;
        lArmZ = 0.26;
        rArmZ = -0.26;
        headPitch = Math.sin(elapsed * 6.0 + i) * 0.14;
        headYaw = Math.sin(elapsed * 2.8 + i) * 0.12;
        hopY = Math.max(0, Math.sin(elapsed * 5.5 + i)) * 0.032;

        if (e.stateTimer <= 0 || !partner || partner.state !== 'chat') {
          e.state = 'walk';
          e.chatPartnerId = null;
          e.targetAngle = e.angle + (i % 2 === 0 ? 1.35 : -1.35);
          e.targetRadius = 2.14 + Math.random() * 0.2;
          e.stateTimer = 4.6 + Math.random() * 2.0;
        }
      } else {
        // Default: Natural bipedal stroll around the snowy perimeter
        let diff = e.targetAngle - e.angle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;

        const walkSpeed = 0.38 + (i % 2) * 0.08;
        const step = Math.sign(diff || 1) * Math.min(Math.abs(diff), dt * walkSpeed);
        const prevX = e.root.position.x;
        const prevZ = e.root.position.z;
        e.angle += step;
        e.radius = THREE.MathUtils.lerp(e.radius, e.targetRadius, dt * 1.8);
        e.root.position.set(Math.cos(e.angle) * e.radius, 0.036, Math.sin(e.angle) * e.radius);

        const vx = e.root.position.x - prevX;
        const vz = e.root.position.z - prevZ;
        if (Math.hypot(vx, vz) > 0.0003) {
          desiredFacing = Math.atan2(vx, vz);
        }

        e.walkPhase += dt * (7.2 + (i % 2) * 1.1);
        const stride = Math.sin(e.walkPhase);
        lLegX = stride * 0.56;
        rLegX = -stride * 0.56;
        lArmX = -0.28 - stride * 0.32; // holding lantern gently in left hand!
        rArmX = stride * 0.45;
        torsoPitch = 0.07;
        torsoRoll = stride * 0.065;
        headYaw = Math.sin(elapsed * 1.1 + i * 2) * 0.22;
        hopY = Math.abs(stride) * 0.042;

        // Spontaneous interaction 1: Chat with another elf if passing nearby!
        let startedChat = false;
        for (let j = i + 1; j < this.livingElves.length; j++) {
          const other = this.livingElves[j];
          if (other.state === 'walk' && e.root.position.distanceTo(other.root.position) < 0.78) {
            e.state = 'chat';
            other.state = 'chat';
            e.chatPartnerId = other.spec.id;
            other.chatPartnerId = e.spec.id;
            e.stateTimer = 3.2;
            other.stateTimer = 3.2;
            const mid = e.root.position.clone().lerp(other.root.position, 0.5);
            mid.y += 0.55;
            this.spawnSparkleBurst(mid, 14, 0xffe8a8);
            startedChat = true;
            break;
          }
        }

        // Arrived at waypoint -> sit peacefully on snow, inspect nearest gift, or wave!
        if (!startedChat && (Math.abs(diff) < 0.06 || e.stateTimer <= 0)) {
          let nearestGiftId = null;
          let nearestDist = 1.25;
          this.giftMeshes.forEach((gm, gId) => {
            const dist = e.root.position.distanceTo(gm.position);
            if (dist < nearestDist) {
              nearestDist = dist;
              nearestGiftId = gId;
            }
          });

          if (nearestGiftId && Math.random() < 0.5) {
            e.state = 'inspect_gift';
            e.inspectGiftId = nearestGiftId;
            e.stateTimer = 2.8 + Math.random() * 1.4;
          } else if (Math.random() < 0.65) {
            e.state = 'sit';
            e.stateTimer = 5.5 + Math.random() * 4.0;
          } else {
            e.state = 'wave_camera';
            e.stateTimer = 2.6 + Math.random() * 1.0;
          }
        }
      }

      // Real-time 2D Collision Avoidance: elves smoothly curve around EVERY gift box,
      // stay clear of the lower snowy tree boughs, and never overlap each other!
      const carryingGiftId = e.delivery?.giftId || null;
      let ex = e.root.position.x;
      let ez = e.root.position.z;

      // 1. Repel cleanly from every 3D gift box (accounting for small/large box footprint + elf radius)
      this.giftMeshes.forEach((gm, gId) => {
        if (gId === carryingGiftId) return;
        const gx = gm.position.x;
        const gz = gm.position.z;
        const dx = ex - gx;
        const dz = ez - gz;
        const dist = Math.hypot(dx, dz);
        const minClearance = 0.56;
        if (dist < minClearance) {
          const safeDist = Math.max(dist, 0.001);
          const nx = dx / safeDist;
          const nz = dz / safeDist;
          const push = minClearance - dist;
          ex += nx * push;
          ez += nz * push;
        }
      });

      // 2. Soft elf-to-elf personal space so chatting/passing elves never clip into each other
      for (let j = 0; j < this.livingElves.length; j++) {
        if (j === i) continue;
        const other = this.livingElves[j];
        const dx = ex - other.root.position.x;
        const dz = ez - other.root.position.z;
        const dist = Math.hypot(dx, dz);
        const minElfSep = 0.44;
        if (dist < minElfSep) {
          const safeDist = Math.max(dist, 0.001);
          const push = (minElfSep - dist) * 0.52;
          ex += (dx / safeDist) * push;
          ez += (dz / safeDist) * push;
        }
      }

      // 3. Keep strictly outside lower snowy fir branches, moving train rails, & outer gift rings!
      const rNow = Math.hypot(ex, ez) || 2.26;
      const baseMinR = this.giftMeshes.size > 24 ? 2.66 : this.giftMeshes.size > 10 ? 2.38 : 1.58;
      const minElfR = this.trainActive ? Math.max(baseMinR, 2.42) : baseMinR;
      const maxElfR = this.giftMeshes.size > 24 ? 3.08 : 2.82;
      const clampedR = THREE.MathUtils.clamp(rNow, minElfR, maxElfR);
      if (Math.abs(clampedR - rNow) > 0.001) {
        ex = (ex / rNow) * clampedR;
        ez = (ez / rNow) * clampedR;
      }

      // Update elf position & sync polar angle/radius smoothly so they continue gracefully around the box!
      const moveDx = ex - e.root.position.x;
      const moveDz = ez - e.root.position.z;
      e.root.position.x = ex;
      e.root.position.z = ez;
      e.angle = Math.atan2(ez, ex);
      e.radius = clampedR;
      const baseTargetR = this.giftMeshes.size > 24 ? 2.74 : this.giftMeshes.size > 10 ? 2.48 : 2.24;
      const minTargetR = this.trainActive ? Math.max(baseTargetR, 2.48) : baseTargetR;
      if (e.targetRadius < minTargetR) e.targetRadius = minTargetR + (i % 3) * 0.08;
      if ((e.state === 'walk' || e.state === 'run_to_greet') && Math.hypot(moveDx, moveDz) > 0.015) {
        desiredFacing = lerpAngle(desiredFacing, Math.atan2(moveDx, moveDz), 0.35);
      }

      // Playful reaction when user spins the 3D tree quickly: hat & arms react to the snow breeze!
      const breeze = Math.min(1, this.spinEnergy * 0.65);

      // Apply smooth pose transforms (Pixar squash-and-stretch waddle/breath for hyper-realistic GLB characters!)
      const hoverY = e.hoverOffset ? e.hoverOffset + Math.sin(elapsed * 4.2 + i) * 0.055 : 0;
      const isWalkingLike =
        e.state === 'walk' || e.state === 'run_to_greet' || e.state === 'deliver_carry' || e.state === 'krampus_steal';

      e.facingY = lerpAngle(e.facingY, desiredFacing, Math.min(1, dt * 8.5));
      e.root.rotation.y = e.facingY;

      if (e.isHyperModel) {
        const strideSin = Math.sin(e.walkPhase);
        const strideCos = Math.cos(e.walkPhase);
        const stepBounce = isWalkingLike ? Math.abs(strideSin) * (e.isQuadruped ? 0.068 : 0.052) : 0;
        const effectiveHopY =
          e.state === 'cry'
            ? Math.abs(Math.sin(elapsed * 8.5 + i * 1.7)) * 0.015
            : e.state === 'sit'
              ? 0
              : Math.max(0, hopY) + stepBounce;

        e.rig.position.y = effectiveHopY + hoverY;

        // Expressive Pixar squash & stretch + organic breathing
        const breath = Math.sin(elapsed * 2.8 + i * 1.3) * 0.018;
        let targetScaleY = 1 + breath;
        let targetScaleXZ = 1 - breath * 0.45;
        if (e.state === 'cry') {
          const sob = Math.abs(Math.sin(elapsed * 8.5 + i * 1.7));
          targetScaleY = 0.92 + sob * 0.05;
          targetScaleXZ = 1.045 - sob * 0.02;
        } else if (e.state === 'celebrate') {
          targetScaleY = 1 + Math.min(0.14, effectiveHopY * 0.65);
          targetScaleXZ = 1 / Math.sqrt(targetScaleY);
        } else if (isWalkingLike) {
          targetScaleY = 0.975 + Math.abs(strideSin) * 0.055;
          targetScaleXZ = 1 / Math.sqrt(targetScaleY);
        } else if (e.state === 'sit') {
          targetScaleY = 0.96 + breath;
          targetScaleXZ = 1.025 - breath * 0.35;
        }
        e.rig.scale.y = THREE.MathUtils.lerp(e.rig.scale.y, targetScaleY, Math.min(1, dt * 12));
        const xz = THREE.MathUtils.lerp(e.rig.scale.x, targetScaleXZ, Math.min(1, dt * 12));
        e.rig.scale.x = xz;
        e.rig.scale.z = xz;

        // Subtle root tilt while skeletal bones handle rich dynamic joint articulations!
        const waddleRoll = isWalkingLike ? strideSin * (e.isQuadruped ? 0.05 : 0.055) : 0;
        const targetPitch =
          e.state === 'cry'
            ? 0.08
            : THREE.MathUtils.clamp(torsoPitch * 0.35 + (isWalkingLike ? 0.03 : 0), -0.14, 0.16);
        const targetRoll = THREE.MathUtils.clamp(torsoRoll * 0.32 + waddleRoll, -0.15, 0.15);
        e.torso.rotation.x = THREE.MathUtils.lerp(e.torso.rotation.x, targetPitch, Math.min(1, dt * 10));
        e.torso.rotation.z = THREE.MathUtils.lerp(e.torso.rotation.z, targetRoll, Math.min(1, dt * 10));

        // REAL 8-BONE GPU SKELETAL ARTICULATION — fluid, dynamic, Pixar-alive joints!
        if (e.bones) {
          const b = e.bones;
          const k = Math.min(1, dt * 13);
          const idleSway = Math.sin(elapsed * 2.1 + i * 1.7);
          const idleLook = Math.sin(elapsed * 1.35 + i * 2.3);

          // 1. Hips sway & Spine contrapposto counter-twist
          const hipRoll = isWalkingLike ? strideSin * 0.11 : idleSway * 0.04;
          const spineYaw = isWalkingLike
            ? -strideSin * 0.18
            : e.state === 'chat'
              ? Math.sin(elapsed * 3.6 + i) * 0.16
              : idleLook * 0.08;
          const spinePitch =
            e.state === 'cry'
              ? 0.24 + Math.abs(Math.sin(elapsed * 8.5 + i)) * 0.12
              : e.state === 'inspect'
                ? 0.22
                : THREE.MathUtils.clamp(torsoPitch * 0.55 + (isWalkingLike ? 0.06 : 0), -0.22, 0.28);
          b.hips.rotation.z = THREE.MathUtils.lerp(b.hips.rotation.z, hipRoll, k);
          b.spine.rotation.y = THREE.MathUtils.lerp(b.spine.rotation.y, spineYaw, k);
          b.spine.rotation.x = THREE.MathUtils.lerp(b.spine.rotation.x, spinePitch, k);
          b.spine.rotation.z = THREE.MathUtils.lerp(b.spine.rotation.z, -hipRoll * 0.65, k);

          // 2. Expressive Head turning, nodding, & curious tilting
          const bHeadYaw =
            e.state === 'cry'
              ? Math.sin(elapsed * 4.2 + i) * 0.26
              : e.state === 'chat'
                ? Math.sin(elapsed * 4.8 + i) * 0.24
                : THREE.MathUtils.clamp(headYaw * 0.85 + idleLook * 0.18, -0.45, 0.45);
          const bHeadPitch =
            e.state === 'cry'
              ? 0.28 + Math.abs(Math.sin(elapsed * 8.5 + i)) * 0.1
              : THREE.MathUtils.clamp(headPitch * 0.85 + Math.sin(elapsed * 3.1 + i) * 0.06, -0.28, 0.34);
          const bHeadRoll = THREE.MathUtils.clamp(
            headRoll * 0.8 + (isWalkingLike ? -strideSin * 0.09 : Math.cos(elapsed * 2.4 + i) * 0.09),
            -0.28,
            0.28
          );
          b.head.rotation.y = THREE.MathUtils.lerp(b.head.rotation.y, bHeadYaw, k);
          b.head.rotation.x = THREE.MathUtils.lerp(b.head.rotation.x, bHeadPitch, k);
          b.head.rotation.z = THREE.MathUtils.lerp(b.head.rotation.z, bHeadRoll, k);

          // 3. Bouncy secondary-motion Hat Tip / Crown / Antlers reacting to stride & spin breeze!
          const hatLagX = Math.sin(e.walkPhase - 0.8) * (isWalkingLike ? 0.22 : 0.06) - effectiveHopY * 1.1;
          const hatLagZ = Math.cos(elapsed * 3.4 + i) * (0.12 + breeze * 0.38);
          b.hatTip.rotation.x = THREE.MathUtils.lerp(b.hatTip.rotation.x, THREE.MathUtils.clamp(hatLagX, -0.4, 0.4), k);
          b.hatTip.rotation.z = THREE.MathUtils.lerp(b.hatTip.rotation.z, THREE.MathUtils.clamp(hatLagZ, -0.45, 0.45), k);

          if (e.rigType === 'fairy') {
            // Battle Fairy: rapid shimmering 3D wing flutter + graceful trailing legs in flight!
            const wingFlap = Math.sin(elapsed * 19 + i) * 0.44;
            b.leftArm.rotation.y = THREE.MathUtils.lerp(b.leftArm.rotation.y, -0.18 + wingFlap, k);
            b.rightArm.rotation.y = THREE.MathUtils.lerp(b.rightArm.rotation.y, 0.18 - wingFlap, k);
            b.leftArm.rotation.z = THREE.MathUtils.lerp(b.leftArm.rotation.z, Math.cos(elapsed * 19 + i) * 0.12, k);
            b.rightArm.rotation.z = THREE.MathUtils.lerp(b.rightArm.rotation.z, -Math.cos(elapsed * 19 + i) * 0.12, k);
            b.leftLeg.rotation.x = THREE.MathUtils.lerp(b.leftLeg.rotation.x, 0.16 + Math.sin(elapsed * 4.5 + i) * 0.18, k);
            b.rightLeg.rotation.x = THREE.MathUtils.lerp(b.rightLeg.rotation.x, 0.16 - Math.sin(elapsed * 4.5 + i) * 0.18, k);
          } else if (e.rigType === 'quadruped') {
            // Zombie Reindeer: lively diagonal prancing trot across all 4 articulated hooves!
            const trot = isWalkingLike ? strideSin * 0.46 : Math.sin(elapsed * 2.5 + i) * 0.06;
            const trotAlt = isWalkingLike ? strideCos * 0.42 : -Math.sin(elapsed * 2.5 + i) * 0.06;
            b.leftArm.rotation.x = THREE.MathUtils.lerp(b.leftArm.rotation.x, trot, k);
            b.rightArm.rotation.x = THREE.MathUtils.lerp(b.rightArm.rotation.x, -trot, k);
            b.leftLeg.rotation.x = THREE.MathUtils.lerp(b.leftLeg.rotation.x, -trotAlt, k);
            b.rightLeg.rotation.x = THREE.MathUtils.lerp(b.rightLeg.rotation.x, trotAlt, k);
          } else {
            // Biped Elves (Noel, Nieve, Beto), Krampus & Cyborg Elf:
            // Counter-swinging arms & legs, expressive chatting gestures, joyful waves, carrying & sobbing!
            const bLegL = isWalkingLike
              ? strideSin * 0.48
              : e.state === 'celebrate'
                ? Math.sin(elapsed * 11) * 0.28
                : 0;
            const bLegR = -bLegL;
            b.leftLeg.rotation.x = THREE.MathUtils.lerp(b.leftLeg.rotation.x, bLegL, k);
            b.rightLeg.rotation.x = THREE.MathUtils.lerp(b.rightLeg.rotation.x, bLegR, k);

            let bArmLX = isWalkingLike ? -strideSin * 0.52 : Math.sin(elapsed * 2.3 + i) * 0.08;
            let bArmRX = isWalkingLike ? strideSin * 0.52 : -Math.sin(elapsed * 2.3 + i) * 0.08;
            let bArmLZ = 0.06 + breeze * 0.16;
            let bArmRZ = -0.06 - breeze * 0.16;

            if (e.state === 'deliver_carry') {
              bArmLX = -0.72 + Math.sin(e.walkPhase * 2) * 0.08;
              bArmRX = -0.72 + Math.sin(e.walkPhase * 2) * 0.08;
              bArmLZ = -0.18;
              bArmRZ = 0.18;
            } else if (e.state === 'celebrate') {
              bArmLX = -0.95 + Math.sin(elapsed * 14) * 0.24;
              bArmRX = -0.95 - Math.sin(elapsed * 14) * 0.24;
              bArmLZ = 0.36;
              bArmRZ = -0.36;
            } else if (e.state === 'cry') {
              const sob = Math.sin(elapsed * 8.5 + i * 1.7);
              bArmLX = -0.82 + sob * 0.22;
              bArmRX = -0.82 - sob * 0.22;
              bArmLZ = -0.28;
              bArmRZ = 0.28;
            } else if (e.state === 'chat') {
              bArmLX = -0.35 + Math.sin(elapsed * 5.8 + i) * 0.28;
              bArmRX = -0.35 + Math.cos(elapsed * 5.2 + i) * 0.28;
              bArmLZ = 0.18;
              bArmRZ = -0.18;
            } else if (e.state === 'inspect') {
              bArmLX = -0.42;
              bArmRX = -0.52 + Math.sin(elapsed * 6.5) * 0.18;
            }

            b.leftArm.rotation.x = THREE.MathUtils.lerp(b.leftArm.rotation.x, bArmLX, k);
            b.rightArm.rotation.x = THREE.MathUtils.lerp(b.rightArm.rotation.x, bArmRX, k);
            b.leftArm.rotation.z = THREE.MathUtils.lerp(b.leftArm.rotation.z, bArmLZ, k);
            b.rightArm.rotation.z = THREE.MathUtils.lerp(b.rightArm.rotation.z, bArmRZ, k);
          }
        }

        // Gentle brass lantern swing & warm nighttime luminescence!
        if (e.lanternGroup) {
          e.lanternGroup.rotation.z = Math.sin(e.walkPhase - 0.5) * (isWalkingLike ? 0.28 : 0.07) + breeze * 0.18;
          e.lanternGroup.rotation.x = Math.cos(elapsed * 2.6 + i) * 0.08;
          const glowSpr = e.lanternGroup.userData?.glowSprite;
          if (glowSpr) {
            const nf = this.nightFactor || 0;
            glowSpr.material.opacity = THREE.MathUtils.lerp(0.65, 1.0, nf);
            const gSc = 0.3 + nf * 0.22;
            glowSpr.scale.set(gSc, gSc, 1);
          }
        }
        if (e.cryBubble && e.cryBubble.visible) {
          e.cryBubble.position.y = (e.hyperHeight || 0.92) + 0.18 + Math.sin(elapsed * 5.2 + i) * 0.045;
        }
      } else {
        const effectiveHopY = e.isQuadruped && e.state === 'sit' ? -0.05 : hopY;
        e.rig.position.y = effectiveHopY + hoverY;

        const frontLegScale = e.isQuadruped && e.state === 'sit' ? 0.25 : 1;
        e.leftLeg.rotation.x = THREE.MathUtils.lerp(e.leftLeg.rotation.x, lLegX * frontLegScale, Math.min(1, dt * 14));
        e.rightLeg.rotation.x = THREE.MathUtils.lerp(e.rightLeg.rotation.x, rLegX * frontLegScale, Math.min(1, dt * 14));
        if (e.rearLeftLeg && e.rearRightLeg) {
          e.rearLeftLeg.rotation.x = THREE.MathUtils.lerp(e.rearLeftLeg.rotation.x, rLegX * 0.9, Math.min(1, dt * 14));
          e.rearRightLeg.rotation.x = THREE.MathUtils.lerp(e.rearRightLeg.rotation.x, lLegX * 0.9, Math.min(1, dt * 14));
        }
        if (e.tailPivot) {
          e.tailPivot.rotation.y = Math.sin(elapsed * 8.5 + i) * 0.42;
        }
        if (e.leftWing && e.rightWing) {
          const flap = Math.sin(elapsed * 22 + i) * 0.55;
          e.leftWing.rotation.y = -0.35 + flap;
          e.rightWing.rotation.y = 0.35 - flap;
        }

        e.leftArm.rotation.x = THREE.MathUtils.lerp(e.leftArm.rotation.x, lArmX, Math.min(1, dt * 12));
        e.rightArm.rotation.x = THREE.MathUtils.lerp(e.rightArm.rotation.x, rArmX, Math.min(1, dt * 12));
        e.leftArm.rotation.z = THREE.MathUtils.lerp(e.leftArm.rotation.z, lArmZ + breeze * 0.25, Math.min(1, dt * 10));
        e.rightArm.rotation.z = THREE.MathUtils.lerp(e.rightArm.rotation.z, rArmZ - breeze * 0.25, Math.min(1, dt * 10));

        e.torso.rotation.x = THREE.MathUtils.lerp(e.torso.rotation.x, torsoPitch, Math.min(1, dt * 10));
        e.torso.rotation.z = THREE.MathUtils.lerp(e.torso.rotation.z, torsoRoll, Math.min(1, dt * 10));
        e.head.rotation.y = THREE.MathUtils.lerp(e.head.rotation.y, headYaw, Math.min(1, dt * 8));
        e.head.rotation.x = THREE.MathUtils.lerp(e.head.rotation.x, headPitch, Math.min(1, dt * 8));
        e.head.rotation.z = THREE.MathUtils.lerp(e.head.rotation.z, headRoll, Math.min(1, dt * 8));

        e.hatTipPivot.rotation.x = Math.sin(e.walkPhase * 1.0 - 0.5) * 0.16 - effectiveHopY * 1.4;
        e.hatTipPivot.rotation.z = Math.cos(elapsed * 3.8 + i) * (0.1 + breeze * 0.35);
      }
    }
    if (this.livingElves.some((e) => e._removeMe)) {
      this.livingElves = this.livingElves.filter((e) => !e._removeMe);
    }
  }

  /**
   * Synchronizes visible 3D Battle Troops & Self-Defense Structures around the 3D Christmas tree:
   * - Anti-Air Flak Turrets (🎯) & Ground Bastion Cannons (🏰) anchored around the snow perimeter
   * - Animated 3D Siege Knights (⚔️) & Poop-Throwing Elves (💩) patrolling the outer snow ring
   * - Circling 3D Medieval Rocket Biplanes (✈️) & Soaring Fire-Breathing Dragons (🐉) in the sky
   */
  updateBattleGarrison(battleState) {
    const army = battleState?.army || {};
    const def = battleState?.defenses || {};
    const counts = {
      aa: Math.min(6, Math.max(0, Number(def.anti_air) || 0)),
      groundDef: Math.min(6, Math.max(0, Number(def.ground_defense) || 0)),
      siege: Math.min(6, Math.max(0, Math.ceil((Number(army.siege_troops) || 0) / 3))),
      poop: Math.min(4, Math.max(0, Math.ceil((Number(army.poop_elves) || 0) / 3))),
      planes: Math.min(4, Math.max(0, Number(army.medieval_planes) || 0)),
      dragons: Math.min(3, Math.max(0, Number(army.fire_dragons) || 0)),
    };
    const key = JSON.stringify(counts);
    if (key === this.battleGarrisonKey) return;
    this.battleGarrisonKey = key;

    // Clear previous 3D garrison group cleanly
    while (this.battleGroup.children.length > 0) {
      this.battleGroup.remove(this.battleGroup.children[0]);
    }
    this.battleUnits3D = { aa: [], groundDef: [], siege: [], poop: [], planes: [], dragons: [] };

    // 1. Place 3D Anti-Air Flak Turrets around snow perimeter (outside train rails)
    for (let i = 0; i < counts.aa; i++) {
      const a = (i / Math.max(1, counts.aa)) * Math.PI * 2 + 0.35;
      const r = 2.26;
      const turret = buildAntiAirTurret3D();
      turret.root.position.set(Math.cos(a) * r, 0.02, Math.sin(a) * r);
      turret.root.rotation.y = Math.atan2(Math.cos(a), Math.sin(a));
      turret.baseAngle = a;
      this.battleGroup.add(turret.root);
      this.battleUnits3D.aa.push(turret);
    }

    // 2. Place 3D Ground Defense Bastion Cannons offset cleanly between AA turrets
    for (let i = 0; i < counts.groundDef; i++) {
      const a = (i / Math.max(1, counts.groundDef)) * Math.PI * 2 + 0.88;
      const r = 2.42;
      const bastion = buildGroundBastion3D();
      bastion.root.position.set(Math.cos(a) * r, 0.02, Math.sin(a) * r);
      bastion.root.rotation.y = Math.atan2(Math.cos(a), Math.sin(a));
      bastion.baseAngle = a;
      this.battleGroup.add(bastion.root);
      this.battleUnits3D.groundDef.push(bastion);
    }

    // 3. Spawn Animated 3D Siege Knights patrolling the outer snow defense ring
    for (let i = 0; i < counts.siege; i++) {
      const angle = (i / Math.max(1, counts.siege)) * Math.PI * 2;
      const radius = 2.6 + (i % 2) * 0.2;
      const unit = buildSiegeTroop3D({ enemy: false });
      unit.angle = angle;
      unit.radius = radius;
      unit.speed = 0.28 + (i % 3) * 0.05;
      unit.phase = i * 1.3;
      unit.root.position.set(Math.cos(angle) * radius, 0.02, Math.sin(angle) * radius);
      this.battleGroup.add(unit.root);
      this.battleUnits3D.siege.push(unit);
    }

    // 4. Spawn Animated 3D Poop-Throwing Elves patrolling in opposite direction
    for (let i = 0; i < counts.poop; i++) {
      const angle = (i / Math.max(1, counts.poop)) * Math.PI * 2 + 0.6;
      const radius = 2.74 + (i % 2) * 0.14;
      const unit = buildPoopElf3D({ enemy: false });
      unit.angle = angle;
      unit.radius = radius;
      unit.speed = -(0.26 + (i % 2) * 0.05);
      unit.phase = i * 1.7;
      unit.root.position.set(Math.cos(angle) * radius, 0.02, Math.sin(angle) * radius);
      this.battleGroup.add(unit.root);
      this.battleUnits3D.poop.push(unit);
    }

    // 5. Spawn Circling 3D Medieval Rocket Biplanes around upper branches
    for (let i = 0; i < counts.planes; i++) {
      const plane = buildMedievalPlane3D({ enemy: false });
      plane.angle = (i / Math.max(1, counts.planes)) * Math.PI * 2;
      plane.radius = 2.25 + (i % 2) * 0.35;
      plane.altitude = 2.55 + (i % 3) * 0.34;
      plane.speed = 0.72 + (i % 2) * 0.14;
      this.battleGroup.add(plane.root);
      this.battleUnits3D.planes.push(plane);
    }

    // 6. Spawn Soaring 3D Fire-Breathing Dragons around the star topper
    for (let i = 0; i < counts.dragons; i++) {
      const dragon = buildFireDragon3D({ enemy: false });
      dragon.angle = (i / Math.max(1, counts.dragons)) * Math.PI * 2 + 1.0;
      dragon.radius = 2.05 + (i % 2) * 0.32;
      dragon.altitude = 3.25 + (i % 2) * 0.42;
      dragon.speed = -(0.54 + (i % 2) * 0.1);
      dragon.phase = i * 2.1;
      this.battleGroup.add(dragon.root);
      this.battleUnits3D.dragons.push(dragon);
    }
  }

  /**
   * Triggers a live 3D Self-Defense Interception right on the 3D Tree Stage!
   * Invading crimson 3D planes, dragons, siege troops & poop elves rush the tree while
   * your 3D Anti-Air Turrets & Ground Bastions aim, recoil, flash muzzle flares, and fire
   * blazing 3D interceptor missiles that detonate the enemy forces in 3D spark bursts!
   */
  triggerLiveDefenseBattle(battleRecord = {}) {
    // Clean up any previous unfinished 3D interception FX
    while (this.battleFxGroup.children.length > 0) {
      this.battleFxGroup.remove(this.battleFxGroup.children[0]);
    }

    const dep = battleRecord.deployed || {
      medieval_planes: 2,
      fire_dragons: 1,
      siege_troops: 4,
      poop_elves: 2,
    };

    const invaders = [];
    const spawnAirCount = Math.min(3, Math.max(1, (dep.medieval_planes || 0) + (dep.fire_dragons || 0)));
    const spawnGroundCount = Math.min(4, Math.max(1, Math.ceil(((dep.siege_troops || 0) + (dep.poop_elves || 0)) / 3)));

    for (let i = 0; i < spawnAirCount; i++) {
      const isDragon = i === 0 && (dep.fire_dragons || 0) > 0;
      const obj = isDragon ? buildFireDragon3D({ enemy: true }) : buildMedievalPlane3D({ enemy: true });
      const ang = (i / spawnAirCount) * Math.PI * 2 + Math.random() * 0.5;
      const startR = 5.6;
      const alt = isDragon ? 3.55 : 2.75 + (i % 2) * 0.4;
      obj.root.position.set(Math.cos(ang) * startR, alt, Math.sin(ang) * startR);
      obj.root.lookAt(0, alt * 0.85, 0);
      this.battleFxGroup.add(obj.root);
      invaders.push({
        domain: 'air',
        isDragon,
        obj,
        startPos: obj.root.position.clone(),
        targetPos: new THREE.Vector3(Math.cos(ang) * 1.45, alt * 0.85, Math.sin(ang) * 1.45),
        killAt: 1.55 + i * 0.52,
        destroyed: false,
      });
    }

    for (let i = 0; i < spawnGroundCount; i++) {
      const isPoop = i % 2 === 1 && (dep.poop_elves || 0) > 0;
      const obj = isPoop ? buildPoopElf3D({ enemy: true }) : buildSiegeTroop3D({ enemy: true });
      const ang = (i / spawnGroundCount) * Math.PI * 2 + 0.7;
      const startR = 5.2;
      obj.root.position.set(Math.cos(ang) * startR, 0.02, Math.sin(ang) * startR);
      obj.root.lookAt(0, 0.02, 0);
      this.battleFxGroup.add(obj.root);
      invaders.push({
        domain: 'ground',
        isPoop,
        obj,
        startPos: obj.root.position.clone(),
        targetPos: new THREE.Vector3(Math.cos(ang) * 2.1, 0.02, Math.sin(ang) * 2.1),
        killAt: 1.85 + i * 0.48,
        destroyed: false,
      });
    }

    this.activeDefenseBattle3D = {
      age: 0,
      duration: 4.8,
      invaders,
      projectiles: [],
      nextShotAt: 0.35,
    };
    this.triggerMagicWave();
  }

  updateBattle3D(dt, elapsed) {
    const bu = this.battleUnits3D;
    if (!bu) return;

    // 1. Animate 3D Anti-Air Turrets (spinning radar + skyward scanning or aiming at invading aircraft)
    const activeAirInvader = this.activeDefenseBattle3D?.invaders?.find((v) => v.domain === 'air' && !v.destroyed);
    for (let i = 0; i < bu.aa.length; i++) {
      const t = bu.aa[i];
      t.radarPivot.rotation.y += dt * 3.8;
      if (activeAirInvader) {
        const dx = activeAirInvader.obj.root.position.x - t.root.position.x;
        const dz = activeAirInvader.obj.root.position.z - t.root.position.z;
        t.turretHead.rotation.y = Math.atan2(dx, dz) - t.root.rotation.y;
      } else {
        t.turretHead.rotation.y = Math.sin(elapsed * 0.9 + t.scanPhase) * 0.75;
      }
      if (t.recoil > 0) {
        t.recoil = Math.max(0, t.recoil - dt * 5.5);
        t.barrelsPivot.position.z = 0.05 - t.recoil * 0.08;
        t.muzzleFlash.material.opacity = t.recoil;
      } else {
        t.muzzleFlash.material.opacity = 0;
      }
    }

    // 2. Animate 3D Ground Bastion Cannons (fluttering flag + aiming at ground invaders)
    const activeGroundInvader = this.activeDefenseBattle3D?.invaders?.find((v) => v.domain === 'ground' && !v.destroyed);
    for (let i = 0; i < bu.groundDef.length; i++) {
      const g = bu.groundDef[i];
      g.flag.rotation.y = Math.sin(elapsed * 5.5 + g.scanPhase) * 0.25;
      if (activeGroundInvader) {
        const dx = activeGroundInvader.obj.root.position.x - g.root.position.x;
        const dz = activeGroundInvader.obj.root.position.z - g.root.position.z;
        g.turretHead.rotation.y = Math.atan2(dx, dz) - g.root.rotation.y;
      } else {
        g.turretHead.rotation.y = Math.sin(elapsed * 0.65 + g.scanPhase) * 0.5;
      }
      if (g.recoil > 0) {
        g.recoil = Math.max(0, g.recoil - dt * 5.0);
        g.muzzleFlash.material.opacity = g.recoil;
      } else {
        g.muzzleFlash.material.opacity = 0;
      }
    }

    // 3. Animate Patrolling 3D Siege Knights & Poop Elves (articulated marching gait!)
    const marchGround = (list) => {
      for (let i = 0; i < list.length; i++) {
        const u = list[i];
        u.angle += u.speed * dt;
        const nx = Math.cos(u.angle) * u.radius;
        const nz = Math.sin(u.angle) * u.radius;
        const dx = nx - u.root.position.x;
        const dz = nz - u.root.position.z;
        u.root.position.set(nx, 0.02, nz);
        u.root.rotation.y = Math.atan2(dx, dz);
        const stride = elapsed * 7.2 + u.phase;
        u.leftLeg.rotation.x = Math.sin(stride) * 0.55;
        u.rightLeg.rotation.x = -Math.sin(stride) * 0.55;
        u.leftArm.rotation.x = -Math.sin(stride) * 0.35;
        u.rightArm.rotation.x = Math.sin(stride) * 0.45;
        u.bodyGroup.position.y = Math.abs(Math.sin(stride)) * 0.028;
      }
    };
    marchGround(bu.siege);
    marchGround(bu.poop);

    // 4. Animate Circling 3D Medieval Rocket Biplanes (propeller + pulsing rocket flames + fluttering scarf!)
    for (let i = 0; i < bu.planes.length; i++) {
      const pl = bu.planes[i];
      pl.angle += pl.speed * dt;
      const nx = Math.cos(pl.angle) * pl.radius;
      const nz = Math.sin(pl.angle) * pl.radius;
      const ny = pl.altitude + Math.sin(elapsed * 2.4 + i) * 0.12;
      const dx = nx - pl.root.position.x;
      const dz = nz - pl.root.position.z;
      pl.root.position.set(nx, ny, nz);
      pl.root.rotation.y = Math.atan2(dx, dz);
      pl.root.rotation.z = -0.24 + Math.sin(elapsed * 2.2 + i) * 0.05; // sleek banked turn
      pl.propeller.rotation.z += dt * 38;
      if (pl.rocketFlames) {
        const flScale = 0.8 + Math.sin(elapsed * 24 + i * 2) * 0.35;
        for (let r = 0; r < pl.rocketFlames.length; r++) {
          pl.rocketFlames[r].scale.set(1, flScale, 1);
        }
      }
      if (pl.scarf) {
        pl.scarf.rotation.y = Math.sin(elapsed * 14 + i) * 0.25;
      }
    }

    // 5. Animate Soaring 3D Fire-Breathing Dragons (scalloped wing flap + waving 4-segment tail + neck bob + fire plume!)
    for (let i = 0; i < bu.dragons.length; i++) {
      const dr = bu.dragons[i];
      dr.angle += dr.speed * dt;
      const nx = Math.cos(dr.angle) * dr.radius;
      const nz = Math.sin(dr.angle) * dr.radius;
      const flapPhase = elapsed * 8.2 + dr.phase;
      const ny = dr.altitude + Math.sin(flapPhase - 0.5) * 0.14;
      const dx = nx - dr.root.position.x;
      const dz = nz - dr.root.position.z;
      dr.root.position.set(nx, ny, nz);
      dr.root.rotation.y = Math.atan2(dx, dz);
      dr.root.rotation.z = 0.16; // majestic banked circle
      const flap = Math.sin(flapPhase) * 0.56;
      dr.leftWing.rotation.z = flap;
      dr.rightWing.rotation.z = -flap;
      dr.leftWing.rotation.x = Math.cos(flapPhase) * 0.12;
      dr.rightWing.rotation.x = Math.cos(flapPhase) * 0.12;
      if (dr.neckGroup) {
        dr.neckGroup.rotation.x = Math.sin(flapPhase) * 0.09;
      }
      if (dr.tailSegments) {
        for (let s = 0; s < dr.tailSegments.length; s++) {
          dr.tailSegments[s].rotation.y = Math.sin(flapPhase * 0.8 - s * 0.65) * 0.22;
          dr.tailSegments[s].rotation.x = Math.cos(flapPhase - s * 0.5) * 0.08;
        }
      }
      if (dr.flameMouth) {
        const firePulse = 0.72 + Math.sin(elapsed * 16 + dr.phase) * 0.42;
        dr.flameMouth.scale.set(0.85 + firePulse * 0.2, 0.85 + firePulse * 0.2, firePulse);
      }
    }

    // 6. Advance Live 3D Self-Defense Interception Choreography!
    const bat = this.activeDefenseBattle3D;
    if (!bat) return;
    bat.age += dt;

    // Move invading enemy units inward toward the tree
    for (const inv of bat.invaders) {
      if (inv.destroyed) continue;
      const tMove = Math.min(1, bat.age / Math.max(0.8, inv.killAt));
      inv.obj.root.position.lerpVectors(inv.startPos, inv.targetPos, tMove);
      if (inv.domain === 'air') {
        if (inv.obj.propeller) inv.obj.propeller.rotation.z += dt * 40;
        if (inv.obj.rocketFlames) {
          const fs = 0.8 + Math.sin(elapsed * 26) * 0.35;
          for (let r = 0; r < inv.obj.rocketFlames.length; r++) inv.obj.rocketFlames[r].scale.set(1, fs, 1);
        }
        if (inv.obj.leftWing) {
          const fl = Math.sin(elapsed * 11) * 0.62;
          inv.obj.leftWing.rotation.z = fl;
          inv.obj.rightWing.rotation.z = -fl;
        }
        if (inv.obj.tailSegments) {
          for (let s = 0; s < inv.obj.tailSegments.length; s++) {
            inv.obj.tailSegments[s].rotation.y = Math.sin(elapsed * 9 - s * 0.6) * 0.24;
          }
        }
      } else {
        const s = elapsed * 10;
        inv.obj.leftLeg.rotation.x = Math.sin(s) * 0.65;
        inv.obj.rightLeg.rotation.x = -Math.sin(s) * 0.65;
      }

      if (bat.age >= inv.killAt) {
        inv.destroyed = true;
        this.spawnSparkleBurst(inv.obj.root.position.clone(), 34, inv.domain === 'air' ? 0x6ef2ff : 0xffaa38);
        this.battleFxGroup.remove(inv.obj.root);
      }
    }

    // Fire 3D interceptor missiles & golden defense bolts from AA Turrets / Ground Bastions!
    if (bat.age >= bat.nextShotAt && bat.age < bat.duration - 0.7) {
      const aliveTargets = bat.invaders.filter((v) => !v.destroyed);
      if (aliveTargets.length > 0) {
        bat.nextShotAt = bat.age + 0.28;
        const target = aliveTargets[Math.floor(Math.random() * aliveTargets.length)];
        let origin = new THREE.Vector3(0, 3.4, 0); // fallback: golden star beam
        let colorHex = 0xffe484;

        if (target.domain === 'air' && bu.aa.length > 0) {
          const shooter = bu.aa[Math.floor(Math.random() * bu.aa.length)];
          shooter.recoil = 1;
          origin = shooter.root.position.clone().add(new THREE.Vector3(0, 0.34, 0));
          colorHex = 0x62f2ff;
        } else if (target.domain === 'ground' && bu.groundDef.length > 0) {
          const shooter = bu.groundDef[Math.floor(Math.random() * bu.groundDef.length)];
          shooter.recoil = 1;
          origin = shooter.root.position.clone().add(new THREE.Vector3(0, 0.38, 0));
          colorHex = 0xffca54;
        } else if (bu.aa.length > 0) {
          const shooter = bu.aa[Math.floor(Math.random() * bu.aa.length)];
          shooter.recoil = 1;
          origin = shooter.root.position.clone().add(new THREE.Vector3(0, 0.34, 0));
          colorHex = 0x62f2ff;
        } else if (bu.groundDef.length > 0) {
          const shooter = bu.groundDef[Math.floor(Math.random() * bu.groundDef.length)];
          shooter.recoil = 1;
          origin = shooter.root.position.clone().add(new THREE.Vector3(0, 0.38, 0));
          colorHex = 0xffca54;
        }

        const projMesh = buildProjectile3D(colorHex);
        projMesh.position.copy(origin);
        projMesh.lookAt(target.obj.root.position);
        this.battleFxGroup.add(projMesh);
        bat.projectiles.push({
          mesh: projMesh,
          origin,
          targetPos: target.obj.root.position.clone(),
          age: 0,
          flightTime: 0.34,
          colorHex,
        });
      }
    }

    // Advance 3D interceptor projectiles
    for (let i = bat.projectiles.length - 1; i >= 0; i--) {
      const pr = bat.projectiles[i];
      pr.age += dt;
      const k = Math.min(1, pr.age / pr.flightTime);
      pr.mesh.position.lerpVectors(pr.origin, pr.targetPos, k);
      if (k >= 1) {
        this.spawnSparkleBurst(pr.targetPos, 16, pr.colorHex);
        this.battleFxGroup.remove(pr.mesh);
        bat.projectiles.splice(i, 1);
      }
    }

    if (bat.age >= bat.duration) {
      while (this.battleFxGroup.children.length > 0) {
        this.battleFxGroup.remove(this.battleFxGroup.children[0]);
      }
      this.activeDefenseBattle3D = null;
    }
  }
}
