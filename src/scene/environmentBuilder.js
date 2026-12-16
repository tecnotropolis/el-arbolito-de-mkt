import * as THREE from 'three';
import { createGlowTexture } from './textures.js';

const skyTextureCache = new Map();

/**
 * Generates a rich, painterly equirectangular sky dome texture with soft glowing clouds,
 * atmospheric horizon light, and twinkling zenith stars tailored to each world theme.
 */
function createSkyDomeTexture(themeId) {
  if (skyTextureCache.has(themeId)) return skyTextureCache.get(themeId);

  const w = 1024;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  const palettes = {
    // 1. Atardecer Nevado — Dreamy pastel lavender-pink twilight & warm peach-gold horizon (Reference inspiration!)
    sunset_snow: {
      stops: [
        [0.0, '#626896'],
        [0.24, '#8e84ae'],
        [0.44, '#c7a4ba'],
        [0.54, '#f3c3ba'],
        [0.62, '#ffe1c6'],
        [0.72, '#e2cbe0'],
        [1.0, '#c8bcd6'],
      ],
      cloudA: 'rgba(255, 224, 204, 0.34)',
      cloudB: 'rgba(235, 178, 198, 0.28)',
      sunGlow: 'rgba(255, 232, 196, 0.65)',
      stars: 110,
      starAlpha: 0.55,
    },
    // 2. Velada Dorada — Warm candlelit espresso-amber dusk & golden hearth clouds
    velada: {
      stops: [
        [0.0, '#160b0a'],
        [0.24, '#2d1511'],
        [0.44, '#5e2c1d'],
        [0.55, '#9e532b'],
        [0.63, '#e39b56'],
        [0.73, '#4a2519'],
        [1.0, '#1d0e0b'],
      ],
      cloudA: 'rgba(255, 194, 118, 0.28)',
      cloudB: 'rgba(180, 86, 52, 0.24)',
      sunGlow: 'rgba(255, 206, 128, 0.52)',
      stars: 220,
      starAlpha: 0.78,
    },
    // 3. Bosque Nórdico — Crisp sunlit champagne & soft powder-blue alpine morning
    nordic: {
      stops: [
        [0.0, '#8fb2d4'],
        [0.25, '#b6cde3'],
        [0.46, '#dce5ee'],
        [0.56, '#faf1df'],
        [0.64, '#fff7e8'],
        [0.76, '#ebe3d8'],
        [1.0, '#dcd4c8'],
      ],
      cloudA: 'rgba(255, 252, 244, 0.55)',
      cloudB: 'rgba(255, 230, 196, 0.32)',
      sunGlow: 'rgba(255, 244, 212, 0.75)',
      stars: 0,
      starAlpha: 0,
    },
    // 4. Aurora Boreal — Enchanted midnight indigo sky with luminous aurora glow
    aurora: {
      stops: [
        [0.0, '#070d1e'],
        [0.25, '#0e1b38'],
        [0.46, '#15324e'],
        [0.56, '#1c4f5c'],
        [0.64, '#2d5c6e'],
        [0.76, '#122238'],
        [1.0, '#081020'],
      ],
      cloudA: 'rgba(92, 240, 198, 0.2)',
      cloudB: 'rgba(148, 120, 245, 0.16)',
      sunGlow: 'rgba(120, 245, 210, 0.28)',
      stars: 320,
      starAlpha: 0.9,
    },
  };

  const p = palettes[themeId] || palettes.sunset_snow;

  // Vertical sky gradient
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  p.stops.forEach(([stop, color]) => grad.addColorStop(stop, color));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Horizon sun / glow bloom positioned softly behind the tree
  const sunX = w * 0.58;
  const sunY = h * 0.56;
  const sunGrad = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, 260);
  sunGrad.addColorStop(0, p.sunGlow);
  sunGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = sunGrad;
  ctx.fillRect(0, 0, w, h);

  // Painterly soft horizon cloud wisps
  let seed = themeId.length * 997 + 41;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 34; i++) {
    const cx = rand() * w;
    const cy = h * (0.28 + rand() * 0.34);
    const rx = 70 + rand() * 190;
    const ry = 14 + rand() * 34;
    const cGrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, rx);
    cGrad.addColorStop(0, i % 2 === 0 ? p.cloudA : p.cloudB);
    cGrad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, ry / rx);
    ctx.fillStyle = cGrad;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Delicate zenith stars
  if (p.stars > 0) {
    for (let i = 0; i < p.stars; i++) {
      const sx = rand() * w;
      const sy = rand() * h * 0.46;
      const sr = 0.6 + rand() * 1.5;
      ctx.fillStyle = `rgba(255, 250, 240, ${p.starAlpha * (0.35 + rand() * 0.65)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  skyTextureCache.set(themeId, tex);
  return tex;
}

/**
 * Generates a subtle sparkling snow-crystal texture for the rolling 3D winter hills.
 */
function createSnowGroundTexture(themeId) {
  const key = `snow_ground:${themeId}`;
  if (skyTextureCache.has(key)) return skyTextureCache.get(key);

  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const baseColors = {
    sunset_snow: '#ece4f2',
    velada: '#e8d7c3',
    nordic: '#f7f4ee',
    aurora: '#cde2f0',
  };
  ctx.fillStyle = baseColors[themeId] || baseColors.sunset_snow;
  ctx.fillRect(0, 0, size, size);

  let seed = 5501;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  // Soft powdery snow micro-texture + tiny glistening crystal flecks
  for (let i = 0; i < 900; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 0.5 + rand() * 1.5;
    ctx.fillStyle =
      rand() > 0.35
        ? `rgba(255, 255, 255, ${0.15 + rand() * 0.35})`
        : `rgba(140, 130, 160, ${0.04 + rand() * 0.08})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  skyTextureCache.set(key, tex);
  return tex;
}

/**
 * Computes terrain hill height at (x, z), keeping a flat recessed valley around the central
 * pedestal (r < 3.0) and rising into graceful, soft rolling snowy hills further out.
 */
function terrainHeightAt(x, z, seedOffset = 0) {
  const r = Math.hypot(x, z);
  const flatFactor = THREE.MathUtils.smoothstep(r, 2.35, 5.8);
  const gentleHills =
    Math.sin(x * 0.24 + seedOffset) * 0.95 +
    Math.cos(z * 0.21 - seedOffset * 0.7) * 0.85 +
    Math.sin((x + z) * 0.16 + 1.2) * 0.65;
  // Distant mountain rim ring around r > 11
  const mountainRim =
    THREE.MathUtils.smoothstep(r, 11.5, 22.0) *
    (2.6 + Math.sin(Math.atan2(z, x) * 5 + seedOffset) * 1.3 + Math.cos(Math.atan2(z, x) * 9) * 0.7);

  // Keep a small cozy dip right under the pedestal at y = -0.27
  return -0.27 + flatFactor * (0.48 + gentleHills * 0.45) + mountainRim;
}

/**
 * Adds a cluster of soft snow-dusted background winter pines around the distant hills.
 */
function buildDistantForest(themeId, seedOffset) {
  const group = new THREE.Group();
  const configs = {
    sunset_snow: { foliage: 0x8d89a8, snow: 0xf4e8f2, count: 28 },
    velada: { foliage: 0x2f251f, snow: 0xd9bfa0, count: 32 },
    nordic: { foliage: 0x5c756c, snow: 0xfaf7f0, count: 30 },
    aurora: { foliage: 0x1a384c, snow: 0xbfe4f2, count: 26 },
  };
  const cfg = configs[themeId] || configs.sunset_snow;

  const pineMat = new THREE.MeshStandardMaterial({
    color: cfg.foliage,
    roughness: 0.9,
    metalness: 0.0,
  });
  const snowCapMat = new THREE.MeshStandardMaterial({
    color: cfg.snow,
    roughness: 0.82,
    metalness: 0.0,
  });

  const cone1 = new THREE.ConeGeometry(0.62, 1.4, 8);
  const cone2 = new THREE.ConeGeometry(0.46, 1.15, 8);
  const cone3 = new THREE.ConeGeometry(0.3, 0.9, 8);
  const cap3 = new THREE.ConeGeometry(0.24, 0.52, 8);

  let seed = 404 + Math.round(seedOffset * 100);
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < cfg.count; i++) {
    const angle = (i / cfg.count) * Math.PI * 2 + (rand() - 0.5) * 0.22;
    // Leave a clear front corridor so camera never gets blocked by a foreground tree
    const dist = 7.4 + rand() * 8.5;
    const x = Math.cos(angle) * dist;
    const z = Math.sin(angle) * dist;
    if (z > 4.5 && Math.abs(x) < 4.2) continue;

    const y = terrainHeightAt(x, z, seedOffset);
    const tree = new THREE.Group();
    const scale = 0.85 + rand() * 1.15;

    const t1 = new THREE.Mesh(cone1, pineMat);
    t1.position.y = 0.65;
    tree.add(t1);

    const t2 = new THREE.Mesh(cone2, pineMat);
    t2.position.y = 1.35;
    tree.add(t2);

    const t3 = new THREE.Mesh(cone3, pineMat);
    t3.position.y = 1.95;
    tree.add(t3);

    const snowCap = new THREE.Mesh(cap3, snowCapMat);
    snowCap.position.y = 2.18;
    tree.add(snowCap);

    tree.position.set(x, y - 0.1, z);
    tree.scale.setScalar(scale);
    group.add(tree);
  }

  return group;
}

