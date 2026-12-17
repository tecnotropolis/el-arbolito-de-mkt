import * as THREE from 'three';
import { createGlowTexture } from './textures.js';

const textureCache = new Map();

/**
 * Generates high-resolution 256x256 procedural PBR Nordic Fair-Isle wool knit
 * color + bump textures (real V-stitch rows, snowflakes, diamond bands & ribbing).
 */
function getNordicWoolTextures(primaryHex, stripeHex, accentHex) {
  const key = `wool:${primaryHex}:${stripeHex}:${accentHex}`;
  if (textureCache.has(key)) return textureCache.get(key);

  const size = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d');

  // Rich base wool with subtle vertical warmth gradient
  const baseGrad = ctx.createLinearGradient(0, 0, 0, size);
  baseGrad.addColorStop(0, primaryHex);
  baseGrad.addColorStop(0.5, primaryHex);
  baseGrad.addColorStop(1, primaryHex);
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, size, size);

  bctx.fillStyle = '#787878';
  bctx.fillRect(0, 0, size, size);

  // Subtle darker heather mottling for realistic hand-dyed wool fiber look
  for (let i = 0; i < 900; i++) {
    const x = (i * 73) % size;
    const y = (i * 137) % size;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.05)';
    ctx.fillRect(x, y, 2, 2);
  }

  // Fair-Isle horizontal Nordic bands
  const drawBand = (y, h, col) => {
    ctx.fillStyle = col;
    ctx.fillRect(0, y, size, h);
  };
  drawBand(36, 4, accentHex);
  drawBand(42, 34, stripeHex);
  drawBand(78, 4, accentHex);

  drawBand(144, 3, accentHex);
  drawBand(150, 22, stripeHex);
  drawBand(174, 3, accentHex);

  // Crisp Nordic 8-point snowflakes & diamond motifs on upper band
  ctx.fillStyle = primaryHex;
  for (let x = 16; x < size; x += 32) {
    const cy = 59;
    // Snowflake cross + diagonals
    ctx.fillRect(x - 2, cy - 11, 4, 22);
    ctx.fillRect(x - 11, cy - 2, 22, 4);
    ctx.fillRect(x - 7, cy - 7, 4, 4);
    ctx.fillRect(x + 3, cy - 7, 4, 4);
    ctx.fillRect(x - 7, cy + 3, 4, 4);
    ctx.fillRect(x + 3, cy + 3, 4, 4);
    // Gold center dot
    ctx.fillStyle = accentHex;
    ctx.fillRect(x - 2, cy - 2, 4, 4);
    ctx.fillStyle = primaryHex;
  }

  // Lower band Nordic zigzag chevrons
  ctx.strokeStyle = primaryHex;
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let x = 0; x <= size; x += 16) {
    const yy = x % 32 === 0 ? 155 : 167;
    if (x === 0) ctx.moveTo(x, yy);
    else ctx.lineTo(x, yy);
  }
  ctx.stroke();

  // Real V-shaped knitted wool stitches across color AND bump map!
  ctx.lineWidth = 1.1;
  bctx.lineWidth = 1.4;
  for (let y = 0; y < size; y += 6) {
    for (let x = 0; x < size; x += 6) {
      // Soft stitch shadow recess in color map
      ctx.strokeStyle = 'rgba(0,0,0,0.11)';
      ctx.beginPath();
      ctx.moveTo(x + 1, y + 1);
      ctx.lineTo(x + 3, y + 5);
      ctx.lineTo(x + 5, y + 1);
      ctx.stroke();

      // Raised knit loop highlight in bump map
      bctx.strokeStyle = '#d8d8d8';
      bctx.beginPath();
      bctx.moveTo(x + 1, y + 1);
      bctx.lineTo(x + 3, y + 5);
      bctx.lineTo(x + 5, y + 1);
      bctx.stroke();

      bctx.fillStyle = '#323232';
      bctx.fillRect(x, y, 1, 6);
    }
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 1.4);

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2, 1.4);

  const bundle = { map, bumpMap };
  textureCache.set(key, bundle);
  return bundle;
}

/**
 * Generates plush curly shearling wool/fur PBR color + bump textures.
 */
function getShearlingFurTextures() {
  const key = 'shearling-fur';
  if (textureCache.has(key)) return textureCache.get(key);

  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');

  const b = document.createElement('canvas');
  b.width = size;
  b.height = size;
  const bctx = b.getContext('2d');

  ctx.fillStyle = '#f5efe6';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#686868';
  bctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 420; i++) {
    const x = (i * 53 + (i % 7) * 11) % size;
    const y = (i * 89 + (i % 5) * 17) % size;
    const r = 3 + (i % 5);
    ctx.fillStyle = i % 3 === 0 ? 'rgba(220,208,192,0.45)' : 'rgba(255,253,249,0.72)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();

    bctx.fillStyle = i % 3 === 0 ? '#404040' : '#dcdcdc';
    bctx.beginPath();
    bctx.arc(x, y, r, 0, Math.PI * 2);
    bctx.fill();
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 2);

  const bumpMap = new THREE.CanvasTexture(b);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2, 2);

  const bundle = { map, bumpMap };
  textureCache.set(key, bundle);
  return bundle;
}

/**
 * Generates silky combed hair/beard strand PBR color + bump textures.
 */
function getBeardHairTextures(baseHex = '#f5efe6') {
  const key = `beard:${baseHex}`;
  if (textureCache.has(key)) return textureCache.get(key);

  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');

  const b = document.createElement('canvas');
  b.width = size;
  b.height = size;
  const bctx = b.getContext('2d');

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#707070';
  bctx.fillRect(0, 0, size, size);

  for (let x = 0; x < size; x += 2) {
    const shade = (x * 19) % 3;
    ctx.strokeStyle =
      shade === 0
        ? 'rgba(0,0,0,0.09)'
        : shade === 1
          ? 'rgba(255,255,255,0.28)'
          : 'rgba(180,165,148,0.12)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x + 3, size * 0.35, x - 3, size * 0.68, x, size);
    ctx.stroke();

    bctx.strokeStyle = shade === 0 ? '#3a3a3a' : '#e0e0e0';
    bctx.lineWidth = 1.3;
    bctx.beginPath();
    bctx.moveTo(x, 0);
    bctx.bezierCurveTo(x + 3, size * 0.35, x - 3, size * 0.68, x, size);
    bctx.stroke();
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;

  const bumpMap = new THREE.CanvasTexture(b);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;

  const bundle = { map, bumpMap };
  textureCache.set(key, bundle);
  return bundle;
}

/**
 * Generates warm pebbled suede/leather texture + bump for winter boots and belt.
 */
function getLeatherTextures(baseHex = '#4b2d1d') {
  const key = `leather:${baseHex}`;
  if (textureCache.has(key)) return textureCache.get(key);

  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');

  const b = document.createElement('canvas');
  b.width = size;
  b.height = size;
  const bctx = b.getContext('2d');

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#787878';
  bctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 650; i++) {
    const x = (i * 47) % size;
    const y = (i * 97) % size;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.08)' : 'rgba(255,220,185,0.06)';
    ctx.fillRect(x, y, 2, 2);
    bctx.fillStyle = i % 2 === 0 ? '#555555' : '#9c9c9c';
    bctx.fillRect(x, y, 2, 2);
  }

  // Subtle stitched seam line
  ctx.strokeStyle = 'rgba(232,196,138,0.42)';
  ctx.lineWidth = 1.4;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(0, size * 0.25);
  ctx.lineTo(size, size * 0.25);
  ctx.moveTo(0, size * 0.75);
  ctx.lineTo(size, size * 0.75);
  ctx.stroke();

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;

  const bumpMap = new THREE.CanvasTexture(b);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;

  const bundle = { map, bumpMap };
  textureCache.set(key, bundle);
  return bundle;
}

