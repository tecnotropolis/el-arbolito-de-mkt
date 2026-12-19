import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createGlowTexture } from '../scene/textures.js';

function createSoftContactShadowTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
  g.addColorStop(0, 'rgba(6, 12, 24, 0.78)');
  g.addColorStop(0.58, 'rgba(6, 12, 24, 0.36)');
  g.addColorStop(1, 'rgba(6, 12, 24, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const WORLD_SPAN_X = 32;
const WORLD_SPAN_Z = 18.5;

const texLoader = new THREE.TextureLoader();
const gltfLoader = new GLTFLoader();
const texCache = new Map();
const glbCache = new Map();

function getCachedTexture(url, isColor = true) {
  if (!texCache.has(url)) {
    const tex = texLoader.load(url);
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    texCache.set(url, tex);
  }
  return texCache.get(url);
}

function loadCachedGlb(url) {
  if (!glbCache.has(url)) {
    glbCache.set(
      url,
      new Promise((resolve, reject) => {
        gltfLoader.load(url, (gltf) => resolve(gltf.scene), undefined, reject);
      })
    );
  }
  return glbCache.get(url);
}

function createNameplateTexture(name, hp, level, isMe, isSelected, conqueredBy) {
  const c = document.createElement('canvas');
  c.width = 340;
  c.height = 112;
  const ctx = c.getContext('2d');

  // Rich medieval gold-trimmed dark obsidian nameplate
  const bgGrad = ctx.createLinearGradient(0, 8, 0, 100);
  if (isSelected) {
    bgGrad.addColorStop(0, 'rgba(56, 26, 12, 0.96)');
    bgGrad.addColorStop(1, 'rgba(24, 12, 8, 0.94)');
  } else if (isMe) {
    bgGrad.addColorStop(0, 'rgba(14, 54, 38, 0.95)');
    bgGrad.addColorStop(1, 'rgba(8, 28, 22, 0.93)');
  } else {
    bgGrad.addColorStop(0, 'rgba(18, 26, 44, 0.92)');
    bgGrad.addColorStop(1, 'rgba(10, 14, 24, 0.9)');
  }
  ctx.fillStyle = bgGrad;
  ctx.strokeStyle = isSelected ? '#ffe078' : isMe ? '#59f2a8' : 'rgba(255, 220, 152, 0.55)';
  ctx.lineWidth = isSelected ? 4.5 : 2.8;
  ctx.beginPath();
  ctx.roundRect(8, 8, 324, 96, 18);
  ctx.fill();
  ctx.stroke();

  // Level shield pill
  const lvlGrad = ctx.createLinearGradient(18, 18, 18, 50);
  if (isMe) {
    lvlGrad.addColorStop(0, '#36c982');
    lvlGrad.addColorStop(1, '#146b44');
  } else {
    lvlGrad.addColorStop(0, '#e84c3d');
    lvlGrad.addColorStop(1, '#8c1b1b');
  }
  ctx.fillStyle = lvlGrad;
  ctx.beginPath();
  ctx.roundRect(18, 18, 62, 32, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,235,175,0.75)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  ctx.fillStyle = '#fff9e6';
  ctx.font = '800 17px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`Nv.${level}`, 49, 34);

  // Player name
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 22px Inter, system-ui, sans-serif';
  ctx.textAlign = 'left';
  const label = (hp === 0 ? '🔥 ' : conqueredBy ? '🚩 ' : isMe ? '👑 ' : '') + String(name || 'Reino').slice(0, 14);
  ctx.fillText(label, 90, 35);

  // HP Bar track + glowing fill
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  ctx.roundRect(18, 60, 304, 28, 11);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const pct = Math.max(0, Math.min(100, hp)) / 100;
  const barGrad = ctx.createLinearGradient(18, 0, 322, 0);
  if (hp > 60) {
    barGrad.addColorStop(0, '#22c55e');
    barGrad.addColorStop(1, '#86efac');
  } else if (hp > 30) {
    barGrad.addColorStop(0, '#f59e0b');
    barGrad.addColorStop(1, '#fde047');
  } else {
    barGrad.addColorStop(0, '#dc2626');
    barGrad.addColorStop(1, '#fb7185');
  }
  if (pct > 0) {
    ctx.fillStyle = barGrad;
    ctx.beginPath();
    ctx.roundRect(20, 62, Math.max(18, 300 * pct), 24, 9);
    ctx.fill();
  }

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 15px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.shadowColor = 'rgba(0,0,0,0.8)';
  ctx.shadowBlur = 4;
  ctx.fillText(hp === 0 ? '🔥 0% HP · EN LLAMAS' : `${hp}% HP`, 170, 74);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCalloutTexture(text, isWin) {
  const c = document.createElement('canvas');
  c.width = 460;
  c.height = 104;
  const ctx = c.getContext('2d');
  const grad = ctx.createLinearGradient(0, 10, 0, 94);
  if (isWin) {
    grad.addColorStop(0, 'rgba(182, 34, 22, 0.96)');
    grad.addColorStop(1, 'rgba(98, 12, 12, 0.96)');
  } else {
    grad.addColorStop(0, 'rgba(20, 88, 134, 0.96)');
    grad.addColorStop(1, 'rgba(10, 42, 74, 0.96)');
  }
  ctx.fillStyle = grad;
  ctx.strokeStyle = isWin ? '#ffe078' : '#7ae7ff';
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.roundRect(8, 10, 444, 84, 20);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 26px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,0,0,0.75)';
  ctx.shadowBlur = 6;
  ctx.fillText(text, 230, 52);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRuneRingTexture(hexColor) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.translate(128, 128);

  // Outer soft glow ring
  const grad = ctx.createRadialGradient(0, 0, 84, 0, 0, 124);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(0.55, hexColor);
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, 124, 0, Math.PI * 2);
  ctx.fill();

  // Crisp tactical dashed inner ring
  ctx.strokeStyle = '#ffffff';
  ctx.globalAlpha = 0.85;
  ctx.lineWidth = 3.5;
  ctx.setLineDash([14, 10]);
  ctx.beginPath();
  ctx.arc(0, 0, 102, 0, Math.PI * 2);
  ctx.stroke();

  // 4 Compass ticks
  ctx.setLineDash([]);
  ctx.lineWidth = 4;
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 90, Math.sin(a) * 90);
    ctx.lineTo(Math.cos(a) * 116, Math.sin(a) * 116);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * AAA Unreal Engine 5 / Lords Mobile Interactive 3D Battle Kingdom Map:
 * - Zero untextured procedural cones/boxes!
 * - High-res sculpted 3D alpine terrain with UE5 diffuse + real micro-relief bump map
 * - Full 360° golden sunset & northern lights panoramic winter sky dome
 * - Volumetric 3D UE5 Medieval Christmas Citadels (.glb) with flickering torches, shields, & roaring 0% HP flames
 * - Live patrolling Dragons & Rocket Biplanes, glowing animated siege warpath, and multi-wave 3D combat animations!
 */
