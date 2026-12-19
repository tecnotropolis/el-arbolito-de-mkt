import * as THREE from 'three';

/**
 * MÓDULO ULTRA-REALISTA 3D — Sculpted Volumetric SkinnedMesh Hero & Weapon Engine
 *
 * Transforms the user's exact 16 official character artworks (`public/assets/lords-battle/heroes-3d/`)
 * and 17 official weapon artworks (`public/assets/lords-battle/weapons-3d/`) into genuine
 * watertight 3D volumetric sculpted `THREE.SkinnedMesh` heroes with:
 *   - Front + Back depth-displaced sculpted 3D shells + stitched silhouette side-rim (zero gaps at 360°)
 *   - Real tangent-space PBR Normal Maps + isolated Emissive Glow Maps (eyes, magma, crystals, neon runes)
 *   - Real 14-bone `THREE.Skeleton` with smooth multi-bone vertex skinning (Idle breathing, Run stride,
 *     3-phase Attack / Q / E / Ultimate combat choreography)
 *   - Sculpted 3D official weapons mounted directly onto the rigged hand/forearm bones with live weaponTip anchors
 */

const HERO_BASE_PATH = './assets/lords-battle/heroes-3d';
const WEAPON_BASE_PATH = './assets/lords-battle/weapons-3d';

const textureLoader = new THREE.TextureLoader();
const heroDataCache = new Map();
const weaponDataCache = new Map();
let metricsPromise = null;

// Per-hero exact weapon mounting configuration (matching the official weapon artwork orientation!)
// Note: Individual weapon images have handles at bottom-left (-45°) or bottom-center depending on artwork.
// `pivotUV` = [u, v] where the hero's hand grips the weapon (u: 0 left..1 right, v: 0 bottom..1 top).
// `tipUV`   = [u, v] where the blade/muzzle VFX emits.
// `rotZ`    = base Z alignment so the weapon points naturally upward/forward from the hand.
const WEAPON_MOUNT_CONFIG = {
  '01_krampus_rex': {
    right: { key: '01_krampus_rex', size: 1.28, pivotUV: [0.16, 0.14], tipUV: [0.76, 0.80], rot: [0.22, -0.25, -0.35], pos: [0.02, -0.02, 0.14] },
  },
  '02_magnus_cascanueces': {
    right: { key: '02_magnus_cascanueces', size: 1.56, pivotUV: [0.50, 0.28], tipUV: [0.50, 0.92], rot: [0.18, -0.2, 0.18], pos: [0.02, -0.04, 0.14] },
  },
  '03_bjorn_escarcha': {
    right: { key: '03_bjorn_escarcha', size: 1.18, pivotUV: [0.50, 0.18], tipUV: [0.50, 0.88], rot: [0.22, -0.2, 0.15], pos: [0.02, -0.02, 0.14] },
    left: { key: '03a_bjorn_shield', size: 1.18, pivotUV: [0.50, 0.50], tipUV: [0.50, 0.85], rot: [0.05, 0.55, -0.08], pos: [0.04, 0.04, 0.18], onForearm: true },
  },
  '04_klaus_vanguardia': {
    right: { key: '04_klaus_vanguardia', size: 1.52, pivotUV: [0.18, 0.18], tipUV: [0.88, 0.88], rot: [0.2, -0.22, -0.45], pos: [0.02, -0.02, 0.14] },
  },
  '05_valkiria_noel': {
    right: { key: '05_valkiria_noel', size: 1.62, pivotUV: [0.34, 0.34], tipUV: [0.90, 0.90], rot: [0.24, -0.25, -0.42], pos: [0.01, -0.02, 0.14] },
  },
  '06_ragnar_reno_negro': {
    right: { key: '06_ragnar_reno_negro', size: 1.12, pivotUV: [0.54, 0.22], tipUV: [0.30, 0.84], rot: [0.22, -0.2, 0.22], pos: [0.02, -0.02, 0.14] },
    left: { key: '06_ragnar_reno_negro', size: 1.12, pivotUV: [0.54, 0.22], tipUV: [0.30, 0.84], rot: [0.22, 0.2, -0.22], pos: [-0.02, -0.02, 0.14], flipX: true },
  },
  '07_nyx_carbon': {
    right: { key: '07_nyx_carbon', size: 0.78, pivotUV: [0.50, 0.22], tipUV: [0.50, 0.92], rot: [0.3, -0.25, 2.75], pos: [0.0, -0.02, 0.12] },
    left: { key: '07_nyx_carbon', size: 0.78, pivotUV: [0.50, 0.22], tipUV: [0.50, 0.92], rot: [0.3, 0.25, -2.75], pos: [0.0, -0.02, 0.12], flipX: true },
  },
  '08_jack_cero': {
    right: { key: '08_jack_cero', size: 1.62, pivotUV: [0.62, 0.34], tipUV: [0.22, 0.82], rot: [0.18, -0.2, 0.55], pos: [0.02, -0.04, 0.14] },
  },
  '09_kael_estrella_fugaz': {
    right: { key: '09_kael_estrella_fugaz', size: 1.42, pivotUV: [0.18, 0.20], tipUV: [0.88, 0.90], rot: [0.22, -0.22, -0.42], pos: [0.02, -0.02, 0.14] },
  },
  '10_seraphina_boreal': {
    right: { key: '10_seraphina_boreal', size: 1.52, pivotUV: [0.50, 0.34], tipUV: [0.50, 0.88], rot: [0.15, -0.18, 0.14], pos: [0.02, -0.02, 0.14] },
  },
  '11_baltazar_arcano': {
    left: { key: '11_baltazar_arcano', size: 0.76, pivotUV: [0.50, 0.45], tipUV: [0.50, 0.75], rot: [-0.25, -0.25, 0.08], pos: [0.16, 0.26, 0.22], floatHover: true },
    orbitOrbs: true,
  },
  '12_ignis_chimenea': {
    right: { key: '12_ignis_chimenea', size: 0.92, pivotUV: [0.50, 0.88], tipUV: [0.50, 0.34], rot: [0.08, -0.15, 0.05], pos: [0.02, -0.02, 0.16] },
  },
  '13_lyra_cascabel': {
    right: { key: '13_lyra_cascabel', size: 1.24, pivotUV: [0.28, 0.28], tipUV: [0.84, 0.72], rot: [0.12, -0.35, -0.62], pos: [-0.04, 0.04, 0.18] },
  },
  '14_orion_cazador': {
    left: { key: '14_orion_cazador', size: 1.32, pivotUV: [0.44, 0.50], tipUV: [0.70, 0.55], rot: [0.1, 0.38, -0.12], pos: [0.04, 0.02, 0.18] },
  },
  '15_noelia_campana_oro': {
    right: { key: '15_noelia_campana_oro', size: 1.52, pivotUV: [0.50, 0.34], tipUV: [0.50, 0.86], rot: [0.14, -0.18, 0.12], pos: [0.02, -0.02, 0.14] },
  },
  '16_gizmo_taller': {
    right: { key: '16_gizmo_taller', size: 1.10, pivotUV: [0.22, 0.18], tipUV: [0.76, 0.84], rot: [0.2, -0.2, -0.38], pos: [0.02, -0.02, 0.14] },
    drone: true,
  },
};