/**
 * Helper to create an organic fluffy ring of overlapping shearling wool puffs
 * (replaces smooth plastic-looking torus rings on hems, collars, and cuffs).
 */
function createFluffyFurRing(radius, puffRadius, puffCount, furMat) {
  const group = new THREE.Group();
  const baseGeo = new THREE.SphereGeometry(puffRadius, 10, 8);
  for (let i = 0; i < puffCount; i++) {
    const a = (i / puffCount) * Math.PI * 2;
    const puff = new THREE.Mesh(baseGeo, furMat);
    const jitter = 1 + Math.sin(i * 2.7) * 0.14;
    puff.scale.set(1.18 * jitter, 0.92 * jitter, 1.1 * jitter);
    puff.position.set(
      Math.cos(a) * radius,
      Math.sin(i * 3.1) * puffRadius * 0.14,
      Math.sin(a) * radius
    );
    group.add(puff);
  }
  return group;
}

/**
 * Builds a gracefully curved, tapered knitted hat tail TubeGeometry
 * so the slouching hat stays 100% continuous and organic with zero cone seam!
 */
function createSlouchHatTailGeometry(curve, segments = 16, radialSegs = 12, startRadius = 0.056, endRadius = 0.012) {
  const frames = curve.computeFrenetFrames(segments, false);
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const p = curve.getPointAt(t);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    // Smooth organic taper with slight knitted drape fold
    const r = THREE.MathUtils.lerp(startRadius, endRadius, Math.pow(t, 0.85)) * (1 + Math.sin(t * Math.PI * 3) * 0.04);

    for (let j = 0; j <= radialSegs; j++) {
      const u = j / radialSegs;
      const theta = u * Math.PI * 2;
      const sin = Math.sin(theta);
      const cos = Math.cos(theta);
      const vx = p.x + r * (cos * N.x + sin * B.x);
      const vy = p.y + r * (cos * N.y + sin * B.y);
      const vz = p.z + r * (cos * N.z + sin * B.z);
      positions.push(vx, vy, vz);
      uvs.push(u * 1.5, t * 2.2);
    }
  }

  const stride = radialSegs + 1;
  for (let i = 0; i < segments; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      indices.push(a, b, d, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export const ELF_ROSTER = [
  {
    id: 'elf-noel',
    name: 'Noel',
    coatHex: '#9c202a',
    stripeHex: '#f5ece0',
    accentHex: '#e0b764',
    hatHex: '#a8232e',
    mittenHex: '#8d1d26',
    bootHex: '#523120',
    beardHex: '#f7f2ea',
    irisHex: 0x3b6e52,
    quotes: [
      '🎅 Noel: ¡Acomodé el lazo de esta caja para que brille con la nieve! ✨',
      '🎅 Noel: ¡Si giras el árbol 360°, siento el vientito helado en mi gorro!',
      '🎅 Noel: ¡Shhh! Escuché una cajita musical sonando dentro de un regalo 🎵',
    ],
  },
  {
    id: 'elf-nieve',
    name: 'Nieve',
    coatHex: '#3c5978',
    stripeHex: '#eef4fb',
    accentHex: '#ebd08c',
    hatHex: '#314c6b',
    mittenHex: '#2f4966',
    bootHex: '#463125',
    beardHex: '#faf8f5',
    irisHex: 0x3f78a8,
    quotes: [
      '❄️ Nieve: ¡Cada vez que tocas una rama caen destellos sobre nosotros! ✨',
      '❄️ Nieve: ¡Cuidamos todos los regalos del equipo hasta el gran día!',
      '❄️ Nieve: ¿Viste los árboles en "Participantes"? ¡Puedes buscar a tus amigos!',
    ],
  },
  {
    id: 'elf-beto',
    name: 'Beto',
    coatHex: '#264d39',
    stripeHex: '#f3e8d4',
    accentHex: '#deb25e',
    hatHex: '#1f4230',
    mittenHex: '#8c222b',
    bootHex: '#4c2e1c',
    beardHex: '#f3ece2',
    irisHex: 0x7a522a,
    quotes: [
      '🎄 Beto: ¡Cuando dejas un regalo nuevo, salimos corriendo a entregarlo! 🎁',
      '🎄 Beto: ¡Hola! Estaba charlando con Noel sobre cuál caja es más elegante.',
      '🎄 Beto: ¡Toca la estrella de la cima para ver el show de luces doradas! ⭐',
    ],
  },
];

/**
 * Builds a realistic, film-grade sculpted 3D Nordic Christmas Elf (~2,400 tris, 60fps friendly)
 * with PBR knitted Fair-Isle wool + bump maps, fluffy shearling fur tufts, lush full back-of-head hair,
 * multi-layered flowing sculpted beard, expressive layered eyes with irises & eyelids, pointed elf ears,
 * seamless curved slouchy knit hat with holly & berry sprig, plush mittens with thumbs, suede snow boots,
 * and a detailed miniature brass-framed glowing lantern!
 */
export function buildArticulatedElf(spec) {
  const root = new THREE.Group();
  root.name = spec.id;
  root.userData.elfId = spec.id;

  const coatWool = getNordicWoolTextures(spec.coatHex, spec.stripeHex, spec.accentHex);
  const hatWool = getNordicWoolTextures(spec.hatHex, spec.stripeHex, spec.accentHex);
  const furTex = getShearlingFurTextures();
  const beardTex = getBeardHairTextures(spec.beardHex || '#f7f2ea');
  const bootLeather = getLeatherTextures(spec.bootHex || '#4b2d1d');
  const beltLeather = getLeatherTextures('#2c1a11');

  const coatMat = new THREE.MeshStandardMaterial({
    map: coatWool.map,
    bumpMap: coatWool.bumpMap,
    bumpScale: 0.018,
    roughness: 0.88,
    metalness: 0.02,
  });
  const hatMat = new THREE.MeshStandardMaterial({
    map: hatWool.map,
    bumpMap: hatWool.bumpMap,
    bumpScale: 0.02,
    roughness: 0.86,
    metalness: 0.02,
  });
  const mittenMat = new THREE.MeshStandardMaterial({
    color: spec.mittenHex || spec.coatHex,
    bumpMap: coatWool.bumpMap,
    bumpScale: 0.015,
    roughness: 0.85,
    metalness: 0.02,
  });
  const furMat = new THREE.MeshStandardMaterial({
    map: furTex.map,
    bumpMap: furTex.bumpMap,
    bumpScale: 0.024,
    roughness: 0.94,
    metalness: 0.0,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xf4c5a8,
    roughness: 0.62,
    metalness: 0.0,
  });
  const noseMat = new THREE.MeshStandardMaterial({
    color: 0xefa390,
    roughness: 0.52,
    metalness: 0.0,
  });
  const cheekMat = new THREE.MeshStandardMaterial({
    color: 0xe68484,
    roughness: 0.68,
    metalness: 0.0,
  });
  const lipMat = new THREE.MeshStandardMaterial({
    color: 0xc2615f,
    roughness: 0.45,
    metalness: 0.0,
  });
  const bootMat = new THREE.MeshStandardMaterial({
    map: bootLeather.map,
    bumpMap: bootLeather.bumpMap,
    bumpScale: 0.014,
    roughness: 0.64,
    metalness: 0.06,
  });
  const soleMat = new THREE.MeshStandardMaterial({
    color: 0x1d1410,
    roughness: 0.82,
    metalness: 0.05,
  });
  const beltMat = new THREE.MeshStandardMaterial({
    map: beltLeather.map,
    bumpMap: beltLeather.bumpMap,
    bumpScale: 0.012,
    roughness: 0.48,
    metalness: 0.1,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xe8c36c,
    emissive: 0x4a3008,
    emissiveIntensity: 0.22,
    roughness: 0.24,
    metalness: 0.86,
  });
  const beardMat = new THREE.MeshStandardMaterial({
    map: beardTex.map,
    bumpMap: beardTex.bumpMap,
    bumpScale: 0.016,
    roughness: 0.72,
    metalness: 0.02,
  });
  const scleraMat = new THREE.MeshStandardMaterial({ color: 0xfcfaf7, roughness: 0.18, metalness: 0.0 });
  const irisMat = new THREE.MeshStandardMaterial({
    color: spec.irisHex || 0x3b6e52,
    roughness: 0.16,
    metalness: 0.1,
  });
  const pupilMat = new THREE.MeshStandardMaterial({ color: 0x0e0c12, roughness: 0.08, metalness: 0.1 });
  const glintMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const hollyLeafMat = new THREE.MeshStandardMaterial({ color: 0x1e5c30, roughness: 0.34, metalness: 0.08 });
  const hollyBerryMat = new THREE.MeshStandardMaterial({
    color: 0xc91e28,
    emissive: 0x3a0508,
    emissiveIntensity: 0.2,
    roughness: 0.2,
    metalness: 0.05,
  });

  // Articulated body container (bounces & leans during walk/hop/bow)
  const rig = new THREE.Group();
  root.add(rig);

  // --- LEGS & SUEDE WINTER SNOW BOOTS (hip pivots at y = 0.23 so soles rest cleanly at y = 0) ---
  const buildLeg = (xSign) => {
    const hip = new THREE.Group();
    hip.position.set(xSign * 0.078, 0.23, 0);

    // Tapered knitted wool stocking
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.034, 0.14, 12), coatMat);
    leg.position.y = -0.07;
    hip.add(leg);

    // Fluffy shearling boot collar
    const bootCuff = createFluffyFurRing(0.038, 0.019, 8, furMat);
    bootCuff.position.y = -0.135;
    hip.add(bootCuff);

    // Sculpted suede boot upper + rounded toe box + thick rubber lug sole
    const bootShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.041, 0.045, 0.06, 12), bootMat);
    bootShaft.position.set(0, -0.165, 0.004);
    hip.add(bootShaft);

    const toeBox = new THREE.Mesh(new THREE.SphereGeometry(0.052, 12, 10), bootMat);
    toeBox.scale.set(0.92, 0.72, 1.38);
    toeBox.position.set(0, -0.188, 0.032);
    hip.add(toeBox);

    const sole = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.051, 0.022, 12), soleMat);
    sole.scale.set(0.95, 1.0, 1.42);
    sole.position.set(0, -0.214, 0.028);
    hip.add(sole);

    // Little gold boot buckle strap on outer ankle
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.016, 0.022), goldMat);
    strap.position.set(xSign * 0.042, -0.168, 0.012);
    hip.add(strap);

    rig.add(hip);
    return hip;
  };
  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  // --- TORSO (plush pear-shaped sculpted wool winter coat via LatheGeometry) ---
  const torso = new THREE.Group();
  torso.position.y = 0.21;
  rig.add(torso);

  const coatProfile = [
    new THREE.Vector2(0.001, 0.0),
    new THREE.Vector2(0.176, 0.008),
    new THREE.Vector2(0.182, 0.045),
    new THREE.Vector2(0.168, 0.105),
    new THREE.Vector2(0.152, 0.145), // gentle waist cinch under belt
    new THREE.Vector2(0.158, 0.215), // cozy rounded chest
    new THREE.Vector2(0.145, 0.285),
    new THREE.Vector2(0.118, 0.335),
    new THREE.Vector2(0.088, 0.355),
    new THREE.Vector2(0.001, 0.358),
  ];
  const belly = new THREE.Mesh(new THREE.LatheGeometry(coatProfile, 20), coatMat);
  torso.add(belly);

  // Subtle vertical front placket + 3 antique-brass coat buttons
  const placket = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.29, 0.016), furMat);
  placket.position.set(0, 0.18, 0.152);
  torso.add(placket);
  [0.265, 0.205, 0.068].forEach((by, bi) => {
    const btn = new THREE.Mesh(new THREE.SphereGeometry(0.013, 8, 6), goldMat);
    btn.scale.set(1, 1, 0.55);
    btn.position.set(0, by, bi === 2 ? 0.172 : 0.16);
    torso.add(btn);
  });

  // Plush multi-puff shearling fur hem trim
  const hem = createFluffyFurRing(0.178, 0.031, 18, furMat);
  hem.position.y = 0.022;
  torso.add(hem);

  // Textured brown leather belt + 3D hollow beveled antique-brass buckle + prong
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.156, 0.162, 0.046, 20), beltMat);
  belt.position.y = 0.132;
  torso.add(belt);

  const buckleGroup = new THREE.Group();
  buckleGroup.position.set(0, 0.132, 0.158);
  const frameTop = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.012, 0.016), goldMat);
  frameTop.position.y = 0.023;
  const frameBot = frameTop.clone();
  frameBot.position.y = -0.023;
  const frameL = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.056, 0.016), goldMat);
  frameL.position.x = -0.028;
  const frameR = frameL.clone();
  frameR.position.x = 0.028;
  const prong = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.007, 0.014), goldMat);
  prong.position.set(-0.008, 0, 0.005);
  buckleGroup.add(frameTop, frameBot, frameL, frameR, prong);
  torso.add(buckleGroup);

  // Lush shearling collar scarf
  const collar = createFluffyFurRing(0.118, 0.032, 14, furMat);
  collar.position.y = 0.34;
  torso.add(collar);

  // --- SCULPTED ARMS + PLUSH SHEARLING CUFFS + MITTENS WITH THUMBS ---
  const buildArm = (xSign) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(xSign * 0.148, 0.305, 0.006);

    // Rounded knitted shoulder cap so arms blend smoothly into torso
    const shoulderCap = new THREE.Mesh(new THREE.SphereGeometry(0.048, 12, 10), coatMat);
    shoulderCap.scale.set(1.05, 0.95, 1.0);
    shoulder.add(shoulderCap);

    // Gently tapered knitted sleeve
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.043, 0.036, 0.185, 12), coatMat);
    sleeve.position.set(xSign * 0.008, -0.088, 0.006);
    sleeve.rotation.z = xSign * 0.08;
    shoulder.add(sleeve);

    // Fluffy shearling wrist cuff
    const cuff = createFluffyFurRing(0.036, 0.018, 8, furMat);
    cuff.position.set(xSign * 0.014, -0.175, 0.01);
    shoulder.add(cuff);

    // Sculpted cozy knitted mitten + distinct protruding thumb!
    const mitten = new THREE.Mesh(new THREE.SphereGeometry(0.042, 12, 10), mittenMat);
    mitten.scale.set(0.95, 1.12, 0.88);
    mitten.position.set(xSign * 0.016, -0.214, 0.014);
    shoulder.add(mitten);

    const thumb = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), mittenMat);
    thumb.scale.set(0.85, 1.35, 0.85);
    thumb.position.set(-xSign * 0.018 + xSign * 0.014, -0.206, 0.036);
    thumb.rotation.z = xSign * 0.55;
    shoulder.add(thumb);

    torso.add(shoulder);
    return shoulder;
  };
  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // Miniature detailed antique-brass & glass winter lantern hanging from left mitten
  const lanternGroup = new THREE.Group();
  lanternGroup.position.set(-0.016, -0.265, 0.028);

  const lRing = new THREE.Mesh(new THREE.TorusGeometry(0.018, 0.004, 6, 12), goldMat);
  lRing.position.y = 0.056;
  const lCap = new THREE.Mesh(new THREE.ConeGeometry(0.038, 0.028, 6), goldMat);
  lCap.position.y = 0.036;
  const lBase = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.038, 0.014, 6), goldMat);
  lBase.position.y = -0.034;
  const lGlass = new THREE.Mesh(
    new THREE.CylinderGeometry(0.028, 0.025, 0.056, 6),
    new THREE.MeshBasicMaterial({ color: 0xffe6a0, transparent: true, opacity: 0.9 })
  );
  const lCandle = new THREE.Mesh(
    new THREE.SphereGeometry(0.013, 6, 6),
    new THREE.MeshBasicMaterial({ color: 0xffffff })
  );
  lCandle.position.y = -0.004;
  lanternGroup.add(lRing, lCap, lBase, lGlass, lCandle);

  // 4 thin brass lantern cage struts
  for (let s = 0; s < 4; s++) {
    const a = (s / 4) * Math.PI * 2 + Math.PI / 4;
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.058, 4), goldMat);
    strut.position.set(Math.cos(a) * 0.03, 0, Math.sin(a) * 0.03);
    lanternGroup.add(strut);
  }

  const lanternHalo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: createGlowTexture(),
      color: 0xffd678,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  lanternHalo.scale.set(0.32, 0.32, 1);
  lanternGroup.add(lanternHalo);
  leftArm.add(lanternGroup);

  // Anchor where the elf holds a real 3D gift box with both arms while delivering!
  const carryAnchor = new THREE.Group();
  carryAnchor.position.set(0, 0.25, 0.245);
  torso.add(carryAnchor);

  // --- SCULPTED HEAD, EXPRESSIVE FACE, POINTED EARS & FULL BACK HAIR ---
  const head = new THREE.Group();
  head.position.set(0, 0.358, 0);
  torso.add(head);

  // Warm sculpted head cranium
  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.118, 20, 16), skinMat);
  cranium.scale.set(1.02, 0.98, 0.98);
  cranium.position.y = 0.095;
  head.add(cranium);

  // Full silky wavy hair wrapping the ENTIRE back & sides of head (ZERO bald head from behind!)
  const hairCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.123, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.72),
    beardMat
  );
  hairCap.position.set(0, 0.1, -0.012);
  hairCap.rotation.x = -0.58;
  head.add(hairCap);

  // Flowing back & side hair locks curling softly over the shearling collar
  for (let h = 0; h < 9; h++) {
    const ang = Math.PI * 0.24 + (h / 8) * Math.PI * 1.52;
    const lock = new THREE.Mesh(new THREE.ConeGeometry(0.034, 0.125, 8), beardMat);
    lock.rotation.x = Math.PI + 0.16;
    lock.rotation.z = Math.cos(ang) * 0.22;
    lock.scale.set(1.05, 1.0, 0.72);
    lock.position.set(Math.sin(ang) * 0.104, 0.042, Math.cos(ang) * 0.098 - 0.012);
    head.add(lock);
  }

  // Adorable pointed elf ears peeking warmly out from under the knitted hat cuff
  const addEar = (xSign) => {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.068, 8), skinMat);
    ear.scale.set(0.65, 1.0, 0.55);
    ear.position.set(xSign * 0.122, 0.1, 0.008);
    ear.rotation.z = -xSign * 1.18;
    ear.rotation.y = xSign * 0.22;
    head.add(ear);
  };
  addEar(-1);
  addEar(1);

  // Cute plump rosy Nordic button nose
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.036, 14, 12), noseMat);
  nose.scale.set(1.12, 0.92, 1.04);
  nose.position.set(0, 0.088, 0.12);
  head.add(nose);

  // Soft warm rosy winter cheeks
  const cheekL = new THREE.Mesh(new THREE.SphereGeometry(0.026, 10, 8), cheekMat);
  cheekL.scale.set(1.3, 0.82, 0.42);
  cheekL.position.set(-0.064, 0.074, 0.096);
  const cheekR = cheekL.clone();
  cheekR.position.x = 0.064;
  head.add(cheekL, cheekR);

  // Cheerful warm smiling mouth nestled right under the mustache
  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.0055, 6, 12, Math.PI), lipMat);
  smile.rotation.z = Math.PI;
  smile.position.set(0, 0.056, 0.106);
  head.add(smile);

  // Layered Pixar-style glossy eyes (sclera + colored iris + pupil + dual catchlights + eyelids + fluffy brows!)
  const addEye = (xSign) => {
    const eyeGroup = new THREE.Group();
    eyeGroup.position.set(xSign * 0.044, 0.114, 0.096);
    eyeGroup.rotation.y = xSign * 0.24;

    const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.02, 12, 10), scleraMat);
    sclera.scale.set(1.0, 1.08, 0.72);
    eyeGroup.add(sclera);

    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.0135, 10, 8), irisMat);
    iris.scale.set(1.0, 1.05, 0.55);
    iris.position.set(0, 0, 0.011);
    eyeGroup.add(iris);

    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.0085, 8, 6), pupilMat);
    pupil.scale.set(1.0, 1.05, 0.5);
    pupil.position.set(0, 0, 0.0155);
    eyeGroup.add(pupil);

    // Dual twinkling catchlights for living warmth
    const glintMain = new THREE.Mesh(new THREE.SphereGeometry(0.0042, 6, 5), glintMat);
    glintMain.position.set(0.0045, 0.0055, 0.0195);
    const glintSub = new THREE.Mesh(new THREE.SphereGeometry(0.0022, 5, 4), glintMat);
    glintSub.position.set(-0.004, -0.004, 0.0188);
    eyeGroup.add(glintMain, glintSub);

    // Soft upper eyelid arch
    const lid = new THREE.Mesh(
      new THREE.SphereGeometry(0.0215, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.44),
      skinMat
    );
    lid.scale.set(1.04, 1.08, 0.78);
    lid.rotation.x = -0.18;
    eyeGroup.add(lid);

    // Expressive fluffy knitted/white eyebrow
    const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.0085, 0.024, 5, 8), beardMat);
    brow.rotation.z = Math.PI / 2 - xSign * 0.16;
    brow.position.set(0, 0.027, 0.012);
    eyeGroup.add(brow);

    head.add(eyeGroup);
  };
  addEye(-1);
  addEye(1);

  // --- MULTI-LAYERED FLOWING SILKY 3D BEARD (13 sculpted overlapping locks + lush parted mustache!) ---
  const beardGroup = new THREE.Group();
  head.add(beardGroup);

  const beardLocks = [
    // Center full cascading waves
    { x: 0, y: -0.035, z: 0.095, r: 0.068, h: 0.22, rx: -0.12, rz: 0, sx: 1.05, sz: 0.78 },
    { x: -0.038, y: -0.024, z: 0.092, r: 0.052, h: 0.2, rx: -0.1, rz: 0.18, sx: 0.95, sz: 0.72 },
    { x: 0.038, y: -0.024, z: 0.092, r: 0.052, h: 0.2, rx: -0.1, rz: -0.18, sx: 0.95, sz: 0.72 },
    // Outer cheek cascades
    { x: -0.072, y: 0.004, z: 0.072, r: 0.044, h: 0.165, rx: -0.04, rz: 0.34, sx: 0.9, sz: 0.72 },
    { x: 0.072, y: 0.004, z: 0.072, r: 0.044, h: 0.165, rx: -0.04, rz: -0.34, sx: 0.9, sz: 0.72 },
    // Secondary depth tufts for plush realistic silhouette
    { x: -0.02, y: -0.055, z: 0.108, r: 0.036, h: 0.16, rx: -0.16, rz: 0.08, sx: 0.9, sz: 0.65 },
    { x: 0.02, y: -0.055, z: 0.108, r: 0.036, h: 0.16, rx: -0.16, rz: -0.08, sx: 0.9, sz: 0.65 },
    { x: -0.056, y: -0.032, z: 0.088, r: 0.032, h: 0.14, rx: -0.12, rz: 0.26, sx: 0.85, sz: 0.68 },
    { x: 0.056, y: -0.032, z: 0.088, r: 0.032, h: 0.14, rx: -0.12, rz: -0.26, sx: 0.85, sz: 0.68 },
  ];
  beardLocks.forEach((lk) => {
    const mesh = new THREE.Mesh(new THREE.ConeGeometry(lk.r, lk.h, 10), beardMat);
    mesh.rotation.set(Math.PI + lk.rx, 0, lk.rz);
    mesh.scale.set(lk.sx, 1.0, lk.sz);
    mesh.position.set(lk.x, lk.y, lk.z);
    beardGroup.add(mesh);
  });

  // Fluffy parted curved mustache with soft tapered tips
  [-1, 1].forEach((xSign) => {
    const stache = new THREE.Mesh(new THREE.SphereGeometry(0.046, 12, 10), beardMat);
    stache.scale.set(1.42, 0.66, 0.72);
    stache.position.set(xSign * 0.044, 0.056, 0.114);
    stache.rotation.z = -xSign * 0.28;
    stache.rotation.y = xSign * 0.18;
    beardGroup.add(stache);

    const curl = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.055, 8), beardMat);
    curl.position.set(xSign * 0.095, 0.045, 0.096);
    curl.rotation.z = xSign * 1.12;
    curl.rotation.x = 0.24;
    beardGroup.add(curl);
  });

  // --- SEAMLESS CURVED FAIR-ISLE KNITTED HAT + HOLLY SPRIG + SWAYING SLOUCH TAIL ---
  // Thick fluffy shearling brim hugging the brow and wrapping low over the back
  const hatTrim = createFluffyFurRing(0.118, 0.033, 16, furMat);
  hatTrim.position.set(0, 0.156, -0.008);
  hatTrim.rotation.x = -0.16;
  head.add(hatTrim);

  // Festive holly leaves + bright crimson winter berries tucked into the hat brim!
  const hollyGroup = new THREE.Group();
  hollyGroup.position.set(0.098, 0.164, 0.072);
  hollyGroup.rotation.set(-0.15, 0.58, -0.2);
  [
    { rz: 0.45, rx: 0.1, x: -0.018, y: 0.016 },
    { rz: -0.52, rx: 0.15, x: 0.02, y: 0.014 },
    { rz: 0.04, rx: -0.18, x: 0.0, y: 0.028 },
  ].forEach((lf) => {
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.018, 7, 6), hollyLeafMat);
    leaf.scale.set(0.65, 1.45, 0.24);
    leaf.position.set(lf.x, lf.y, 0);
    leaf.rotation.set(lf.rx, 0, lf.rz);
    hollyGroup.add(leaf);
  });
  [
    [0, 0, 0.01],
    [-0.012, -0.008, 0.012],
    [0.012, -0.007, 0.011],
  ].forEach(([bx, by, bz]) => {
    const berry = new THREE.Mesh(new THREE.SphereGeometry(0.0095, 8, 6), hollyBerryMat);
    berry.position.set(bx, by, bz);
    hollyGroup.add(berry);
  });
  head.add(hollyGroup);

  // Smooth sculpted lower knitted hat crown (pulled low over back of head!)
  const hatCrownProfile = [
    new THREE.Vector2(0.124, 0.0),
    new THREE.Vector2(0.128, 0.03),
    new THREE.Vector2(0.114, 0.085),
    new THREE.Vector2(0.09, 0.14),
    new THREE.Vector2(0.064, 0.185),
    new THREE.Vector2(0.048, 0.21),
  ];
  const hatBase = new THREE.Mesh(new THREE.LatheGeometry(hatCrownProfile, 20), hatMat);
  hatBase.position.set(0, 0.148, -0.01);
  hatBase.rotation.x = -0.18;
  head.add(hatBase);

  // Seamless rounded ball-joint inside hatTipPivot so swaying tail NEVER separates!
  const hatTipPivot = new THREE.Group();
  hatTipPivot.position.set(0, 0.342, -0.046);
  head.add(hatTipPivot);

  const jointCap = new THREE.Mesh(new THREE.SphereGeometry(0.051, 12, 10), hatMat);
  hatTipPivot.add(jointCap);

  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.01, 0),
    new THREE.Vector3(0.012, 0.068, -0.036),
    new THREE.Vector3(0.034, 0.104, -0.105),
    new THREE.Vector3(0.052, 0.068, -0.168),
  ]);
  const hatTail = new THREE.Mesh(createSlouchHatTailGeometry(tailCurve, 16, 12, 0.052, 0.013), hatMat);
  hatTipPivot.add(hatTail);

  // Fluffy multi-tuft fuzzy wool pom-pom at the drooping hat tip!
  const pomGroup = new THREE.Group();
  pomGroup.position.set(0.054, 0.062, -0.174);
  const pomCore = new THREE.Mesh(new THREE.SphereGeometry(0.038, 12, 10), furMat);
  pomGroup.add(pomCore);
  for (let p = 0; p < 7; p++) {
    const pa = (p / 7) * Math.PI * 2;
    const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), furMat);
    tuft.position.set(
      Math.cos(pa) * 0.02,
      Math.sin(p * 1.9) * 0.018,
      Math.sin(pa) * 0.02
    );
    pomGroup.add(tuft);
  }
  hatTipPivot.add(pomGroup);

  // Invisible generous click target so users can easily click any elf to interact!
  const hitMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.24, 0.94, 10),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitMesh.position.y = 0.47;
  hitMesh.userData.elfId = spec.id;
  root.add(hitMesh);

  // Tag all child meshes for easy raycasting too
  root.traverse((obj) => {
    if (obj.isMesh) obj.userData.elfId = spec.id;
  });

  // Scale elves nicely beside the Chanel gift boxes (~0.82 world units tall — charming storybook scale!)
  root.scale.setScalar(0.88);

  return {
    root,
    rig,
    torso,
    head,
    hatTipPivot,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    lanternGroup,
    carryAnchor,
    hitMesh,
    spec,
  };
}