/**
 * Adds sweeping glowing fairy-light garlands draped gently across the surrounding snow hills
 * (signature dreamy look from the reference image!).
 */
function buildGroundFairyLights(themeId, seedOffset) {
  const group = new THREE.Group();
  const glowTex = createGlowTexture();

  const colors = {
    sunset_snow: 0xffe0a8,
    velada: 0xffc66e,
    nordic: 0xffe49e,
    aurora: 0x8efae0,
  };
  const lightColor = colors[themeId] || 0xffe0a8;

  const bulbGeom = new THREE.SphereGeometry(0.032, 8, 8);
  const bulbMat = new THREE.MeshBasicMaterial({ color: lightColor });
  const groundLights = [];

  // Two graceful curving light strings: one sweeping mid-foreground around the snowdrifts,
  // and one winding gently across the left & right snowy hills
  const rings = [
    { radius: 3.1, count: 26, angleStart: -Math.PI * 0.9, angleEnd: Math.PI * 0.9 },
    { radius: 5.8, count: 32, angleStart: -Math.PI, angleEnd: Math.PI },
  ];

  rings.forEach((ring, rIdx) => {
    const pts = [];
    for (let i = 0; i < ring.count; i++) {
      const t = i / (ring.count - 1);
      const a = THREE.MathUtils.lerp(ring.angleStart, ring.angleEnd, t);
      const rad = ring.radius + Math.sin(a * 3 + rIdx) * 0.45;
      const x = Math.cos(a) * rad;
      const z = Math.sin(a) * rad;
      const y = terrainHeightAt(x, z, seedOffset) + 0.08;
      pts.push(new THREE.Vector3(x, y, z));

      const bulb = new THREE.Mesh(bulbGeom, bulbMat);
      bulb.position.set(x, y, z);
      group.add(bulb);

      const haloMat = new THREE.SpriteMaterial({
        map: glowTex,
        color: lightColor,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const halo = new THREE.Sprite(haloMat);
      halo.position.set(x, y + 0.02, z);
      const scale = rIdx === 0 ? 0.48 : 0.62;
      halo.scale.set(scale, scale, 1);
      group.add(halo);
      groundLights.push({ halo, haloMat, baseScale: scale, phase: i * 0.6 + rIdx * 2 });
    }
  });

  return { group, groundLights };
}

/**
 * Adds unique, theme-specific foreground magical props scattered gracefully in the snow
 * around the pedestal so EVERY atmosphere creates a truly distinct world!
 */
function buildThemeProps(themeId, seedOffset) {
  const group = new THREE.Group();
  const glowTex = createGlowTexture();

  let seed = 808 + themeId.length * 37;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  if (themeId === 'sunset_snow') {
    // Signature pearlescent rose-champagne spheres resting softly in the snowdrifts (Reference!)
    const pearlMat = new THREE.MeshPhysicalMaterial({
      color: 0xf7dfcf,
      metalness: 0.45,
      roughness: 0.12,
      clearcoat: 1.0,
      iridescence: 0.65,
      iridescenceIOR: 1.4,
    });
    const sphereGeom = new THREE.SphereGeometry(1, 18, 18);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + (rand() - 0.5) * 0.25;
      const dist = 2.65 + rand() * 2.2;
      const x = Math.cos(a) * dist;
      const z = Math.sin(a) * dist;
      const r = 0.08 + rand() * 0.13;
      const y = terrainHeightAt(x, z, seedOffset) + r * 0.72;
      const orb = new THREE.Mesh(sphereGeom, pearlMat);
      orb.position.set(x, y, z);
      orb.scale.setScalar(r);
      orb.castShadow = true;
      group.add(orb);
    }
  } else if (themeId === 'velada') {
    // Warm glowing glass candle lanterns & brushed-gold orbs nestled in the warm snow!
    const lanternGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0xffd996,
      emissive: 0xffa640,
      emissiveIntensity: 1.4,
      roughness: 0.18,
      clearcoat: 0.8,
    });
    const brassCapMat = new THREE.MeshStandardMaterial({
      color: 0xc99c52,
      metalness: 0.9,
      roughness: 0.24,
    });
    const cylGeom = new THREE.CylinderGeometry(0.085, 0.095, 0.22, 16);
    const capGeom = new THREE.CylinderGeometry(0.1, 0.1, 0.03, 16);

    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + 0.3;
      const dist = 2.85 + rand() * 1.9;
      const x = Math.cos(a) * dist;
      const z = Math.sin(a) * dist;
      const y = terrainHeightAt(x, z, seedOffset);

      const lantern = new THREE.Group();
      const body = new THREE.Mesh(cylGeom, lanternGlassMat);
      body.position.y = 0.12;
      lantern.add(body);
      const topCap = new THREE.Mesh(capGeom, brassCapMat);
      topCap.position.y = 0.24;
      lantern.add(topCap);
      const botCap = new THREE.Mesh(capGeom, brassCapMat);
      botCap.position.y = 0.015;
      lantern.add(botCap);

      const halo = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: glowTex,
          color: 0xffbe64,
          transparent: true,
          opacity: 0.75,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      halo.position.y = 0.16;
      halo.scale.set(0.85, 0.85, 1);
      lantern.add(halo);

      lantern.position.set(x, y, z);
      lantern.scale.setScalar(0.85 + rand() * 0.45);
      group.add(lantern);
    }
  } else if (themeId === 'nordic') {
    // Sunlit frosted ivory & satin-gold Scandinavian minimalist ornaments & smooth snow stones
    const goldMat = new THREE.MeshPhysicalMaterial({
      color: 0xe6c47c,
      metalness: 0.88,
      roughness: 0.2,
      clearcoat: 0.7,
    });
    const ivoryMat = new THREE.MeshPhysicalMaterial({
      color: 0xfaf5eb,
      roughness: 0.28,
      clearcoat: 0.8,
    });
    const geom = new THREE.SphereGeometry(1, 18, 18);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + 0.18;
      const dist = 2.7 + rand() * 2.1;
      const x = Math.cos(a) * dist;
      const z = Math.sin(a) * dist;
      const r = 0.09 + rand() * 0.12;
      const y = terrainHeightAt(x, z, seedOffset) + r * 0.7;
      const orb = new THREE.Mesh(geom, i % 2 === 0 ? goldMat : ivoryMat);
      orb.position.set(x, y, z);
      orb.scale.setScalar(r);
      orb.castShadow = true;
      group.add(orb);
    }
  } else if (themeId === 'aurora') {
    // Glowing faceted arctic ice crystals + dramatic sky Aurora Borealis curtain!
    const crystalMat = new THREE.MeshPhysicalMaterial({
      color: 0xa6f2ff,
      emissive: 0x38b8c9,
      emissiveIntensity: 0.45,
      roughness: 0.08,
      metalness: 0.15,
      clearcoat: 1.0,
      iridescence: 1.0,
      transparent: true,
      opacity: 0.86,
    });
    const prismGeom = new THREE.OctahedronGeometry(0.14, 0);
    prismGeom.scale(0.65, 2.2, 0.65);

    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + 0.22;
      const dist = 2.75 + rand() * 2.1;
      const x = Math.cos(a) * dist;
      const z = Math.sin(a) * dist;
      const y = terrainHeightAt(x, z, seedOffset) + 0.16;
      const crystal = new THREE.Mesh(prismGeom, crystalMat);
      crystal.position.set(x, y, z);
      crystal.rotation.set((rand() - 0.5) * 0.4, rand() * Math.PI, (rand() - 0.5) * 0.4);
      crystal.scale.setScalar(0.7 + rand() * 0.75);
      group.add(crystal);
    }

    // Luminous 3D Aurora Borealis sky ribbon sweeping high behind the tree
    const auroraCanvas = document.createElement('canvas');
    auroraCanvas.width = 512;
    auroraCanvas.height = 128;
    const actx = auroraCanvas.getContext('2d');
    const aGrad = actx.createLinearGradient(0, 0, 0, 128);
    aGrad.addColorStop(0, 'rgba(130, 120, 255, 0)');
    aGrad.addColorStop(0.32, 'rgba(92, 245, 210, 0.48)');
    aGrad.addColorStop(0.68, 'rgba(110, 232, 255, 0.32)');
    aGrad.addColorStop(1, 'rgba(92, 245, 210, 0)');
    actx.fillStyle = aGrad;
    actx.fillRect(0, 0, 512, 128);
    const auroraTex = new THREE.CanvasTexture(auroraCanvas);

    const ribbonGeom = new THREE.CylinderGeometry(16, 16, 5.5, 48, 1, true, Math.PI * 0.65, Math.PI * 0.85);
    const ribbonMat = new THREE.MeshBasicMaterial({
      map: auroraTex,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const auroraCurtain = new THREE.Mesh(ribbonGeom, ribbonMat);
    auroraCurtain.position.y = 6.2;
    auroraCurtain.name = 'auroraCurtain';
    group.add(auroraCurtain);
  }

  return group;
}