function loadImageElement(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = url;
  });
}

function loadTextureAsync(url, isSrgb = true) {
  return new Promise((resolve, reject) => {
    textureLoader.load(
      url,
      (tex) => {
        tex.colorSpace = isSrgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        tex.anisotropy = 4;
        tex.needsUpdate = true;
        resolve(tex);
      },
      undefined,
      reject
    );
  });
}

async function getHeroMetrics() {
  if (!metricsPromise) {
    metricsPromise = fetch(`${HERO_BASE_PATH}/metrics.json`)
      .then((r) => (r.ok ? r.json() : {}))
      .catch(() => ({}));
  }
  return metricsPromise;
}

function sampleImageToGrid(img, gw, gh) {
  const canvas = document.createElement('canvas');
  canvas.width = gw;
  canvas.height = gh;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.clearRect(0, 0, gw, gh);
  ctx.drawImage(img, 0, 0, gw, gh);
  return ctx.getImageData(0, 0, gw, gh).data;
}

/**
 * Loads and caches the decoded textures + downsampled alpha/depth grid for a hero or weapon.
 */
async function loadAssetPack(basePath, key, cacheMap, gw, gh) {
  if (cacheMap.has(key)) return cacheMap.get(key);

  const rgbaUrl = `${basePath}/${key}_rgba.webp`;
  const depthUrl = `${basePath}/${key}_depth.webp`;
  const normalUrl = `${basePath}/${key}_normal.webp`;
  const emissiveUrl = `${basePath}/${key}_emissive.webp`;

  const [rgbaImg, depthImg, albedoTex, normalTex, emissiveTex] = await Promise.all([
    loadImageElement(rgbaUrl),
    loadImageElement(depthUrl),
    loadTextureAsync(rgbaUrl, true),
    loadTextureAsync(normalUrl, false),
    loadTextureAsync(emissiveUrl, true),
  ]);

  const rgbaPixels = sampleImageToGrid(rgbaImg, gw, gh);
  const depthPixels = sampleImageToGrid(depthImg, gw, gh);
  const aspect = rgbaImg.naturalWidth / Math.max(1, rgbaImg.naturalHeight);

  const pack = {
    gw,
    gh,
    aspect,
    rgbaPixels,
    depthPixels,
    albedoTex,
    normalTex,
    emissiveTex,
  };
  cacheMap.set(key, pack);
  return pack;
}