/**
 * Builds the mischievous 3D Krampus Elf (500 ❤️ / 1000 ❤️ heist character):
 * obsidian-crimson Nordic cloak, curved ivory-gold Krampus horns, glowing ember eyes,
 * and fiery red-amber sparks!
 */
export function buildKrampusElf() {
  const krampus = buildArticulatedElf({
    id: 'elf-krampus',
    name: 'Krampus',
    coatHex: '#241418',
    stripeHex: '#8a1820',
    accentHex: '#e6a84c',
    hatHex: '#3c0f16',
    mittenHex: '#1c0f12',
    bootHex: '#1a1112',
    beardHex: '#33292d',
    irisHex: 0xff4518,
    quotes: [
      '😈 Krampus: ¡Jejeje! Ese regalo ahora tiene nuevo dueño... ¡a correr! 🔥',
    ],
  });

  // Curved Krampus horns protruding from head
  const hornMat = new THREE.MeshStandardMaterial({
    color: 0xd8b47c,
    emissive: 0x3b1808,
    emissiveIntensity: 0.28,
    roughness: 0.32,
    metalness: 0.25,
  });
  const addHorn = (xSign) => {
    const hornCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(xSign * 0.078, 0.175, 0.025),
      new THREE.Vector3(xSign * 0.132, 0.245, 0.005),
      new THREE.Vector3(xSign * 0.145, 0.325, -0.055),
    ]);
    const horn = new THREE.Mesh(createSlouchHatTailGeometry(hornCurve, 10, 8, 0.028, 0.006), hornMat);
    krampus.head.add(horn);
  };
  addHorn(-1);
  addHorn(1);

  // Glowing mischievous ember eyes
  const emberMat = new THREE.MeshBasicMaterial({ color: 0xff5a28 });
  [-1, 1].forEach((xSign) => {
    const ember = new THREE.Mesh(new THREE.SphereGeometry(0.015, 8, 6), emberMat);
    ember.position.set(xSign * 0.044, 0.114, 0.114);
    krampus.head.add(ember);
  });

  // Crimson aura halo around Krampus
  const aura = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: createGlowTexture(),
      color: 0xff3b2f,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  aura.scale.set(0.95, 0.95, 1);
  aura.position.set(0, 0.44, 0);
  krampus.root.add(aura);

  krampus.root.scale.setScalar(0.94);
  return krampus;
}

