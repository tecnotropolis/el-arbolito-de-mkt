import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { loadMlbbHero3D, animateHeroBones } from '../scene/elfBuilder.js';
import { createGlowTexture } from '../scene/textures.js';
import { MLBB_HEROES, MLBB_HERO_MAP } from '../data/heroCatalog.js';

const LANE_HALF_X = 16.8;
const LANE_HALF_Z = 4.6;
const BLUE_CORE_X = -15.4;
const RED_CORE_X = 15.4;
const BLUE_TURRET_X = -8.4;
const RED_TURRET_X = 8.4;

function createUnitBarSprite(colorHex = '#22c55e', label = '') {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false })
  );
  sprite.scale.set(2.2, 0.55, 1);
  sprite.renderOrder = 10;

  const update = (hp, maxHp, shield = 0, nameText = label) => {
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 256, 64);
    if (nameText) {
      ctx.font = '800 18px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffffff';
      ctx.shadowColor = 'rgba(0,0,0,0.85)';
      ctx.shadowBlur = 5;
      ctx.fillText(String(nameText).slice(0, 16), 128, 22);
      ctx.shadowBlur = 0;
    }
    ctx.fillStyle = 'rgba(8, 12, 22, 0.85)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(18, 32, 220, 22, 9);
    ctx.fill();
    ctx.stroke();

    const pct = Math.max(0, Math.min(1, hp / Math.max(1, maxHp)));
    if (pct > 0) {
      ctx.fillStyle = colorHex;
      ctx.beginPath();
      ctx.roundRect(21, 35, Math.max(8, 214 * pct), 16, 7);
      ctx.fill();
    }
    if (shield > 0) {
      const spct = Math.min(1, shield / Math.max(1, maxHp));
      ctx.fillStyle = 'rgba(220, 246, 255, 0.9)';
      ctx.beginPath();
      ctx.roundRect(21, 35, Math.max(8, 214 * spct), 6, 4);
      ctx.fill();
    }
    ctx.font = '800 13px Inter, system-ui, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.fillText(`${Math.max(0, Math.ceil(hp))}`, 128, 48);
    tex.needsUpdate = true;
  };

  update(100, 100, 0, label);
  return { sprite, update, texture: tex };
}

/**
 * Playable Mobile Legends: Bang Bang–style 3D Brawl MOBA Arena!
 * - Left virtual analog joystick + WASD/Arrow keys
 * - Right skill arc: Basic Attack, Skill 1, Skill 2, Ultimate, Regen
 * - Defense Turrets, Minion Waves, Allied & Enemy Base Cores
 * - Floating Damage Numbers, Minimap, Kill/Tower Banners, Smart AI + Real-time WebSocket 1v1 PvP!
 */
export class MobaArena3D {
  constructor({
    canvas,
    minimapCanvas,
    floatLayer,
    bannerEl,
    onHudUpdate,
    onMatchEnd,
    sound,
  }) {
    this.canvas = canvas;
    this.minimapCanvas = minimapCanvas;
    this.floatLayer = floatLayer;
    this.bannerEl = bannerEl;
    this.onHudUpdate = onHudUpdate || (() => {});
    this.onMatchEnd = onMatchEnd || (() => {});
    this.sound = sound;

    this.disposed = false;
    this.running = false;
    this.ended = false;
    this.matchMode = 'ai'; // 'ai' | 'pvp'
    this.mySide = 'blue';
    this.ws = null;
    this.lastWsSend = 0;
    this.elapsed = 0;
    this.lastFrameMs = performance.now();
    this.waveTimer = 3.5;
    this.firstBlood = false;
    this.shakeTime = 0;
    this.shakeAmp = 0;
    this.kills = 0;
    this.deaths = 0;
    this.towersDestroyed = 0;
    this.targetParticipantId = null;
    this.targetParticipantName = 'Reino Rival';

    this.joy = { x: 0, z: 0 };
    this.keys = new Set();

    this.entities = {
      player: null,
      enemy: null,
      turrets: [],
      cores: [],
      minions: [],
      projectiles: [],
      vfx: [],
    };

    this.initRenderer();
    this.buildArenaMap();
    this.bindKeyboard();
  }