/**
 * Builds a watertight double-sided 3D volumetric sculpted BufferGeometry from an RGBA + Depth pack:
 * - Front shell displaced along +Z by anatomical depth
 * - Back shell displaced along -Z by anatomical depth * 0.90 (reversed winding for outward normals)
 * - Stitched boundary side-rim connecting front and back along every silhouette edge (zero gaps at 90°/360°!)
 *
 * Returns { geometry, frontVertexCount, totalVertexCount } where material groups:
 *   group 0 = Front + Side Rim
 *   group 1 = Back Shell
 */
function buildVolumetricReliefGeometry(pack, worldW, worldH, maxHalfDepth, pivotU = 0.5, pivotV = 0.0, mirrorX = false) {
  const { gw, gh, rgbaPixels, depthPixels } = pack;
  const cols = gw - 1;
  const rows = gh - 1;

  // Determine foreground mask on grid vertices
  const alphaVal = new Float32Array(gw * gh);
  const depthVal = new Float32Array(gw * gh);
  const solid = new Uint8Array(gw * gh);

  for (let iy = 0; iy < gh; iy++) {
    for (let ix = 0; ix < gw; ix++) {
      const idx = iy * gw + ix;
      const a = rgbaPixels[idx * 4 + 3] / 255;
      const d = depthPixels[idx * 4] / 255;
      alphaVal[idx] = a;
      depthVal[idx] = d;
      solid[idx] = a > 0.22 ? 1 : 0;
    }
  }

  // Active cells: any quad that has at least 3 solid corners
  const activeCell = new Uint8Array(cols * rows);
  const usedVert = new Uint8Array(gw * gh);

  for (let iy = 0; iy < rows; iy++) {
    for (let ix = 0; ix < cols; ix++) {
      const i00 = iy * gw + ix;
      const i10 = i00 + 1;
      const i01 = i00 + gw;
      const i11 = i01 + 1;
      const count = solid[i00] + solid[i10] + solid[i01] + solid[i11];
      if (count >= 3) {
        activeCell[iy * cols + ix] = 1;
        usedVert[i00] = 1;
        usedVert[i10] = 1;
        usedVert[i01] = 1;
        usedVert[i11] = 1;
      }
    }
  }

  // Detect silhouette boundary vertices so their Z tapers cleanly to 0 for a rounded bevel rim
  const isBoundaryVert = new Uint8Array(gw * gh);
  for (let iy = 0; iy < gh; iy++) {
    for (let ix = 0; ix < gw; ix++) {
      const idx = iy * gw + ix;
      if (!usedVert[idx]) continue;
      if (ix === 0 || iy === 0 || ix === gw - 1 || iy === gh - 1) {
        isBoundaryVert[idx] = 1;
        continue;
      }
      // If any of the 4 adjacent cells is inactive, this vertex lies on the outer silhouette
      const c00 = activeCell[(iy - 1) * cols + (ix - 1)];
      const c10 = activeCell[(iy - 1) * cols + ix];
      const c01 = activeCell[iy * cols + (ix - 1)];
      const c11 = activeCell[iy * cols + ix];
      if (!c00 || !c10 || !c01 || !c11) {
        isBoundaryVert[idx] = 1;
      }
    }
  }

  const frontMap = new Int32Array(gw * gh).fill(-1);
  const backMap = new Int32Array(gw * gh).fill(-1);
  const positions = [];
  const uvs = [];
  const normYArr = [];
  const normXArr = [];

  // Emit front shell vertices
  let vCursor = 0;
  for (let iy = 0; iy < gh; iy++) {
    const v = 1.0 - iy / (gh - 1); // v=1 top, v=0 bottom
    const py = (v - pivotV) * worldH;
    for (let ix = 0; ix < gw; ix++) {
      const idx = iy * gw + ix;
      if (!usedVert[idx]) continue;
      const uRaw = ix / (gw - 1);
      const u = mirrorX ? 1.0 - uRaw : uRaw;
      const px = (uRaw - pivotU) * worldW;
      const z = isBoundaryVert[idx] ? maxHalfDepth * 0.04 : Math.max(0.025 * maxHalfDepth, depthVal[idx] * maxHalfDepth);
      frontMap[idx] = vCursor++;
      positions.push(px, py, z);
      uvs.push(u, v);
      normXArr.push(uRaw - 0.5);
      normYArr.push(v);
    }
  }
  const frontCount = vCursor;

  // Emit back shell vertices
  for (let iy = 0; iy < gh; iy++) {
    const v = 1.0 - iy / (gh - 1);
    const py = (v - pivotV) * worldH;
    for (let ix = 0; ix < gw; ix++) {
      const idx = iy * gw + ix;
      if (!usedVert[idx]) continue;
      const uRaw = ix / (gw - 1);
      const u = mirrorX ? 1.0 - uRaw : uRaw;
      const px = (uRaw - pivotU) * worldW;
      const z = isBoundaryVert[idx] ? -maxHalfDepth * 0.04 : -Math.max(0.025 * maxHalfDepth, depthVal[idx] * maxHalfDepth * 0.9);
      backMap[idx] = vCursor++;
      positions.push(px, py, z);
      uvs.push(u, v);
      normXArr.push(uRaw - 0.5);
      normYArr.push(v);
    }
  }

  const frontIndices = [];
  const backIndices = [];

  for (let iy = 0; iy < rows; iy++) {
    for (let ix = 0; ix < cols; ix++) {
      if (!activeCell[iy * cols + ix]) continue;
      const i00 = iy * gw + ix;
      const i10 = i00 + 1;
      const i01 = i00 + gw;
      const i11 = i01 + 1;

      const f00 = frontMap[i00];
      const f10 = frontMap[i10];
      const f01 = frontMap[i01];
      const f11 = frontMap[i11];
      // Front face CCW (+Z outward): (00 -> 01 -> 11) and (00 -> 11 -> 10)
      frontIndices.push(f00, f01, f11, f00, f11, f10);

      const b00 = backMap[i00];
      const b10 = backMap[i10];
      const b01 = backMap[i01];
      const b11 = backMap[i11];
      // Back face CCW (-Z outward): reversed winding
      backIndices.push(b00, b11, b01, b00, b10, b11);

      // Stitch silhouette side-rim edges where neighboring cell is inactive
      const addRim = (ga, gb) => {
        const fa = frontMap[ga];
        const fb = frontMap[gb];
        const ba = backMap[ga];
        const bb = backMap[gb];
        frontIndices.push(fa, ba, bb, fa, bb, fb);
      };
      if (iy === 0 || !activeCell[(iy - 1) * cols + ix]) addRim(i00, i10); // top edge
      if (iy === rows - 1 || !activeCell[(iy + 1) * cols + ix]) addRim(i11, i01); // bottom edge
      if (ix === 0 || !activeCell[iy * cols + (ix - 1)]) addRim(i01, i00); // left edge
      if (ix === cols - 1 || !activeCell[iy * cols + (ix + 1)]) addRim(i10, i11); // right edge
    }
  }

  const allIndices = new Uint32Array(frontIndices.length + backIndices.length);
  allIndices.set(frontIndices, 0);
  allIndices.set(backIndices, frontIndices.length);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(new THREE.BufferAttribute(allIndices, 1));
  geometry.addGroup(0, frontIndices.length, 0);
  geometry.addGroup(frontIndices.length, backIndices.length, 1);
  geometry.computeVertexNormals();

  return { geometry, normXArr, normYArr, vertexCount: vCursor };
}