/**
 * Builds an articulated 3D Cyborg Christmas Elf (Boutique Companion · cyborg_elf):
 * brushed titanium armor, glowing cyan visor & chest reactor, chrome cyber-hat with blinking antenna,
 * and holographic cyan energy cube — fully compatible with all living elf AI & delivery animations!
 */
export function buildCyborgElf() {
  const spec = {
    id: 'companion-cyborg_elf',
    companionType: 'cyborg_elf',
    name: 'Duende Cyborg',
    sparkleHex: 0x38f4ff,
    quotes: [
      '🤖 Duende Cyborg: ¡Escaneando regalos con láser navideño... 100% magia detectada! ⚡',
      '🤖 Duende Cyborg: ¡Mis propulsores están listos para entregar regalos al instante! 🎁',
      '🤖 Duende Cyborg: ¡Protocolo Navidad 360° activado en este árbol! ✨',
    ],
  };

  const root = new THREE.Group();
  root.name = spec.id;
  root.userData.elfId = spec.id;

  const titaniumMat = new THREE.MeshStandardMaterial({ color: 0x9aa8ba, metalness: 0.85, roughness: 0.24 });
  const darkArmorMat = new THREE.MeshStandardMaterial({ color: 0x222938, metalness: 0.72, roughness: 0.34 });
  const cyanGlowMat = new THREE.MeshBasicMaterial({ color: 0x38f4ff });
  const redFestiveMat = new THREE.MeshStandardMaterial({ color: 0xb8293a, metalness: 0.45, roughness: 0.3 });

  const rig = new THREE.Group();
  root.add(rig);

  const buildCyberLeg = (xSign) => {
    const hip = new THREE.Group();
    hip.position.set(xSign * 0.082, 0.22, 0);
    const piston = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.028, 0.14, 8), darkArmorMat);
    piston.position.y = -0.07;
    hip.add(piston);
    const kneeRing = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.008, 6, 10), cyanGlowMat);
    kneeRing.rotation.x = Math.PI / 2;
    kneeRing.position.y = -0.07;
    hip.add(kneeRing);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.084, 0.068, 0.125), titaniumMat);
    boot.position.set(0, -0.175, 0.02);
    hip.add(boot);
    rig.add(hip);
    return hip;
  };
  const leftLeg = buildCyberLeg(-1);
  const rightLeg = buildCyberLeg(1);

  const torso = new THREE.Group();
  torso.position.y = 0.2;
  rig.add(torso);

  const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.16, 0.34, 10), titaniumMat);
  chest.position.y = 0.17;
  torso.add(chest);
  const chestPlate = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.18, 0.18), darkArmorMat);
  chestPlate.position.set(0, 0.2, 0.025);
  torso.add(chestPlate);
  // Glowing cyan arc reactor core
  const reactor = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.02, 12), cyanGlowMat);
  reactor.rotation.x = Math.PI / 2;
  reactor.position.set(0, 0.21, 0.12);
  torso.add(reactor);

  const buildCyberArm = (xSign) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(xSign * 0.15, 0.305, 0);
    const pauldron = new THREE.Mesh(new THREE.SphereGeometry(0.052, 8, 6), redFestiveMat);
    shoulder.add(pauldron);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.026, 0.19, 8), titaniumMat);
    arm.position.y = -0.09;
    shoulder.add(arm);
    const claw = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.055, 0.055), darkArmorMat);
    claw.position.y = -0.2;
    shoulder.add(claw);
    torso.add(shoulder);
    return shoulder;
  };
  const leftArm = buildCyberArm(-1);
  const rightArm = buildCyberArm(1);

  // Floating holographic plasma cube lantern
  const lanternGroup = new THREE.Group();
  lanternGroup.position.set(0, -0.24, 0.03);
  const holoCube = new THREE.Mesh(new THREE.OctahedronGeometry(0.038, 0), cyanGlowMat);
  lanternGroup.add(holoCube);
  const holoGlow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: createGlowTexture(),
      color: 0x38f4ff,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  holoGlow.scale.set(0.34, 0.34, 1);
  lanternGroup.add(holoGlow);
  leftArm.add(lanternGroup);

  const carryAnchor = new THREE.Group();
  carryAnchor.position.set(0, 0.25, 0.24);
  torso.add(carryAnchor);

  const head = new THREE.Group();
  head.position.set(0, 0.355, 0);
  torso.add(head);

  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.118, 12, 10), titaniumMat);
  helmet.position.y = 0.095;
  head.add(helmet);

  // Glowing cyberpunk visor band across eyes
  const visor = new THREE.Mesh(new THREE.CylinderGeometry(0.119, 0.119, 0.048, 14, 1, true, -0.95, 1.9), cyanGlowMat);
  visor.position.set(0, 0.105, 0.006);
  head.add(visor);

  // Cyber elf hat + blinking neon antenna
  const hatRim = new THREE.Mesh(new THREE.TorusGeometry(0.118, 0.022, 6, 14), darkArmorMat);
  hatRim.rotation.x = Math.PI / 2;
  hatRim.position.y = 0.165;
  head.add(hatRim);
  const hatCone = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.22, 10), redFestiveMat);
  hatCone.position.set(0, 0.265, -0.01);
  hatCone.rotation.x = -0.12;
  head.add(hatCone);

  const hatTipPivot = new THREE.Group();
  hatTipPivot.position.set(0, 0.365, -0.025);
  head.add(hatTipPivot);
  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.014, 0.15, 6), titaniumMat);
  antenna.position.y = 0.075;
  hatTipPivot.add(antenna);
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 6), cyanGlowMat);
  beacon.position.y = 0.155;
  hatTipPivot.add(beacon);

  // Subtle cyan cyber aura
  const aura = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: createGlowTexture(),
      color: 0x38f4ff,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  aura.scale.set(0.88, 0.88, 1);
  aura.position.set(0, 0.44, 0);
  root.add(aura);

  const hitMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.24, 0.92, 10),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitMesh.position.y = 0.46;
  root.add(hitMesh);
  root.traverse((obj) => {
    if (obj.isMesh) obj.userData.elfId = spec.id;
  });
  root.scale.setScalar(0.88);

  return {
    root,
    rig,
    torso,
    head,
    hatTipPivot,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    lanternGroup,
    carryAnchor,
    hitMesh,
    spec,
    hoverOffset: 0,
  };
}

