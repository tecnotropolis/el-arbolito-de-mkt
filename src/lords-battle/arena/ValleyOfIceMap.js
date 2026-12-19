import * as THREE from 'three';

/**
 * Generates procedural basalt + glowing specular ice-crack textures for "Valle de Basalto Helado".
 */
function createBasaltIceTextures() {
  const size = 512;
  const diffCanvas = document.createElement('canvas');
  diffCanvas.width = size;
  diffCanvas.height = size;
  const dCtx = diffCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');

  const emCanvas = document.createElement('canvas');
  emCanvas.width = size;
  emCanvas.height = size;
  const eCtx = emCanvas.getContext('2d');

  // Deep obsidian basalt stone tiles
  dCtx.fillStyle = '#0e131e';
  dCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#c8c8c8';
  rCtx.fillRect(0, 0, size, size);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, size, size);

  // Subtle carved basalt masonry blocks
  for (let y = 0; y < size; y += 64) {
    for (let x = 0; x < size; x += 64) {
      const shade = 14 + ((x * 7 + y * 13) % 14);
      dCtx.fillStyle = `rgb(${shade}, ${shade + 5}, ${shade + 14})`;
      dCtx.fillRect(x + 2, y + 2, 60, 60);
    }
  }

  // Specular ice fissures & glowing frost cracks
  for (let i = 0; i < 18; i++) {
    let x = (i * 83) % size;
    let y = (i * 137) % size;
    dCtx.strokeStyle = 'rgba(130, 226, 255, 0.55)';
    dCtx.lineWidth = 2.2;
    rCtx.strokeStyle = '#181818'; // glossy ice inside cracks!
    rCtx.lineWidth = 6;
    eCtx.strokeStyle = 'rgba(0, 229, 255, 0.45)';
    eCtx.lineWidth = 2.6;

    dCtx.beginPath();
    rCtx.beginPath();
    eCtx.beginPath();
    dCtx.moveTo(x, y);
    rCtx.moveTo(x, y);
    eCtx.moveTo(x, y);
    for (let s = 0; s < 6; s++) {
      x += ((i * 29 + s * 47) % 54) - 24;
      y += ((i * 41 + s * 31) % 54) - 20;
      dCtx.lineTo(x, y);
      rCtx.lineTo(x, y);
      eCtx.lineTo(x, y);
    }
    dCtx.stroke();
    rCtx.stroke();
    eCtx.stroke();
  }

  const map = new THREE.CanvasTexture(diffCanvas);
  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  const emissiveMap = new THREE.CanvasTexture(emCanvas);
  for (const t of [map, roughnessMap, emissiveMap]) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(9, 4);
  }
  return { map, roughnessMap, emissiveMap };
}

function buildDarkSnowPine(x, z, scale = 1.0) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.24, 1.3, 8),
    new THREE.MeshStandardMaterial({ color: '#1b1615', roughness: 0.9 })
  );
  trunk.position.y = 0.65;
  g.add(trunk);

  const foliageMat = new THREE.MeshStandardMaterial({ color: '#10242d', roughness: 0.78 });
  const snowCapMat = new THREE.MeshStandardMaterial({ color: '#cfe7f7', roughness: 0.45 });

  for (let i = 0; i < 3; i++) {
    const r = (1.35 - i * 0.34) * scale;
    const h = (1.6 - i * 0.22) * scale;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(r, h, 7), foliageMat);
    cone.position.y = 1.45 + i * 0.95 * scale;
    g.add(cone);

    const snow = new THREE.Mesh(new THREE.ConeGeometry(r * 0.74, h * 0.36, 7), snowCapMat);
    snow.position.y = cone.position.y + h * 0.35;
    g.add(snow);
  }
  g.position.set(x, 0, z);
  return g;
}

function buildGothicLantern(x, z, teamColor) {
  const g = new THREE.Group();
  const metalMat = new THREE.MeshStandardMaterial({ color: '#1a202c', metalness: 0.85, roughness: 0.28 });
  const goldMat = new THREE.MeshStandardMaterial({ color: '#D4AF37', metalness: 0.9, roughness: 0.24 });
  const flameMat = new THREE.MeshBasicMaterial({ color: teamColor, toneMapped: false });

  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.13, 2.5, 8), metalMat);
  post.position.y = 1.25;
  g.add(post);

  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.035, 8, 16), goldMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 2.45;
  g.add(collar);

  const flame = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), flameMat);
  flame.position.y = 2.75;
  g.add(flame);

  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.34, 6), metalMat);
  cap.position.y = 3.12;
  g.add(cap);

  g.position.set(x, 0, z);
  return { group: g, flame };
}