export class BattleMap3D {
  constructor(canvas, { onSelectTerritory, onCoordsChange } = {}) {
    this.canvas = canvas;
    this.onSelectTerritory = onSelectTerritory || (() => {});
    this.onCoordsChange = onCoordsChange || (() => {});

    this.isMobile = window.matchMedia('(max-width: 780px)').matches;
    this.glowTex = createGlowTexture();
    this.contactShadowTex = createSoftContactShadowTexture();
    this.selRingTex = createRuneRingTexture('rgba(255, 214, 96, 0.85)');
    this.allyRingTex = createRuneRingTexture('rgba(74, 245, 166, 0.72)');
    this.enemyRingTex = createRuneRingTexture('rgba(255, 108, 92, 0.55)');

    this.territories = new Map();
    this.layoutCoords = new Map();
    this.selectedId = null;
    this.meId = null;
    this.activeBattle = null;
    this.battleFxGroup = new THREE.Group();
    this.kingdomsGroup = new THREE.Group();
    this.ambientGroup = new THREE.Group();
    this.marchArcGroup = new THREE.Group();
    this.marchChevrons = [];

    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.pointerDown = { x: 0, y: 0 };
    this.autoOrbit = false;
    this.cameraGoalPos = null;
    this.cameraGoalTarget = null;
    this.shakeTime = 0;

    this.initScene();
    this.buildSkyAndTerrain();
    this.bindEvents();
  }