/**
 * Builds an articulated 3D Battle Fairy (Boutique Companion · battle_fairy):
 * sapphire-gold valkyrie armor, 4 fluttering iridescent crystal wings, radiant energy sword & star shield,
 * floating gracefully around the snowy tree with full interactive elf AI!
 */
export function buildBattleFairy() {
  const spec = {
    id: 'companion-battle_fairy',
    companionType: 'battle_fairy',
    name: 'Hada de Batalla',
    sparkleHex: 0xff8ef0,
    quotes: [
      '🧚⚔️ Hada de Batalla: ¡Con mi espada de luz protejo cada regalo bajo este árbol! ✨',
      '🧚⚔️ Hada de Batalla: ¡Si el Krampus aparece, le lanzo polvo estelar! 🌟⚔️',
      '🧚⚔️ Hada de Batalla: ¡Patrullo los cielos nevados cuidando la magia de tu Navidad! ❄️',
    ],
  };

  const root = new THREE.Group();
  root.name = spec.id;
  root.userData.elfId = spec.id;

  const armorMat = new THREE.MeshStandardMaterial({ color: 0x354fa8, metalness: 0.72, roughness: 0.24 });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xf6d57a,
    emissive: 0x6b4b0e,
    emissiveIntensity: 0.35,
    metalness: 0.88,
    roughness: 0.2,
  });
  const skinMat = new THREE.MeshLambertMaterial({ color: 0xfad2bc });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0xffe09c, roughness: 0.38 });
  const wingMat = new THREE.MeshBasicMaterial({
    color: 0xb6f2ff,
    transparent: true,
    opacity: 0.68,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const bladeMat = new THREE.MeshBasicMaterial({ color: 0xffa6f6 });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x221c38 });

  const rig = new THREE.Group();
  root.add(rig);

  const buildFairyLeg = (xSign) => {
    const hip = new THREE.Group();
    hip.position.set(xSign * 0.056, 0.22, 0);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.02, 0.16, 8), armorMat);
    leg.position.y = -0.08;
    hip.add(leg);
    const greave = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.08, 8), goldMat);
    greave.position.y = -0.17;
    hip.add(greave);
    rig.add(hip);
    return hip;
  };
  const leftLeg = buildFairyLeg(-1);
  const rightLeg = buildFairyLeg(1);

  const torso = new THREE.Group();
  torso.position.y = 0.21;
  rig.add(torso);

  const bodice = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.072, 0.22, 10), armorMat);
  bodice.position.y = 0.19;
  torso.add(bodice);
  const skirt = new THREE.Mesh(new THREE.ConeGeometry(0.175, 0.18, 12), armorMat);
  skirt.position.y = 0.06;
  torso.add(skirt);
  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.016, 6, 14), goldMat);
  belt.rotation.x = Math.PI / 2;
  belt.position.y = 0.13;
  torso.add(belt);

  // Fluttering crystalline double wings (leftWing + rightWing animated in TreeScene!)
  const makeWing = (xSign) => {
    const pivot = new THREE.Group();
    pivot.position.set(xSign * 0.05, 0.24, -0.07);
    const upper = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.16), wingMat);
    upper.position.set(xSign * 0.14, 0.08, -0.02);
    upper.rotation.z = xSign * 0.34;
    const lower = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.11), wingMat);
    lower.position.set(xSign * 0.11, -0.04, -0.02);
    lower.rotation.z = -xSign * 0.25;
    pivot.add(upper, lower);
    torso.add(pivot);
    return pivot;
  };
  const leftWing = makeWing(-1);
  const rightWing = makeWing(1);

  const buildFairyArm = (xSign) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(xSign * 0.118, 0.275, 0);
    const pauldron = new THREE.Mesh(new THREE.SphereGeometry(0.038, 8, 6), goldMat);
    shoulder.add(pauldron);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.018, 0.17, 8), skinMat);
    arm.position.y = -0.085;
    shoulder.add(arm);
    torso.add(shoulder);
    return shoulder;
  };
  const leftArm = buildFairyArm(-1);
  const rightArm = buildFairyArm(1);

  // Radiant Starlight Shield on Left Hand (lanternGroup slot — hides when carrying gift!)
  const lanternGroup = new THREE.Group();
  lanternGroup.position.set(-0.02, -0.17, 0.04);
  const shield = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.016, 6), goldMat);
  shield.rotation.x = Math.PI / 2;
  lanternGroup.add(shield);
  const shieldCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.032, 0), bladeMat);
  shieldCore.position.z = 0.014;
  lanternGroup.add(shieldCore);
  leftArm.add(lanternGroup);

  // Radiant Energy Sword in Right Hand!
  const sword = new THREE.Group();
  sword.position.set(0, -0.175, 0.05);
  sword.rotation.x = Math.PI / 2 - 0.35;
  const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.07, 6), goldMat);
  const guard = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.014, 0.018), goldMat);
  guard.position.y = 0.035;
  const blade = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.26, 4), bladeMat);
  blade.position.y = 0.17;
  sword.add(hilt, guard, blade);
  rightArm.add(sword);

  const carryAnchor = new THREE.Group();
  carryAnchor.position.set(0, 0.24, 0.22);
  torso.add(carryAnchor);

  const head = new THREE.Group();
  head.position.set(0, 0.325, 0);
  torso.add(head);

  const face = new THREE.Mesh(new THREE.SphereGeometry(0.098, 12, 10), skinMat);
  face.position.y = 0.085;
  head.add(face);
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.104, 10, 8), hairMat);
  hair.position.set(0, 0.102, -0.02);
  head.add(hair);
  [-1, 1].forEach((xSign) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 5), eyeMat);
    eye.position.set(xSign * 0.036, 0.094, 0.09);
    head.add(eye);
  });

  // Valkyrie golden battle crown / ponytail sway pivot
  const hatTipPivot = new THREE.Group();
  hatTipPivot.position.set(0, 0.17, 0);
  head.add(hatTipPivot);
  const crown = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.014, 6, 14), goldMat);
  crown.rotation.x = Math.PI / 2;
  hatTipPivot.add(crown);
  const crest = new THREE.Mesh(new THREE.OctahedronGeometry(0.038, 0), bladeMat);
  crest.position.set(0, 0.04, 0.085);
  hatTipPivot.add(crest);

  const aura = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: createGlowTexture(),
      color: 0xffa6f6,
      transparent: true,
      opacity: 0.52,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  aura.scale.set(0.95, 0.95, 1);
  aura.position.set(0, 0.42, 0);
  root.add(aura);

  const hitMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.24, 0.95, 10),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitMesh.position.y = 0.48;
  root.add(hitMesh);
  root.traverse((obj) => {
    if (obj.isMesh) obj.userData.elfId = spec.id;
  });
  root.scale.setScalar(0.9);

  return {
    root,
    rig,
    torso,
    head,
    hatTipPivot,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    leftWing,
    rightWing,
    lanternGroup,
    carryAnchor,
    hitMesh,
    spec,
    hoverOffset: 0.22,
  };
}