function buildDefenseTurret3D(x, z, team) {
  const isBlue = team === 'blue';
  const accentHex = isBlue ? '#00E5FF' : '#FF3B00';
  const group = new THREE.Group();

  const stoneMat = new THREE.MeshStandardMaterial({ color: '#1b2232', metalness: 0.55, roughness: 0.42 });
  const trimMat = new THREE.MeshStandardMaterial({ color: '#D4AF37', metalness: 0.92, roughness: 0.22 });
  const crystalMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: accentHex,
    emissiveIntensity: 1.5,
    metalness: 0.25,
    roughness: 0.12,
    toneMapped: false,
  });

  // Stepped Titanium-Basalt Pedestal
  const base = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.48, 0.72, 8), stoneMat);
  base.position.y = 0.36;
  base.castShadow = true;
  base.receiveShadow = true;
  group.add(base);

  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.96, 2.15, 8), stoneMat);
  pillar.position.y = 1.78;
  pillar.castShadow = true;
  group.add(pillar);

  const goldRing = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.075, 10, 24), trimMat);
  goldRing.rotation.x = Math.PI / 2;
  goldRing.position.y = 2.86;
  group.add(goldRing);

  // Levitating Faceted Crystal Top
  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.66, 0), crystalMat);
  crystal.position.y = 3.65;
  group.add(crystal);

  // Ground Range Indicator Ring (turns pulsing red when locking onto enemy hero!)
  const rangeRadius = 6.8;
  const rangeMat = new THREE.MeshBasicMaterial({
    color: accentHex,
    transparent: true,
    opacity: 0.2,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const rangeRing = new THREE.Mesh(new THREE.RingGeometry(rangeRadius - 0.14, rangeRadius, 48), rangeMat);
  rangeRing.rotation.x = -Math.PI / 2;
  rangeRing.position.y = 0.06;
  group.add(rangeRing);

  // Laser Targeting Lock Beam (visible only when locking onto a hero in range)
  const beamGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 3.65, 0),
    new THREE.Vector3(0, 1.0, 0),
  ]);
  const beamMat = new THREE.LineBasicMaterial({
    color: '#FF2A2A',
    transparent: true,
    opacity: 0.92,
  });
  const lockBeam = new THREE.Line(beamGeo, beamMat);
  lockBeam.visible = false;
  group.add(lockBeam);

  group.position.set(x, 0, z);
  return {
    group,
    crystal,
    rangeRing,
    rangeMat,
    lockBeam,
    baseColor: accentHex,
    rangeRadius,
  };
}

function buildNexus3D(x, z, team) {
  const isBlue = team === 'blue';
  const accentHex = isBlue ? '#00E5FF' : '#FF3B00';
  const secondaryHex = isBlue ? '#1E5EFF' : '#9A272B';
  const group = new THREE.Group();

  const stoneMat = new THREE.MeshStandardMaterial({ color: '#121826', metalness: 0.65, roughness: 0.34 });
  const goldMat = new THREE.MeshStandardMaterial({ color: '#D4AF37', metalness: 0.94, roughness: 0.2 });
  const coreMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: accentHex,
    emissiveIntensity: 1.9,
    roughness: 0.08,
    metalness: 0.18,
    toneMapped: false,
  });

  // Stepped Monumental Pedestal
  const step1 = new THREE.Mesh(new THREE.CylinderGeometry(2.45, 2.85, 0.55, 10), stoneMat);
  step1.position.y = 0.275;
  step1.receiveShadow = true;
  group.add(step1);

  const step2 = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 2.1, 0.6, 10), stoneMat);
  step2.position.y = 0.85;
  step2.castShadow = true;
  group.add(step2);

  const goldTrim = new THREE.Mesh(new THREE.TorusGeometry(2.38, 0.08, 12, 48), goldMat);
  goldTrim.rotation.x = Math.PI / 2;
  goldTrim.position.y = 0.56;
  group.add(goldTrim);

  // Dual Metallic Gyroscopic Rings
  const gyroOuter = new THREE.Mesh(new THREE.TorusGeometry(1.65, 0.09, 12, 42), goldMat);
  gyroOuter.position.y = 2.85;
  group.add(gyroOuter);

  const gyroInner = new THREE.Mesh(
    new THREE.TorusGeometry(1.22, 0.075, 12, 36),
    new THREE.MeshStandardMaterial({
      color: secondaryHex,
      emissive: secondaryHex,
      emissiveIntensity: 0.6,
      metalness: 0.85,
      roughness: 0.22,
    })
  );
  gyroInner.position.y = 2.85;
  group.add(gyroInner);

  // Large Emissive Crystalline Core
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.92, 0), coreMat);
  core.position.y = 2.85;
  group.add(core);

  // Base Illumination Light
  const baseLight = new THREE.PointLight(accentHex, 7.5, 15, 1.4);
  baseLight.position.set(0, 4.2, 0);
  group.add(baseLight);

  group.position.set(x, 0, z);
  return { group, core, gyroOuter, gyroInner, baseLight };
}

