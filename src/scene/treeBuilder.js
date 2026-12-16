import * as THREE from 'three';
import { GLAZES } from '../data/catalog.js';
import {
  createBarkTexture,
  createFrostSnowTexture,
  createGlowTexture,
  createMarblePedestalTexture,
  createPedestalGlowRingTexture,
  createSnowSkirtAlphaTexture,
} from './textures.js';

/**
 * Helper to merge an array of non-indexed or indexed BufferGeometries into one single geometry
 * so InstancedMesh can render rich, multi-lobe organic botanical boughs in 1 draw call!
 */
function mergeGeometries(geoms) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  let offset = 0;

  for (const raw of geoms) {
    const g = raw.index ? raw : raw;
    const pos = g.attributes.position;
    const norm = g.attributes.normal;
    const uv = g.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      positions.push(pos.getX(i), pos.getY(i), pos.getZ(i));
      normals.push(norm.getX(i), norm.getY(i), norm.getZ(i));
      uvs.push(uv ? uv.getX(i) : 0.5, uv ? uv.getY(i) : 0.5);
    }
    if (g.index) {
      for (let i = 0; i < g.index.count; i++) {
        indices.push(g.index.getX(i) + offset);
      }
    } else {
      for (let i = 0; i < pos.count; i++) {
        indices.push(offset + i);
      }
    }
    offset += pos.count;
    raw.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  merged.setIndex(indices);
  return merged;
}

/**
 * Sculpted 3D Evergreen Pine Under-Bough (curved main shoot + 4 lateral feathered needle sprigs)
 * giving rich alpine spruce depth & sculptural shadow underneath every snowy branch!
 */
function createPineUnderBoughGeometry() {
  const parts = [];
  const subShoots = [
    { x: 0, y: -0.022, z: 0.38, rx: 0.08, ry: 0, sx: 0.2, sy: 0.068, sz: 0.45 },
    { x: -0.19, y: -0.026, z: 0.34, rx: 0.1, ry: -0.5, sx: 0.145, sy: 0.054, sz: 0.3 },
    { x: 0.19, y: -0.026, z: 0.34, rx: 0.1, ry: 0.5, sx: 0.145, sy: 0.054, sz: 0.3 },
  ];

  subShoots.forEach((s, idx) => {
    const g = new THREE.SphereGeometry(1, 5, 3);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      let vx = p.getX(i);
      let vy = p.getY(i);
      let vz = p.getZ(i);
      const tipTaper = THREE.MathUtils.lerp(1.12, 0.42, (vz + 1) * 0.5);
      const ruffle = 1 + 0.14 * Math.sin(vx * 7 + vz * 9 + idx * 2.1);
      vx *= s.sx * tipTaper * ruffle;
      vy *= s.sy;
      vz *= s.sz;
      vy += Math.pow((vz / s.sz + 1) * 0.5, 2) * 0.026;
      p.setXYZ(i, vx, vy, vz);
    }
    g.rotateX(s.rx);
    g.rotateY(s.ry);
    g.translate(s.x, s.y, s.z);
    g.computeVertexNormals();
    parts.push(g);
  });

  return mergeGeometries(parts);
}

/**
 * Sculpted 3D Billowy Snow-Flocked Branch Plume (3 plush smooth overlapping snow cushions
 * arched along a sweeping evergreen bough with soft upward-biased powdery snow normals!).
 */
function createFlockedSnowBoughGeometry() {
  const parts = [];
  const pillows = [
    { x: 0, y: 0.048, z: 0.25, sx: 0.27, sy: 0.12, sz: 0.29, ry: 0 },
    { x: -0.16, y: 0.038, z: 0.42, sx: 0.185, sy: 0.092, sz: 0.24, ry: -0.38 },
    { x: 0.16, y: 0.038, z: 0.42, sx: 0.185, sy: 0.092, sz: 0.24, ry: 0.38 },
  ];

  pillows.forEach((pl, idx) => {
    const g = new THREE.SphereGeometry(1, 7, 5);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      let vx = p.getX(i);
      let vy = p.getY(i);
      let vz = p.getZ(i);
      const bump =
        1 +
        0.1 * Math.sin(vx * 4.2 + idx * 1.7) * Math.cos(vz * 4.5 + idx) +
        0.05 * Math.sin(vy * 6.0 + vx * 5.0);
      vx *= pl.sx * bump;
      vy *= pl.sy * (vy > 0 ? bump * 1.15 : 0.6);
      vz *= pl.sz * bump;
      p.setXYZ(i, vx, vy, vz);
    }
    g.rotateY(pl.ry);
    g.translate(pl.x, pl.y, pl.z);
    g.computeVertexNormals();
    const n = g.attributes.normal;
    for (let i = 0; i < n.count; i++) {
      const nx = n.getX(i);
      const ny = n.getY(i);
      const nz = n.getZ(i);
      const len = Math.hypot(nx * 0.82, ny * 0.88 + 0.28, nz * 0.82) || 1;
      n.setXYZ(i, (nx * 0.82) / len, (ny * 0.88 + 0.28) / len, (nz * 0.82) / len);
    }
    parts.push(g);
  });

  return mergeGeometries(parts);
}

