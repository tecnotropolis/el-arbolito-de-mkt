import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createGlowTexture } from '../scene/textures.js';

const WORLD_SPAN_X = 30;
const WORLD_SPAN_Z = 18;

const texLoader = new THREE.TextureLoader();
const texCache = new Map();

function getCachedTexture(url) {
  if (!texCache.has(url)) {
    const tex = texLoader.load(url);
    tex.colorSpace = THREE.SRGBColorSpace;
    texCache.set(url, tex);
  }
  return texCache.get(url);
}

function createNameplateTexture(name, hp, level, isMe, isSelected, conqueredBy) {
  const c = document.createElement('canvas');
  c.width = 320;
  c.height = 104;
  const ctx = c.getContext('2d');

  // Rounded dark glass banner
  ctx.fillStyle = isSelected
    ? 'rgba(34, 18, 10, 0.92)'
    : isMe
      ? 'rgba(14, 42, 34, 0.9)'
      : 'rgba(12, 20, 34, 0.86)';
  ctx.strokeStyle = isSelected ? '#ffd86b' : isMe ? '#59f2a8' : 'rgba(255,255,255,0.32)';
  ctx.lineWidth = isSelected ? 4 : 2.5;
  ctx.beginPath();
  ctx.roundRect(8, 8, 304, 88, 18);
  ctx.fill();
  ctx.stroke();

  // Level badge pill
  ctx.fillStyle = isMe ? '#1f8a5b' : '#b8322a';
  ctx.beginPath();
  ctx.roundRect(18, 18, 56, 30, 10);
  ctx.fill();
  ctx.fillStyle = '#fff8e2';
  ctx.font = '800 17px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`Nv.${level}`, 46, 33);

  // Player name
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 22px Inter, sans-serif';
  ctx.textAlign = 'left';
  const label = (hp === 0 ? '🔥 ' : conqueredBy ? '🚩 ' : '') + String(name || 'Reino').slice(0, 15);
  ctx.fillText(label, 84, 34);

  // HP Bar track + fill
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.beginPath();
  ctx.roundRect(18, 58, 284, 24, 10);
  ctx.fill();

  const pct = Math.max(0, Math.min(100, hp)) / 100;
  const barGrad = ctx.createLinearGradient(18, 0, 302, 0);
  if (hp > 60) {
    barGrad.addColorStop(0, '#2dd47e');
    barGrad.addColorStop(1, '#7cf7a6');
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
    ctx.roundRect(18, 58, Math.max(16, 284 * pct), 24, 10);
    ctx.fill();
  }

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 15px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(hp === 0 ? '0% HP · EN LLAMAS' : `${hp}% HP`, 160, 71);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCalloutTexture(text, isWin) {
  const c = document.createElement('canvas');
  c.width = 420;
  c.height = 96;
  const ctx = c.getContext('2d');
  ctx.fillStyle = isWin ? 'rgba(130, 22, 16, 0.92)' : 'rgba(18, 66, 98, 0.92)';
  ctx.strokeStyle = isWin ? '#ffd468' : '#7ae7ff';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(8, 10, 404, 76, 18);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 24px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 210, 48);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * True Interactive 3D Three.js Christmas Battle Kingdom Map:
 * - Sculpted 3D mountain-valley winter terrain + shimmering turquoise water bay
 * - Interactive 3D OrbitControls (360° rotate, 3D tilt, pan, zoom, raycast click castles)
 * - Detailed 3D fortresses + glowing Christmas trees + rotating emerald shields + burning flames at 0% HP
 * - Multi-wave realistic 3D invasion battles featuring Zombie Santa Bazooka hordes, Carnivorous Unicorns,
 *   Fire Dragons, Rocket Biplanes, Siege Troops, Poop Elves, and Defender Anti-Air/Ground flak counter-fire!
 */
export class BattleMap3D {
  constructor(canvas, { onSelectTerritory, onCoordsChange } = {}) {
    this.canvas = canvas;
    this.onSelectTerritory = onSelectTerritory || (() => {});
    this.onCoordsChange = onCoordsChange || (() => {});

    this.isMobile = window.matchMedia('(max-width: 780px)').matches;
    this.glowTex = createGlowTexture();
    this.territories = new Map(); // id -> { group, pos, hitMesh, shield, fireGroup, labelSprite, metaKey }
    this.layoutCoords = new Map();
    this.selectedId = null;
    this.meId = null;
    this.activeBattle = null;
    this.battleFxGroup = new THREE.Group();
    this.kingdomsGroup = new THREE.Group();
    this.ambientGroup = new THREE.Group();
    this.marchArcGroup = new THREE.Group();

    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.pointerDown = { x: 0, y: 0 };
    this.autoOrbit = false;
    this.cameraGoalPos = null;
    this.cameraGoalTarget = null;
    this.shakeTime = 0;

    this.initScene();
    this.buildTerrain();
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
    this.renderer.toneMappingExposure = 1.08;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x162b46);
    this.scene.fog = new THREE.FogExp2(0x1a3556, 0.017);

    this.camera = new THREE.PerspectiveCamera(44, 16 / 9, 0.2, 140);
    this.camera.position.set(0, 15.5, 19.5);

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.enablePan = true;
    this.controls.screenSpacePanning = false;
    this.controls.minDistance = 8.5;
    this.controls.maxDistance = 36;
    this.controls.minPolarAngle = Math.PI * 0.14;
    this.controls.maxPolarAngle = Math.PI * 0.43;
    this.controls.target.set(0, 0.4, 0);

    const hemi = new THREE.HemisphereLight(0xd9eeff, 0x2c4a38, 1.15);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff1d2, 2.05);
    sun.position.set(14, 24, 12);
    this.scene.add(sun);

    const rim = new THREE.DirectionalLight(0x70c6ff, 0.75);
    rim.position.set(-16, 12, -14);
    this.scene.add(rim);

    this.scene.add(this.kingdomsGroup);
    this.scene.add(this.ambientGroup);
    this.scene.add(this.marchArcGroup);
    this.scene.add(this.battleFxGroup);
  }

  buildTerrain() {
    // 1. Sculpted 3D Relief Island Terrain textured with painterly Lords Mobile Kingdom Map!
    const geo = new THREE.PlaneGeometry(WORLD_SPAN_X + 10, WORLD_SPAN_Z + 10, 64, 42);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const edgeX = Math.max(0, (Math.abs(x) - 12.2) / 6.5);
      const edgeZ = Math.max(0, (Math.abs(z) - 7.4) / 5.5);
      const ridge = Math.pow(Math.max(edgeX, edgeZ), 1.8) * 3.2;
      const rolling = Math.sin(x * 0.32) * Math.cos(z * 0.36) * 0.24;
      pos.setY(i, ridge + rolling);
    }
    geo.computeVertexNormals();

    const mapTex = getCachedTexture('./battle/kingdom_map_bg.jpg');
    const terrainMat = new THREE.MeshStandardMaterial({
      map: mapTex,
      roughness: 0.88,
      metalness: 0.04,
    });
    const terrain = new THREE.Mesh(geo, terrainMat);
    terrain.position.y = -0.15;
    this.scene.add(terrain);

    // 2. Decorative 3D Snow-Capped Mountain Peaks framing the Kingdom Horizon!
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x4b5c70, roughness: 0.9 });
    const snowMat = new THREE.MeshStandardMaterial({ color: 0xf0f6ff, roughness: 0.82 });
    const peakSpots = [
      [-15.5, -9.8, 3.8],
      [-10.2, -10.8, 4.4],
      [-2.5, -11.4, 3.6],
      [6.4, -11.2, 4.6],
      [14.8, -10.2, 4.0],
      [-16.4, 2.2, 3.3],
      [16.6, 1.5, 3.5],
    ];
    peakSpots.forEach(([px, pz, h]) => {
      const peak = new THREE.Group();
      const cone = new THREE.Mesh(new THREE.ConeGeometry(h * 0.72, h, 7), rockMat);
      cone.position.y = h * 0.5;
      peak.add(cone);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(h * 0.36, h * 0.48, 7), snowMat);
      cap.position.y = h * 0.78;
      peak.add(cap);
      peak.position.set(px, 0.2, pz);
      this.ambientGroup.add(peak);
    });

    // 3. Roaming 3D Frost Boss Dragons circling above the mountain ridges!
    this.ambientDragons = [];
    const bossTex = getCachedTexture('./battle/boss_dragon.png');
    for (let i = 0; i < 2; i++) {
      const spr = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: bossTex, transparent: true, depthWrite: false })
      );
      spr.scale.set(2.8, 2.2, 1);
      this.ambientGroup.add(spr);
      this.ambientDragons.push({
        sprite: spr,
        cx: i === 0 ? -7.5 : 8.2,
        cz: i === 0 ? -5.2 : 3.6,
        rx: 3.4,
        rz: 2.2,
        phase: i * Math.PI,
      });
    }

    // 4. Subtle drifting snow particles across the 3D battlefield!
    const pCount = this.isMobile ? 80 : 150;
    const pPos = new Float32Array(pCount * 3);
    for (let i = 0; i < pCount; i++) {
      pPos[i * 3] = (Math.random() - 0.5) * 34;
      pPos[i * 3 + 1] = Math.random() * 11 + 0.5;
      pPos[i * 3 + 2] = (Math.random() - 0.5) * 22;
    }
    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
    this.snowPoints = new THREE.Points(
      snowGeo,
      new THREE.PointsMaterial({
        map: this.glowTex,
        color: 0xffffff,
        size: 0.26,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.scene.add(this.snowPoints);
  }

  bindEvents() {
    this.canvas.addEventListener('pointerdown', (ev) => {
      this.pointerDown = { x: ev.clientX, y: ev.clientY };
      this.cameraGoalPos = null;
      this.cameraGoalTarget = null;
    });
    this.canvas.addEventListener('pointerup', (ev) => {
      const dist = Math.hypot(ev.clientX - this.pointerDown.x, ev.clientY - this.pointerDown.y);
      if (dist > 8) return;
      const rect = this.canvas.getBoundingClientRect();
      this.pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      this.raycaster.setFromCamera(this.pointer, this.camera);
      const hitMeshes = [];
      this.territories.forEach((t) => hitMeshes.push(t.hitMesh));
      const hits = this.raycaster.intersectObjects(hitMeshes, false);
      if (hits.length > 0) {
        const id = hits[0].object.userData.territoryId;
        if (id) {
          this.onSelectTerritory(id);
          this.focusTerritory(id);
        }
      }
    });
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(10, Math.floor(rect.width));
    const h = Math.max(10, Math.floor(rect.height));
    if (this._lastW === w && this._lastH === h) return;
    this._lastW = w;
    this._lastH = h;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  zoomBy(factor) {
    this.cameraGoalPos = null;
    const offset = this.camera.position.clone().sub(this.controls.target);
    const nextLen = THREE.MathUtils.clamp(offset.length() * factor, 8.5, 35);
    offset.setLength(nextLen);
    this.camera.position.copy(this.controls.target).add(offset);
  }

  toggleAutoOrbit() {
    this.autoOrbit = !this.autoOrbit;
    return this.autoOrbit;
  }

  resetView() {
    this.cameraGoalTarget = new THREE.Vector3(0, 0.4, 0);
    this.cameraGoalPos = new THREE.Vector3(0, 15.5, 19.5);
  }

  focusTerritory(id) {
    const t = this.territories.get(id);
    if (!t) return;
    this.cameraGoalTarget = new THREE.Vector3(t.pos.x, 0.6, t.pos.z);
    this.cameraGoalPos = new THREE.Vector3(t.pos.x + 2.5, 9.8, t.pos.z + 11.5);
  }

  /**
   * Computes scenic deterministic 3D coordinates for every participant kingdom across the island.
   */
  computePositions(participants) {
    const n = participants.length;
    const map = new Map();
    if (n === 0) return map;
    if (n === 1) {
      map.set(participants[0].id, new THREE.Vector3(0, 0.12, 0));
      return map;
    }
    const cols = Math.min(5, Math.max(3, Math.ceil(Math.sqrt(n * 1.45))));
    const rows = Math.ceil(n / cols);
    const padX = 2.6;
    const padZ = 2.4;
    const spanX = WORLD_SPAN_X - padX * 2;
    const spanZ = WORLD_SPAN_Z - padZ * 2;

    participants.forEach((p, idx) => {
      const r = Math.floor(idx / cols);
      const c = idx % cols;
      const inRow = r === rows - 1 ? n - r * cols : cols;
      const fracX = inRow === 1 ? 0.5 : c / (inRow - 1);
      const fracZ = rows === 1 ? 0.5 : r / (rows - 1);
      const jitterX = Math.sin(idx * 2.7 + 0.5) * 0.7;
      const jitterZ = Math.cos(idx * 3.1 + 1.2) * 0.55;
      const x = -spanX / 2 + fracX * spanX + jitterX;
      const z = -spanZ / 2 + fracZ * spanZ + jitterZ;
      map.set(p.id, new THREE.Vector3(x, 0.14, z));
    });
    return map;
  }

  buildCastleMesh(isMe, hp) {
    const g = new THREE.Group();
    const stoneMat = new THREE.MeshStandardMaterial({
      color: hp === 0 ? 0x3b3536 : 0xc8ccd6,
      roughness: 0.78,
      metalness: 0.12,
    });
    const roofMat = new THREE.MeshStandardMaterial({
      color: isMe ? 0x1c7d55 : 0x99252d,
      roughness: 0.42,
      metalness: 0.2,
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xf4cc68,
      metalness: 0.85,
      roughness: 0.25,
    });

    // Raised fortified stone bastion plateau
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.48, 1.72, 0.34, 8), stoneMat);
    base.position.y = 0.17;
    g.add(base);

    // 4 Corner watchtowers with pointed festive spires
    [
      [-0.86, -0.78],
      [0.86, -0.78],
      [-0.86, 0.78],
      [0.86, 0.78],
    ].forEach(([tx, tz]) => {
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.92, 8), stoneMat);
      tower.position.set(tx, 0.64, tz);
      g.add(tower);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.48, 8), roofMat);
      roof.position.set(tx, 1.32, tz);
      g.add(roof);
    });

    // Connecting battlement walls
    const wallNS = new THREE.BoxGeometry(1.72, 0.56, 0.18);
    const wallEW = new THREE.BoxGeometry(0.18, 0.56, 1.56);
    [
      [0, 0.52, 0.78, wallNS],
      [0, 0.52, -0.78, wallNS],
      [0.86, 0.52, 0, wallEW],
      [-0.86, 0.52, 0, wallEW],
    ].forEach(([wx, wy, wz, geom]) => {
      const w = new THREE.Mesh(geom, stoneMat);
      w.position.set(wx, wy, wz);
      g.add(w);
    });

    // Iconic painterly 3D Castle Citadel centerpiece sprite + miniature glowing Christmas Tree!
    const castleSpr = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: getCachedTexture('./battle/castle_sprite.png'),
        transparent: true,
        depthWrite: false,
      })
    );
    castleSpr.scale.set(2.35, 2.35, 1);
    castleSpr.position.set(0, 1.38, -0.1);
    g.add(castleSpr);

    // Glowing miniature Christmas Tree standing inside the fortress courtyard
    const treeMat = new THREE.MeshStandardMaterial({
      color: hp === 0 ? 0x3b2c25 : 0x1c693d,
      roughness: 0.72,
    });
    const miniTree = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.92, 8), treeMat);
    miniTree.position.set(0, 0.92, 0.42);
    g.add(miniTree);
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), goldMat);
    star.position.set(0, 1.44, 0.42);
    g.add(star);

    // Translucent 3D Emerald Protection Shield Dome (visible when HP > 0)
    const shield = new THREE.Mesh(
      new THREE.SphereGeometry(1.88, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.54),
      new THREE.MeshBasicMaterial({
        color: isMe ? 0x4ff5b4 : 0x62d4ff,
        transparent: true,
        opacity: hp > 0 ? 0.16 : 0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    shield.position.y = 0.1;
    g.add(shield);

    // Selection glowing ground ring
    const selRing = new THREE.Mesh(
      new THREE.RingGeometry(1.75, 2.15, 32),
      new THREE.MeshBasicMaterial({
        color: 0xffda6b,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    selRing.rotation.x = -Math.PI / 2;
    selRing.position.y = 0.08;
    g.add(selRing);

    // Burning flames when territory HP === 0!
    const fireGroup = new THREE.Group();
    fireGroup.visible = hp === 0;
    for (let f = 0; f < 5; f++) {
      const fl = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.glowTex,
          color: f % 2 === 0 ? 0xff5a18 : 0xffcc42,
          transparent: true,
          opacity: 0.88,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      const a = (f / 5) * Math.PI * 2;
      fl.position.set(Math.cos(a) * 0.65, 0.9 + (f % 2) * 0.4, Math.sin(a) * 0.65);
      fl.scale.set(1.25, 1.65, 1);
      fireGroup.add(fl);
    }
    g.add(fireGroup);

    return { group: g, shield, selRing, fireGroup };
  }

  syncState({ participants = [], meId = null, selectedId = null, getBattle, getCastleLevel }) {
    this.meId = meId;
    this.selectedId = selectedId;
    const positions = this.computePositions(participants);
    this.layoutCoords = positions;

    const validIds = new Set(participants.map((p) => p.id));
    for (const [id, entry] of this.territories.entries()) {
      if (!validIds.has(id)) {
        this.kingdomsGroup.remove(entry.root);
        this.territories.delete(id);
      }
    }

    participants.forEach((p) => {
      const b = getBattle(p);
      const hp = b.territoryHp;
      const lv = getCastleLevel(b);
      const isMe = Boolean(meId && p.id === meId);
      const isSel = selectedId === p.id;
      const pos = positions.get(p.id) || new THREE.Vector3();
      const metaKey = `${p.name}|${hp}|${lv}|${isMe}|${isSel}|${Boolean(b.conqueredBy)}`;

      let entry = this.territories.get(p.id);
      if (!entry) {
        const root = new THREE.Group();
        const built = this.buildCastleMesh(isMe, hp);
        root.add(built.group);

        const labelTex = createNameplateTexture(p.name, hp, lv, isMe, isSel, b.conqueredBy);
        const labelSprite = new THREE.Sprite(
          new THREE.SpriteMaterial({ map: labelTex, transparent: true, depthTest: false })
        );
        labelSprite.scale.set(3.45, 1.12, 1);
        labelSprite.position.set(0, 3.05, 0);
        labelSprite.renderOrder = 20;
        root.add(labelSprite);

        const hitMesh = new THREE.Mesh(
          new THREE.CylinderGeometry(1.9, 1.9, 3.2, 10),
          new THREE.MeshBasicMaterial({ visible: false })
        );
        hitMesh.position.y = 1.4;
        hitMesh.userData.territoryId = p.id;
        root.add(hitMesh);

        this.kingdomsGroup.add(root);
        entry = {
          root,
          pos: pos.clone(),
          hitMesh,
          shield: built.shield,
          selRing: built.selRing,
          fireGroup: built.fireGroup,
          labelSprite,
          metaKey,
          hp,
        };
        this.territories.set(p.id, entry);
      }

      entry.pos.copy(pos);
      entry.root.position.copy(pos);
      entry.hp = hp;
      entry.fireGroup.visible = hp === 0;
      entry.shield.material.opacity = hp > 0 ? (isSel ? 0.28 : 0.15) : 0;
      entry.selRing.material.opacity = isSel ? 0.92 : isMe ? 0.45 : 0;
      entry.selRing.material.color.setHex(isSel ? 0xffda6b : 0x56f5aa);

      if (entry.metaKey !== metaKey) {
        entry.metaKey = metaKey;
        const oldMap = entry.labelSprite.material.map;
        entry.labelSprite.material.map = createNameplateTexture(p.name, hp, lv, isMe, isSel, b.conqueredBy);
        entry.labelSprite.material.needsUpdate = true;
        if (oldMap) oldMap.dispose();
      }
    });

    this.rebuildPreviewMarchArc();
  }

  rebuildPreviewMarchArc() {
    while (this.marchArcGroup.children.length > 0) {
      this.marchArcGroup.remove(this.marchArcGroup.children[0]);
    }
    if (!this.meId || !this.selectedId || this.meId === this.selectedId) return;
    const src = this.territories.get(this.meId)?.pos;
    const dst = this.territories.get(this.selectedId)?.pos;
    if (!src || !dst) return;

    const mid = src.clone().lerp(dst, 0.5);
    mid.y += 2.6;
    const curve = new THREE.QuadraticBezierCurve3(
      src.clone().add(new THREE.Vector3(0, 0.9, 0)),
      mid,
      dst.clone().add(new THREE.Vector3(0, 0.9, 0))
    );
    const tube = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 28, 0.085, 6, false),
      new THREE.MeshBasicMaterial({
        color: 0x45e8ff,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
      })
    );
    this.marchArcGroup.add(tube);
  }

  /**
   * Launches a realistic 6.2-second multi-stage 3D Invasion Battle between Attacker & Defender castles!
   * Renders actual marching Zombie Santa Bazooka hordes firing 3D candy-cane missiles, charging
   * Carnivorous Unicorns with crimson energy slashes, Fire Dragons, Rocket Biplanes, Siege Troops,
   * Poop Elves, Defender Anti-Air Flak bursts, shockwave explosions, camera shake & 3D damage callout!
   */
  playBattle(battle) {
    while (this.battleFxGroup.children.length > 0) {
      this.battleFxGroup.remove(this.battleFxGroup.children[0]);
    }
    if (!battle) {
      this.activeBattle = null;
      return;
    }

    const srcPos = (this.territories.get(battle.attackerId)?.pos || new THREE.Vector3(-8, 0.2, 0)).clone();
    const dstPos = (this.territories.get(battle.defenderId)?.pos || new THREE.Vector3(8, 0.2, 0)).clone();

    // Frame camera cinematically to watch both kingdoms & the entire 3D invasion battlefield!
    const mid = srcPos.clone().lerp(dstPos, 0.5);
    const span = Math.max(10, srcPos.distanceTo(dstPos));
    this.cameraGoalTarget = new THREE.Vector3(mid.x, 0.8, mid.z);
    this.cameraGoalPos = new THREE.Vector3(mid.x, Math.min(18, span * 0.65 + 4), mid.z + Math.min(22, span * 0.95 + 6));

    // Crimson 3D invasion trajectory arc
    const arcMid = mid.clone();
    arcMid.y += 3.2;
    const invCurve = new THREE.QuadraticBezierCurve3(
      srcPos.clone().add(new THREE.Vector3(0, 0.8, 0)),
      arcMid,
      dstPos.clone().add(new THREE.Vector3(0, 0.8, 0))
    );
    const invLine = new THREE.Mesh(
      new THREE.TubeGeometry(invCurve, 32, 0.11, 6, false),
      new THREE.MeshBasicMaterial({
        color: 0xff3b2f,
        transparent: true,
        opacity: 0.75,
        blending: THREE.AdditiveBlending,
      })
    );
    this.battleFxGroup.add(invLine);

    const dep = battle.deployed || {};
    const squads = [];

    const addSquad = (kind, count, texUrl, scale, yHeight, speedMult = 1) => {
      const visibleCount = Math.min(5, Math.max(0, count));
      if (visibleCount <= 0) return;
      const mat = new THREE.SpriteMaterial({
        map: getCachedTexture(texUrl),
        transparent: true,
        depthWrite: false,
      });
      for (let i = 0; i < visibleCount; i++) {
        const spr = new THREE.Sprite(mat.clone());
        spr.scale.set(scale, scale, 1);
        this.battleFxGroup.add(spr);
        squads.push({
          kind,
          sprite: spr,
          laneOffset: (i - (visibleCount - 1) / 2) * 1.05,
          delay: i * 0.045,
          yHeight,
          speedMult,
          phase: i * 1.4,
        });
      }
    };

    // Spawn ALL attacking 3D squads!
    addSquad('zombie_santa', dep.zombie_santas || 0, './battle/zombie_santa.png', 2.05, 1.0, 0.95);
    addSquad('carnivore_unicorn', dep.carnivore_unicorns || 0, './battle/carnivore_unicorn.png', 2.25, 1.05, 1.22);
    addSquad('fire_dragon', dep.fire_dragons || 0, './battle/fire_dragon.png', 2.65, 3.6, 1.08);
    addSquad('biplane', dep.medieval_planes || 0, './battle/biplane.png', 2.15, 4.1, 1.16);

    // Ground siege troops & poop elves represented by energetic glowing assault units
    const extraGround = Math.min(4, Math.ceil(((dep.siege_troops || 0) + (dep.poop_elves || 0)) / 4));
    for (let i = 0; i < extraGround; i++) {
      const mesh = new THREE.Mesh(
        new THREE.ConeGeometry(0.32, 0.85, 6),
        new THREE.MeshStandardMaterial({
          color: i % 2 === 0 ? 0xe03a3a : 0x7a5228,
          emissive: i % 2 === 0 ? 0x6b1414 : 0x3b2810,
        })
      );
      this.battleFxGroup.add(mesh);
      squads.push({
        kind: 'ground',
        sprite: mesh,
        laneOffset: (i - (extraGround - 1) / 2) * 0.95,
        delay: 0.03 * i,
        yHeight: 0.55,
        speedMult: 1.0,
        phase: i * 1.7,
      });
    }

    // 3D Projectiles (Candy-Cane Bazooka Rockets, Dragon Fireballs, Crimson Unicorn Slashes, Defender Flak!)
    const projectiles = [];
    const rocketMat = new THREE.MeshBasicMaterial({ color: 0xff4632 });
    const fireMat = new THREE.MeshBasicMaterial({ color: 0xffae28 });
    const flakMat = new THREE.MeshBasicMaterial({ color: 0xffe978 });
    const projCount = 14;
    for (let p = 0; p < projCount; p++) {
      const isFlak = p >= 10 && ((battle.defenderBefore?.anti_air || 0) + (battle.defenderBefore?.ground_defense || 0) > 0);
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(isFlak ? 0.18 : 0.22, 8, 6),
        isFlak ? flakMat : p % 2 === 0 ? rocketMat : fireMat
      );
      const glow = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.glowTex,
          color: isFlak ? 0xfff08a : p % 2 === 0 ? 0xff4d36 : 0xffaa2b,
          transparent: true,
          opacity: 0.9,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      glow.scale.set(1.1, 1.1, 1);
      mesh.add(glow);
      mesh.visible = false;
      this.battleFxGroup.add(mesh);
      projectiles.push({
        mesh,
        isFlak,
        startT: 0.24 + (p % 6) * 0.085,
        dur: 0.22,
        arcH: isFlak ? 2.4 : 2.6 + (p % 3) * 0.9,
        jitterX: (Math.random() - 0.5) * 1.4,
        jitterZ: (Math.random() - 0.5) * 1.4,
      });
    }

    // Expanding 3D Shockwave Blast Ring + Fireball Dome on Defender Fortress!
    const shockRing = new THREE.Mesh(
      new THREE.RingGeometry(0.4, 0.95, 32),
      new THREE.MeshBasicMaterial({
        color: 0xff8a2b,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    shockRing.rotation.x = -Math.PI / 2;
    shockRing.position.set(dstPos.x, 0.28, dstPos.z);
    this.battleFxGroup.add(shockRing);

    const blastGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.glowTex,
        color: 0xff6b22,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    blastGlow.position.set(dstPos.x, 1.6, dstPos.z);
    blastGlow.scale.set(4.5, 4.5, 1);
    this.battleFxGroup.add(blastGlow);

    // Floating 3D Battle Result Callout Banner above defender castle
    const calloutText = battle.treeStripped
      ? `💥 0% HP · ¡ÁRBOL EN LLAMAS!`
      : battle.attackerWon
        ? `🏆 -${battle.hpDamage}% HP · ¡CONQUISTADO!`
        : `🛡️ -${battle.hpDamage}% HP · ¡RESISTIÓ!`;
    const calloutSpr = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: createCalloutTexture(calloutText, battle.attackerWon),
        transparent: true,
        depthTest: false,
        opacity: 0,
      })
    );
    calloutSpr.scale.set(5.4, 1.25, 1);
    calloutSpr.position.set(dstPos.x, 4.4, dstPos.z);
    calloutSpr.renderOrder = 30;
    this.battleFxGroup.add(calloutSpr);

    this.activeBattle = {
      battle,
      srcPos,
      dstPos,
      squads,
      projectiles,
      shockRing,
      blastGlow,
      calloutSpr,
      startMs: performance.now(),
      durationMs: 6200,
    };
  }

  renderFrame(nowMs) {
    this.resize();
    const tSec = nowMs * 0.001;

    // Smooth cinematic camera glide to focused kingdom or battle arena
    if (this.cameraGoalPos && this.cameraGoalTarget) {
      this.camera.position.lerp(this.cameraGoalPos, 0.08);
      this.controls.target.lerp(this.cameraGoalTarget, 0.08);
      if (this.camera.position.distanceTo(this.cameraGoalPos) < 0.15) {
        this.cameraGoalPos = null;
        this.cameraGoalTarget = null;
      }
    }

    this.controls.autoRotate = this.autoOrbit && !this.activeBattle;
    this.controls.autoRotateSpeed = 0.75;
    this.controls.update();

    // Emit live map coordinates for the HUD badge
    const tx = Math.round(320 + this.controls.target.x * 12);
    const ty = Math.round(880 + this.controls.target.z * 12);
    this.onCoordsChange(tx, ty);

    // Animate roaming Frost Boss Dragons + snow drift + castle shields & burning ruins
    this.ambientDragons.forEach((d, idx) => {
      const a = tSec * 0.45 + d.phase;
      d.sprite.position.set(
        d.cx + Math.cos(a) * d.rx,
        3.6 + Math.sin(tSec * 2.4 + idx) * 0.35,
        d.cz + Math.sin(a) * d.rz
      );
    });

    if (this.snowPoints) {
      const attr = this.snowPoints.geometry.attributes.position;
      for (let i = 0; i < attr.count; i++) {
        let y = attr.getY(i) - 0.025;
        if (y < 0.2) y = 11.5;
        attr.setY(i, y);
      }
      attr.needsUpdate = true;
    }

    this.territories.forEach((entry, id) => {
      entry.shield.rotation.y = tSec * 0.4;
      if (entry.fireGroup.visible) {
        entry.fireGroup.children.forEach((fl, fi) => {
          fl.scale.y = 1.4 + Math.sin(tSec * 9 + fi * 1.3) * 0.35;
          fl.position.y = 0.85 + Math.abs(Math.sin(tSec * 6 + fi)) * 0.35;
        });
      }
      if (id === this.selectedId) {
        const s = 1 + Math.sin(tSec * 5) * 0.06;
        entry.selRing.scale.set(s, s, 1);
      }
    });

    // Update Active Multi-Stage 3D Invasion Battle Choreography!
    if (this.activeBattle) {
      const ab = this.activeBattle;
      const p = (nowMs - ab.startMs) / ab.durationMs;
      if (p >= 1) {
        while (this.battleFxGroup.children.length > 0) {
          this.battleFxGroup.remove(this.battleFxGroup.children[0]);
        }
        this.activeBattle = null;
      } else {
        const dir = ab.dstPos.clone().sub(ab.srcPos);
        const perp = new THREE.Vector3(-dir.z, 0, dir.x).normalize();

        // 1. Move attacking 3D squads along formation lanes with energetic bob/charge/flight
        ab.squads.forEach((sq) => {
          const lp = THREE.MathUtils.clamp((p - sq.delay) * 1.45 * sq.speedMult, 0, 0.94);
          const pos = ab.srcPos.clone().lerp(ab.dstPos, lp);
          pos.addScaledVector(perp, sq.laneOffset * Math.sin(lp * Math.PI));
          const bounce =
            sq.kind === 'carnivore_unicorn'
              ? Math.abs(Math.sin(tSec * 14 + sq.phase)) * 0.65
              : sq.kind === 'zombie_santa'
                ? Math.abs(Math.sin(tSec * 9 + sq.phase)) * 0.32
                : Math.sin(tSec * 6 + sq.phase) * 0.35;
          pos.y = sq.yHeight + bounce;
          sq.sprite.position.copy(pos);
          // Fade out cleanly near end of battle
          if (sq.sprite.material && typeof sq.sprite.material.opacity === 'number') {
            sq.sprite.material.opacity = p > 0.82 ? Math.max(0, 1 - (p - 0.82) / 0.16) : 1;
          }
        });

        // 2. Parabolic 3D Bazooka Rockets, Dragon Fireballs & Defender Anti-Air Flak!
        ab.projectiles.forEach((pr) => {
          const pp = (p - pr.startT) / pr.dur;
          if (pp < 0 || pp > 1) {
            pr.mesh.visible = false;
            return;
          }
          pr.mesh.visible = true;
          const from = pr.isFlak ? ab.dstPos : ab.srcPos;
          const to = pr.isFlak ? ab.srcPos.clone().lerp(ab.dstPos, 0.52) : ab.dstPos;
          const cur = from.clone().lerp(to, pp);
          cur.x += pr.jitterX * Math.sin(pp * Math.PI);
          cur.z += pr.jitterZ * Math.sin(pp * Math.PI);
          cur.y = 0.8 + Math.sin(pp * Math.PI) * pr.arcH;
          pr.mesh.position.copy(cur);
        });

        // 3. Climactic Siege Shockwave Ring + Fireball Dome + Camera Shake!
        if (p > 0.44 && p < 0.88) {
          const sp = (p - 0.44) / 0.44;
          const ringScale = 0.6 + sp * 4.8;
          ab.shockRing.scale.set(ringScale, ringScale, 1);
          ab.shockRing.material.opacity = Math.sin(sp * Math.PI) * 0.92;
          ab.blastGlow.material.opacity = Math.sin(sp * Math.PI) * 0.95;
          const bSc = 2.8 + Math.sin(sp * Math.PI) * 3.8;
          ab.blastGlow.scale.set(bSc, bSc, 1);

          // Dramatic camera impact rumble!
          if (p < 0.72) {
            const amp = Math.sin(((p - 0.44) / 0.28) * Math.PI) * 0.24;
            this.camera.position.x += Math.sin(nowMs * 0.08) * amp;
            this.camera.position.y += Math.cos(nowMs * 0.1) * amp * 0.7;
          }
        } else {
          ab.shockRing.material.opacity = 0;
          ab.blastGlow.material.opacity = 0;
        }

        // 4. Floating 3D Result Callout
        if (p > 0.56) {
          const cp = Math.min(1, (p - 0.56) / 0.14);
          ab.calloutSpr.material.opacity = p > 0.9 ? Math.max(0, 1 - (p - 0.9) / 0.1) : cp;
          ab.calloutSpr.position.y = 4.2 + cp * 0.95;
        }
      }
    }

    this.renderer.render(this.scene, this.camera);
  }
}