/**
 * MÓDULO 5: Mapa 3D "Valle de Basalto Helado"
 * - Puente/valle de piedra basáltica con grietas de hielo especular y bordes rúnicos dorados
 * - Base Aliada (Suroeste - Azul Boreal) vs Base Rival (Noreste - Carmesí Magma)
 * - Torres defensivas 3D con anillo de alcance rojo pulsante + láser de fijación
 * - Nexos 3D giroscópicos cuya rotación acelera conforme baja su HP
 */
export class ValleyOfIceMap {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.lanternFlames = [];
    this.textures = createBasaltIceTextures();

    // Deep Atmospheric Abyss Fog
    this.scene.background = new THREE.Color('#06080E');
    this.scene.fog = new THREE.FogExp2('#070A14', 0.0175);

    this.buildArenaGeometry();
    this.scene.add(this.root);
  }

  buildArenaGeometry() {
    // Abyss below the basalt bridge
    const abyssGeo = new THREE.PlaneGeometry(140, 140);
    const abyssMat = new THREE.MeshBasicMaterial({ color: '#03050a' });
    const abyss = new THREE.Mesh(abyssGeo, abyssMat);
    abyss.rotation.x = -Math.PI / 2;
    abyss.position.y = -3.8;
    this.root.add(abyss);

    // Main Basalt Bridge Deck (X: -24..+24, Z: -10..+10)
    const bridgeGeo = new THREE.BoxGeometry(50, 1.4, 21.5);
    const bridgeMat = new THREE.MeshStandardMaterial({
      map: this.textures.map,
      roughnessMap: this.textures.roughnessMap,
      emissive: '#00c8ff',
      emissiveMap: this.textures.emissiveMap,
      emissiveIntensity: 0.42,
      metalness: 0.36,
      roughness: 0.62,
    });
    const bridge = new THREE.Mesh(bridgeGeo, bridgeMat);
    bridge.position.y = -0.7;
    bridge.receiveShadow = true;
    this.root.add(bridge);

    // Golden Runic Side Parapet Borders (North & South of the lane)
    const goldBorderMat = new THREE.MeshStandardMaterial({
      color: '#D4AF37',
      metalness: 0.9,
      roughness: 0.24,
      emissive: '#573d08',
      emissiveIntensity: 0.28,
    });
    const wallMat = new THREE.MeshStandardMaterial({ color: '#111622', metalness: 0.55, roughness: 0.5 });

    for (const side of [-1, 1]) {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(50.4, 0.52, 0.85), wallMat);
      curb.position.set(0, 0.24, side * 10.6);
      curb.receiveShadow = true;
      this.root.add(curb);

      const trim = new THREE.Mesh(new THREE.BoxGeometry(50.2, 0.12, 0.26), goldBorderMat);
      trim.position.set(0, 0.52, side * 10.35);
      this.root.add(trim);
    }

    // Center Solstice Rune Emblem
    const centerRing = new THREE.Mesh(
      new THREE.RingGeometry(2.65, 3.05, 48),
      new THREE.MeshBasicMaterial({
        color: '#D4AF37',
        transparent: true,
        opacity: 0.52,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    centerRing.rotation.x = -Math.PI / 2;
    centerRing.position.y = 0.03;
    this.root.add(centerRing);

    // Southwest Ally Base Platform (Blue) & Northeast Rival Base Platform (Crimson)
    const allyPad = new THREE.Mesh(
      new THREE.CircleGeometry(5.2, 36),
      new THREE.MeshBasicMaterial({ color: '#1E5EFF', transparent: true, opacity: 0.16, depthWrite: false })
    );
    allyPad.rotation.x = -Math.PI / 2;
    allyPad.position.set(-20, 0.03, 2.2);
    this.root.add(allyPad);

    const rivalPad = new THREE.Mesh(
      new THREE.CircleGeometry(5.2, 36),
      new THREE.MeshBasicMaterial({ color: '#FF3B00', transparent: true, opacity: 0.16, depthWrite: false })
    );
    rivalPad.rotation.x = -Math.PI / 2;
    rivalPad.position.set(20, 0.03, -2.2);
    this.root.add(rivalPad);

    // Gothic Lanterns lining the lane (Blue on SW half, Crimson on NE half)
    const lanternXs = [-16, -8, 0, 8, 16];
    for (const x of lanternXs) {
      const col = x < 0 ? '#00E5FF' : x > 0 ? '#FF3B00' : '#D4AF37';
      for (const z of [-10.1, 10.1]) {
        const l = buildGothicLantern(x, z, col);
        this.root.add(l.group);
        this.lanternFlames.push(l.flame);
      }
    }

    // Peripheral Snowy Dark Pines rising from rocky ledges beyond the valley borders
    const pineCoords = [
      [-22, -14.2, 1.35], [-14, -14.8, 1.15], [-5, -15.4, 1.45], [5, -15.0, 1.25], [14, -14.4, 1.38], [22, -13.8, 1.15],
      [-21, 14.5, 1.25], [-11, 15.2, 1.4], [0, 15.0, 1.2], [11, 14.8, 1.35], [21, 14.2, 1.3],
    ];
    for (const [px, pz, sc] of pineCoords) {
      this.root.add(buildDarkSnowPine(px, pz, sc));
    }

    // Build 3D Defense Turrets & Nexuses
    this.blueTower = buildDefenseTurret3D(-10.5, 0.9, 'blue');
    this.redTower = buildDefenseTurret3D(10.5, -0.9, 'red');
    this.blueNexus = buildNexus3D(-20.0, 2.2, 'blue');
    this.redNexus = buildNexus3D(20.0, -2.2, 'red');

    this.root.add(
      this.blueTower.group,
      this.redTower.group,
      this.blueNexus.group,
      this.redNexus.group
    );
  }

  update(dt, elapsed, structures) {
    // Flicker gothic flames
    for (let i = 0; i < this.lanternFlames.length; i++) {
      const f = this.lanternFlames[i];
      f.rotation.y += dt * 1.8;
      f.scale.setScalar(0.92 + Math.sin(elapsed * 6.5 + i * 1.3) * 0.12);
    }

    // Animate Defense Turrets + Lock-on Laser Beam + Pulsing Red Range Ring
    const turretPairs = [
      { vis: this.blueTower, state: structures?.blueTower },
      { vis: this.redTower, state: structures?.redTower },
    ];
    for (const { vis, state } of turretPairs) {
      if (!state) continue;
      vis.group.visible = state.alive;
      if (!state.alive) continue;

      vis.crystal.rotation.y += dt * 1.65;
      vis.crystal.position.y = 3.65 + Math.sin(elapsed * 2.8) * 0.16;

      if (state.lockedTargetPos) {
        // Range ring turns pulsing red + laser beam snaps to hero!
        vis.rangeMat.color.set('#FF2424');
        vis.rangeMat.opacity = 0.36 + Math.sin(elapsed * 14) * 0.18;
        vis.lockBeam.visible = true;
        const posArr = vis.lockBeam.geometry.attributes.position;
        posArr.setXYZ(0, 0, vis.crystal.position.y, 0);
        posArr.setXYZ(
          1,
          state.lockedTargetPos.x - vis.group.position.x,
          1.15,
          state.lockedTargetPos.z - vis.group.position.z
        );
        posArr.needsUpdate = true;
      } else {
        vis.rangeMat.color.set(vis.baseColor);
        vis.rangeMat.opacity = 0.2;
        vis.lockBeam.visible = false;
      }
    }

    // Animate 3D Nexuses: gyroscopic rings & core spin faster as HP drops!
    const nexusPairs = [
      { vis: this.blueNexus, state: structures?.blueNexus },
      { vis: this.redNexus, state: structures?.redNexus },
    ];
    for (const { vis, state } of nexusPairs) {
      if (!state) continue;
      vis.group.visible = state.alive;
      if (!state.alive) continue;

      const hpRatio = Math.max(0.05, state.hp / Math.max(1, state.maxHp));
      const speedMult = 1 + (1 - hpRatio) * 5.2;
      vis.core.rotation.y += dt * 1.2 * speedMult;
      vis.core.rotation.x += dt * 0.65 * speedMult;
      vis.core.position.y = 2.85 + Math.sin(elapsed * 3.0 * speedMult * 0.5) * 0.18;

      vis.gyroOuter.rotation.x += dt * 0.9 * speedMult;
      vis.gyroOuter.rotation.y += dt * 1.3 * speedMult;
      vis.gyroInner.rotation.z -= dt * 1.6 * speedMult;
      vis.gyroInner.rotation.x -= dt * 0.7 * speedMult;
    }
  }

  dispose() {
    this.textures.map?.dispose?.();
    this.textures.roughnessMap?.dispose?.();
    this.textures.emissiveMap?.dispose?.();
    this.root.traverse((obj) => {
      if (obj.isMesh || obj.isLine) {
        obj.geometry?.dispose?.();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m?.dispose?.());
        } else {
          obj.material?.dispose?.();
        }
      }
    });
    this.scene.remove(this.root);
  }
}