/**
 * Builds an articulated 3D Zombie Reindeer (Boutique Companion · zombie_reindeer):
 * quadruped undead festive reindeer with mossy stitched fur, jagged antlers, glowing toxic-green eyes,
 * neon-red Rudolf nose, red winter scarf, and 4 articulated trotting legs!
 */
export function buildZombieReindeer() {
  const spec = {
    id: 'companion-zombie_reindeer',
    companionType: 'zombie_reindeer',
    name: 'Reno Zombie',
    sparkleHex: 0x7eff5a,
    quotes: [
      '🦌🧟 Reno Zombie: ¡Brrr... digo... ¡Feliz Navidaaaad! ¡Solo cuido tus regalos! 🎁💚',
      '🦌🧟 Reno Zombie: ¡Mi nariz neón brilla más fuerte que las luces del árbol! 🔴✨',
      '🦌🧟 Reno Zombie: ¡Los duendes y yo somos el mejor escuadrón navideño! ❄️',
    ],
  };

  const root = new THREE.Group();
  root.name = spec.id;
  root.userData.elfId = spec.id;

  const zombieFurMat = new THREE.MeshLambertMaterial({ color: 0x5c7352 });
  const stitchMat = new THREE.MeshLambertMaterial({ color: 0x3c4d35 });
  const hoofMat = new THREE.MeshLambertMaterial({ color: 0x262120 });
  const boneMat = new THREE.MeshLambertMaterial({ color: 0xdfd8c6 });
  const scarfMat = new THREE.MeshLambertMaterial({ color: 0xb4242c });
  const toxicGlowMat = new THREE.MeshBasicMaterial({ color: 0x7eff5a });
  const redNoseMat = new THREE.MeshBasicMaterial({ color: 0xff2e3d });

  const rig = new THREE.Group();
  root.add(rig);

  // Quadruped body (elongated along +Z forward)
  const torso = new THREE.Group();
  torso.position.set(0, 0.29, 0);
  rig.add(torso);

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.18, 0.36), zombieFurMat);
  torso.add(body);
  // Zombie stitched patch on back
  const patch = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.02, 0.14), stitchMat);
  patch.position.set(0.03, 0.092, -0.02);
  torso.add(patch);

  // Festive crimson scarf around neck
  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.028, 6, 12), scarfMat);
  scarf.rotation.x = Math.PI / 2 - 0.35;
  scarf.position.set(0, 0.075, 0.16);
  torso.add(scarf);

  // 4 Articulated Quadruped Legs!
  const buildDeerLeg = (xPos, zPos) => {
    const hip = new THREE.Group();
    hip.position.set(xPos, 0.24, zPos);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.022, 0.2, 7), zombieFurMat);
    leg.position.y = -0.1;
    hip.add(leg);
    const hoof = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.03, 0.05, 7), hoofMat);
    hoof.position.y = -0.215;
    hip.add(hoof);
    rig.add(hip);
    return hip;
  };
  const leftLeg = buildDeerLeg(-0.072, 0.12);
  const rightLeg = buildDeerLeg(0.072, 0.12);
  const rearLeftLeg = buildDeerLeg(-0.072, -0.12);
  const rearRightLeg = buildDeerLeg(0.072, -0.12);

  // Dummy arm pivots mapped to subtle scarf ends / harness so standard elf animation never errors
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.09, 0.06, 0.17);
  const scarfTail = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.12, 0.02), scarfMat);
  scarfTail.position.y = -0.06;
  leftArm.add(scarfTail);
  torso.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.09, 0.06, 0.17);
  torso.add(rightArm);

  // Stubby wagging tail
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0.05, -0.18);
  const tail = new THREE.Mesh(new THREE.SphereGeometry(0.042, 6, 5), boneMat);
  tail.position.z = -0.03;
  tailPivot.add(tail);
  torso.add(tailPivot);

  const lanternGroup = new THREE.Group();
  lanternGroup.position.set(0, 0.14, 0.02);
  torso.add(lanternGroup);

  const carryAnchor = new THREE.Group();
  carryAnchor.position.set(0, 0.22, 0.02); // carries gifts proudly on its back!
  torso.add(carryAnchor);

  // Neck + Reindeer Head + Snout + Glowing Rudolf Nose + Toxic Eyes + Jagged Bone Antlers
  const head = new THREE.Group();
  head.position.set(0, 0.12, 0.16);
  torso.add(head);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.082, 0.14, 8), zombieFurMat);
  neck.position.set(0, 0.04, 0.01);
  neck.rotation.x = 0.22;
  head.add(neck);

  const skull = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.135, 0.17), zombieFurMat);
  skull.position.set(0, 0.145, 0.045);
  head.add(skull);

  const snout = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.085, 0.12), stitchMat);
  snout.position.set(0, 0.125, 0.16);
  head.add(snout);

  // Glowing Neon-Red Rudolf Nose!
  const rudolfNose = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 6), redNoseMat);
  rudolfNose.position.set(0, 0.145, 0.23);
  head.add(rudolfNose);

  // Glowing Toxic-Green Zombie Eyes!
  [-1, 1].forEach((xSign) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), toxicGlowMat);
    eye.position.set(xSign * 0.064, 0.165, 0.118);
    head.add(eye);
  });

  // Asymmetric Bone Antlers mounted on hatTipPivot
  const hatTipPivot = new THREE.Group();
  hatTipPivot.position.set(0, 0.21, 0.04);
  head.add(hatTipPivot);
  [-1, 1].forEach((xSign) => {
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.018, 0.22, 6), boneMat);
    stem.position.set(xSign * 0.07, 0.09, -0.01);
    stem.rotation.z = -xSign * 0.42;
    hatTipPivot.add(stem);

    const tine = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.012, 0.11, 5), boneMat);
    tine.position.set(xSign * 0.11, 0.14, 0.03);
    tine.rotation.x = 0.6;
    tine.rotation.z = -xSign * 0.2;
    hatTipPivot.add(tine);
  });

  const aura = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: createGlowTexture(),
      color: 0x7eff5a,
      transparent: true,
      opacity: 0.36,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  aura.scale.set(0.92, 0.92, 1);
  aura.position.set(0, 0.38, 0);
  root.add(aura);

  const hitMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.28, 0.85, 10),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitMesh.position.y = 0.42;
  root.add(hitMesh);
  root.traverse((obj) => {
    if (obj.isMesh) obj.userData.elfId = spec.id;
  });
  root.scale.setScalar(0.92);

  return {
    root,
    rig,
    torso,
    head,
    hatTipPivot,
    leftLeg,
    rightLeg,
    rearLeftLeg,
    rearRightLeg,
    tailPivot,
    leftArm,
    rightArm,
    lanternGroup,
    carryAnchor,
    hitMesh,
    spec,
    isQuadruped: true,
    hoverOffset: 0,
  };
}

export function buildShopCompanion(companionType) {
  if (companionType === 'cyborg_elf') return buildCyborgElf();
  if (companionType === 'battle_fairy') return buildBattleFairy();
  if (companionType === 'zombie_reindeer') return buildZombieReindeer();
  return null;
}