/**
 * Builds the 16-bone humanoid THREE.Skeleton aligned to the hero's measured A-pose anatomy
 * AND assigns smooth multi-bone skinIndex/skinWeight attributes to every vertex of the sculpted mesh.
 */
function rigHeroVolumetricMesh(geometry, normXArr, normYArr, worldW, worldH, heroMetrics) {
  const handR = heroMetrics?.handR || [-0.37, 0.49];
  const handL = heroMetrics?.handL || [0.37, 0.49];

  // Key joint world positions (matching A-pose: hero Right hand is on -X, hero Left hand is on +X)
  const yPelvis = 0.48 * worldH;
  const ySpine = 0.60 * worldH;
  const yChest = 0.72 * worldH;
  const yHead = 0.83 * worldH;

  const shoulderX = 0.16 * worldW;
  const yShoulder = 0.74 * worldH;

  const rxHand = handR[0] * worldW;
  const ryHand = handR[1] * worldH;
  const lxHand = handL[0] * worldW;
  const lyHand = handL[1] * worldH;

  const rxElbow = (-shoulderX + rxHand) * 0.52;
  const ryElbow = (yShoulder + ryHand) * 0.52;
  const lxElbow = (shoulderX + lxHand) * 0.52;
  const lyElbow = (yShoulder + lyHand) * 0.52;

  const hipX = 0.105 * worldW;
  const yHip = 0.46 * worldH;
  const yKnee = 0.25 * worldH;
  const yAnkle = 0.06 * worldH;

  // Create hierarchical THREE.Bones
  const bPelvis = new THREE.Bone(); bPelvis.name = 'pelvis'; bPelvis.position.set(0, yPelvis, 0);
  const bSpine = new THREE.Bone(); bSpine.name = 'spine'; bSpine.position.set(0, ySpine - yPelvis, 0);
  const bChest = new THREE.Bone(); bChest.name = 'chest'; bChest.position.set(0, yChest - ySpine, 0);
  const bHead = new THREE.Bone(); bHead.name = 'head'; bHead.position.set(0, yHead - yChest, 0);

  // Right arm (-X in front view)
  const bShoulderR = new THREE.Bone(); bShoulderR.name = 'shoulderR'; bShoulderR.position.set(-shoulderX, yShoulder - yChest, 0);
  const bElbowR = new THREE.Bone(); bElbowR.name = 'elbowR'; bElbowR.position.set(rxElbow - (-shoulderX), ryElbow - yShoulder, 0);
  const bHandR = new THREE.Bone(); bHandR.name = 'handR'; bHandR.position.set(rxHand - rxElbow, ryHand - ryElbow, 0);

  // Left arm (+X in front view)
  const bShoulderL = new THREE.Bone(); bShoulderL.name = 'shoulderL'; bShoulderL.position.set(shoulderX, yShoulder - yChest, 0);
  const bElbowL = new THREE.Bone(); bElbowL.name = 'elbowL'; bElbowL.position.set(lxElbow - shoulderX, lyElbow - yShoulder, 0);
  const bHandL = new THREE.Bone(); bHandL.name = 'handL'; bHandL.position.set(lxHand - lxElbow, lyHand - lyElbow, 0);

  // Right leg (-X)
  const bHipR = new THREE.Bone(); bHipR.name = 'hipR'; bHipR.position.set(-hipX, yHip - yPelvis, 0);
  const bKneeR = new THREE.Bone(); bKneeR.name = 'kneeR'; bKneeR.position.set(0, yKnee - yHip, 0);
  const bAnkleR = new THREE.Bone(); bAnkleR.name = 'ankleR'; bAnkleR.position.set(0, yAnkle - yKnee, 0);

  // Left leg (+X)
  const bHipL = new THREE.Bone(); bHipL.name = 'hipL'; bHipL.position.set(hipX, yHip - yPelvis, 0);
  const bKneeL = new THREE.Bone(); bKneeL.name = 'kneeL'; bKneeL.position.set(0, yKnee - yHip, 0);
  const bAnkleL = new THREE.Bone(); bAnkleL.name = 'ankleL'; bAnkleL.position.set(0, yAnkle - yKnee, 0);

  // Back mount (for orbiting orbs / drones)
  const bBackMount = new THREE.Bone(); bBackMount.name = 'backMount'; bBackMount.position.set(0, 0.04 * worldH, -0.18);

  // Assemble hierarchy
  bPelvis.add(bSpine);
  bSpine.add(bChest);
  bChest.add(bHead, bShoulderR, bShoulderL, bBackMount);
  bShoulderR.add(bElbowR); bElbowR.add(bHandR);
  bShoulderL.add(bElbowL); bElbowL.add(bHandL);
  bPelvis.add(bHipR, bHipL);
  bHipR.add(bKneeR); bKneeR.add(bAnkleR);
  bHipL.add(bKneeL); bKneeL.add(bAnkleL);

  // Ordered bone array (indices 0..15)
  const bones = [
    bPelvis,    // 0
    bSpine,     // 1
    bChest,     // 2
    bHead,      // 3
    bShoulderR, // 4
    bElbowR,    // 5
    bHandR,     // 6
    bShoulderL, // 7
    bElbowL,    // 8
    bHandL,     // 9
    bHipR,      // 10
    bKneeR,     // 11
    bAnkleR,    // 12
    bHipL,      // 13
    bKneeL,     // 14
    bAnkleL,    // 15
  ];

  // Anatomical capsule segments in normalized (nx, ny) space for smooth skinning
  const nShoulderX = 0.16;
  const nHipX = 0.105;
  const segs = [
    { bone: 0,  ax: 0,           ay: 0.46, bx: 0,           by: 0.54, radius: 0.15 }, // pelvis
    { bone: 1,  ax: 0,           ay: 0.54, bx: 0,           by: 0.66, radius: 0.14 }, // spine
    { bone: 2,  ax: 0,           ay: 0.66, bx: 0,           by: 0.78, radius: 0.16 }, // chest
    { bone: 3,  ax: 0,           ay: 0.80, bx: 0,           by: 0.96, radius: 0.13 }, // head/helmet
    // Right arm (-X)
    { bone: 4,  ax: -nShoulderX, ay: 0.74, bx: (handR[0] - nShoulderX) * 0.52, by: (0.74 + handR[1]) * 0.52, radius: 0.08 },
    { bone: 5,  ax: (handR[0] - nShoulderX) * 0.52, by: handR[1], bx: handR[0], ay: (0.74 + handR[1]) * 0.52, radius: 0.075 },
    { bone: 6,  ax: handR[0],    ay: handR[1], bx: handR[0] * 1.04, by: handR[1] - 0.03, radius: 0.06 },
    // Left arm (+X)
    { bone: 7,  ax: nShoulderX,  ay: 0.74, bx: (handL[0] + nShoulderX) * 0.52, by: (0.74 + handL[1]) * 0.52, radius: 0.08 },
    { bone: 8,  ax: (handL[0] + nShoulderX) * 0.52, ay: (0.74 + handL[1]) * 0.52, bx: handL[0], by: handL[1], radius: 0.075 },
    { bone: 9,  ax: handL[0],    ay: handL[1], bx: handL[0] * 1.04, by: handL[1] - 0.03, radius: 0.06 },
    // Right leg (-X)
    { bone: 10, ax: -nHipX,      ay: 0.44, bx: -nHipX * 1.08, by: 0.25, radius: 0.095 },
    { bone: 11, ax: -nHipX * 1.08, ay: 0.25, bx: -nHipX * 1.15, by: 0.07, radius: 0.085 },
    { bone: 12, ax: -nHipX * 1.15, ay: 0.07, bx: -nHipX * 1.2,  by: 0.01, radius: 0.07 },
    // Left leg (+X)
    { bone: 13, ax: nHipX,       ay: 0.44, bx: nHipX * 1.08,  by: 0.25, radius: 0.095 },
    { bone: 14, ax: nHipX * 1.08, ay: 0.25, bx: nHipX * 1.15, by: 0.07, radius: 0.085 },
    { bone: 15, ax: nHipX * 1.15, ay: 0.07, bx: nHipX * 1.2,  by: 0.01, radius: 0.07 },
  ];

  const vCount = normXArr.length;
  const skinIndices = new Uint16Array(vCount * 4);
  const skinWeights = new Float32Array(vCount * 4);

  const pointToSegDistSq = (px, py, ax, ay, bx, by) => {
    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy + 1e-6;
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
    const cx = ax + t * dx;
    const cy = ay + t * dy;
    return (px - cx) * (px - cx) + (py - cy) * (py - cy);
  };

  for (let i = 0; i < vCount; i++) {
    const nx = normXArr[i];
    const ny = normYArr[i];

    // Pick top 4 nearest bone influences using smooth Gaussian distance weighting
    // Enforce side isolation on arms & legs so left leg never pulls right leg!
    const scores = [];
    for (let s = 0; s < segs.length; s++) {
      const seg = segs[s];
      // Prevent cross-side pulling on limbs
      if ((seg.bone >= 4 && seg.bone <= 6) && nx > -0.06) continue;
      if ((seg.bone >= 7 && seg.bone <= 9) && nx < 0.06) continue;
      if ((seg.bone >= 10 && seg.bone <= 12) && (nx > 0.02 || ny > 0.53)) continue;
      if ((seg.bone >= 13 && seg.bone <= 15) && (nx < -0.02 || ny > 0.53)) continue;
      // Keep legs from influencing upper torso/arms
      if ((seg.bone >= 4 && seg.bone <= 9) && ny < 0.30) continue;

      const dSq = pointToSegDistSq(nx, ny, seg.ax, seg.ay, seg.bx, seg.by);
      const sigma = seg.radius * 0.72;
      const w = Math.exp(-dSq / (2 * sigma * sigma));
      scores.push({ bone: seg.bone, w });
    }

    scores.sort((a, b) => b.w - a.w);
    const top = scores.slice(0, 4);
    let sum = 0;
    for (const item of top) sum += item.w;
    if (sum < 1e-6) {
      skinIndices[i * 4] = 0;
      skinWeights[i * 4] = 1;
      continue;
    }
    for (let k = 0; k < 4; k++) {
      if (k < top.length) {
        skinIndices[i * 4 + k] = top[k].bone;
        skinWeights[i * 4 + k] = top[k].w / sum;
      } else {
        skinIndices[i * 4 + k] = 0;
        skinWeights[i * 4 + k] = 0;
      }
    }
  }

  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));

  const skeleton = new THREE.Skeleton(bones);
  const pivots = {
    pelvis: bPelvis,
    spine: bSpine,
    chest: bChest,
    head: bHead,
    shoulderR: bShoulderR,
    elbowR: bElbowR,
    handR: bHandR,
    shoulderL: bShoulderL,
    elbowL: bElbowL,
    handL: bHandL,
    hipR: bHipR,
    kneeR: bKneeR,
    ankleR: bAnkleR,
    hipL: bHipL,
    kneeL: bKneeL,
    ankleL: bAnkleL,
    backMount: bBackMount,
  };

  return { skeleton, bones, pivots, restPelvisY: yPelvis };
}