  initRenderer() {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0c1528);
    this.scene.fog = new THREE.FogExp2(0x101d36, 0.018);

    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      this.scene.environment = this.envTex;
      pmrem.dispose();
    } catch {
      this.envTex = null;
    }

    this.camera = new THREE.PerspectiveCamera(44, 16 / 9, 0.2, 120);
    this.camera.position.set(-10, 12.2, 12.4);

    const hemi = new THREE.HemisphereLight(0xd2e9ff, 0x1c2842, 1.15);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff0d4, 2.2);
    sun.position.set(10, 18, 12);
    this.scene.add(sun);

    const rim = new THREE.DirectionalLight(0x52c8ff, 1.15);
    rim.position.set(-12, 10, -10);
    this.scene.add(rim);

    this.glowTex = createGlowTexture();
    this.dynamicRoot = new THREE.Group();
    this.scene.add(this.dynamicRoot);
    this.resize();
  }

  buildArenaMap() {
    // Festive stone-and-snow MOBA lane floor with painted tactical grid & center river runes
    const floorCanvas = document.createElement('canvas');
    floorCanvas.width = 1024;
    floorCanvas.height = 384;
    const ctx = floorCanvas.getContext('2d');

    const grad = ctx.createLinearGradient(0, 0, 1024, 0);
    grad.addColorStop(0, '#102d47');
    grad.addColorStop(0.28, '#1a2b46');
    grad.addColorStop(0.5, '#193755');
    grad.addColorStop(0.72, '#3a1e2e');
    grad.addColorStop(1, '#4d1822');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1024, 384);

    // Cobblestone center lane stripe
    ctx.fillStyle = 'rgba(235, 245, 255, 0.08)';
    ctx.fillRect(40, 88, 944, 208);

    // Subtle hexagonal/grid runes
    ctx.strokeStyle = 'rgba(130, 210, 255, 0.14)';
    ctx.lineWidth = 2;
    for (let x = 64; x < 1024; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, 24);
      ctx.lineTo(x, 360);
      ctx.stroke();
    }
    // Glowing frozen river at center
    const rivGrad = ctx.createLinearGradient(472, 0, 552, 0);
    rivGrad.addColorStop(0, 'rgba(56, 224, 255, 0)');
    rivGrad.addColorStop(0.5, 'rgba(56, 224, 255, 0.48)');
    rivGrad.addColorStop(1, 'rgba(56, 224, 255, 0)');
    ctx.fillStyle = rivGrad;
    ctx.fillRect(472, 0, 80, 384);

    // Center MLBB arena circle
    ctx.strokeStyle = 'rgba(255, 218, 122, 0.65)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(512, 192, 68, 0, Math.PI * 2);
    ctx.stroke();

    // Base sanctuary circles
    ctx.strokeStyle = 'rgba(72, 232, 178, 0.72)';
    ctx.beginPath();
    ctx.arc(70, 192, 56, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 92, 92, 0.72)';
    ctx.beginPath();
    ctx.arc(954, 192, 56, 0, Math.PI * 2);
    ctx.stroke();

    const floorTex = new THREE.CanvasTexture(floorCanvas);
    floorTex.colorSpace = THREE.SRGBColorSpace;
    floorTex.anisotropy = 4;

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(LANE_HALF_X * 2 + 4, LANE_HALF_Z * 2 + 3.2),
      new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.72, metalness: 0.18 })
    );
    floor.rotation.x = -Math.PI / 2;
    this.scene.add(floor);

    // Side icy stone walls with festive lanterns along top & bottom edges
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x1a2844, roughness: 0.55, metalness: 0.42 });
    const snowCapMat = new THREE.MeshStandardMaterial({ color: 0xdceeff, roughness: 0.75, metalness: 0.05 });
    for (const sideZ of [-(LANE_HALF_Z + 1.15), LANE_HALF_Z + 1.15]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(LANE_HALF_X * 2 + 4, 0.9, 1.1), wallMat);
      wall.position.set(0, 0.45, sideZ);
      this.scene.add(wall);

      const cap = new THREE.Mesh(new THREE.BoxGeometry(LANE_HALF_X * 2 + 4, 0.16, 1.18), snowCapMat);
      cap.position.set(0, 0.95, sideZ);
      this.scene.add(cap);

      // Glowing arena torches
      for (let x = -14; x <= 14; x += 7) {
        const col = x < 0 ? 0x38e4ff : x > 0 ? 0xff5a5a : 0xffd566;
        const orb = new THREE.Mesh(
          new THREE.SphereGeometry(0.24, 10, 10),
          new THREE.MeshBasicMaterial({ color: col })
        );
        orb.position.set(x, 1.28, sideZ);
        this.scene.add(orb);
      }
    }
  }

  buildTowerMesh(side, isCore) {
    const group = new THREE.Group();
    const isBlue = side === 'blue';
    const primary = isBlue ? 0x22d3ee : 0xff4d5a;
    const bodyCol = isBlue ? 0x1a365d : 0x4c1d24;

    if (isCore) {
      // Crystal Christmas Nexus Tree Core
      const base = new THREE.Mesh(
        new THREE.CylinderGeometry(1.45, 1.85, 0.55, 8),
        new THREE.MeshStandardMaterial({ color: bodyCol, metalness: 0.72, roughness: 0.28 })
      );
      base.position.y = 0.28;
      group.add(base);

      const tiers = [
        { r: 1.25, h: 1.4, y: 1.15 },
        { r: 0.96, h: 1.25, y: 2.05 },
        { r: 0.64, h: 1.05, y: 2.85 },
      ];
      for (const t of tiers) {
        const cone = new THREE.Mesh(
          new THREE.ConeGeometry(t.r, t.h, 8),
          new THREE.MeshStandardMaterial({
            color: isBlue ? 0x0f766e : 0x991b1b,
            emissive: primary,
            emissiveIntensity: 0.35,
            roughness: 0.35,
            metalness: 0.45,
          })
        );
        cone.position.y = t.y;
        group.add(cone);
      }
      const crystal = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.46, 0),
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          emissive: primary,
          emissiveIntensity: 1.6,
          roughness: 0.1,
          metalness: 0.8,
        })
      );
      crystal.position.y = 3.72;
      group.add(crystal);
      group.userData.crystal = crystal;
    } else {
      // Defense Turret Tower with range ring & floating crystal cannon
      const plinth = new THREE.Mesh(
        new THREE.CylinderGeometry(0.88, 1.18, 0.55, 6),
        new THREE.MeshStandardMaterial({ color: bodyCol, metalness: 0.75, roughness: 0.3 })
      );
      plinth.position.y = 0.28;
      group.add(plinth);

      const shaft = new THREE.Mesh(
        new THREE.CylinderGeometry(0.55, 0.78, 2.0, 6),
        new THREE.MeshStandardMaterial({ color: 0x26324d, metalness: 0.68, roughness: 0.32 })
      );
      shaft.position.y = 1.45;
      group.add(shaft);

      const crystal = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.42, 0),
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          emissive: primary,
          emissiveIntensity: 1.5,
          roughness: 0.12,
          metalness: 0.8,
        })
      );
      crystal.position.y = 2.95;
      group.add(crystal);
      group.userData.crystal = crystal;

      // Subtle tactical turret range indicator on ground
      const rangeRing = new THREE.Mesh(
        new THREE.RingGeometry(4.55, 4.72, 42),
        new THREE.MeshBasicMaterial({
          color: primary,
          transparent: true,
          opacity: 0.24,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      rangeRing.rotation.x = -Math.PI / 2;
      rangeRing.position.y = 0.04;
      group.add(rangeRing);
    }

    const bar = createUnitBarSprite(isBlue ? '#22d3ee' : '#ff4d5a', isCore ? (isBlue ? 'TU NEXO' : 'NEXO RIVAL') : 'TORRE');
    bar.sprite.position.set(0, isCore ? 4.45 : 3.65, 0);
    group.add(bar.sprite);

    return { group, bar };
  }

  createHeroUnit({ heroId, side, name, isOwnedBonus = false }) {
    const hero = MLBB_HERO_MAP[heroId] || MLBB_HEROES[0];
    const mult = isOwnedBonus ? 1.15 : 1.0;
    const maxHp = Math.round(hero.combat.maxHp * mult);
    const root = new THREE.Group();
    const spawnX = side === 'blue' ? BLUE_CORE_X + 2.4 : RED_CORE_X - 2.4;
    root.position.set(spawnX, 0, 0);

    // Glowing team foot ring
    const ringColor = side === 'blue' ? 0x22e8a8 : 0xff4b5c;
    const footRing = new THREE.Mesh(
      new THREE.RingGeometry(0.62, 0.78, 32),
      new THREE.MeshBasicMaterial({
        color: ringColor,
        transparent: true,
        opacity: 0.82,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    footRing.rotation.x = -Math.PI / 2;
    footRing.position.y = 0.05;
    root.add(footRing);

    const modelPivot = new THREE.Group();
    root.add(modelPivot);

    const bar = createUnitBarSprite(side === 'blue' ? '#22e8a8' : '#ff4b5c', name);
    bar.sprite.position.set(0, 2.55, 0);
    root.add(bar.sprite);

    this.dynamicRoot.add(root);

    const unit = {
      id: `${side}-hero`,
      side,
      name,
      hero,
      isOwnedBonus,
      dmgMult: mult,
      root,
      modelPivot,
      bar,
      bones: null,
      rigType: hero.rigType || 'biped',
      x: spawnX,
      z: 0,
      yaw: side === 'blue' ? Math.PI / 2 : -Math.PI / 2,
      hp: maxHp,
      maxHp,
      shield: 0,
      alive: true,
      respawnTimer: 0,
      stunTimer: 0,
      basicCd: 0,
      s1Cd: 0,
      s2Cd: 0,
      ultCd: 0,
      regenCd: 0,
      anim: 'idle',
      animTimer: 0,
      animDur: 0.45,
      hitCount: 0,
    };
    bar.update(maxHp, maxHp, 0, name);

    loadMlbbHero3D(hero, { targetHeight: 1.72 * (hero.scale ? Math.min(1.12, hero.scale) : 1), rimStrength: 0.88 })
      .then(({ container, bones, rigType }) => {
        if (this.disposed) return;
        modelPivot.add(container);
        unit.bones = bones;
        unit.rigType = rigType;
      })
      .catch(() => {});

    return unit;
  }

  clearDynamicEntities() {
    while (this.dynamicRoot.children.length) {
      this.dynamicRoot.remove(this.dynamicRoot.children[0]);
    }
    this.entities = {
      player: null,
      enemy: null,
      turrets: [],
      cores: [],
      minions: [],
      projectiles: [],
      vfx: [],
    };
    if (this.floatLayer) this.floatLayer.innerHTML = '';
  }

  startMatch({
    myHeroId = 'jefe_supremo',
    myName = 'Tú',
    myOwnedBonus = false,
    enemyHeroId = 'cyborg_elf',
    enemyName = 'Campeón IA',
    mode = 'ai',
    side = 'blue',
    ws = null,
    targetParticipantId = null,
  }) {
    this.clearDynamicEntities();
    this.matchMode = mode;
    this.mySide = side;
    this.ws = ws;
    this.targetParticipantId = targetParticipantId;
    this.targetParticipantName = enemyName;
    this.ended = false;
    this.running = true;
    this.elapsed = 0;
    this.waveTimer = 2.2;
    this.firstBlood = false;
    this.kills = 0;
    this.deaths = 0;
    this.towersDestroyed = 0;

    // Build Turrets & Base Cores
    const turretDefs = [
      { side: 'blue', x: BLUE_TURRET_X, hp: 1650 },
      { side: 'red', x: RED_TURRET_X, hp: 1650 },
    ];
    for (const td of turretDefs) {
      const { group, bar } = this.buildTowerMesh(td.side, false);
      group.position.set(td.x, 0, 0);
      this.dynamicRoot.add(group);
      bar.update(td.hp, td.hp, 0, td.side === this.mySide ? 'TU TORRE' : 'TORRE RIVAL');
      this.entities.turrets.push({
        id: `${td.side}-turret`,
        side: td.side,
        x: td.x,
        z: 0,
        hp: td.hp,
        maxHp: td.hp,
        alive: true,
        atkCd: 0,
        range: 4.7,
        dmg: 115,
        group,
        bar,
      });
    }

    const coreDefs = [
      { side: 'blue', x: BLUE_CORE_X, hp: 2400 },
      { side: 'red', x: RED_CORE_X, hp: 2400 },
    ];
    for (const cd of coreDefs) {
      const { group, bar } = this.buildTowerMesh(cd.side, true);
      group.position.set(cd.x, 0, 0);
      this.dynamicRoot.add(group);
      bar.update(cd.hp, cd.hp, 0, cd.side === this.mySide ? 'TU ÁRBOL NEXO' : 'NEXO RIVAL');
      this.entities.cores.push({
        id: `${cd.side}-core`,
        side: cd.side,
        x: cd.x,
        z: 0,
        hp: cd.hp,
        maxHp: cd.hp,
        alive: true,
        atkCd: 0,
        range: 4.9,
        dmg: 145,
        group,
        bar,
      });
    }

    const enemySide = side === 'blue' ? 'red' : 'blue';
    this.entities.player = this.createHeroUnit({
      heroId: myHeroId,
      side,
      name: myName,
      isOwnedBonus: myOwnedBonus,
    });
    this.entities.enemy = this.createHeroUnit({
      heroId: enemyHeroId,
      side: enemySide,
      name: enemyName,
      isOwnedBonus: false,
    });

    this.showBanner(
      mode === 'pvp' ? `⚔️ ¡DUELO 1v1 EN VIVO VS ${enemyName.toUpperCase()}!` : `⚔️ ¡ARENA MOBA VS ${enemyName.toUpperCase()}!`,
      '#ffe066'
    );
    this.spawnMinionWave();
    this.resize();
  }

  spawnMinionWave() {
    for (const side of ['blue', 'red']) {
      const baseX = side === 'blue' ? BLUE_CORE_X + 2.0 : RED_CORE_X - 2.0;
      const isBlue = side === 'blue';
      const offsets = [-1.15, 0, 1.15];
      for (let i = 0; i < offsets.length; i++) {
        const g = new THREE.Group();
        const body = new THREE.Mesh(
          new THREE.CapsuleGeometry(0.24, 0.34, 4, 8),
          new THREE.MeshStandardMaterial({
            color: isBlue ? 0x10b981 : 0xdc2626,
            emissive: isBlue ? 0x065f46 : 0x7f1d1d,
            emissiveIntensity: 0.45,
            roughness: 0.45,
          })
        );
        body.position.y = 0.44;
        g.add(body);
        const hat = new THREE.Mesh(
          new THREE.ConeGeometry(0.24, 0.38, 7),
          new THREE.MeshStandardMaterial({ color: isBlue ? 0x38bdf8 : 0xfbbf24, roughness: 0.4 })
        );
        hat.position.y = 0.92;
        g.add(hat);

        const hpBar = new THREE.Mesh(
          new THREE.PlaneGeometry(0.7, 0.1),
          new THREE.MeshBasicMaterial({ color: isBlue ? 0x34d399 : 0xf87171, side: THREE.DoubleSide })
        );
        hpBar.position.y = 1.28;
        g.add(hpBar);

        const x = baseX + (isBlue ? i * 0.45 : -i * 0.45);
        const z = offsets[i];
        g.position.set(x, 0, z);
        this.dynamicRoot.add(g);

        this.entities.minions.push({
          id: `m-${side}-${Date.now()}-${i}`,
          side,
          x,
          z,
          hp: 260,
          maxHp: 260,
          alive: true,
          atkCd: 0,
          group: g,
          hpBar,
        });
      }
    }
  }

  setJoystick(x, z) {
    this.joy.x = Math.max(-1, Math.min(1, x));
    this.joy.z = Math.max(-1, Math.min(1, z));
  }

  bindKeyboard() {
    this._onKeyDown = (e) => {
      if (!this.running || this.ended) return;
      const k = e.key.toLowerCase();
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
        this.keys.add(k);
      } else if (k === ' ') {
        e.preventDefault();
        this.triggerSkill('basic');
      } else if (k === 'q' || k === '1') {
        this.triggerSkill('s1');
      } else if (k === 'e' || k === '2') {
        this.triggerSkill('s2');
      } else if (k === 'r' || k === '3') {
        this.triggerSkill('ult');
      } else if (k === 'f') {
        this.triggerSkill('regen');
      }
    };
    this._onKeyUp = (e) => {
      this.keys.delete(e.key.toLowerCase());
    };
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
  }

  getEnemyTargetsFor(side) {
    const list = [];
    const oppHero = side === this.entities.player?.side ? this.entities.enemy : this.entities.player;
    if (oppHero?.alive) list.push({ kind: 'hero', ref: oppHero });
    for (const m of this.entities.minions) {
      if (m.alive && m.side !== side) list.push({ kind: 'minion', ref: m });
    }
    for (const t of this.entities.turrets) {
      if (t.alive && t.side !== side) list.push({ kind: 'turret', ref: t });
    }
    // Core becomes targetable once enemy turret is down (or always if close)
    const enemyTurretUp = this.entities.turrets.some((t) => t.alive && t.side !== side);
    for (const c of this.entities.cores) {
      if (c.alive && c.side !== side && !enemyTurretUp) {
        list.push({ kind: 'core', ref: c });
      }
    }
    return list;
  }

  findNearestTarget(unit, maxRange, preferHero = true) {
    const targets = this.getEnemyTargetsFor(unit.side);
    let best = null;
    let bestScore = Infinity;
    for (const t of targets) {
      const dx = t.ref.x - unit.x;
      const dz = t.ref.z - unit.z;
      const d = Math.hypot(dx, dz);
      if (d <= maxRange) {
        const bias = preferHero && t.kind === 'hero' ? -1.4 : 0;
        if (d + bias < bestScore) {
          bestScore = d + bias;
          best = t;
        }
      }
    }
    return best;
  }

  triggerSkill(slot) {
    const p = this.entities.player;
    if (!this.running || this.ended || !p || !p.alive || p.stunTimer > 0) return false;
    return this.executeHeroAction(p, slot, true);
  }

  executeHeroAction(unit, slot, isLocal = false) {
    const hero = unit.hero;
    if (slot === 'regen') {
      if (unit.regenCd > 0) return false;
      unit.regenCd = 12;
      const heal = Math.round(unit.maxHp * 0.24);
      unit.hp = Math.min(unit.maxHp, unit.hp + heal);
      unit.bar.update(unit.hp, unit.maxHp, unit.shield, unit.name);
      this.spawnVfxRing(unit.x, unit.z, 2.2, 0x34d399, 0.65);
      this.spawnFloatingText(unit.x, 2.2, unit.z, `+${heal} HP`, '#5ef5a8');
      if (isLocal) {
        this.sound?.playGiftChime?.();
        this.sendWs({ type: 'skill', slot: 'regen', heal });
      }
      return true;
    }

    if (slot === 'basic') {
      if (unit.basicCd > 0) return false;
      const c = hero.combat;
      unit.basicCd = c.basicCd;
      unit.anim = 'attack';
      unit.animTimer = 0.001;
      unit.animDur = 0.34;
      unit.hitCount += 1;

      const target = this.findNearestTarget(unit, c.basicRange + 0.8, true);
      let dmg = Math.round(c.basicDmg * unit.dmgMult);
      let isCrit = false;
      if (hero.id === 'cyborg_elf' && unit.hitCount % 3 === 0) {
        dmg = Math.round(dmg * 1.45);
        isCrit = true;
      }
      if (hero.id === 'jefe_supremo') {
        dmg = Math.round(dmg * (1 + Math.min(5, unit.hitCount) * 0.06));
      }

      if (target) {
        unit.yaw = Math.atan2(target.ref.x - unit.x, target.ref.z - unit.z);
        if (hero.id === 'zombie_santa' && (target.kind === 'turret' || target.kind === 'core')) {
          dmg = Math.round(dmg * 1.25);
        }
        if (c.isRanged) {
          this.spawnProjectile(unit, target.ref.x, target.ref.z, c.projColor || hero.rimHex, dmg, isCrit, 1.0);
        } else {
          this.applyDamageToTarget(unit, target, dmg, isCrit, 0);
          this.spawnVfxRing(target.ref.x, target.ref.z, 1.4, hero.rimHex, 0.3);
        }
      } else {
        const fx = unit.x + Math.sin(unit.yaw) * 2.2;
        const fz = unit.z + Math.cos(unit.yaw) * 2.2;
        this.spawnVfxRing(fx, fz, 1.2, hero.rimHex, 0.28);
      }
      if (isLocal) {
        this.sound?.playSoftClick?.();
        this.sendWs({ type: 'skill', slot: 'basic' });
      }
      return true;
    }

    const sk = hero.skills[slot];
    if (!sk) return false;
    const cdKey = `${slot}Cd`;
    if (unit[cdKey] > 0) return false;

    unit[cdKey] = sk.cd;
    unit.anim = slot === 'ult' ? 'ult' : 'skill';
    unit.animTimer = 0.001;
    unit.animDur = slot === 'ult' ? 0.85 : 0.52;

    // Fairy passive heal on skill cast
    if (hero.id === 'battle_fairy') {
      unit.hp = Math.min(unit.maxHp, unit.hp + 55);
    }

    const target = this.findNearestTarget(unit, sk.range + 1.2, true);
    let tx = unit.x + Math.sin(unit.yaw) * Math.min(sk.range * 0.72, 3.8);
    let tz = unit.z + Math.cos(unit.yaw) * Math.min(sk.range * 0.72, 3.8);
    if (target) {
      tx = target.ref.x;
      tz = target.ref.z;
      unit.yaw = Math.atan2(tx - unit.x, tz - unit.z);
    }

    const dmg = Math.round(sk.dmg * unit.dmgMult);

    if (sk.shield) {
      unit.shield = Math.min(unit.maxHp * 0.5, unit.shield + sk.shield);
      this.spawnFloatingText(unit.x, 2.3, unit.z, `+${sk.shield} 🛡️`, '#7ae7ff');
    }
    if (sk.heal) {
      unit.hp = Math.min(unit.maxHp, unit.hp + sk.heal);
      this.spawnFloatingText(unit.x, 2.5, unit.z, `+${sk.heal} HP`, '#5ef5a8');
    }

    if (sk.type === 'dash_shield') {
      const dx = tx - unit.x;
      const dz = tz - unit.z;
      const dist = Math.min(3.8, Math.hypot(dx, dz) || 3.2);
      const nx = Math.sin(unit.yaw);
      const nz = Math.cos(unit.yaw);
      unit.x = Math.max(-LANE_HALF_X + 1, Math.min(LANE_HALF_X - 1, unit.x + nx * dist));
      unit.z = Math.max(-LANE_HALF_Z + 0.5, Math.min(LANE_HALF_Z - 0.5, unit.z + nz * dist));
      this.spawnVfxRing(unit.x, unit.z, sk.radius * 1.4, sk.color, 0.55);
      this.applyAreaDamage(unit, unit.x, unit.z, sk.radius, dmg, sk.stun || 0, false);
    } else if (sk.type === 'projectile_burst') {
      this.spawnProjectile(unit, tx, tz, sk.color, dmg, true, sk.radius);
      this.spawnVfxRing(unit.x, unit.z, 1.5, sk.color, 0.35);
    } else if (sk.type === 'nova_heal') {
      this.spawnVfxRing(unit.x, unit.z, sk.radius * 1.5, sk.color, 0.65);
      this.applyAreaDamage(unit, unit.x, unit.z, sk.radius, dmg, sk.stun || 0, false);
    } else if (sk.type === 'meteor_ult' || sk.type === 'orbital_ult') {
      this.spawnVfxPillar(tx, tz, sk.radius, sk.color, 1.05);
      this.spawnVfxRing(tx, tz, sk.radius * 1.8, sk.color, 0.9);
      this.applyAreaDamage(unit, tx, tz, sk.radius, dmg, sk.stun || 0, true);
      this.triggerShake(0.35, 0.42);
    } else {
      this.spawnVfxRing(tx, tz, sk.radius * 1.45, sk.color, 0.55);
      this.applyAreaDamage(unit, tx, tz, sk.radius, dmg, sk.stun || 0, false);
    }

    unit.bar.update(unit.hp, unit.maxHp, unit.shield, unit.name);
    if (isLocal) {
      this.sound?.playSparkle?.();
      this.sendWs({ type: 'skill', slot, tx, tz });
    }
    return true;
  }

  applyAreaDamage(attacker, cx, cz, radius, dmg, stunSec, isCrit) {
    const targets = this.getEnemyTargetsFor(attacker.side);
    for (const t of targets) {
      const d = Math.hypot(t.ref.x - cx, t.ref.z - cz);
      if (d <= radius + 0.65) {
        this.applyDamageToTarget(attacker, t, dmg, isCrit, stunSec);
      }
    }
  }

  applyDamageToTarget(attacker, target, rawDmg, isCrit = false, stunSec = 0) {
    const ref = target.ref;
    if (!ref || !ref.alive) return;

    let dmg = rawDmg;
    // Krampus passive finisher bonus
    if (attacker.hero?.id === 'elf_krampus' && ref.hp / ref.maxHp < 0.45) {
      dmg = Math.round(dmg * 1.3);
      isCrit = true;
    }
    // Dragon passive damage reduction
    if (target.kind === 'hero' && ref.hero?.id === 'fire_dragon') {
      dmg = Math.round(dmg * 0.8);
    }

    // Carnivore unicorn lifesteal
    if (attacker.hero?.id === 'carnivore_unicorn' && attacker.alive) {
      const ls = Math.round(dmg * 0.18);
      attacker.hp = Math.min(attacker.maxHp, attacker.hp + ls);
    }

    let remaining = dmg;
    if (ref.shield && ref.shield > 0) {
      const absorbed = Math.min(ref.shield, remaining);
      ref.shield -= absorbed;
      remaining -= absorbed;
    }
    ref.hp = Math.max(0, ref.hp - remaining);

    if (target.kind === 'hero') {
      if (stunSec > 0) {
        ref.stunTimer = Math.max(ref.stunTimer, stunSec);
        this.spawnFloatingText(ref.x, 2.75, ref.z, '⚡ ATURDIDO', '#fde047');
      }
      ref.bar.update(ref.hp, ref.maxHp, ref.shield, ref.name);
      this.spawnFloatingText(
        ref.x,
        2.15,
        ref.z,
        isCrit ? `💥 -${dmg}!` : `-${dmg}`,
        isCrit ? '#ffbe3b' : '#ff6b6b'
      );
      if (ref.hp <= 0) {
        ref.alive = false;
        ref.respawnTimer = 6.5;
        ref.root.visible = false;
        this.spawnVfxPillar(ref.x, ref.z, 2.2, 0xff453a, 0.85);
        this.triggerShake(0.28, 0.35);

        if (attacker.side === this.mySide) {
          this.kills += 1;
          if (!this.firstBlood) {
            this.firstBlood = true;
            this.showBanner(`🩸 ¡PRIMERA SANGRE! ${attacker.name.toUpperCase()}`, '#ff6b6b');
          } else {
            this.showBanner(`⚔️ ¡K.O.! ELIMINASTE A ${ref.name.toUpperCase()}`, '#ffd55e');
          }
        } else {
          this.deaths += 1;
          this.showBanner(`💀 TE ELIMINARON · REAPARECES EN 6s`, '#fb7185');
        }
      }
      return;
    }

    if (target.kind === 'minion') {
      ref.hpBar.scale.x = Math.max(0.01, ref.hp / ref.maxHp);
      if (ref.hp <= 0) {
        ref.alive = false;
        this.dynamicRoot.remove(ref.group);
      }
      return;
    }

    if (target.kind === 'turret' || target.kind === 'core') {
      ref.bar.update(ref.hp, ref.maxHp, 0, target.kind === 'core' ? (ref.side === this.mySide ? 'TU ÁRBOL NEXO' : 'NEXO RIVAL') : (ref.side === this.mySide ? 'TU TORRE' : 'TORRE RIVAL'));
      this.spawnFloatingText(ref.x, 3.0, ref.z, `-${dmg}`, '#ffa94d');
      if (ref.hp <= 0) {
        ref.alive = false;
        this.dynamicRoot.remove(ref.group);
        this.spawnVfxPillar(ref.x, ref.z, 3.2, 0xff7b26, 1.1);
        this.triggerShake(0.45, 0.55);

        if (target.kind === 'turret') {
          if (ref.side !== this.mySide) {
            this.towersDestroyed += 1;
            this.showBanner('🏰 ¡TORRE ENEMIGA DESTRUIDA! ¡ATACA EL NEXO!', '#fde047');
          } else {
            this.showBanner('⚠️ ¡TU TORRE HA CAÍDO! ¡DEFIENDE EL NEXO!', '#ff5a5a');
          }
        } else if (target.kind === 'core') {
          const won = ref.side !== this.mySide;
          this.finishMatch(won);
        }
      }
    }
  }

  finishMatch(won) {
    if (this.ended) return;
    this.ended = true;
    this.running = false;
    this.showBanner(won ? '🏆 ¡VICTORIA EN LA ARENA MOBA! +25 ❤️' : '💥 DERROTA · +10 ❤️ POR COMBATIR', won ? '#4ef59a' : '#ff7b7b');
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.sendWs({ type: 'match_end', winnerSide: won ? this.mySide : this.entities.enemy?.side });
    }
    this.onMatchEnd({
      won,
      kills: this.kills,
      deaths: this.deaths,
      towersDestroyed: this.towersDestroyed,
      heroId: this.entities.player?.hero?.id || 'elf_noel',
      enemyName: this.targetParticipantName,
      targetParticipantId: this.targetParticipantId,
      mode: this.matchMode,
    });
  }

  spawnProjectile(attacker, tx, tz, colorHex, dmg, isCrit, splashRadius = 1.0) {
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.28, 10, 10),
      new THREE.MeshBasicMaterial({ color: colorHex })
    );
    mesh.position.set(attacker.x, 1.15, attacker.z);
    this.dynamicRoot.add(mesh);

    const dx = tx - attacker.x;
    const dz = tz - attacker.z;
    const len = Math.hypot(dx, dz) || 1;
    this.entities.projectiles.push({
      attacker,
      mesh,
      x: attacker.x,
      z: attacker.z,
      vx: (dx / len) * 16.5,
      vz: (dz / len) * 16.5,
      life: 0.72,
      dmg,
      isCrit,
      splashRadius,
      colorHex,
    });
  }

  spawnVfxRing(x, z, maxScale, colorHex, maxAge = 0.5) {
    const mesh = new THREE.Mesh(
      new THREE.RingGeometry(0.24, 0.42, 28),
      new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.08, z);
    this.dynamicRoot.add(mesh);
    this.entities.vfx.push({ mesh, age: 0, maxAge, maxScale, kind: 'ring' });
  }

  spawnVfxPillar(x, z, radius, colorHex, maxAge = 0.95) {
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.35, radius * 0.85, 5.2, 18, 1, true),
      new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.65,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    mesh.position.set(x, 2.6, z);
    this.dynamicRoot.add(mesh);
    this.entities.vfx.push({ mesh, age: 0, maxAge, maxScale: 1.4, kind: 'pillar' });
  }

  spawnFloatingText(wx, wy, wz, text, color = '#fff') {
    if (!this.floatLayer) return;
    const v = new THREE.Vector3(wx, wy, wz).project(this.camera);
    if (v.z > 1) return;
    const rect = this.canvas.getBoundingClientRect();
    const sx = ((v.x + 1) / 2) * rect.width;
    const sy = ((-v.y + 1) / 2) * rect.height;
    const el = document.createElement('div');
    el.className = 'moba-dmg-pop';
    el.textContent = text;
    el.style.left = `${Math.round(sx)}px`;
    el.style.top = `${Math.round(sy)}px`;
    el.style.color = color;
    this.floatLayer.appendChild(el);
    setTimeout(() => el.remove(), 820);
  }

  showBanner(text, color = '#ffe066') {
    if (!this.bannerEl) return;
    this.bannerEl.textContent = text;
    this.bannerEl.style.color = color;
    this.bannerEl.hidden = false;
    this.bannerEl.classList.remove('is-pop');
    void this.bannerEl.offsetWidth;
    this.bannerEl.classList.add('is-pop');
    clearTimeout(this._bannerTimeout);
    this._bannerTimeout = setTimeout(() => {
      if (this.bannerEl) this.bannerEl.hidden = true;
    }, 2800);
  }

  triggerShake(dur, amp) {
    this.shakeTime = Math.max(this.shakeTime, dur);
    this.shakeAmp = Math.max(this.shakeAmp, amp);
  }

  sendWs(payload) {
    if (this.matchMode !== 'pvp' || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    try {
      this.ws.send(JSON.stringify(payload));
    } catch {}
  }

  handleRemoteMessage(msg) {
    const enemy = this.entities.enemy;
    if (!enemy || !msg) return;
    if (msg.type === 'state') {
      enemy.x += (msg.x - enemy.x) * 0.45;
      enemy.z += (msg.z - enemy.z) * 0.45;
      enemy.yaw = msg.yaw ?? enemy.yaw;
      if (typeof msg.hp === 'number' && enemy.alive) {
        enemy.hp = Math.min(enemy.maxHp, msg.hp);
        enemy.bar.update(enemy.hp, enemy.maxHp, enemy.shield, enemy.name);
      }
      if (msg.anim && enemy.animTimer <= 0) enemy.anim = msg.anim;
    } else if (msg.type === 'skill' && enemy.alive) {
      this.executeHeroAction(enemy, msg.slot, false);
    } else if (msg.type === 'match_end') {
      this.finishMatch(msg.winnerSide === this.mySide);
    }
  }

  updateAiHero(ai, dt) {
    if (!ai || !ai.alive || ai.stunTimer > 0) return;
    const isBlue = ai.side === 'blue';
    const homeX = isBlue ? BLUE_CORE_X + 1.8 : RED_CORE_X - 1.8;
    const dirToEnemy = isBlue ? 1 : -1;

    // Retreat to fountain if HP < 24%
    if (ai.hp / ai.maxHp < 0.24) {
      if (ai.regenCd <= 0) this.executeHeroAction(ai, 'regen', false);
      const dx = homeX - ai.x;
      const d = Math.abs(dx);
      if (d > 1.2) {
        ai.x += Math.sign(dx) * ai.hero.combat.moveSpeed * 0.92 * dt;
        ai.yaw = Math.atan2(Math.sign(dx), 0);
        ai.anim = 'run';
      } else {
        ai.hp = Math.min(ai.maxHp, ai.hp + 130 * dt);
        ai.bar.update(ai.hp, ai.maxHp, ai.shield, ai.name);
        ai.anim = 'idle';
      }
      return;
    }

    const target = this.findNearestTarget(ai, 14, true);
    if (!target) {
      ai.x = Math.max(-LANE_HALF_X + 1, Math.min(LANE_HALF_X - 1, ai.x + dirToEnemy * ai.hero.combat.moveSpeed * 0.72 * dt));
      ai.yaw = Math.atan2(dirToEnemy, 0);
      ai.anim = 'run';
      return;
    }

    const dx = target.ref.x - ai.x;
    const dz = target.ref.z - ai.z;
    const dist = Math.hypot(dx, dz) || 0.01;
    ai.yaw = Math.atan2(dx, dz);

    // Smart skill usage
    if (target.kind === 'hero' && ai.ultCd <= 0 && dist <= ai.hero.skills.ult.range) {
      this.executeHeroAction(ai, 'ult', false);
      return;
    }
    if (ai.s1Cd <= 0 && dist <= ai.hero.skills.s1.range) {
      this.executeHeroAction(ai, 's1', false);
      return;
    }
    if (ai.s2Cd <= 0 && dist <= ai.hero.skills.s2.range) {
      this.executeHeroAction(ai, 's2', false);
      return;
    }

    const desiredRange = ai.hero.combat.basicRange * 0.88;
    if (dist > desiredRange) {
      const spd = ai.hero.combat.moveSpeed * 0.86;
      ai.x = Math.max(-LANE_HALF_X + 1, Math.min(LANE_HALF_X - 1, ai.x + (dx / dist) * spd * dt));
      ai.z = Math.max(-LANE_HALF_Z + 0.5, Math.min(LANE_HALF_Z - 0.5, ai.z + (dz / dist) * spd * dt));
      if (ai.animTimer <= 0) ai.anim = 'run';
    } else {
      if (ai.basicCd <= 0) this.executeHeroAction(ai, 'basic', false);
      else if (ai.animTimer <= 0) ai.anim = 'idle';
    }
  }

  updateMinionsAndTowers(dt) {
    // Minions march & clash
    for (const m of this.entities.minions) {
      if (!m.alive) continue;
      m.atkCd = Math.max(0, m.atkCd - dt);
      const target = this.findNearestTarget(m, 3.2, false);
      if (target) {
        const dx = target.ref.x - m.x;
        const dz = target.ref.z - m.z;
        const d = Math.hypot(dx, dz) || 0.01;
        if (d > 1.35) {
          m.x += (dx / d) * 2.55 * dt;
          m.z += (dz / d) * 2.55 * dt;
        } else if (m.atkCd <= 0) {
          m.atkCd = 1.05;
          this.applyDamageToTarget(m, target, 34, false, 0);
        }
      } else {
        const dir = m.side === 'blue' ? 1 : -1;
        m.x = Math.max(-LANE_HALF_X + 1.5, Math.min(LANE_HALF_X - 1.5, m.x + dir * 2.55 * dt));
        m.z += (0 - m.z) * dt * 0.4;
      }
      m.group.position.set(m.x, Math.abs(Math.sin(this.elapsed * 8 + m.x)) * 0.08, m.z);
    }

    // Turrets & Cores shoot enemies in range (prioritizing minions first like real MOBA!)
    for (const structure of [...this.entities.turrets, ...this.entities.cores]) {
      if (!structure.alive) continue;
      if (structure.group.userData.crystal) {
        structure.group.userData.crystal.rotation.y += dt * 1.6;
        structure.group.userData.crystal.position.y += Math.sin(this.elapsed * 3) * 0.002;
      }
      structure.atkCd = Math.max(0, structure.atkCd - dt);
      if (structure.atkCd <= 0) {
        const target = this.findNearestTarget(structure, structure.range, false);
        if (target) {
          structure.atkCd = 1.15;
          const col = structure.side === 'blue' ? 0x22d3ee : 0xff4d5a;
          this.spawnProjectile(
            { side: structure.side, x: structure.x, z: structure.z, hero: null, alive: true },
            target.ref.x,
            target.ref.z,
            col,
            structure.dmg,
            false,
            0.9
          );
        }
      }
    }
  }

  drawMinimap() {
    if (!this.minimapCanvas) return;
    const ctx = this.minimapCanvas.getContext('2d');
    const w = this.minimapCanvas.width;
    const h = this.minimapCanvas.height;
    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = 'rgba(8, 16, 30, 0.85)';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(255, 214, 122, 0.45)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, w - 2, h - 2);

    const mapX = (wx) => ((wx + LANE_HALF_X + 1.5) / (LANE_HALF_X * 2 + 3)) * w;
    const mapZ = (wz) => ((wz + LANE_HALF_Z + 1) / (LANE_HALF_Z * 2 + 2)) * h;

    // Lane bar
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(8, h * 0.25, w - 16, h * 0.5);

    // Minions
    for (const m of this.entities.minions) {
      if (!m.alive) continue;
      ctx.fillStyle = m.side === this.mySide ? '#34d399' : '#fb7185';
      ctx.fillRect(mapX(m.x) - 1.5, mapZ(m.z) - 1.5, 3, 3);
    }

    // Turrets & Cores
    for (const t of this.entities.turrets) {
      if (!t.alive) continue;
      ctx.fillStyle = t.side === this.mySide ? '#22d3ee' : '#ff4d5a';
      ctx.fillRect(mapX(t.x) - 4, mapZ(t.z) - 4, 8, 8);
    }
    for (const c of this.entities.cores) {
      if (!c.alive) continue;
      ctx.fillStyle = c.side === this.mySide ? '#38f4ff' : '#ff2e4d';
      ctx.beginPath();
      ctx.arc(mapX(c.x), mapZ(c.z), 6, 0, Math.PI * 2);
      ctx.fill();
    }

    // Heroes
    for (const heroU of [this.entities.enemy, this.entities.player]) {
      if (!heroU || !heroU.alive) continue;
      ctx.fillStyle = heroU === this.entities.player ? '#fde047' : '#ff5a5a';
      ctx.beginPath();
      ctx.arc(mapX(heroU.x), mapZ(heroU.z), 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }

  resize() {
    if (this.disposed || !this.canvas) return;
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(280, Math.floor(rect.width || this.canvas.clientWidth || 640));
    const h = Math.max(220, Math.floor(rect.height || this.canvas.clientHeight || 360));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  renderFrame(nowMs) {
    if (this.disposed) return;
    const dt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastFrameMs) / 1000));
    this.lastFrameMs = nowMs;

    const rect = this.canvas.getBoundingClientRect();
    if (rect.width > 40 && Math.abs(rect.width - this.canvas.width / this.renderer.getPixelRatio()) > 4) {
      this.resize();
    }

    if (this.running && !this.ended) {
      this.elapsed += dt;

      // Spawn waves every 16s
      this.waveTimer -= dt;
      if (this.waveTimer <= 0) {
        this.waveTimer = 16;
        if (this.entities.minions.filter((m) => m.alive).length < 18) {
          this.spawnMinionWave();
        }
      }

      // Tick cooldowns, respawn, passive regen for both heroes
      for (const h of [this.entities.player, this.entities.enemy]) {
        if (!h) continue;
        h.basicCd = Math.max(0, h.basicCd - dt);
        h.s1Cd = Math.max(0, h.s1Cd - dt);
        h.s2Cd = Math.max(0, h.s2Cd - dt);
        h.ultCd = Math.max(0, h.ultCd - dt);
        h.regenCd = Math.max(0, h.regenCd - dt);
        h.stunTimer = Math.max(0, h.stunTimer - dt);

        if (!h.alive) {
          h.respawnTimer -= dt;
          if (h.respawnTimer <= 0) {
            h.alive = true;
            h.hp = h.maxHp;
            h.shield = 0;
            h.x = h.side === 'blue' ? BLUE_CORE_X + 2.4 : RED_CORE_X - 2.4;
            h.z = 0;
            h.root.visible = true;
            h.bar.update(h.hp, h.maxHp, 0, h.name);
            this.spawnVfxRing(h.x, h.z, 2.5, 0x38f4ff, 0.7);
          }
          continue;
        }

        // Zombie Reindeer passive HP regen + fountain healing near own base
        const ownCoreX = h.side === 'blue' ? BLUE_CORE_X : RED_CORE_X;
        const nearFountain = Math.abs(h.x - ownCoreX) < 3.4;
        const passiveRegen = (h.hero.id === 'zombie_reindeer' ? 22 : 4) + (nearFountain ? 95 : 0);
        if (h.hp < h.maxHp) {
          h.hp = Math.min(h.maxHp, h.hp + passiveRegen * dt);
          h.bar.update(h.hp, h.maxHp, h.shield, h.name);
        }
      }

      // Local player movement from joystick OR WASD
      const p = this.entities.player;
      if (p && p.alive && p.stunTimer <= 0) {
        let mx = this.joy.x;
        let mz = this.joy.z;
        if (this.keys.has('a') || this.keys.has('arrowleft')) mx -= 1;
        if (this.keys.has('d') || this.keys.has('arrowright')) mx += 1;
        if (this.keys.has('w') || this.keys.has('arrowup')) mz -= 1;
        if (this.keys.has('s') || this.keys.has('arrowdown')) mz += 1;
        const mag = Math.hypot(mx, mz);
        if (mag > 0.08) {
          const nx = mx / Math.max(1, mag);
          const nz = mz / Math.max(1, mag);
          const spd = p.hero.combat.moveSpeed;
          p.x = Math.max(-LANE_HALF_X + 0.8, Math.min(LANE_HALF_X - 0.8, p.x + nx * spd * dt));
          p.z = Math.max(-LANE_HALF_Z + 0.5, Math.min(LANE_HALF_Z - 0.5, p.z + nz * spd * dt));
          p.yaw = Math.atan2(nx, nz);
          if (p.animTimer <= 0) p.anim = 'run';
        } else if (p.animTimer <= 0) {
          p.anim = 'idle';
        }
      }

      // Enemy AI update (when in AI mode)
      if (this.matchMode === 'ai') {
        this.updateAiHero(this.entities.enemy, dt);
      }

      // Sync local hero over WebSocket at ~18Hz in PvP mode
      if (this.matchMode === 'pvp' && p && nowMs - this.lastWsSend > 55) {
        this.lastWsSend = nowMs;
        this.sendWs({ type: 'state', x: p.x, z: p.z, yaw: p.yaw, hp: p.hp, anim: p.anim });
      }

      this.updateMinionsAndTowers(dt);

      // Update projectiles
      for (let i = this.entities.projectiles.length - 1; i >= 0; i--) {
        const pr = this.entities.projectiles[i];
        pr.life -= dt;
        pr.x += pr.vx * dt;
        pr.z += pr.vz * dt;
        pr.mesh.position.set(pr.x, 1.15, pr.z);

        let hit = false;
        const targets = this.getEnemyTargetsFor(pr.attacker.side);
        for (const t of targets) {
          if (Math.hypot(t.ref.x - pr.x, t.ref.z - pr.z) < 1.05) {
            if (pr.splashRadius > 1.2) {
              this.applyAreaDamage(pr.attacker, pr.x, pr.z, pr.splashRadius, pr.dmg, 0, pr.isCrit);
            } else {
              this.applyDamageToTarget(pr.attacker, t, pr.dmg, pr.isCrit, 0);
            }
            this.spawnVfxRing(pr.x, pr.z, Math.max(1.2, pr.splashRadius), pr.colorHex, 0.35);
            hit = true;
            break;
          }
        }
        if (hit || pr.life <= 0) {
          this.dynamicRoot.remove(pr.mesh);
          pr.mesh.geometry?.dispose?.();
          pr.mesh.material?.dispose?.();
          this.entities.projectiles.splice(i, 1);
        }
      }

      // Update VFX
      for (let i = this.entities.vfx.length - 1; i >= 0; i--) {
        const v = this.entities.vfx[i];
        v.age += dt;
        const t = v.age / v.maxAge;
        if (t >= 1) {
          this.dynamicRoot.remove(v.mesh);
          v.mesh.geometry?.dispose?.();
          v.mesh.material?.dispose?.();
          this.entities.vfx.splice(i, 1);
          continue;
        }
        if (v.kind === 'ring') {
          const sc = 1 + t * v.maxScale;
          v.mesh.scale.set(sc, sc, 1);
          v.mesh.material.opacity = (1 - t) * 0.9;
        } else {
          v.mesh.rotation.y += dt * 6;
          v.mesh.scale.set(1 + t * 0.45, 1, 1 + t * 0.45);
          v.mesh.material.opacity = (1 - t) * 0.65;
        }
      }

      // Update 3D hero transforms & 8-bone skeletal animations
      for (const h of [this.entities.player, this.entities.enemy]) {
        if (!h || !h.alive) continue;
        h.root.position.set(h.x, 0, h.z);
        h.modelPivot.rotation.y = h.yaw;
        let prog = 0;
        if (h.animTimer > 0) {
          h.animTimer += dt;
          prog = Math.min(1, h.animTimer / h.animDur);
          if (h.animTimer >= h.animDur) {
            h.animTimer = 0;
            h.anim = 'idle';
          }
        }
        const st = h.stunTimer > 0 ? 'stun' : h.anim;
        if (h.bones) animateHeroBones(h.bones, h.rigType, st, this.elapsed, prog);
      }

      // Camera smooth follow on player hero with optional impact shake
      if (p) {
        const targetCamX = Math.max(-11.5, Math.min(11.5, p.x * 0.82));
        const targetCamZ = 10.6 + p.z * 0.35;
        let sx = 0;
        let sy = 0;
        if (this.shakeTime > 0) {
          this.shakeTime = Math.max(0, this.shakeTime - dt);
          sx = (Math.random() - 0.5) * this.shakeAmp;
          sy = (Math.random() - 0.5) * this.shakeAmp;
        }
        this.camera.position.x += (targetCamX - this.camera.position.x) * Math.min(1, dt * 6) + sx;
        this.camera.position.y += (10.8 - this.camera.position.y) * Math.min(1, dt * 6) + sy;
        this.camera.position.z += (targetCamZ - this.camera.position.z) * Math.min(1, dt * 6);
        this.camera.lookAt(this.camera.position.x * 0.92, 0.8, p.z * 0.35);
      }

      // Notify HUD at ~15fps
      if (!this._lastHudAt || nowMs - this._lastHudAt > 65) {
        this._lastHudAt = nowMs;
        this.drawMinimap();
        if (p) {
          this.onHudUpdate({
            hp: Math.ceil(p.hp),
            maxHp: p.maxHp,
            shield: Math.ceil(p.shield),
            alive: p.alive,
            respawn: Math.ceil(p.respawnTimer),
            s1Cd: p.s1Cd,
            s1Max: p.hero.skills.s1.cd,
            s2Cd: p.s2Cd,
            s2Max: p.hero.skills.s2.cd,
            ultCd: p.ultCd,
            ultMax: p.hero.skills.ult.cd,
            regenCd: p.regenCd,
            kills: this.kills,
            deaths: this.deaths,
            elapsed: this.elapsed,
            myCoreHp: this.entities.cores.find((c) => c.side === this.mySide)?.hp || 0,
            enemyCoreHp: this.entities.cores.find((c) => c.side !== this.mySide)?.hp || 0,
          });
        }
      }
    }

    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.disposed = true;
    this.running = false;
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    this.envTex?.dispose?.();
    this.glowTex?.dispose?.();
    this.renderer.dispose();
  }
}