  initScene() {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: !this.isMobile,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.isMobile ? 1.5 : 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x16253e);
    this.scene.fog = new THREE.FogExp2(0x213452, 0.0115);

    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      this.scene.environment = this.envTex;
      pmrem.dispose();
    } catch {
      this.envTex = null;
    }

    this.camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.25, 180);
    this.camera.position.set(0, 14.2, 18.8);

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.075;
    this.controls.enablePan = true;
    this.controls.screenSpacePanning = false;
    this.controls.minDistance = 7.5;
    this.controls.maxDistance = 32;
    this.controls.minPolarAngle = Math.PI * 0.14;
    this.controls.maxPolarAngle = Math.PI * 0.41;
    this.controls.target.set(0, 0.3, 0);

    // Rich cinematic 3-point alpine sunset lighting
    const hemi = new THREE.HemisphereLight(0xdceeff, 0x3b4e64, 1.25);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xffe8bf, 2.35);
    sun.position.set(16, 22, 14);
    this.scene.add(sun);

    const auroraRim = new THREE.DirectionalLight(0x6ad4ff, 0.92);
    auroraRim.position.set(-18, 12, -16);
    this.scene.add(auroraRim);

    const warmBounce = new THREE.PointLight(0xffae52, 1.4, 38, 1.6);
    warmBounce.position.set(0, 4.5, 4);
    this.scene.add(warmBounce);

    this.scene.add(this.kingdomsGroup);
    this.scene.add(this.ambientGroup);
    this.scene.add(this.marchArcGroup);
    this.scene.add(this.battleFxGroup);
  }

  terrainHeightAt(x, z) {
    // Dramatic natural alpine basin: flat sculpted snowy plateau in the middle, rising jagged peaks around outer rim
    const nx = x / (WORLD_SPAN_X * 0.54);
    const nz = z / (WORLD_SPAN_Z * 0.54);
    const edgeDist = Math.max(Math.abs(nx), Math.abs(nz));
    const rim = Math.max(0, edgeDist - 0.72);
    const mountains =
      Math.pow(rim, 1.65) * 6.4 *
      (0.82 + 0.25 * Math.sin(x * 0.48 + z * 0.31) + 0.18 * Math.cos(x * 0.85 - z * 0.72));
    const valleyRolls = Math.sin(x * 0.24) * Math.cos(z * 0.28) * 0.18;
    return mountains + valleyRolls;
  }

  buildSkyAndTerrain() {
    // 1. 360° Cinematic Unreal Engine 5 Winter Sunset + Aurora Sky Dome!
    const skyTex = getCachedTexture('./battle/battle_sky_dome.jpg', true);
    const skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(85, 36, 22),
      new THREE.MeshBasicMaterial({
        map: skyTex,
        side: THREE.BackSide,
        fog: false,
      })
    );
    skyDome.position.y = 8;
    this.scene.add(skyDome);

    // 2. Ultra-HD Sculpted 3D Winter Kingdom Terrain with Real PBR Bump Relief!
    const segX = this.isMobile ? 76 : 120;
    const segZ = this.isMobile ? 48 : 76;
    const geo = new THREE.PlaneGeometry(WORLD_SPAN_X + 14, WORLD_SPAN_Z + 12, segX, segZ);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      pos.setY(i, this.terrainHeightAt(x, z));
    }
    geo.computeVertexNormals();

    const diffTex = getCachedTexture('./battle/kingdom_terrain_ue5.jpg', true);
    const bumpTex = getCachedTexture('./battle/kingdom_terrain_bump.jpg', false);

    const terrainMat = new THREE.MeshStandardMaterial({
      map: diffTex,
      bumpMap: bumpTex,
      bumpScale: 0.46,
      roughness: 0.82,
      metalness: 0.08,
    });
    const terrain = new THREE.Mesh(geo, terrainMat);
    terrain.position.y = -0.18;
    this.scene.add(terrain);

    // 3. Subtle shimmering glacial mist layer hugging the outer peaks
    const mistGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.glowTex,
        color: 0xffd28e,
        transparent: true,
        opacity: 0.24,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    mistGlow.position.set(12, 12, -26);
    mistGlow.scale.set(26, 14, 1);
    this.ambientGroup.add(mistGlow);

    // 4. Living Sky Patrol: 2 Swooping Fire/Frost Dragons + 2 Medieval Rocket Biplanes!
    this.ambientFlyers = [];
    const bossTex = getCachedTexture('./battle/boss_dragon.png', true);
    const fireDragonTex = getCachedTexture('./battle/fire_dragon.png', true);
    const biplaneTex = getCachedTexture('./battle/biplane.png', true);

    const flyerSpecs = [
      { tex: bossTex, cx: -6.8, cz: -3.5, rx: 4.8, rz: 2.8, y: 5.4, speed: 0.34, sc: [2.9, 2.3], phase: 0 },
      { tex: fireDragonTex, cx: 7.4, cz: 2.6, rx: 4.4, rz: 2.6, y: 4.8, speed: -0.42, sc: [2.2, 1.85], phase: 2.1 },
      { tex: biplaneTex, cx: 0.5, cz: -1.8, rx: 7.5, rz: 4.2, y: 6.1, speed: 0.52, sc: [1.75, 1.45], phase: 4.2 },
    ];
    flyerSpecs.forEach((f) => {
      const spr = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: f.tex, transparent: true, depthWrite: false })
      );
      spr.scale.set(f.sc[0], f.sc[1], 1);
      this.ambientGroup.add(spr);

      // Soft ground shadow underneath each flying dragon/biplane!
      const shadow = new THREE.Mesh(
        new THREE.PlaneGeometry(f.sc[0] * 0.72, f.sc[0] * 0.5),
        new THREE.MeshBasicMaterial({
          map: this.contactShadowTex,
          transparent: true,
          opacity: 0.34,
          depthWrite: false,
        })
      );
      shadow.rotation.x = -Math.PI / 2;
      this.ambientGroup.add(shadow);
      this.ambientFlyers.push({ ...f, sprite: spr, shadow });
    });

    // 5. Drifting Winter Snowflakes & Golden Embers across the 3D Valley!
    const pCount = this.isMobile ? 110 : 220;
    const pPos = new Float32Array(pCount * 3);
    for (let i = 0; i < pCount; i++) {
      pPos[i * 3] = (Math.random() - 0.5) * 36;
      pPos[i * 3 + 1] = Math.random() * 12 + 0.4;
      pPos[i * 3 + 2] = (Math.random() - 0.5) * 24;
    }
    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
    this.snowPoints = new THREE.Points(
      snowGeo,
      new THREE.PointsMaterial({
        map: this.glowTex,
        color: 0xf4f9ff,
        size: 0.34,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    this.ambientGroup.add(this.snowPoints);
  }

  bindEvents() {
    this._onPointerDown = (e) => {
      this.pointerDown = { x: e.clientX, y: e.clientY };
      this.cameraGoalPos = null;
      this.cameraGoalTarget = null;
    };
    this._onPointerUp = (e) => {
      const dist = Math.hypot(e.clientX - this.pointerDown.x, e.clientY - this.pointerDown.y);
      if (dist > 8) return;
      const rect = this.canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      this.raycaster.setFromCamera(this.pointer, this.camera);
      const hitMeshes = [];
      this.territories.forEach((t) => {
        if (t.hitMesh) hitMeshes.push(t.hitMesh);
      });
      const hits = this.raycaster.intersectObjects(hitMeshes, false);
      if (hits.length > 0) {
        const pid = hits[0].object.userData.participantId;
        if (pid) {
          this.focusTerritory(pid);
          this.onSelectTerritory(pid);
        }
      }
    };
    this.canvas.addEventListener('pointerdown', this._onPointerDown);
    this.canvas.addEventListener('pointerup', this._onPointerUp);
  }

  resize() {
    if (!this.canvas) return;
    const parent = this.canvas.parentElement;
    const w = Math.max(300, parent ? parent.clientWidth : this.canvas.clientWidth || 640);
    const h = Math.max(260, parent ? parent.clientHeight : this.canvas.clientHeight || 420);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  zoomBy(factor) {
    const dir = new THREE.Vector3().subVectors(this.camera.position, this.controls.target);
    const newLen = Math.max(7.5, Math.min(32, dir.length() * factor));
    dir.setLength(newLen);
    this.camera.position.copy(this.controls.target).add(dir);
  }

  syncState({ participants = [], meId = null, selectedId = null, getBattle = null, getCastleLevel = null } = {}) {
    this.syncTerritories(participants, {
      meId,
      selectedId,
      getBattle,
      getCastleLevel,
    });
  }

  playBattle(battleRecord) {
    if (!battleRecord) return;
    this.playBattleAnimation({
      attackerId: battleRecord.attackerId,
      targetId: battleRecord.defenderId || battleRecord.targetId,
      deployment: battleRecord.sent || battleRecord.deployment || {},
      report: {
        attackerWon: Boolean(battleRecord.attackerWon),
        destroyed: Boolean(battleRecord.treeStripped || battleRecord.defenderHpAfter === 0),
        hpDamage: Number(battleRecord.hpDamage) || 0,
        defensePower: Number(battleRecord.defensePower) || 0,
      },
    });
  }

  renderFrame(nowMs) {
    const tSec = (Number(nowMs) || performance.now()) * 0.001;
    if (this._lastFrameSec == null) {
      this._lastFrameSec = tSec;
      this._startFrameSec = tSec;
    }
    const dt = Math.max(0.001, Math.min(0.05, tSec - this._lastFrameSec));
    this._lastFrameSec = tSec;
    const elapsed = tSec - this._startFrameSec;
    this.update(dt, elapsed);
  }

  toggleAutoOrbit() {
    this.autoOrbit = !this.autoOrbit;
    return this.autoOrbit;
  }

  resetView() {
    this.cameraGoalTarget = new THREE.Vector3(0, 0.3, 0);
    this.cameraGoalPos = new THREE.Vector3(0, 14.2, 18.8);
  }

  focusTerritory(id) {
    const t = this.territories.get(id);
    if (!t) return;
    this.cameraGoalTarget = new THREE.Vector3(t.pos.x, 0.85, t.pos.z);
    this.cameraGoalPos = new THREE.Vector3(t.pos.x + 2.2, 8.6, t.pos.z + 10.4);
  }

  computePositions(participants) {
    const n = participants.length;
    const map = new Map();
    if (n === 0) return map;
    if (n === 1) {
      map.set(participants[0].id, new THREE.Vector3(0, this.terrainHeightAt(0, 0), 0));
      return map;
    }
    const cols = Math.min(5, Math.max(3, Math.ceil(Math.sqrt(n * 1.42))));
    const rows = Math.ceil(n / cols);
    const padX = 4.2;
    const padZ = 3.2;
    const spanX = WORLD_SPAN_X - padX * 2;
    const spanZ = WORLD_SPAN_Z - padZ * 2;

    participants.forEach((p, idx) => {
      const r = Math.floor(idx / cols);
      const c = idx % cols;
      const inRow = r === rows - 1 ? n - r * cols : cols;
      const fracX = inRow === 1 ? 0.5 : c / (inRow - 1);
      const fracZ = rows === 1 ? 0.5 : r / (rows - 1);
      const jitterX = Math.sin(idx * 2.7 + 0.5) * 0.58;
      const jitterZ = Math.cos(idx * 3.1 + 1.2) * 0.45;
      const x = -spanX / 2 + fracX * spanX + jitterX;
      const z = -spanZ / 2 + fracZ * spanZ + jitterZ;
      const y = Math.max(-0.08, this.terrainHeightAt(x, z) - 0.14);
      map.set(p.id, new THREE.Vector3(x, y, z));
    });
    return map;
  }

  buildCitadelFortress(isMe, hp) {
    const g = new THREE.Group();

    // Soft grounded ambient occlusion shadow directly on the snowy valley floor
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(3.85, 3.85),
      new THREE.MeshBasicMaterial({
        map: this.contactShadowTex,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
      })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.04;
    g.add(shadow);

    // Tactical medieval rune ground ring (rotates smoothly!)
    const ringMat = new THREE.MeshBasicMaterial({
      map: isMe ? this.allyRingTex : this.enemyRingTex,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const runeRing = new THREE.Mesh(new THREE.PlaneGeometry(3.75, 3.75), ringMat);
    runeRing.rotation.x = -Math.PI / 2;
    runeRing.position.y = 0.07;
    g.add(runeRing);

    // Hyper-realistic volumetric 3D Citadel .glb (royal emerald for ME, royal crimson for enemies!)
    const modelHolder = new THREE.Group();
    modelHolder.position.y = 0.05;
    g.add(modelHolder);

    const glbUrl = isMe ? './battle/citadel_ally.glb' : './battle/citadel_enemy.glb';
    const citadelMats = [];
    loadCachedGlb(glbUrl)
      .then((tpl) => {
        const clone = tpl.clone(true);
        clone.scale.setScalar(2.75);
        clone.traverse((child) => {
          if (!child.isMesh) return;
          if (child.material) {
            const mat = child.material.clone();
            if (mat.map) {
              mat.map.colorSpace = THREE.SRGBColorSpace;
              mat.map.anisotropy = 4;
              mat.emissive = new THREE.Color(hp === 0 ? 0xff4c1a : 0xffdf9e);
              mat.emissiveMap = mat.map;
              mat.emissiveIntensity = hp === 0 ? 0.34 : 0.24;
            }
            if (hp === 0) {
              mat.color.setHex(0x6b4b44);
            }
            mat.needsUpdate = true;
            child.material = mat;
            citadelMats.push(mat);
          }
        });
        modelHolder.add(clone);
      })
      .catch(() => {
        // Fallback crisp RGBA citadel billboard if GLB fails
        const fb = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: getCachedTexture(isMe ? './battle/citadel_ally.png' : './battle/citadel_enemy.png', true),
            transparent: true,
            depthWrite: false,
          })
        );
        fb.scale.set(2.85, 2.85, 1);
        fb.position.y = 1.38;
        modelHolder.add(fb);
      });

    // Warm flickering castle torchlight halo
    const torchGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.glowTex,
        color: isMe ? 0x92ffd0 : 0xffbe5c,
        transparent: true,
        opacity: 0.36,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    torchGlow.position.set(0, 1.15, 0.35);
    torchGlow.scale.set(2.6, 2.1, 1);
    g.add(torchGlow);

    // Translucent 3D Energy Protection Dome (subtle shimmer when HP > 0)
    const shield = new THREE.Mesh(
      new THREE.SphereGeometry(1.72, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.52),
      new THREE.MeshBasicMaterial({
        color: isMe ? 0x54ffb8 : 0x76d6ff,
        transparent: true,
        opacity: hp > 0 ? 0.11 : 0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    shield.position.y = 0.08;
    g.add(shield);

    // Selected Target Golden Beacon Ring (pulses brightly when selected!)
    const selRing = new THREE.Mesh(
      new THREE.PlaneGeometry(4.45, 4.45),
      new THREE.MeshBasicMaterial({
        map: this.selRingTex,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    selRing.rotation.x = -Math.PI / 2;
    selRing.position.y = 0.09;
    selRing.visible = false;
    g.add(selRing);

    // Roaring multi-layer animated 3D flames + smoke for 0% HP conquered kingdoms!
    const fireGroup = new THREE.Group();
    fireGroup.visible = hp === 0;
    const flameColors = [0xff4d0a, 0xff941a, 0xffdf4a, 0xff3b08, 0x2b1e1c];
    for (let i = 0; i < 9; i++) {
      const isSmoke = i >= 7;
      const spr = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.glowTex,
          color: isSmoke ? 0x261d1c : flameColors[i % 4],
          transparent: true,
          opacity: isSmoke ? 0.62 : 0.88,
          blending: isSmoke ? THREE.NormalBlending : THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      const ang = (i / 7) * Math.PI * 2;
      const rad = isSmoke ? 0.2 : 0.52 + (i % 2) * 0.25;
      spr.position.set(Math.cos(ang) * rad, isSmoke ? 2.2 : 0.7 + (i % 3) * 0.42, Math.sin(ang) * rad);
      spr.scale.set(isSmoke ? 1.85 : 1.15, isSmoke ? 1.85 : 1.65, 1);
      spr.userData = { baseY: spr.position.y, phase: i * 1.13, isSmoke };
      fireGroup.add(spr);
    }
    g.add(fireGroup);

    // Invisible generous raycast hit target for effortless mobile & desktop clicks
    const hitMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(1.85, 1.85, 2.8, 12),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hitMesh.position.y = 1.4;
    g.add(hitMesh);

    return { group: g, hitMesh, shield, selRing, runeRing, torchGlow, fireGroup, citadelMats };
  }

  syncTerritories(participants, { meId, selectedId, computeMight, getBattle, getCastleLevel } = {}) {
    this.meId = meId;
    this.selectedId = selectedId;
    const coords = this.computePositions(participants);
    this.layoutCoords = coords;

    const validIds = new Set(participants.map((p) => p.id));
    for (const [id, entry] of this.territories.entries()) {
      if (!validIds.has(id)) {
        this.kingdomsGroup.remove(entry.group);
        this.territories.delete(id);
      }
    }

    participants.forEach((p) => {
      const pos = coords.get(p.id) || new THREE.Vector3();
      const isMe = Boolean(meId && p.id === meId);
      const isSelected = p.id === selectedId;
      const b = getBattle ? getBattle(p) : p.battle || {};
      const hp = typeof b?.territoryHp === 'number' ? b.territoryHp : 100;
      const level = getCastleLevel
        ? getCastleLevel(p, b)
        : Math.max(1, Math.min(25, Math.floor(1 + (computeMight ? computeMight(p) : 100) / 220 + (p.gifts?.length || 0) * 0.35)));
      const conqueredBy = b?.conqueredBy || '';
      const metaKey = `${p.name}|${hp}|${level}|${isMe}|${isSelected}|${conqueredBy}`;

      let entry = this.territories.get(p.id);
      if (!entry || entry.isMe !== isMe) {
        if (entry) this.kingdomsGroup.remove(entry.group);
        const built = this.buildCitadelFortress(isMe, hp);
        built.hitMesh.userData.participantId = p.id;
        built.group.position.copy(pos);

        const labelSpr = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: createNameplateTexture(p.name, hp, level, isMe, isSelected, conqueredBy),
            transparent: true,
            depthTest: false,
            depthWrite: false,
          })
        );
        labelSpr.position.set(0, 3.25, 0);
        labelSpr.scale.set(3.4, 1.12, 1);
        labelSpr.renderOrder = 20;
        built.group.add(labelSpr);

        this.kingdomsGroup.add(built.group);
        entry = { ...built, pos: pos.clone(), labelSprite: labelSpr, metaKey, hp, isMe };
        this.territories.set(p.id, entry);
      } else {
        entry.group.position.copy(pos);
        entry.pos.copy(pos);
        entry.hp = hp;
        entry.shield.material.opacity = hp > 0 ? (isSelected ? 0.2 : 0.11) : 0;
        entry.fireGroup.visible = hp === 0;
        if (entry.metaKey !== metaKey) {
          entry.metaKey = metaKey;
          const oldMap = entry.labelSprite.material.map;
          entry.labelSprite.material.map = createNameplateTexture(p.name, hp, level, isMe, isSelected, conqueredBy);
          entry.labelSprite.material.needsUpdate = true;
          oldMap?.dispose?.();
        }
      }
      entry.selRing.visible = isSelected;
    });

    this.rebuildMarchArc();
  }

  rebuildMarchArc() {
    while (this.marchArcGroup.children.length > 0) {
      this.marchArcGroup.remove(this.marchArcGroup.children[0]);
    }
    this.marchChevrons = [];
    if (!this.meId || !this.selectedId || this.meId === this.selectedId) return;
    const from = this.territories.get(this.meId);
    const to = this.territories.get(this.selectedId);
    if (!from || !to) return;

    const p0 = from.pos.clone().add(new THREE.Vector3(0, 0.7, 0));
    const p2 = to.pos.clone().add(new THREE.Vector3(0, 0.7, 0));
    const mid = p0.clone().lerp(p2, 0.5);
    mid.y += Math.max(2.2, p0.distanceTo(p2) * 0.22);

    const curve = new THREE.QuadraticBezierCurve3(p0, mid, p2);
    const pts = curve.getPoints(40);
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const line = new THREE.Line(
      geo,
      new THREE.LineBasicMaterial({ color: 0xffd15c, transparent: true, opacity: 0.78 })
    );
    this.marchArcGroup.add(line);

    // Animated pulsing glowing war-march beads flowing continuously along the siege trajectory!
    for (let i = 0; i < 8; i++) {
      const bead = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.glowTex,
          color: i % 2 === 0 ? 0xff4d36 : 0xffe066,
          transparent: true,
          opacity: 0.92,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      bead.scale.set(0.68, 0.68, 1);
      this.marchArcGroup.add(bead);
      this.marchChevrons.push({ mesh: bead, curve, phase: i / 8 });
    }
  }

  /**
   * Epic Multi-Wave Realistic 3D Siege Animation with Zombie Santa Bazooka Hordes,
   * Carnivorous Unicorns, Fire Dragons, Rocket Biplanes, AA Flak Counter-fire, & Shockwave!
   */
  playBattleAnimation({ attackerId, targetId, deployment = {}, report = {} }) {
    const from = this.territories.get(attackerId);
    const to = this.territories.get(targetId);
    if (!from || !to) return;

    this.clearBattleFx();

    const mid = from.pos.clone().lerp(to.pos, 0.52);
    const span = Math.max(8, from.pos.distanceTo(to.pos));
    this.cameraGoalTarget = new THREE.Vector3(mid.x, 1.0, mid.z);
    this.cameraGoalPos = new THREE.Vector3(mid.x + 2.5, 9.2 + span * 0.22, mid.z + 10.5 + span * 0.36);

    const units = [];
    const rockets = [];
    const flakShots = [];
    const particles = [];

    const unitSprites = {
      zombie_santas: { tex: './battle/zombie_santa.png', scale: 1.72, y: 0.95, air: false, firesBazooka: true },
      carnivore_unicorns: { tex: './battle/carnivore_unicorn.png', scale: 1.82, y: 1.02, air: false, charges: true },
      fire_dragons: { tex: './battle/fire_dragon.png', scale: 2.15, y: 3.15, air: true, firesFire: true },
      medieval_planes: { tex: './battle/biplane.png', scale: 1.78, y: 4.1, air: true, firesBazooka: true },
      ground_troops: { tex: './battle/zombie_santa.png', scale: 1.38, y: 0.8, air: false },
      poop_elves: { tex: './battle/carnivore_unicorn.png', scale: 1.38, y: 0.85, air: false },
    };

    const orderedKeys = [
      'zombie_santas',
      'carnivore_unicorns',
      'fire_dragons',
      'medieval_planes',
      'ground_troops',
      'poop_elves',
    ];

    let spawnIndex = 0;
    orderedKeys.forEach((key) => {
      const qty = Math.max(0, Number(deployment[key]) || 0);
      if (qty <= 0) return;
      const spec = unitSprites[key];
      const visualCount = Math.min(5, Math.max(1, Math.ceil(qty / 2)));
      for (let i = 0; i < visualCount; i++) {
        const spr = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: getCachedTexture(spec.tex, true),
            transparent: true,
            depthWrite: false,
          })
        );
        spr.scale.set(spec.scale, spec.scale, 1);
        const lateral = ((spawnIndex % 5) - 2) * 0.92;
        const perp = new THREE.Vector3(-(to.pos.z - from.pos.z), 0, to.pos.x - from.pos.x).normalize();
        const startPos = from.pos.clone().addScaledVector(perp, lateral * 0.55);
        startPos.y = spec.y;
        const endPos = to.pos.clone().addScaledVector(perp, lateral * 0.45);
        endPos.y = spec.air ? spec.y : 0.95;

        spr.position.copy(startPos);
        this.battleFxGroup.add(spr);

        units.push({
          sprite: spr,
          startPos,
          endPos,
          delay: (spawnIndex % 4) * 0.14 + (spec.air ? 0.25 : 0),
          duration: spec.air ? 1.55 : 1.95,
          air: spec.air,
          charges: Boolean(spec.charges),
          firesBazooka: Boolean(spec.firesBazooka),
          firesFire: Boolean(spec.firesFire),
          fired: false,
        });
        spawnIndex++;
      }
    });

    // Defender Anti-Air & Ground Defense Counter-fire Lasers/Flak!
    const hadDefenses = (report.defensePower || 0) > 0;
    if (hadDefenses) {
      for (let f = 0; f < 10; f++) {
        const shot = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: this.glowTex,
            color: f % 2 === 0 ? 0x52f2ff : 0xffd452,
            transparent: true,
            opacity: 0.95,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          })
        );
        shot.scale.set(0.68, 0.68, 1);
        shot.visible = false;
        this.battleFxGroup.add(shot);
        flakShots.push({
          mesh: shot,
          delay: 0.42 + f * 0.16,
          duration: 0.55,
          start: to.pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.4, 1.55, (Math.random() - 0.5) * 1.4)),
          end: from.pos.clone().lerp(to.pos, 0.45 + Math.random() * 0.38).add(new THREE.Vector3((Math.random() - 0.5) * 2.2, 1.2 + Math.random() * 2.8, (Math.random() - 0.5) * 2.2)),
        });
      }
    }

    // Impact shockwave dome + glowing ground expansion ring
    const shockDome = new THREE.Mesh(
      new THREE.SphereGeometry(1, 22, 14),
      new THREE.MeshBasicMaterial({
        color: report.destroyed ? 0xff3b0f : 0xffaa2b,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    shockDome.position.copy(to.pos).add(new THREE.Vector3(0, 1.25, 0));
    this.battleFxGroup.add(shockDome);

    const shockRing = new THREE.Mesh(
      new THREE.RingGeometry(0.65, 1.0, 32),
      new THREE.MeshBasicMaterial({
        color: 0xffe478,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    shockRing.rotation.x = -Math.PI / 2;
    shockRing.position.copy(to.pos).add(new THREE.Vector3(0, 0.16, 0));
    this.battleFxGroup.add(shockRing);

    const calloutText = report.destroyed
      ? '💥 ¡REINO DESTRUIDO! 🔥'
      : report.attackerWon
        ? `⚔️ ¡IMPACTO -${report.hpDamage || 0}% HP!`
        : '🛡️ ¡DEFENSA RESISTIÓ!';
    const callout = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: createCalloutTexture(calloutText, Boolean(report.attackerWon)),
        transparent: true,
        opacity: 0,
        depthTest: false,
        depthWrite: false,
      })
    );
    callout.position.copy(to.pos).add(new THREE.Vector3(0, 4.3, 0));
    callout.scale.set(4.5, 1.04, 1);
    callout.renderOrder = 30;
    this.battleFxGroup.add(callout);

    this.activeBattle = {
      elapsed: 0,
      duration: 4.5,
      targetPos: to.pos.clone(),
      units,
      rockets,
      flakShots,
      particles,
      shockDome,
      shockRing,
      callout,
      impacted: false,
    };
  }

  spawnRocket(startPos, targetPos, isFire) {
    const mesh = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.glowTex,
        color: isFire ? 0xff6b1a : 0xffe45c,
        transparent: true,
        opacity: 0.96,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    mesh.scale.set(isFire ? 0.95 : 0.78, isFire ? 0.95 : 0.78, 1);
    mesh.position.copy(startPos);
    this.battleFxGroup.add(mesh);
    return {
      mesh,
      start: startPos.clone(),
      end: targetPos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.1, 1.05 + Math.random() * 0.9, (Math.random() - 0.5) * 1.1)),
      elapsed: 0,
      duration: 0.62,
    };
  }

  spawnExplosionParticles(pos, count = 28) {
    const colors = [0xff4b12, 0xff9d1a, 0xffe66b, 0xff280a];
    for (let i = 0; i < count; i++) {
      const spr = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.glowTex,
          color: colors[i % colors.length],
          transparent: true,
          opacity: 0.94,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      spr.scale.set(0.75 + Math.random() * 0.6, 0.75 + Math.random() * 0.6, 1);
      spr.position.copy(pos).add(new THREE.Vector3(0, 1.1, 0));
      this.battleFxGroup.add(spr);
      const ang = Math.random() * Math.PI * 2;
      const spd = 2.4 + Math.random() * 5.2;
      this.activeBattle.particles.push({
        mesh: spr,
        vel: new THREE.Vector3(Math.cos(ang) * spd, 2.8 + Math.random() * 4.8, Math.sin(ang) * spd),
        life: 0,
        maxLife: 0.85 + Math.random() * 0.65,
      });
    }
  }

  /**
   * Colossal 3D Animation for EL JEFE SUPREMO (2000 ❤️):
   * Soars over the kingdom with a blazing golden-crimson aura, fires simultaneous destruction beams
   * into up to 5 kingdoms (explosions + shockwaves), and pulls stolen gifts & hearts back to the invoker!
   */
  playSupremeBoss(bossEvent) {
    if (!bossEvent) return;
    this.clearBattleFx();

    const attackerEntry = this.territories.get(bossEvent.attackerId);
    const attackerPos = attackerEntry ? attackerEntry.pos.clone() : new THREE.Vector3(0, 0, 0);
    const destroyPositions = (Array.isArray(bossEvent.destroyIds) ? bossEvent.destroyIds : [])
      .map((id) => this.territories.get(id)?.pos?.clone())
      .filter(Boolean);
    const lootOrigins = [
      ...(Array.isArray(bossEvent.stealGiftsIds) ? bossEvent.stealGiftsIds : []),
      ...(bossEvent.stealHeartsId ? [bossEvent.stealHeartsId] : []),
    ]
      .map((id) => ({ id, pos: this.territories.get(id)?.pos?.clone(), isHeart: id === bossEvent.stealHeartsId }))
      .filter((x) => x.pos);

    // Wide cinematic angle over the whole winter kingdom
    this.cameraGoalTarget = new THREE.Vector3(0, 1.4, 0);
    this.cameraGoalPos = new THREE.Vector3(0, 15.8, 21.5);

    const bossGroup = new THREE.Group();
    const halo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.glowTex,
        color: 0xffa62b,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    halo.scale.set(7.8, 7.8, 1);
    bossGroup.add(halo);

    const bossSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: getCachedTexture('./battle/jefe_supremo.png', true),
        transparent: true,
        depthWrite: false,
      })
    );
    bossSprite.scale.set(3.2, 7.0, 1);
    bossSprite.renderOrder = 25;
    bossGroup.add(bossSprite);

    bossGroup.position.set(attackerPos.x, 12.5, attackerPos.z);
    this.battleFxGroup.add(bossGroup);

    // Multi-target destruction beams + shockwaves
    const beams = destroyPositions.map((targetPos, idx) => {
      const geo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 6.2, 0),
        targetPos.clone().add(new THREE.Vector3(0, 1.1, 0)),
      ]);
      const line = new THREE.Line(
        geo,
        new THREE.LineBasicMaterial({
          color: idx % 2 === 0 ? 0xff421a : 0xffd24c,
          transparent: true,
          opacity: 0,
        })
      );
      this.battleFxGroup.add(line);

      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.6, 1.1, 28),
        new THREE.MeshBasicMaterial({
          color: 0xff5a1f,
          transparent: true,
          opacity: 0,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.copy(targetPos).add(new THREE.Vector3(0, 0.18, 0));
      this.battleFxGroup.add(ring);

      return { line, ring, targetPos };
    });

    // Stolen gifts & hearts streaming back into the invoker's citadel
    const lootOrbs = [];
    lootOrigins.forEach((src) => {
      for (let k = 0; k < 5; k++) {
        const orb = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: this.glowTex,
            color: src.isHeart ? 0xff4d7e : 0xffe066,
            transparent: true,
            opacity: 0,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          })
        );
        orb.scale.set(1.05, 1.05, 1);
        orb.position.copy(src.pos).add(new THREE.Vector3(0, 1.4, 0));
        this.battleFxGroup.add(orb);
        lootOrbs.push({
          mesh: orb,
          start: src.pos.clone().add(new THREE.Vector3(0, 1.4, 0)),
          end: attackerPos.clone().add(new THREE.Vector3(0, 1.6, 0)),
          delay: 1.55 + k * 0.18,
          duration: 1.25,
        });
      }
    });

    const callout = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: createCalloutTexture('👑🔥 ¡EL JEFE SUPREMO ARRASÓ!', true),
        transparent: true,
        opacity: 0,
        depthTest: false,
        depthWrite: false,
      })
    );
    callout.position.set(0, 9.6, 0);
    callout.scale.set(6.4, 1.42, 1);
    callout.renderOrder = 35;
    this.battleFxGroup.add(callout);

    this.activeBattle = {
      isSupremeBoss: true,
      elapsed: 0,
      duration: 5.4,
      bossGroup,
      halo,
      bossSprite,
      startPos: new THREE.Vector3(attackerPos.x, 12.5, attackerPos.z),
      hoverPos: new THREE.Vector3(0, 5.6, 0),
      beams,
      lootOrbs,
      callout,
      particles: [],
      impacted: false,
    };
  }

  clearBattleFx() {
    while (this.battleFxGroup.children.length > 0) {
      this.battleFxGroup.remove(this.battleFxGroup.children[0]);
    }
    this.activeBattle = null;
  }

  update(dt, elapsed) {
    // 1. Smooth cinematic camera glide
    if (this.cameraGoalPos && this.cameraGoalTarget) {
      const lerpAmt = Math.min(1, dt * 4.2);
      this.camera.position.lerp(this.cameraGoalPos, lerpAmt);
      this.controls.target.lerp(this.cameraGoalTarget, lerpAmt);
      if (this.camera.position.distanceTo(this.cameraGoalPos) < 0.14) {
        this.cameraGoalPos = null;
        this.cameraGoalTarget = null;
      }
    }

    if (this.autoOrbit && !this.cameraGoalPos) {
      const offset = new THREE.Vector3().subVectors(this.camera.position, this.controls.target);
      offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), dt * 0.24);
      this.camera.position.copy(this.controls.target).add(offset);
    }

    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      const amp = this.shakeTime * 0.42;
      this.camera.position.x += (Math.random() - 0.5) * amp;
      this.camera.position.y += (Math.random() - 0.5) * amp * 0.6;
    }

    this.controls.update();

    const cx = Math.round(258 + this.controls.target.x * 16);
    const cz = Math.round(980 + this.controls.target.z * 16);
    if (cx !== this._lastCoordX || cz !== this._lastCoordZ) {
      this._lastCoordX = cx;
      this._lastCoordZ = cz;
      this.onCoordsChange(cx, cz);
    }

    // 2. Animate sky patrolling dragons & rocket biplanes + ground shadows
    this.ambientFlyers.forEach((f, i) => {
      const a = elapsed * f.speed + f.phase;
      const fx = f.cx + Math.cos(a) * f.rx;
      const fz = f.cz + Math.sin(a) * f.rz;
      const fy = f.y + Math.sin(elapsed * 2.1 + i * 1.4) * 0.48;
      f.sprite.position.set(fx, fy, fz);
      f.shadow.position.set(fx, Math.max(-0.05, this.terrainHeightAt(fx, fz) + 0.08), fz);
    });

    // 3. Animate drifting snow & embers
    if (this.snowPoints) {
      const arr = this.snowPoints.geometry.attributes.position.array;
      for (let i = 0; i < arr.length; i += 3) {
        arr[i] += Math.sin(elapsed * 0.7 + i) * dt * 0.28;
        arr[i + 1] -= dt * 0.85;
        if (arr[i + 1] < 0.2) arr[i + 1] = 12.2;
      }
      this.snowPoints.geometry.attributes.position.needsUpdate = true;
    }

    // 4. Animate glowing warpath chevrons toward selected target
    this.marchChevrons.forEach((c) => {
      const t = (elapsed * 0.42 + c.phase) % 1;
      c.mesh.position.copy(c.curve.getPoint(t));
      c.mesh.material.opacity = Math.sin(t * Math.PI) * 0.95;
    });

    // 5. Animate every citadel's rune ring, flickering torchlight, shield shimmer, and 0% HP flames!
    this.territories.forEach((t, id) => {
      if (t.runeRing) t.runeRing.rotation.z = elapsed * (t.isMe ? 0.32 : -0.22);
      if (t.torchGlow) {
        const flick = 0.86 + Math.sin(elapsed * 5.2 + t.pos.x) * 0.14;
        t.torchGlow.material.opacity = (t.hp === 0 ? 0.55 : 0.34) * flick;
      }
      if (t.selRing?.visible) {
        t.selRing.rotation.z = -elapsed * 0.75;
        const pulse = 1 + Math.sin(elapsed * 4.8) * 0.07;
        t.selRing.scale.set(pulse, pulse, 1);
      }
      if (t.fireGroup?.visible) {
        t.fireGroup.children.forEach((spr) => {
          const { baseY, phase, isSmoke } = spr.userData;
          if (isSmoke) {
            const p = (elapsed * 0.45 + phase) % 1;
            spr.position.y = baseY + p * 1.9;
            const sc = 1.4 + p * 1.6;
            spr.scale.set(sc, sc, 1);
            spr.material.opacity = Math.sin(p * Math.PI) * 0.58;
          } else {
            spr.position.y = baseY + Math.sin(elapsed * 9.5 + phase) * 0.24;
            const sc = 1.05 + Math.sin(elapsed * 12 + phase) * 0.22;
            spr.scale.set(sc * 1.1, sc * 1.65, 1);
          }
        });
      }
    });

    // 6. Active multi-wave 3D siege OR Colossal Jefe Supremo choreography
    if (this.activeBattle) {
      const b = this.activeBattle;
      b.elapsed += dt;

      if (b.isSupremeBoss) {
        const arriveT = Math.min(1, b.elapsed / 1.1);
        const ease = 1 - Math.pow(1 - arriveT, 3);
        b.bossGroup.position.lerpVectors(b.startPos, b.hoverPos, ease);
        b.bossGroup.position.y += Math.sin(elapsed * 4.5) * 0.32;
        const haloSc = 7.4 + Math.sin(elapsed * 9) * 1.1;
        b.halo.scale.set(haloSc, haloSc, 1);

        if (!b.impacted && b.elapsed >= 1.15) {
          b.impacted = true;
          this.shakeTime = 1.25;
          b.beams.forEach((bm) => this.spawnExplosionParticles(bm.targetPos, 18));
        }

        if (b.impacted) {
          const beamP = Math.min(1, (b.elapsed - 1.15) / 1.5);
          const beamAlpha = beamP < 0.75 ? 0.95 : Math.max(0, 1 - (beamP - 0.75) / 0.25);
          b.beams.forEach((bm) => {
            bm.line.material.opacity = beamAlpha;
            const rSc = 0.8 + beamP * 5.8;
            bm.ring.scale.set(rSc, rSc, 1);
            bm.ring.material.opacity = Math.max(0, (1 - beamP) * 0.95);
          });
        }

        b.lootOrbs.forEach((o) => {
          const lt = (b.elapsed - o.delay) / o.duration;
          if (lt < 0 || lt > 1) {
            o.mesh.material.opacity = 0;
            return;
          }
          o.mesh.position.lerpVectors(o.start, o.end, lt);
          o.mesh.position.y += Math.sin(lt * Math.PI) * 3.8;
          o.mesh.material.opacity = Math.sin(lt * Math.PI) * 0.98;
        });

        b.callout.material.opacity =
          b.elapsed < 0.45
            ? b.elapsed / 0.45
            : b.elapsed > 4.4
              ? Math.max(0, 1 - (b.elapsed - 4.4) / 0.95)
              : 1;
        if (b.elapsed > 4.4) {
          const fade = Math.max(0, 1 - (b.elapsed - 4.4) / 1.0);
          b.bossSprite.material.opacity = fade;
          b.halo.material.opacity = fade * 0.9;
        }

        b.particles.forEach((pt) => {
          pt.life += dt;
          const k = Math.min(1, pt.life / pt.maxLife);
          pt.vel.y -= 9.8 * dt;
          pt.mesh.position.addScaledVector(pt.vel, dt);
          pt.mesh.material.opacity = Math.max(0, 1 - k);
        });

        if (b.elapsed >= b.duration) {
          this.clearBattleFx();
        }
        this.renderer.render(this.scene, this.camera);
        return;
      }

      b.units.forEach((u) => {
        const localT = (b.elapsed - u.delay) / u.duration;
        if (localT < 0) {
          u.sprite.visible = false;
          return;
        }
        u.sprite.visible = true;
        const p = Math.min(1, localT);
        u.sprite.position.lerpVectors(u.startPos, u.endPos, p);
        if (u.air) {
          u.sprite.position.y += Math.sin(p * Math.PI) * 1.55;
        } else if (u.charges) {
          u.sprite.position.y += Math.abs(Math.sin(p * Math.PI * 10)) * 0.55;
        } else {
          u.sprite.position.y += Math.abs(Math.sin(p * Math.PI * 8)) * 0.26;
        }

        if ((u.firesBazooka || u.firesFire) && !u.fired && p > 0.34) {
          u.fired = true;
          b.rockets.push(this.spawnRocket(u.sprite.position, b.targetPos, u.firesFire));
        }
        if (p >= 1) {
          u.sprite.material.opacity = Math.max(0, 1 - (localT - 1) * 2.6);
        }
      });

      b.rockets.forEach((r) => {
        r.elapsed += dt;
        const p = Math.min(1, r.elapsed / r.duration);
        r.mesh.position.lerpVectors(r.start, r.end, p);
        r.mesh.position.y += Math.sin(p * Math.PI) * 2.1;
        r.mesh.material.opacity = p < 1 ? 0.96 : 0;
      });

      b.flakShots.forEach((f) => {
        const lt = (b.elapsed - f.delay) / f.duration;
        if (lt < 0 || lt > 1) {
          f.mesh.visible = false;
          return;
        }
        f.mesh.visible = true;
        f.mesh.position.lerpVectors(f.start, f.end, lt);
      });

      if (!b.impacted && b.elapsed >= 1.55) {
        b.impacted = true;
        this.shakeTime = 0.72;
        this.spawnExplosionParticles(b.targetPos, 32);
      }

      if (b.impacted) {
        const ip = Math.min(1, (b.elapsed - 1.55) / 1.25);
        const domeSc = 0.6 + ip * 4.4;
        b.shockDome.scale.setScalar(domeSc);
        b.shockDome.material.opacity = Math.max(0, (1 - ip) * 0.72);

        const ringSc = 0.8 + ip * 5.6;
        b.shockRing.scale.set(ringSc, ringSc, 1);
        b.shockRing.material.opacity = Math.max(0, (1 - ip) * 0.92);

        b.callout.material.opacity = ip < 0.16 ? ip / 0.16 : b.elapsed > 3.6 ? Math.max(0, 1 - (b.elapsed - 3.6) / 0.85) : 1;
        b.callout.position.y = b.targetPos.y + 4.2 + ip * 0.95;
      }

      b.particles.forEach((pt) => {
        pt.life += dt;
        const k = Math.min(1, pt.life / pt.maxLife);
        pt.vel.y -= 9.8 * dt;
        pt.mesh.position.addScaledVector(pt.vel, dt);
        pt.mesh.material.opacity = Math.max(0, 1 - k);
      });

      if (b.elapsed >= b.duration) {
        this.clearBattleFx();
      }
    }

    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.canvas.removeEventListener('pointerdown', this._onPointerDown);
    this.canvas.removeEventListener('pointerup', this._onPointerUp);
    this.controls.dispose();
    this.renderer.dispose();
  }
}