/**
 * Builds a thick 3D sculpted weapon mesh directly from the official weapon PBR pack.
 */
async function buildSculptedWeaponMesh(cfg, spec) {
  const pack = await loadAssetPack(WEAPON_BASE_PATH, cfg.key, weaponDataCache, 34, 34);
  const wSize = cfg.size || 1.2;
  const worldH = wSize;
  const worldW = wSize * pack.aspect;
  const pivotU = cfg.flipX ? 1.0 - cfg.pivotUV[0] : cfg.pivotUV[0];
  const pivotV = cfg.pivotUV[1];

  const { geometry } = buildVolumetricReliefGeometry(
    pack,
    worldW,
    worldH,
    0.055 * wSize,
    pivotU,
    pivotV,
    !!cfg.flipX
  );

  const frontMat = new THREE.MeshStandardMaterial({
    map: pack.albedoTex,
    normalMap: pack.normalTex,
    normalScale: new THREE.Vector2(1.25, 1.25),
    emissiveMap: pack.emissiveTex,
    emissive: new THREE.Color('#ffffff'),
    emissiveIntensity: 2.1,
    metalness: 0.52,
    roughness: 0.34,
    alphaTest: 0.38,
  });

  const backMat = new THREE.MeshStandardMaterial({
    map: pack.albedoTex,
    normalMap: pack.normalTex,
    normalScale: new THREE.Vector2(1.0, 1.0),
    emissiveMap: pack.emissiveTex,
    emissive: new THREE.Color('#ffffff'),
    emissiveIntensity: 1.4,
    color: new THREE.Color('#c8d2e6'),
    metalness: 0.58,
    roughness: 0.38,
    alphaTest: 0.38,
  });

  const mesh = new THREE.Mesh(geometry, [frontMat, backMat]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;

  const holder = new THREE.Group();
  holder.name = `Weapon_${cfg.key}`;
  holder.add(mesh);

  // Place weaponTip anchor precisely at the artwork's blade/muzzle tip!
  const tipU = cfg.flipX ? 1.0 - cfg.tipUV[0] : cfg.tipUV[0];
  const tipV = cfg.tipUV[1];
  const tipAnchor = new THREE.Object3D();
  tipAnchor.name = 'WeaponTip';
  tipAnchor.position.set((tipU - pivotU) * worldW, (tipV - pivotV) * worldH, 0.04);
  holder.add(tipAnchor);

  // Apply configured ergonomic grip offset & orientation
  const [px, py, pz] = cfg.pos || [0, 0, 0.14];
  const [rx, ry, rz] = cfg.rot || [0, 0, 0];
  holder.position.set(px, py, pz);
  holder.rotation.set(rx, ry, rz);

  // Add subtle glowing point/core jewel for caster/support weapons
  if (cfg.floatHover) {
    const aura = new THREE.Mesh(
      new THREE.RingGeometry(0.18, 0.28, 24),
      new THREE.MeshBasicMaterial({
        color: spec.elementHex,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
        toneMapped: false,
      })
    );
    aura.position.set(0, 0.02, -0.06);
    holder.add(aura);
  }

  return { holder, tipAnchor };
}

/**
 * Main Entry Point: Builds a genuine 3D Volumetric Sculpted SkinnedMesh Hero
 * directly from the official Drive artworks (`heroes-3d/` + `weapons-3d/`).
 */
export async function buildUltraRealisticHero(spec) {
  const [metricsAll, heroPack] = await Promise.all([
    getHeroMetrics(),
    loadAssetPack(HERO_BASE_PATH, spec.id, heroDataCache, 62, 82),
  ]);

  const heroMetrics = metricsAll[spec.id] || null;
  const scaleFactor = spec.build?.scale || 1.0;
  const worldH = 2.28 * scaleFactor;
  const worldW = worldH * heroPack.aspect;
  const maxHalfDepth = 0.25 * scaleFactor;

  const { geometry, normXArr, normYArr } = buildVolumetricReliefGeometry(
    heroPack,
    worldW,
    worldH,
    maxHalfDepth,
    0.5,
    0.0,
    false
  );

  const { skeleton, pivots, restPelvisY } = rigHeroVolumetricMesh(
    geometry,
    normXArr,
    normYArr,
    worldW,
    worldH,
    heroMetrics
  );

  // Front PBR Material: Ultra-crisp official albedo + sculpted normal relief + glowing emissive runes/eyes
  const frontMat = new THREE.MeshStandardMaterial({
    map: heroPack.albedoTex,
    normalMap: heroPack.normalTex,
    normalScale: new THREE.Vector2(1.2, 1.2),
    emissiveMap: heroPack.emissiveTex,
    emissive: new THREE.Color('#ffffff'),
    emissiveIntensity: 1.95,
    metalness: 0.36,
    roughness: 0.44,
    alphaTest: 0.36,
  });

  // Back PBR Material: Solid volumetric back armor shading (looks cohesive from 360° & isometric back angles)
  const backMat = new THREE.MeshStandardMaterial({
    map: heroPack.albedoTex,
    normalMap: heroPack.normalTex,
    normalScale: new THREE.Vector2(0.95, 0.95),
    emissiveMap: heroPack.emissiveTex,
    emissive: new THREE.Color('#ffffff'),
    emissiveIntensity: 0.85,
    color: new THREE.Color('#8e9ab2'),
    metalness: 0.48,
    roughness: 0.50,
    alphaTest: 0.36,
  });

  const skinnedMesh = new THREE.SkinnedMesh(geometry, [frontMat, backMat]);
  skinnedMesh.name = `UltraHero_${spec.id}`;
  skinnedMesh.castShadow = true;
  skinnedMesh.receiveShadow = true;
  skinnedMesh.frustumCulled = false;

  const root = new THREE.Group();
  root.name = `Hero_${spec.id}`;
  root.add(skinnedMesh);
  root.add(pivots.pelvis);
  root.updateMatrixWorld(true);
  skinnedMesh.bind(skeleton);

  // Secondary animated elemental parts (orbiting solar orbs, hovering drone, elemental aura)
  const animParts = { gears: [], wings: [], orbiters: [], capes: [], drones: [] };
  const weaponCfg = WEAPON_MOUNT_CONFIG[spec.id] || {};

  let weaponTipR = pivots.handR;
  let weaponTipL = pivots.handL;
  let weaponPivotR = null;
  let weaponPivotL = null;

  // Mount Official Sculpted 3D Weapons onto the rigged hand/forearm bones!
  const weaponTasks = [];
  if (weaponCfg.right) {
    weaponTasks.push(
      buildSculptedWeaponMesh(weaponCfg.right, spec)
        .then(({ holder, tipAnchor }) => {
          const swingWrap = new THREE.Group();
          swingWrap.name = 'WeaponSwingR';
          swingWrap.add(holder);
          pivots.handR.add(swingWrap);
          weaponPivotR = swingWrap;
          weaponTipR = tipAnchor;
        })
        .catch(() => {})
    );
  }
  if (weaponCfg.left) {
    weaponTasks.push(
      buildSculptedWeaponMesh(weaponCfg.left, spec)
        .then(({ holder, tipAnchor }) => {
          const swingWrap = new THREE.Group();
          swingWrap.name = 'WeaponSwingL';
          swingWrap.add(holder);
          const targetBone = weaponCfg.left.onForearm ? pivots.elbowL : pivots.handL;
          targetBone.add(swingWrap);
          weaponPivotL = swingWrap;
          weaponTipL = tipAnchor;
          if (weaponCfg.left.floatHover) {
            animParts.orbiters.push(swingWrap);
          }
        })
        .catch(() => {})
    );
  }
  await Promise.all(weaponTasks);

  // Baltazar's 3 levitating golden solar orbs
  if (weaponCfg.orbitOrbs) {
    const orbRing = new THREE.Group();
    orbRing.position.set(0, 0.25, 0);
    const orbGeo = new THREE.IcosahedronGeometry(0.11, 2);
    const orbMat = new THREE.MeshStandardMaterial({
      color: '#F59E0B',
      emissive: '#F59E0B',
      emissiveIntensity: 2.2,
      metalness: 0.6,
      roughness: 0.2,
      toneMapped: false,
    });
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const orb = new THREE.Mesh(orbGeo, orbMat);
      orb.position.set(Math.cos(a) * 0.68, Math.sin(a * 2) * 0.14, Math.sin(a) * 0.68);
      orbRing.add(orb);
    }
    pivots.chest.add(orbRing);
    animParts.orbiters.push(orbRing);
  }

  // Gizmo's hovering Tesla Drone
  if (weaponCfg.drone) {
    const drone = new THREE.Group();
    drone.position.set(0.58, 0.45, 0.16);
    const dBody = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.14, 1),
      new THREE.MeshStandardMaterial({ color: '#B45309', metalness: 0.85, roughness: 0.25 })
    );
    const dEye = new THREE.Mesh(
      new THREE.SphereGeometry(0.07, 12, 12),
      new THREE.MeshBasicMaterial({ color: '#00E5FF', toneMapped: false })
    );
    dEye.position.z = 0.11;
    const dRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.20, 0.018, 8, 24),
      new THREE.MeshBasicMaterial({ color: '#0EA5E9', toneMapped: false })
    );
    dRing.rotation.x = Math.PI / 2;
    drone.add(dBody, dEye, dRing);
    pivots.chest.add(drone);
    animParts.drones.push(drone);
  }

  // Subtle grounded ambient contact shadow disc under boots
  const shadowDisc = new THREE.Mesh(
    new THREE.CircleGeometry(0.58 * scaleFactor, 24),
    new THREE.MeshBasicMaterial({
      color: '#000000',
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    })
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.015;
  root.add(shadowDisc);

  return {
    object: root,
    pivots,
    animParts,
    weaponTipR,
    weaponTipL,
    weaponPivotR,
    weaponPivotL,
    restPelvisY,
    isVolumetricPhotoRig: true,
    animations: [],
    isGlb: false,
    spec,
  };
}