/**
 * Builds the complete, immersive 3D World Environment for the chosen atmosphere theme.
 * Returns { group, groundLights, fogColor, fogDensity, auroraCurtain }.
 */
export function buildWorldEnvironment(themeId = 'sunset_snow') {
  const root = new THREE.Group();
  root.name = 'worldEnvironment';

  const seedOffsets = {
    sunset_snow: 0.4,
    velada: 2.1,
    nordic: 3.7,
    aurora: 5.2,
  };
  const seedOffset = seedOffsets[themeId] ?? 0.4;

  // 1. Painterly Sky Dome enclosing the entire 3D world
  const skyGeom = new THREE.SphereGeometry(32, 36, 24);
  const skyMat = new THREE.MeshBasicMaterial({
    map: createSkyDomeTexture(themeId),
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const skyDome = new THREE.Mesh(skyGeom, skyMat);
  root.add(skyDome);

  // 2. Softly Rolling 3D Snowy Hills Terrain
  const terrainGeom = new THREE.PlaneGeometry(46, 46, 56, 56);
  terrainGeom.rotateX(-Math.PI / 2);
  const posAttr = terrainGeom.getAttribute('position');
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    posAttr.setY(i, terrainHeightAt(x, z, seedOffset));
  }
  terrainGeom.computeVertexNormals();

  const snowColors = {
    sunset_snow: 0xf4ecf7,
    velada: 0xdcc4aa,
    nordic: 0xfaf7f2,
    aurora: 0xaecae0,
  };
  const terrainMat = new THREE.MeshPhysicalMaterial({
    map: createSnowGroundTexture(themeId),
    color: snowColors[themeId] || 0xf4ecf7,
    roughness: 0.82,
    metalness: 0.02,
    sheen: 0.45,
    sheenColor: new THREE.Color(themeId === 'velada' ? 0xffd5a4 : 0xfff8f4),
  });
  const terrain = new THREE.Mesh(terrainGeom, terrainMat);
  terrain.receiveShadow = true;
  root.add(terrain);

  // 3. Distant Snow-Dusted Pine Forest Silhouettes
  root.add(buildDistantForest(themeId, seedOffset));

  // 4. Sweeping Glowing Ground Fairy Lights across the snowdrifts
  const { group: lightsGroup, groundLights } = buildGroundFairyLights(themeId, seedOffset);
  root.add(lightsGroup);

  // 5. Unique Theme-Specific Magical Props (Pearls / Candle Lanterns / Gold Orbs / Ice Crystals + Aurora)
  const propsGroup = buildThemeProps(themeId, seedOffset);
  root.add(propsGroup);

  const fogConfigs = {
    sunset_snow: { color: 0xe3c8d6, density: 0.036 },
    velada: { color: 0x3b1c15, density: 0.04 },
    nordic: { color: 0xeae5dc, density: 0.032 },
    aurora: { color: 0x102238, density: 0.038 },
  };
  const fog = fogConfigs[themeId] || fogConfigs.sunset_snow;

  return {
    group: root,
    groundLights,
    auroraCurtain: propsGroup.getObjectByName('auroraCurtain') || null,
    fogColor: fog.color,
    fogDensity: fog.density,
  };
}