/**
 * Smooth velvety organic snow-flock cushion for soft undulating snowbanks & delicate snowy spire tips.
 */
function createSnowTuftGeometry(wSeg = 6, hSeg = 4) {
  const g = new THREE.SphereGeometry(0.115, wSeg, hSeg);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const vx = p.getX(i);
    const vy = p.getY(i);
    const vz = p.getZ(i);
    const b = 1 + 0.08 * Math.sin(vx * 20 + vy * 16) * Math.cos(vz * 18);
    p.setXYZ(i, vx * b * 1.16, vy * b * 0.72, vz * b * 1.16);
  }
  g.computeVertexNormals();
  return g;
}

/**
 * Integrated Enchanted Snow-Garden Pavilion Base:
 * - Wide softly-feathered organic 3D snowdrift skirt color-matched to each winter valley floor
 * - Sunken snow-dusted sanctuary circle with delicate champagne-gold filigree inlaid IN the snow
 * - Smooth velvety snowbank pillows partially hugging the rim so the tree & gifts grow out of the landscape
 * - Warm fairy lights glowing through the perimeter snowbanks
 * - Animated snow-ripple skirt reference so rotating the tree physically disturbs the snow around it!
 */
function createIntegratedSnowPavilion(atmosphere, hasLights = true) {
  const group = new THREE.Group();
  const isLight = atmosphere === 'nordic' || atmosphere === 'sunset_snow';
  const glowTex = createGlowTexture();
  const snowTex = createFrostSnowTexture();

  // Carefully matched to each winter panorama's foreground snow shadow tone so it melts invisibly!
  const snowGroundPalette = {
    sunset_snow: 0xb2b3cc, // twilight lavender-blue snow matching Atardecer nevado valley floor!
    velada: 0x7c6254,      // warm twilight hearth snow
    nordic: 0xd0dce9,      // crisp alpine morning snow
    aurora: 0x56749a,      // moonlit arctic night snow
  };
  const plinthPalette = {
    sunset_snow: 0xd4d2e4,
    velada: 0xbba898,
    nordic: 0xe4ecf6,
    aurora: 0x86a6c6,
  };
  const groundTint = snowGroundPalette[atmosphere] || 0xb2b3cc;
  const plinthTint = plinthPalette[atmosphere] || 0xd4d2e4;

  // 1. Wide softly-feathered undulating 3D snowdrift skirt (r = 3.8) that blends invisibly into the snow!
  const skirtGeom = new THREE.PlaneGeometry(7.6, 7.6, 16, 16);
  skirtGeom.rotateX(-Math.PI / 2);
  const sp = skirtGeom.attributes.position;
  const skirtBaseY = new Float32Array(sp.count);
  const skirtRadii = new Float32Array(sp.count);
  const skirtAngles = new Float32Array(sp.count);

  for (let i = 0; i < sp.count; i++) {
    const x = sp.getX(i);
    const z = sp.getZ(i);
    const r = Math.hypot(x, z);
    const a = Math.atan2(z, x);
    skirtRadii[i] = r;
    skirtAngles[i] = a;

    const ridge = Math.exp(-Math.pow((r - 2.38) / 0.65, 2)) * (0.095 + 0.04 * Math.sin(a * 5 + 0.6));
    const innerDepression = r < 2.22 ? -0.02 : 0;
    const microDrift = Math.sin(x * 1.4) * Math.cos(z * 1.3) * 0.022 * Math.min(1, r / 2.2);
    const y = -0.045 + ridge + innerDepression + microDrift;
    sp.setY(i, y);
    skirtBaseY[i] = y;
  }
  skirtGeom.computeVertexNormals();

  const snowSkirtMat = new THREE.MeshLambertMaterial({
    map: snowTex,
    alphaMap: createSnowSkirtAlphaTexture(),
    color: groundTint,
    transparent: true,
    opacity: 0.96,
    depthWrite: false,
  });
  const snowSkirtMesh = new THREE.Mesh(skirtGeom, snowSkirtMat);
  snowSkirtMesh.position.y = 0.015;
  group.add(snowSkirtMesh);

  // 2. Sunken velvety packed-snow sanctuary clearing (r = 2.24, seamlessly shaded into the snowdrift!)
  const marbleTex = createMarblePedestalTexture(atmosphere);
  const topMarbleMat = new THREE.MeshLambertMaterial({
    map: marbleTex,
    color: plinthTint,
  });
  const platter = new THREE.Mesh(new THREE.CylinderGeometry(2.22, 2.34, 0.06, 36), topMarbleMat);
  platter.position.y = 0.004;
  group.add(platter);

  // 3. Delicate sunken champagne-gold filigree rings partially kissed by snowdrifts
  const champagneGoldMat = new THREE.MeshStandardMaterial({
    color: 0xf0d596,
    emissive: 0x6b4c14,
    emissiveIntensity: 0.24,
    metalness: 0.9,
    roughness: 0.22,
  });

  const outerGoldTrim = new THREE.Mesh(
    new THREE.TorusGeometry(2.22, 0.011, 6, 44),
    champagneGoldMat
  );
  outerGoldTrim.rotation.x = Math.PI / 2;
  outerGoldTrim.position.y = 0.034;
  group.add(outerGoldTrim);

  const innerGoldTrim = new THREE.Mesh(
    new THREE.TorusGeometry(1.32, 0.008, 6, 40),
    champagneGoldMat
  );
  innerGoldTrim.rotation.x = Math.PI / 2;
  innerGoldTrim.position.y = 0.036;
  group.add(innerGoldTrim);

  // 5. Warm enchanted fairy lights nestled softly in the snowbanks (only when tree has lights!)
  if (hasLights) {
    const baseLightCount = 22;
    const baseLightPos = new Float32Array(baseLightCount * 3);
    for (let i = 0; i < baseLightCount; i++) {
      const a = (i / baseLightCount) * Math.PI * 2;
      const r = 2.42 + (i % 2) * 0.12;
      baseLightPos[i * 3] = Math.cos(a) * r;
      baseLightPos[i * 3 + 1] = 0.095;
      baseLightPos[i * 3 + 2] = Math.sin(a) * r;
    }
    const baseLightsGeom = new THREE.BufferGeometry();
    baseLightsGeom.setAttribute('position', new THREE.BufferAttribute(baseLightPos, 3));
    const baseLightsPoints = new THREE.Points(
      baseLightsGeom,
      new THREE.PointsMaterial({
        map: glowTex,
        color: 0xffe09a,
        size: 0.44,
        transparent: true,
        opacity: 0.88,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    group.add(baseLightsPoints);

    const glowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(5.2, 5.2),
      new THREE.MeshBasicMaterial({
        map: createPedestalGlowRingTexture(),
        transparent: true,
        opacity: isLight ? 0.36 : 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    glowPlane.rotation.x = -Math.PI / 2;
    glowPlane.position.y = 0.054;
    group.add(glowPlane);
  }

  return {
    group,
    marbleMat: topMarbleMat,
    snowSkirt: { mesh: snowSkirtMesh, baseY: skirtBaseY, radii: skirtRadii, angles: skirtAngles },
  };
}

/**
 * Radiant 3D Sculpted Crystal-Gold Celestial Toppers crowning the snowy fir spire.
 * Crossed dual-plane 3D star stays full & gleaming from EVERY 360° angle!
 */
function createTopperMesh(topperId) {
  const group = new THREE.Group();
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xfdf2d8,
    emissive: 0xffd27a,
    emissiveIntensity: 0.95,
    metalness: 0.82,
    roughness: 0.14,
  });

  if (topperId === 'star') {
    const shape = new THREE.Shape();
    const rays = 8;
    for (let i = 0; i < rays * 2; i++) {
      const isOuter = i % 2 === 0;
      const isCardinal = i % 4 === 0;
      const r = isOuter ? (isCardinal ? 0.28 : 0.15) : 0.05;
      const a = (i * Math.PI) / rays + Math.PI / 2;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
    shape.closePath();
    const geom = new THREE.ExtrudeGeometry(shape, {
      depth: 0.026,
      bevelEnabled: true,
      bevelThickness: 0.02,
      bevelSize: 0.012,
      bevelSegments: 2,
    });
    geom.center();
    const starA = new THREE.Mesh(geom, goldMat);
    const starB = new THREE.Mesh(geom, goldMat);
    starB.rotation.y = Math.PI / 2; // full 3D sculptural star from EVERY 360° angle!
    group.add(starA, starB);
  } else if (topperId === 'diamond') {
    const geom = new THREE.OctahedronGeometry(0.18, 0);
    geom.scale(0.78, 1.45, 0.78);
    group.add(new THREE.Mesh(geom, goldMat));
  } else if (topperId === 'heart') {
    const s = new THREE.Shape();
    s.moveTo(0, -0.15);
    s.bezierCurveTo(0.21, -0.02, 0.22, 0.16, 0.09, 0.18);
    s.bezierCurveTo(0.03, 0.19, 0, 0.12, 0, 0.1);
    s.bezierCurveTo(0, 0.12, -0.03, 0.19, -0.09, 0.18);
    s.bezierCurveTo(-0.22, 0.16, -0.21, -0.02, 0, -0.15);
    const geom = new THREE.ExtrudeGeometry(s, {
      depth: 0.036,
      bevelEnabled: true,
      bevelThickness: 0.022,
      bevelSize: 0.014,
      bevelSegments: 3,
    });
    geom.center();
    group.add(new THREE.Mesh(geom, goldMat));
  } else if (topperId === 'moon') {
    const s = new THREE.Shape();
    s.absarc(0, 0, 0.2, 0.35, Math.PI * 2 - 0.35, false);
    s.absarc(0.085, 0.028, 0.15, Math.PI * 2 - 0.62, 0.62, true);
    const geom = new THREE.ExtrudeGeometry(s, {
      depth: 0.03,
      bevelEnabled: true,
      bevelThickness: 0.02,
      bevelSize: 0.012,
      bevelSegments: 2,
    });
    geom.center();
    group.add(new THREE.Mesh(geom, goldMat));
  } else {
    group.add(new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), goldMat));
  }

  const glowTex = createGlowTexture();
  const outerHalo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTex,
      color: 0xffe4a6,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  outerHalo.scale.set(1.55, 1.55, 1);
  outerHalo.name = 'topperHalo';
  group.add(outerHalo);

  const hitSphere = new THREE.Mesh(
    new THREE.SphereGeometry(0.34, 8, 8),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitSphere.userData.treePart = 'topper';
  group.add(hitSphere);

  return group;
}

/**
 * Builds the TRUE 3D Sculpted Volumetric Snow-Flocked Christmas Tree & Integrated Snow Pavilion:
 * - Zero flat 2D cutouts, zero blurry stickers, zero dark outlines, zero smooth clay cones!
 * - Real 3D sculpted alpine spruce fronds + billowy frosted snow blankets + fluffy snow tips
 * - Glowing golden heart radiance shining from inside out through the snowy boughs
 * - Scalloped 3D champagne-gold garlands + 145 interactive twinkling fairy lights
 * - 36 physically swaying 3D hanging couture ornaments (champagne gold, pearls, crystal drops)
 * - Sculpted organic snowdrift pavilion that ripples & kicks up snow when rotated!
 */
export function buildTreeAssembly(config) {
  const root = new THREE.Group();
  root.name = 'treeAssembly';

  const isLight = config.atmosphere === 'nordic' || config.atmosphere === 'sunset_snow';
  const snowTex = createFrostSnowTexture();
  const glowTex = createGlowTexture();

  // 1. Integrated Snowy Winter Pavilion (omits perimeter lights when tree starts bare)
  const pavilion = createIntegratedSnowPavilion(config.atmosphere, config.lights !== 'none');
  root.add(pavilion.group);

  // Sculpted organic central snowbank cradling the wooden trunk inside the golden sanctuary ring
  const centralMoundGroup = new THREE.Group();
  const centralTuftGeom = createSnowTuftGeometry();
  const centralSnowMat = new THREE.MeshStandardMaterial({
    map: snowTex,
    color: config.atmosphere === 'aurora' ? 0xdcf0ff : 0xfffcf9,
    roughness: 0.88,
    metalness: 0.0,
  });
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const r = i === 0 ? 0 : 0.34 + (i % 2) * 0.16;
    const puff = new THREE.Mesh(centralTuftGeom, centralSnowMat);
    const sc = i === 0 ? 4.4 : 2.6 + (i % 3) * 0.6;
    puff.scale.set(sc, sc * 0.42, sc);
    puff.position.set(Math.cos(a) * r, 0.048 + (i === 0 ? 0.05 : 0.02), Math.sin(a) * r);
    centralMoundGroup.add(puff);
  }
  root.add(centralMoundGroup);

  // 2. Natural Warm Spruce Bark Trunk (cleanly visible at base only!) + Shadowed Inner Evergreen Heart Core
  const trunkMat = new THREE.MeshLambertMaterial({
    map: createBarkTexture(),
    color: 0x7b5238,
  });
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.12, 1.4, 12), trunkMat);
  trunk.position.y = 0.72;
  root.add(trunk);

  // Inner ruffled deep alpine spruce core prevents bare brown stick gaps from peeking between tiers!
  const coreGeom = new THREE.ConeGeometry(0.84, 3.16, 12, 8);
  const cp = coreGeom.attributes.position;
  for (let i = 0; i < cp.count; i++) {
    const vx = cp.getX(i);
    const vy = cp.getY(i);
    const vz = cp.getZ(i);
    const r = Math.hypot(vx, vz);
    if (r > 0.04) {
      const wobble = 1 + 0.12 * Math.sin(vy * 5.2 + Math.atan2(vz, vx) * 4);
      cp.setX(i, vx * wobble);
      cp.setZ(i, vz * wobble);
    }
  }
  coreGeom.computeVertexNormals();
  const innerCore = new THREE.Mesh(
    coreGeom,
    new THREE.MeshLambertMaterial({
      color: 0x16382b,
      emissive: new THREE.Color(0x523110),
      emissiveIntensity: config.lights === 'none' ? 0 : 0.24,
    })
  );
  innerCore.position.y = 2.24;
  root.add(innerCore);

  // 3. Sculpted 3D Volumetric Snow-Flocked Fir Tree (3 Layered Botanical InstancedMeshes!)
  const glazeEntry = GLAZES.find((g) => g.id === config.glaze) || GLAZES[0];
  const snowWorldTints = {
    sunset_snow: 0xe6dfe8, // soft pastel snow shade so sculptural highlights & golden lights pop!
    velada: 0xe2d2c0,
    nordic: 0xeef3fa,
    aurora: 0xc2d8ee,
  };
  const baseSnowColor = new THREE.Color(snowWorldTints[config.atmosphere] || 0xe6dfe8);
  if (glazeEntry.id !== 'snow_white') {
    baseSnowColor.lerp(new THREE.Color(glazeEntry.hex), 0.48);
  }

  const pineGeom = createPineUnderBoughGeometry();
  const snowBoughGeom = createFlockedSnowBoughGeometry();
  const tuftGeom = createSnowTuftGeometry();

  const pineMat = new THREE.MeshLambertMaterial({
    color: 0xffffff,
    emissive: new THREE.Color(0x523312),
    emissiveIntensity: config.lights === 'none' ? 0.0 : 0.14,
  });

  const snowBoughMat = new THREE.MeshLambertMaterial({
    map: snowTex,
    color: 0xffffff,
    // Soft warm candlelight radiance without blowing out snow into flat pure white!
    emissive: new THREE.Color(0xffc978),
    emissiveIntensity: config.lights === 'none' ? 0.01 : 0.11,
  });

  const pineTransforms = [];
  const snowTransforms = [];
  const tuftTransforms = [];

  let seed = 20261216;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // 13 naturally cascading overlapping tiers with steep organic evergreen droop (zero shelf gaps!)
  const tiers = [
    { y: 0.64, count: 11, reach: 1.28, scale: 1.38, droop: 0.44, rot: 0.0 },
    { y: 0.9, count: 10, reach: 1.19, scale: 1.3, droop: 0.42, rot: 0.31 },
    { y: 1.16, count: 10, reach: 1.09, scale: 1.22, droop: 0.4, rot: 0.62 },
    { y: 1.42, count: 9, reach: 0.99, scale: 1.14, droop: 0.38, rot: 0.18 },
    { y: 1.68, count: 9, reach: 0.89, scale: 1.06, droop: 0.36, rot: 0.49 },
    { y: 1.94, count: 8, reach: 0.79, scale: 0.96, droop: 0.34, rot: 0.22 },
    { y: 2.2, count: 8, reach: 0.69, scale: 0.88, droop: 0.32, rot: 0.55 },
    { y: 2.46, count: 7, reach: 0.58, scale: 0.78, droop: 0.3, rot: 0.15 },
    { y: 2.72, count: 6, reach: 0.48, scale: 0.68, droop: 0.28, rot: 0.48 },
    { y: 2.97, count: 6, reach: 0.38, scale: 0.58, droop: 0.26, rot: 0.24 },
    { y: 3.21, count: 5, reach: 0.28, scale: 0.48, droop: 0.22, rot: 0.56 },
    { y: 3.44, count: 4, reach: 0.19, scale: 0.38, droop: 0.16, rot: 0.12 },
    { y: 3.65, count: 4, reach: 0.11, scale: 0.28, droop: 0.04, rot: 0.44 },
  ];

  tiers.forEach((tier, tIdx) => {
    const heightT = tIdx / (tiers.length - 1);
    for (let i = 0; i < tier.count; i++) {
      const angle = (i / tier.count) * Math.PI * 2 + tier.rot + (rand() - 0.5) * 0.22;
      const lenVar = 0.88 + rand() * 0.24;
      const s = tier.scale * lenVar;
      const anchorR = Math.max(0.02, tier.reach - 0.66 * s * 0.82);
      const bx = Math.cos(angle) * anchorR;
      const by = tier.y + (rand() - 0.5) * 0.11; // organic staggered branch heights!
      const bz = Math.sin(angle) * anchorR;
      const pitch = tier.droop + (rand() - 0.5) * 0.12;
      const roll = (rand() - 0.5) * 0.18;

      pineTransforms.push({
        x: bx,
        y: by - 0.03 * s,
        z: bz,
        angle,
        pitch: pitch + 0.05,
        roll,
        sx: s * 1.04,
        sy: s * 1.0,
        sz: s * 1.02,
        heightT,
      });

      snowTransforms.push({
        x: bx,
        y: by + 0.018 * s,
        z: bz,
        angle,
        pitch,
        roll,
        sx: s * (0.94 + rand() * 0.14),
        sy: s * (0.94 + rand() * 0.16),
        sz: s * (0.96 + rand() * 0.12),
        heightT,
        isInner: false,
      });

      // Organic snow-flock crest tuft perched toward outer bough tip
      if (i % 2 === 0 || tIdx > 7) {
        const tipR = anchorR + 0.54 * s;
        tuftTransforms.push({
          x: Math.cos(angle) * tipR,
          y: by - Math.sin(pitch) * 0.42 * s + 0.045 * s,
          z: Math.sin(angle) * tipR,
          s: (0.76 + rand() * 0.4) * Math.max(0.45, s * 0.78),
          heightT,
        });
      }
    }
  });

  // Graceful sculpted snowy crown leader spire (y = 3.68 -> 3.96)
  for (let k = 0; k < 12; k++) {
    const u = k / 11;
    const a = k * 2.1;
    const r = THREE.MathUtils.lerp(0.11, 0.015, u);
    tuftTransforms.push({
      x: Math.cos(a) * r,
      y: THREE.MathUtils.lerp(3.66, 3.96, u),
      z: Math.sin(a) * r,
      s: THREE.MathUtils.lerp(0.75, 0.28, u),
      heightT: 1.0,
    });
  }

  const dummy = new THREE.Object3D();
  const colorTmp = new THREE.Color();

  // Populate Pine Under-Boughs InstancedMesh
  const pineMesh = new THREE.InstancedMesh(pineGeom, pineMat, pineTransforms.length);
  const pineDark = new THREE.Color(0x18382c);
  const pineMid = new THREE.Color(0x2a5643);
  pineTransforms.forEach((b, idx) => {
    dummy.position.set(b.x, b.y, b.z);
    dummy.rotation.set(0, 0, 0);
    dummy.lookAt(Math.cos(b.angle) * 10, b.y, Math.sin(b.angle) * 10);
    dummy.rotateX(b.pitch);
    dummy.rotateZ(b.roll);
    dummy.scale.set(b.sx, b.sy, b.sz);
    dummy.updateMatrix();
    pineMesh.setMatrixAt(idx, dummy.matrix);
    colorTmp.copy(pineDark).lerp(pineMid, b.heightT * 0.7 + (idx % 3) * 0.1);
    pineMesh.setColorAt(idx, colorTmp);
  });
  pineMesh.instanceMatrix.needsUpdate = true;
  if (pineMesh.instanceColor) pineMesh.instanceColor.needsUpdate = true;
  root.add(pineMesh);

  // Populate Snow-Flocked Boughs InstancedMesh
  const snowMesh = new THREE.InstancedMesh(snowBoughGeom, snowBoughMat, snowTransforms.length);
  const warmHeartTint = new THREE.Color(0xffedd2);
  snowTransforms.forEach((b, idx) => {
    dummy.position.set(b.x, b.y, b.z);
    dummy.rotation.set(0, 0, 0);
    dummy.lookAt(Math.cos(b.angle) * 10, b.y, Math.sin(b.angle) * 10);
    dummy.rotateX(b.pitch);
    dummy.rotateZ(b.roll);
    dummy.scale.set(b.sx, b.sy, b.sz);
    dummy.updateMatrix();
    snowMesh.setMatrixAt(idx, dummy.matrix);

    colorTmp.copy(baseSnowColor);
    if (b.isInner) {
      colorTmp.lerp(warmHeartTint, 0.36).multiplyScalar(0.92);
    } else {
      colorTmp.multiplyScalar(THREE.MathUtils.lerp(0.93, 1.05, b.heightT));
    }
    snowMesh.setColorAt(idx, colorTmp);
  });
  snowMesh.instanceMatrix.needsUpdate = true;
  if (snowMesh.instanceColor) snowMesh.instanceColor.needsUpdate = true;
  root.add(snowMesh);

  // Populate Fluffy Snow Tip Tufts InstancedMesh
  const tuftMesh = new THREE.InstancedMesh(tuftGeom, snowBoughMat, tuftTransforms.length);
  tuftTransforms.forEach((b, idx) => {
    dummy.position.set(b.x, b.y, b.z);
    dummy.rotation.set(idx * 0.4, idx * 0.9, 0);
    dummy.scale.setScalar(b.s);
    dummy.updateMatrix();
    tuftMesh.setMatrixAt(idx, dummy.matrix);
    colorTmp.copy(baseSnowColor).multiplyScalar(THREE.MathUtils.lerp(0.97, 1.07, b.heightT));
    tuftMesh.setColorAt(idx, colorTmp);
  });
  tuftMesh.instanceMatrix.needsUpdate = true;
  if (tuftMesh.instanceColor) tuftMesh.instanceColor.needsUpdate = true;
  root.add(tuftMesh);

  const treeBaseY = 0.6;
  const treeTopY = 3.94;
  const outerRadiusAtY = (y) => {
    const t = THREE.MathUtils.clamp((y - treeBaseY) / (treeTopY - treeBaseY), 0, 1);
    return THREE.MathUtils.lerp(1.28, 0.06, Math.pow(t, 0.92));
  };

  // Invisible conical click target so clicking ANY branch of the 3D tree triggers ripples, snow & music!
  const hitConeGeom = new THREE.ConeGeometry(1.32, 3.38, 16);
  hitConeGeom.translate(0, 2.26, 0);
  const hitCone = new THREE.Mesh(hitConeGeom, new THREE.MeshBasicMaterial({ visible: false }));
  hitCone.userData.treePart = 'foliage';
  root.add(hitCone);

  // 4. Sculpted 3D Champagne-Gold Scalloped Spiral Garland (real 3D depth curving around every branch!)
  if (config.lights !== 'none') {
    const garlandPts = [];
    const turns = 5.4;
    const steps = 110;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const yBase = THREE.MathUtils.lerp(0.76, 3.68, t);
      const swag = Math.sin(t * turns * Math.PI * 2 * 3) * 0.045 * (1 - t * 0.6);
      const y = yBase + swag;
      const r = outerRadiusAtY(y) * 0.92 + 0.04;
      const a = t * turns * Math.PI * 2;
      garlandPts.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
    }
    const garlandCurve = new THREE.CatmullRomCurve3(garlandPts);
    const garlandGeom = new THREE.TubeGeometry(garlandCurve, 100, 0.009, 5, false);
    const garlandMat = new THREE.MeshStandardMaterial({
      color: 0xf6db98,
      emissive: 0xb68128,
      emissiveIntensity: 0.42,
      metalness: 0.92,
      roughness: 0.2,
    });
    root.add(new THREE.Mesh(garlandGeom, garlandMat));
  }

  // 5. Radiant 3D Celestial Topper seated at the peak of the snowy spire (omitted on bare tree!)
  const topperGroup = config.topper && config.topper !== 'none'
    ? createTopperMesh(config.topper)
    : new THREE.Group();
  topperGroup.position.set(0, 4.1, 0);
  root.add(topperGroup);

  // 6. 132 Real 3D Twinkling Warm Golden Fairy Lights batched into 2 ultra-fast GPU Points layers!
  // (Inner warm amber heart glow + outer sparkling tips with per-light color pulsing & click ripples!)
  let fairyLights = null;
  if (config.lights !== 'none') {
    const palettes = {
      warm: [0xffd87a, 0xffbe52, 0xffedc0, 0xffae3d],
      colorful: [0xf78c84, 0xffda82, 0x72d6c9, 0xf4a8c4, 0xffecc0],
      aurora: [0x9ef7e0, 0xffe6a8, 0x9cd1ff, 0xf7d2e8],
    };
    const palette = palettes[config.lights] || palettes.warm;
    const goldenAngle = 2.39996323;

    const buildLightLayer = (count, isInner) => {
      const positions = new Float32Array(count * 3);
      const colors = new Float32Array(count * 3);
      const baseColors = [];
      const ys = new Float32Array(count);
      const phases = new Float32Array(count);
      const speeds = new Float32Array(count);

      for (let i = 0; i < count; i++) {
        const t = i / count;
        const heightT = 1 - Math.pow(1 - t, 1.22);
        const y = THREE.MathUtils.lerp(0.68, 3.82, heightT);
        const maxR = outerRadiusAtY(y);
        const r = isInner
          ? maxR * (0.45 + (i % 4) * 0.14)
          : maxR * (0.98 + (i % 3) * 0.07) + 0.04;
        const angle = (i + (isInner ? 0 : 17)) * goldenAngle * 1.15;
        positions[i * 3] = Math.cos(angle) * r;
        positions[i * 3 + 1] = y;
        positions[i * 3 + 2] = Math.sin(angle) * r;
        ys[i] = y;
        phases[i] = i * 0.71 + Math.random() * 2.5;
        speeds[i] = 1.2 + (i % 6) * 0.35;

        const c = new THREE.Color(palette[i % palette.length]);
        baseColors.push(c);
        colors[i * 3] = c.r;
        colors[i * 3 + 1] = c.g;
        colors[i * 3 + 2] = c.b;
      }

      const geom = new THREE.BufferGeometry();
      geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));

      const mat = new THREE.PointsMaterial({
        map: glowTex,
        size: isInner ? 0.84 : isLight ? 0.56 : 0.62,
        vertexColors: true,
        transparent: true,
        opacity: isInner ? 0.72 : 1.0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const points = new THREE.Points(geom, mat);
      root.add(points);
      return { points, geom, mat, baseColors, ys, phases, speeds };
    };

    fairyLights = [buildLightLayer(36, true), buildLightLayer(82, false)];
  }

  // 7. 26 Real 3D Hanging Couture Ornaments (glossy Phong reflections keep 60fps & sparkle!)
  const hangingOrnaments = [];
  if (config.baubles !== 'none') {
    const sphereGeom = new THREE.SphereGeometry(0.086, 10, 8);
    const dropGeom = new THREE.OctahedronGeometry(0.068, 0);
    dropGeom.scale(0.68, 1.55, 0.68);

    const baubleConfigs = {
      glass: [
        { color: 0xf4cf82, emissive: 0x6b4710, specular: 0xfff5dc, shininess: 110 },
        { color: 0xfff2dc, emissive: 0x4d3a20, specular: 0xffffff, shininess: 120 },
        { color: 0xe6b4c6, emissive: 0x4a2434, specular: 0xffeef4, shininess: 95 },
      ],
      vintage: [
        { color: 0xe6bc6c, emissive: 0x5c3e0e, specular: 0xfff0cc, shininess: 115 },
        { color: 0xa62a26, emissive: 0x3c0b09, specular: 0xffd4cc, shininess: 100 },
        { color: 0xf8f0e4, emissive: 0x3d3020, specular: 0xffffff, shininess: 85 },
      ],
      ceramic: [
        { color: 0xf9f3ea, emissive: 0x352c22, specular: 0xfff8ee, shininess: 70 },
        { color: 0xe4bd82, emissive: 0x4d3410, specular: 0xfff2d6, shininess: 80 },
        { color: 0x263858, emissive: 0x101c30, specular: 0xdbe6ff, shininess: 85 },
      ],
    };

    const matSpecs = baubleConfigs[config.baubles] || baubleConfigs.glass;
    const materials = matSpecs.map(
      (s) =>
        new THREE.MeshPhongMaterial({
          color: s.color,
          emissive: s.emissive,
          emissiveIntensity: 0.32,
          specular: s.specular,
          shininess: s.shininess,
        })
    );

    const rows = [
      { y: 0.92, count: 6, offset: 0.18 },
      { y: 1.44, count: 6, offset: 0.6 },
      { y: 1.98, count: 5, offset: 0.28 },
      { y: 2.52, count: 5, offset: 0.78 },
      { y: 3.04, count: 4, offset: 0.4 },
    ];

    let idx = 0;
    rows.forEach((row) => {
      const r = outerRadiusAtY(row.y) * 0.97 + 0.06;
      const sc = THREE.MathUtils.lerp(1.06, 0.72, (row.y - 0.85) / 2.4);
      for (let i = 0; i < row.count; i++) {
        const angle = (i / row.count) * Math.PI * 2 + row.offset;
        const pivot = new THREE.Group();
        pivot.position.set(Math.cos(angle) * r, row.y + 0.04, Math.sin(angle) * r);

        const isDrop = idx % 3 === 1;
        const orb = new THREE.Mesh(isDrop ? dropGeom : sphereGeom, materials[idx % materials.length]);
        orb.position.y = isDrop ? -0.1 * sc : -0.09 * sc;
        orb.scale.setScalar(sc);
        pivot.add(orb);

        root.add(pivot);
        hangingOrnaments.push({
          pivot,
          y: row.y,
          angle,
          swayAngle: 0,
          swayVel: 0,
          phase: idx * 0.95,
        });
        idx += 1;
      }
    });
  }

  // 8. Ethereal Ascending 3D Golden Stardust Spiral orbiting smoothly around the tree
  const spiralCount = 150;
  const spiralPositions = new Float32Array(spiralCount * 3);
  const spiralMeta = [];
  for (let i = 0; i < spiralCount; i++) {
    const t = i / spiralCount;
    const y = THREE.MathUtils.lerp(0.32, 4.02, t);
    const r = outerRadiusAtY(Math.max(treeBaseY, y)) + 0.25 + (i % 5) * 0.03;
    const angle = t * Math.PI * 2 * 3.2;
    spiralPositions[i * 3] = Math.cos(angle) * r;
    spiralPositions[i * 3 + 1] = y;
    spiralPositions[i * 3 + 2] = Math.sin(angle) * r;
    spiralMeta.push({ t, offsetAngle: (i % 7) * 0.06, radialJitter: (i % 5) * 0.03 });
  }
  const spiralGeom = new THREE.BufferGeometry();
  spiralGeom.setAttribute('position', new THREE.BufferAttribute(spiralPositions, 3));
  const spiralMat = new THREE.PointsMaterial({
    map: glowTex,
    color: 0xffe8aa,
    size: 0.16,
    transparent: true,
    opacity: isLight ? 0.62 : 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const isBareTree =
    config.lights === 'none' &&
    config.baubles === 'none' &&
    (!config.topper || config.topper === 'none');
  const magicSpiral = new THREE.Points(spiralGeom, spiralMat);
  magicSpiral.visible = !isBareTree;
  root.add(magicSpiral);

  return {
    group: root,
    hitTargets: [hitCone, topperGroup],
    fairyLights,
    hangingOrnaments,
    topperGroup,
    pedestalMat: pavilion.marbleMat,
    snowSkirt: pavilion.snowSkirt,
    magicSpiral: { points: magicSpiral, meta: spiralMeta, outerRadiusAtY, treeBaseY },
  };
}
