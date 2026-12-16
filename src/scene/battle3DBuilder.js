import * as THREE from 'three';

/**
 * Procedural 3D Battle Units & Self-Defense Structures for TreeScene.js.
 * Lightweight, low-poly stylized Lords-Mobile-meets-Winter aesthetic for smooth 60fps
 * on Desktop, Android, and iPhone alongside the 3D Christmas Tree, Train, and Elves.
 */

// 1. 🎯 3D Anti-Air Flak Turret (rotating turret head, twin barrels, spinning cyan radar)
export function buildAntiAirTurret3D() {
  const root = new THREE.Group();
  root.userData.battleKind = 'anti_air';

  const steelDark = new THREE.MeshStandardMaterial({ color: 0x243449, roughness: 0.42, metalness: 0.68 });
  const steelLight = new THREE.MeshStandardMaterial({ color: 0x5c7694, roughness: 0.35, metalness: 0.72 });
  const goldTrim = new THREE.MeshStandardMaterial({ color: 0xe6b94c, roughness: 0.3, metalness: 0.8 });
  const cyanGlow = new THREE.MeshStandardMaterial({
    color: 0x62e6ff,
    emissive: 0x28c8ff,
    emissiveIntensity: 1.4,
    roughness: 0.2,
  });

  // Armored octagonal snow-anchored pedestal
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.23, 0.14, 8), steelDark);
  base.position.y = 0.07;
  root.add(base);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.016, 8, 16), cyanGlow);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.13;
  root.add(ring);

  // Rotating turret housing
  const turretHead = new THREE.Group();
  turretHead.position.y = 0.16;
  root.add(turretHead);

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.24), steelLight);
  body.position.y = 0.07;
  turretHead.add(body);

  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 0.05, 8), goldTrim);
  cap.position.y = 0.16;
  turretHead.add(cap);

  // Twin anti-air cannons pivoted upward
  const barrelsPivot = new THREE.Group();
  barrelsPivot.position.set(0, 0.1, 0.05);
  barrelsPivot.rotation.x = -0.55; // angled skyward
  turretHead.add(barrelsPivot);

  const barrelGeo = new THREE.CylinderGeometry(0.018, 0.024, 0.3, 8);
  barrelGeo.rotateX(Math.PI / 2);
  [-0.048, 0.048].forEach((bx) => {
    const b = new THREE.Mesh(barrelGeo, steelDark);
    b.position.set(bx, 0, 0.14);
    barrelsPivot.add(b);
    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.023, 0.023, 0.03, 8), cyanGlow);
    tip.rotation.x = Math.PI / 2;
    tip.position.set(bx, 0, 0.29);
    barrelsPivot.add(tip);
  });

  // Spinning radar dish on back of turret
  const radarPivot = new THREE.Group();
  radarPivot.position.set(0, 0.21, -0.05);
  turretHead.add(radarPivot);

  const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.02, 0.04, 10), steelLight);
  dish.rotation.x = Math.PI * 0.35;
  radarPivot.add(dish);
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 8), cyanGlow);
  beacon.position.set(0, 0.04, 0.02);
  radarPivot.add(beacon);

  // Muzzle flash sphere (flashes bright on fire!)
  const muzzleFlash = new THREE.Mesh(
    new THREE.SphereGeometry(0.085, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0x9ef6ff, transparent: true, opacity: 0 })
  );
  muzzleFlash.position.set(0, 0, 0.33);
  barrelsPivot.add(muzzleFlash);

  return {
    root,
    turretHead,
    barrelsPivot,
    radarPivot,
    muzzleFlash,
    recoil: 0,
    scanPhase: Math.random() * Math.PI * 2,
  };
}

// 2. 🏰 3D Ground Defense Bastion Cannon (medieval stone tower + brass cannon + royal flag)
export function buildGroundBastion3D() {
  const root = new THREE.Group();
  root.userData.battleKind = 'ground_defense';

  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x7b8ea3, roughness: 0.78, metalness: 0.12 });
  const stoneDark = new THREE.MeshStandardMaterial({ color: 0x465568, roughness: 0.82 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xe8b648, roughness: 0.3, metalness: 0.78 });
  const crimsonMat = new THREE.MeshStandardMaterial({ color: 0xb92c2e, roughness: 0.45 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0x3b332c, roughness: 0.35, metalness: 0.8 });

  // Stone fortress tower base
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.23, 0.32, 8), stoneMat);
  tower.position.y = 0.16;
  root.add(tower);

  // Stone battlements / merlons around rim
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const merlon = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.07, 0.055), stoneDark);
    merlon.position.set(Math.cos(a) * 0.165, 0.34, Math.sin(a) * 0.165);
    merlon.rotation.y = -a;
    root.add(merlon);
  }

  // Royal golden crest trim
  const crest = new THREE.Mesh(new THREE.TorusGeometry(0.185, 0.015, 8, 16), goldMat);
  crest.rotation.x = Math.PI / 2;
  crest.position.y = 0.29;
  root.add(crest);

  // Rotating heavy siege cannon atop bastion
  const turretHead = new THREE.Group();
  turretHead.position.y = 0.33;
  root.add(turretHead);

  const cannon = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.052, 0.28, 10), brassMat);
  cannon.rotation.x = Math.PI / 2 - 0.12;
  cannon.position.set(0, 0.05, 0.08);
  turretHead.add(cannon);

  const cannonRing = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.01, 6, 12), goldMat);
  cannonRing.position.set(0, 0.07, 0.21);
  turretHead.add(cannonRing);

  const muzzleFlash = new THREE.Mesh(
    new THREE.SphereGeometry(0.09, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xffd26a, transparent: true, opacity: 0 })
  );
  muzzleFlash.position.set(0, 0.07, 0.25);
  turretHead.add(muzzleFlash);

  // Fluttering royal banner pole on side
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.34, 6), goldMat);
  pole.position.set(-0.14, 0.44, -0.06);
  root.add(pole);
  const flag = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.075, 0.01), crimsonMat);
  flag.position.set(-0.075, 0.56, -0.06);
  root.add(flag);

  return {
    root,
    turretHead,
    flag,
    muzzleFlash,
    recoil: 0,
    scanPhase: Math.random() * Math.PI * 2,
  };
}

// 3. ⚔️ 3D Animated Siege Knight Soldier (walks, marches, raises sword & shield!)
export function buildSiegeTroop3D({ enemy = false } = {}) {
  const root = new THREE.Group();
  root.userData.battleKind = enemy ? 'enemy_siege' : 'siege_troops';

  const armorMat = new THREE.MeshStandardMaterial({
    color: enemy ? 0x3b181c : 0x5c738f,
    roughness: 0.32,
    metalness: 0.78,
  });
  const capeMat = new THREE.MeshStandardMaterial({
    color: enemy ? 0xe02828 : 0xc83238,
    roughness: 0.65,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: enemy ? 0xff7040 : 0xf4c75c,
    roughness: 0.28,
    metalness: 0.82,
  });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf4cfa8, roughness: 0.7 });

  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  // Legs
  const legGeo = new THREE.CylinderGeometry(0.032, 0.03, 0.14, 7);
  const leftLeg = new THREE.Mesh(legGeo, armorMat);
  leftLeg.position.set(-0.045, 0.07, 0);
  const rightLeg = new THREE.Mesh(legGeo, armorMat);
  rightLeg.position.set(0.045, 0.07, 0);
  bodyGroup.add(leftLeg, rightLeg);

  // Armored torso + cape
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.095, 0.19, 8), armorMat);
  torso.position.y = 0.21;
  bodyGroup.add(torso);

  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.097, 0.097, 0.035, 8), goldMat);
  belt.position.y = 0.15;
  bodyGroup.add(belt);

  const cape = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.2, 0.02), capeMat);
  cape.position.set(0, 0.19, -0.09);
  cape.rotation.x = 0.16;
  bodyGroup.add(cape);

  // Helmeted head + plume
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 10), skinMat);
  head.position.y = 0.36;
  bodyGroup.add(head);

  const helm = new THREE.Mesh(new THREE.SphereGeometry(0.082, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.62), armorMat);
  helm.position.y = 0.365;
  bodyGroup.add(helm);

  const plume = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.11, 7), capeMat);
  plume.position.set(0, 0.46, -0.02);
  plume.rotation.x = -0.35;
  bodyGroup.add(plume);

  // Left arm + royal kite shield
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.11, 0.27, 0);
  const shield = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.16, 0.13), goldMat);
  shield.position.set(-0.02, -0.04, 0.06);
  leftArm.add(shield);
  bodyGroup.add(leftArm);

  // Right arm + gleaming sword
  const rightArm = new THREE.Group();
  rightArm.position.set(0.11, 0.27, 0);
  const sword = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.24, 0.036), new THREE.MeshStandardMaterial({
    color: enemy ? 0xff9a62 : 0xddeaff,
    emissive: enemy ? 0xaa2200 : 0x224466,
    emissiveIntensity: 0.35,
    metalness: 0.9,
    roughness: 0.2,
  }));
  sword.position.set(0.02, 0.05, 0.09);
  sword.rotation.x = 0.55;
  rightArm.add(sword);
  bodyGroup.add(rightArm);

  return { root, bodyGroup, leftLeg, rightLeg, leftArm, rightArm };
}

// 4. 💩 3D Animated Poop-Throwing Elf (mischievous winter elf holding a golden poop bomb!)
export function buildPoopElf3D({ enemy = false } = {}) {
  const root = new THREE.Group();
  root.userData.battleKind = enemy ? 'enemy_poop' : 'poop_elves';

  const tunicMat = new THREE.MeshStandardMaterial({ color: enemy ? 0x9c2824 : 0x7c5828, roughness: 0.6 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xe9bf54, roughness: 0.4 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf4cfa8, roughness: 0.72 });
  const poopMat = new THREE.MeshStandardMaterial({ color: 0x6b3f1d, roughness: 0.5 });

  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const legGeo = new THREE.CylinderGeometry(0.028, 0.026, 0.12, 7);
  const leftLeg = new THREE.Mesh(legGeo, tunicMat);
  leftLeg.position.set(-0.04, 0.06, 0);
  const rightLeg = new THREE.Mesh(legGeo, tunicMat);
  rightLeg.position.set(0.04, 0.06, 0);
  bodyGroup.add(leftLeg, rightLeg);

  const torso = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.22, 8), tunicMat);
  torso.position.y = 0.2;
  bodyGroup.add(torso);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.072, 10, 10), skinMat);
  head.position.y = 0.34;
  bodyGroup.add(head);

  const hat = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.17, 8), tunicMat);
  hat.position.set(0, 0.45, -0.01);
  hat.rotation.x = -0.18;
  bodyGroup.add(hat);

  const pom = new THREE.Mesh(new THREE.SphereGeometry(0.024, 7, 7), trimMat);
  pom.position.set(0, 0.53, -0.04);
  bodyGroup.add(pom);

  const leftArm = new THREE.Group();
  leftArm.position.set(-0.09, 0.24, 0);
  bodyGroup.add(leftArm);

  // Right arm holding swirling 3D poop bomb!
  const rightArm = new THREE.Group();
  rightArm.position.set(0.09, 0.25, 0.02);
  const poopBase = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), poopMat);
  poopBase.position.set(0.03, 0.06, 0.06);
  const poopMid = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 8), poopMat);
  poopMid.position.set(0.03, 0.105, 0.06);
  const poopTip = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.04, 7), poopMat);
  poopTip.position.set(0.03, 0.145, 0.06);
  rightArm.add(poopBase, poopMid, poopTip);
  bodyGroup.add(rightArm);

  return { root, bodyGroup, leftLeg, rightLeg, leftArm, rightArm };
}

// Shared cached procedural textures for crisp sculpted 3D units (zero runtime GC)
let _dragonScaleTex = null;
let _enemyDragonScaleTex = null;
let _woodHullTex = null;
let _enemyHullTex = null;

function getDragonScaleTexture(enemy = false) {
  if (enemy && _enemyDragonScaleTex) return _enemyDragonScaleTex;
  if (!enemy && _dragonScaleTex) return _dragonScaleTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = enemy ? '#4a0b16' : '#8b161c';
  g.fillRect(0, 0, 128, 128);
  const rows = 8;
  const cols = 8;
  const rw = 128 / cols;
  const rh = 128 / rows;
  for (let r = 0; r <= rows; r++) {
    for (let col = -1; col <= cols; col++) {
      const cx = col * rw + (r % 2 === 0 ? 0 : rw * 0.5);
      const cy = r * rh;
      const grad = g.createRadialGradient(cx, cy - 2, 1, cx, cy, rw * 0.72);
      if (enemy) {
        grad.addColorStop(0, '#c82034');
        grad.addColorStop(0.55, '#6a0e1d');
        grad.addColorStop(1, '#26040a');
      } else {
        grad.addColorStop(0, '#f25c30');
        grad.addColorStop(0.48, '#b81f22');
        grad.addColorStop(1, '#4f090e');
      }
      g.fillStyle = grad;
      g.beginPath();
      g.arc(cx, cy, rw * 0.58, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = enemy ? 'rgba(255, 132, 72, 0.35)' : 'rgba(255, 212, 112, 0.45)';
      g.lineWidth = 1.1;
      g.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  if (enemy) _enemyDragonScaleTex = tex;
  else _dragonScaleTex = tex;
  return tex;
}

function getBiplaneWoodTexture(enemy = false) {
  if (enemy && _enemyHullTex) return _enemyHullTex;
  if (!enemy && _woodHullTex) return _woodHullTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 128, 0);
  if (enemy) {
    grad.addColorStop(0, '#441218');
    grad.addColorStop(0.5, '#7c1c24');
    grad.addColorStop(1, '#360d12');
  } else {
    grad.addColorStop(0, '#78421b');
    grad.addColorStop(0.5, '#b66f34');
    grad.addColorStop(1, '#6a3816');
  }
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  // Subtle plank grain & metallic brass rivets
  g.strokeStyle = enemy ? 'rgba(255, 140, 90, 0.22)' : 'rgba(255, 224, 152, 0.28)';
  g.lineWidth = 1;
  for (let y = 12; y < 128; y += 16) {
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(128, y);
    g.stroke();
    for (let x = 8; x < 128; x += 24) {
      g.fillStyle = enemy ? '#ff9d62' : '#f4cf74';
      g.beginPath();
      g.arc(x, y + 4, 1.4, 0, Math.PI * 2);
      g.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  if (enemy) _enemyHullTex = tex;
  else _woodHullTex = tex;
  return tex;
}

function createRoundedWingGeo(span, chord, thickness = 0.016) {
  const hw = span / 2;
  const hc = chord / 2;
  const tipR = hc * 0.85;
  const shape = new THREE.Shape();
  shape.moveTo(-hw + tipR, -hc);
  shape.lineTo(hw - tipR, -hc);
  shape.quadraticCurveTo(hw, -hc, hw, 0);
  shape.quadraticCurveTo(hw, hc, hw - tipR, hc);
  shape.lineTo(-hw + tipR, hc);
  shape.quadraticCurveTo(-hw, hc, -hw, 0);
  shape.quadraticCurveTo(-hw, -hc, -hw + tipR, -hc);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: thickness * 0.45,
    bevelSize: thickness * 0.45,
    bevelSegments: 2,
  });
  geo.rotateX(Math.PI / 2);
  geo.center();
  return geo;
}

function createDragonWingMembraneGeo(side = 1) {
  // Authentic scalloped bat/dragon wing shape fanning outward on +X (right) or -X (left)
  const s = side;
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.04); // shoulder root
  shape.quadraticCurveTo(s * 0.14, 0.14, s * 0.24, 0.16); // wrist joint
  shape.quadraticCurveTo(s * 0.39, 0.17, s * 0.56, 0.06); // outer wingtip spear
  // Three dramatic scalloped trailing-edge arches
  shape.quadraticCurveTo(s * 0.45, -0.04, s * 0.41, -0.17);
  shape.quadraticCurveTo(s * 0.32, -0.07, s * 0.25, -0.20);
  shape.quadraticCurveTo(s * 0.15, -0.09, s * 0.08, -0.17);
  shape.quadraticCurveTo(s * 0.03, -0.08, 0, -0.08);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.008,
    bevelEnabled: true,
    bevelThickness: 0.003,
    bevelSize: 0.003,
    bevelSegments: 1,
  });
  geo.rotateX(Math.PI / 2);
  return geo;
}

// 5. ✈️ Sculpted 3D Medieval Rocket Biplane (Lathe hull, radial engine, pilot, roundels, spinning 3-blade prop & warhead rockets!)
export function buildMedievalPlane3D({ enemy = false } = {}) {
  const root = new THREE.Group();
  root.userData.battleKind = enemy ? 'enemy_plane' : 'medieval_planes';

  const woodTex = getBiplaneWoodTexture(enemy);
  const hullMat = new THREE.MeshStandardMaterial({
    map: woodTex,
    color: enemy ? 0xd94246 : 0xffffff,
    roughness: 0.38,
    metalness: 0.28,
  });
  const wingMat = new THREE.MeshStandardMaterial({
    color: enemy ? 0x58161d : 0xe5be6e,
    roughness: 0.44,
    metalness: 0.22,
  });
  const trimBrass = new THREE.MeshStandardMaterial({
    color: enemy ? 0xff7e46 : 0xf4c75c,
    roughness: 0.24,
    metalness: 0.86,
  });
  const ironMat = new THREE.MeshStandardMaterial({
    color: 0x262d3a,
    roughness: 0.36,
    metalness: 0.82,
  });
  const crestMat = new THREE.MeshStandardMaterial({
    color: enemy ? 0xff3628 : 0xc6282e,
    roughness: 0.35,
    metalness: 0.35,
  });
  const flameMat = new THREE.MeshBasicMaterial({
    color: enemy ? 0xff5a28 : 0xffd966,
    transparent: true,
    opacity: 0.88,
  });

  // 1. Sleek tapered LatheGeometry fuselage (nose at +Z, tail at -Z)
  const hullProfile = [
    new THREE.Vector2(0.001, -0.28),
    new THREE.Vector2(0.022, -0.25),
    new THREE.Vector2(0.042, -0.14),
    new THREE.Vector2(0.068, -0.02),
    new THREE.Vector2(0.082, 0.08),
    new THREE.Vector2(0.078, 0.18),
    new THREE.Vector2(0.062, 0.23),
    new THREE.Vector2(0.001, 0.25),
  ];
  const fuselageGeo = new THREE.LatheGeometry(hullProfile, 14);
  fuselageGeo.rotateX(Math.PI / 2);
  const fuselage = new THREE.Mesh(fuselageGeo, hullMat);
  root.add(fuselage);

  // Brass radial engine cowling + 6 engine cylinders around nose
  const cowling = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.078, 0.065, 14), trimBrass);
  cowling.rotation.x = Math.PI / 2;
  cowling.position.z = 0.21;
  root.add(cowling);

  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.015, 0.048, 7), ironMat);
    cyl.position.set(Math.cos(a) * 0.074, Math.sin(a) * 0.074, 0.21);
    cyl.rotation.z = a - Math.PI / 2;
    root.add(cyl);
  }

  // Open Cockpit + Leather-Helmet Aviator Pilot + Goggles + Fluttering Scarf
  const cockpitRim = new THREE.Mesh(new THREE.TorusGeometry(0.048, 0.011, 8, 14), trimBrass);
  cockpitRim.rotation.x = Math.PI / 2;
  cockpitRim.position.set(0, 0.068, -0.01);
  root.add(cockpitRim);

  const windscreen = new THREE.Mesh(
    new THREE.CylinderGeometry(0.036, 0.044, 0.042, 8, 1, true, -Math.PI * 0.35, Math.PI * 0.7),
    new THREE.MeshStandardMaterial({ color: 0xbef2ff, transparent: true, opacity: 0.65, roughness: 0.1, metalness: 0.2, side: THREE.DoubleSide })
  );
  windscreen.position.set(0, 0.088, 0.032);
  windscreen.rotation.x = -0.35;
  root.add(windscreen);

  const pilotHead = new THREE.Mesh(
    new THREE.SphereGeometry(0.032, 10, 10),
    new THREE.MeshStandardMaterial({ color: 0x5c361e, roughness: 0.6 })
  );
  pilotHead.position.set(0, 0.095, -0.012);
  root.add(pilotHead);

  const goggles = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.014, 0.014), trimBrass);
  goggles.position.set(0, 0.10, 0.014);
  root.add(goggles);

  const scarf = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.012, 0.11), crestMat);
  scarf.position.set(0.015, 0.082, -0.075);
  scarf.rotation.y = 0.18;
  root.add(scarf);

  // 2. Sculpted Rounded-Tip Biplane Wings + Heraldic Wing Roundels + Interplane Struts
  const topWing = new THREE.Mesh(createRoundedWingGeo(0.72, 0.165, 0.016), wingMat);
  topWing.position.set(0, 0.105, 0.065);
  root.add(topWing);

  const botWing = new THREE.Mesh(createRoundedWingGeo(0.60, 0.145, 0.015), wingMat);
  botWing.position.set(0, -0.048, 0.045);
  root.add(botWing);

  // Wingtip royal heraldic roundels on top wing
  [-0.25, 0.25].forEach((wx) => {
    const outerDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.004, 14), crestMat);
    outerDisc.position.set(wx, 0.119, 0.065);
    root.add(outerDisc);
    const innerDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.006, 12), trimBrass);
    innerDisc.position.set(wx, 0.12, 0.065);
    root.add(innerDisc);
  });

  // 4 vertical brass interplane struts + 2 center cabane struts
  [-0.23, -0.10, 0.10, 0.23].forEach((sx, idx) => {
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, idx === 1 || idx === 2 ? 0.10 : 0.155, 6), trimBrass);
    strut.position.set(sx, idx === 1 || idx === 2 ? 0.065 : 0.028, 0.058);
    root.add(strut);
  });

  // 3. Tail Elevator & Sculpted Vertical Rudder Fin with Crest Stripe
  const hTail = new THREE.Mesh(createRoundedWingGeo(0.26, 0.09, 0.011), wingMat);
  hTail.position.set(0, 0.018, -0.23);
  root.add(hTail);

  const rudderShape = new THREE.Shape();
  rudderShape.moveTo(0, 0);
  rudderShape.lineTo(-0.11, 0);
  rudderShape.quadraticCurveTo(-0.12, 0.12, -0.04, 0.14);
  rudderShape.quadraticCurveTo(0.01, 0.10, 0.03, 0);
  const rudderGeo = new THREE.ExtrudeGeometry(rudderShape, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 1 });
  rudderGeo.rotateY(Math.PI / 2);
  const rudder = new THREE.Mesh(rudderGeo, crestMat);
  rudder.position.set(-0.006, 0.016, -0.18);
  root.add(rudder);

  // 4. Landing Gear Struts & Wheels
  [-0.085, 0.085].forEach((lx) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.10, 6), ironMat);
    leg.position.set(lx * 0.78, -0.095, 0.09);
    leg.rotation.z = lx > 0 ? 0.24 : -0.24;
    root.add(leg);
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.011, 8, 14), ironMat);
    wheel.rotation.y = Math.PI / 2;
    wheel.position.set(lx, -0.135, 0.095);
    root.add(wheel);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.014, 10), trimBrass);
    hub.rotation.z = Math.PI / 2;
    hub.position.set(lx, -0.135, 0.095);
    root.add(hub);
  });

  // 5. Twin Under-Wing Steampunk Warhead Rockets with Animated Exhaust Flames!
  const rocketFlames = [];
  [-0.19, 0.19].forEach((rx) => {
    const rGroup = new THREE.Group();
    rGroup.position.set(rx, -0.078, 0.065);
    const rBody = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.15, 10), ironMat);
    rBody.rotation.x = Math.PI / 2;
    rGroup.add(rBody);
    const rNose = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.065, 10), crestMat);
    rNose.rotation.x = Math.PI / 2;
    rNose.position.z = 0.105;
    rGroup.add(rNose);
    const rBand = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.024, 10), trimBrass);
    rBand.rotation.x = Math.PI / 2;
    rBand.position.z = 0.04;
    rGroup.add(rBand);
    // Exhaust thruster flame
    const rFlame = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.11, 8), flameMat);
    rFlame.rotation.x = -Math.PI / 2;
    rFlame.position.z = -0.125;
    rGroup.add(rFlame);
    rocketFlames.push(rFlame);
    root.add(rGroup);
  });

  // 6. Spinning 3-Blade Brass Propeller + Translucent Motion-Blur Disc
  const propeller = new THREE.Group();
  propeller.position.set(0, 0, 0.252);
  const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.05, 10), trimBrass);
  spinner.rotation.x = Math.PI / 2;
  spinner.position.z = 0.015;
  propeller.add(spinner);

  for (let b = 0; b < 3; b++) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.145, 0.007), trimBrass);
    const a = (b / 3) * Math.PI * 2;
    blade.position.set(Math.sin(a) * 0.068, Math.cos(a) * 0.068, 0);
    blade.rotation.z = -a;
    propeller.add(blade);
  }
  const blurDisc = new THREE.Mesh(
    new THREE.CircleGeometry(0.14, 18),
    new THREE.MeshBasicMaterial({ color: 0xffe8b0, transparent: true, opacity: 0.22, side: THREE.DoubleSide })
  );
  propeller.add(blurDisc);
  root.add(propeller);

  root.scale.setScalar(1.08);
  return { root, propeller, rocketFlames, scarf };
}

// 6. 🐉 Sculpted 3D Fire-Breathing Dragon (Procedural scales, curved horns, articulated jaw + fire plume, scalloped ribbed bat wings & waving 5-segment tail!)
export function buildFireDragon3D({ enemy = false } = {}) {
  const root = new THREE.Group();
  root.userData.battleKind = enemy ? 'enemy_dragon' : 'fire_dragons';

  const scaleTex = getDragonScaleTexture(enemy);
  const scaleMat = new THREE.MeshStandardMaterial({
    map: scaleTex,
    color: enemy ? 0xd93848 : 0xffffff,
    roughness: 0.34,
    metalness: 0.38,
  });
  const spineGoldMat = new THREE.MeshStandardMaterial({
    color: enemy ? 0xff8a4c : 0xf4c454,
    emissive: enemy ? 0x6e1808 : 0x6b3a08,
    emissiveIntensity: 0.38,
    roughness: 0.28,
    metalness: 0.72,
  });
  const hornBoneMat = new THREE.MeshStandardMaterial({
    color: enemy ? 0x2c1b22 : 0xf2dfc0,
    roughness: 0.35,
    metalness: 0.25,
  });
  const membraneMat = new THREE.MeshStandardMaterial({
    color: enemy ? 0xff3b24 : 0xf07824,
    emissive: enemy ? 0xaa1604 : 0x992e00,
    emissiveIntensity: 0.58,
    roughness: 0.48,
    metalness: 0.15,
    transparent: true,
    opacity: 0.92,
    side: THREE.DoubleSide,
  });
  const eyeGlow = new THREE.MeshBasicMaterial({ color: enemy ? 0xffef5c : 0xfff394 });

  // 1. Sculpted Muscular Dragon Torso (LatheGeometry chest → narrow waist)
  const torsoPts = [
    new THREE.Vector2(0.001, -0.22),
    new THREE.Vector2(0.058, -0.18),
    new THREE.Vector2(0.088, -0.07),
    new THREE.Vector2(0.118, 0.05),
    new THREE.Vector2(0.112, 0.15),
    new THREE.Vector2(0.078, 0.22),
    new THREE.Vector2(0.001, 0.25),
  ];
  const torsoGeo = new THREE.LatheGeometry(torsoPts, 14);
  torsoGeo.rotateX(Math.PI / 2);
  torsoGeo.scale(0.92, 0.88, 1.0);
  const torso = new THREE.Mesh(torsoGeo, scaleMat);
  root.add(torso);

  // Armored golden belly plates & dorsal spine ridge spikes
  for (let i = 0; i < 5; i++) {
    const z = -0.14 + i * 0.08;
    const plate = new THREE.Mesh(new THREE.SphereGeometry(0.075 - Math.abs(i - 2) * 0.01, 10, 6), spineGoldMat);
    plate.scale.set(1.05, 0.42, 0.72);
    plate.position.set(0, -0.068, z);
    root.add(plate);

    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.068, 6), spineGoldMat);
    spike.position.set(0, 0.095 + (i === 2 ? 0.012 : 0), z);
    spike.rotation.x = -0.42;
    root.add(spike);
  }

  // Folded muscular hind & fore claws tucked dynamically in flight
  [-0.085, 0.085].forEach((cx) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.018, 0.12, 7), scaleMat);
    leg.position.set(cx, -0.075, -0.08);
    leg.rotation.x = -0.6;
    root.add(leg);
    const claw = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.05, 5), hornBoneMat);
    claw.position.set(cx, -0.125, -0.03);
    claw.rotation.x = 0.85;
    root.add(claw);
  });

  // 2. Curved S-Neck + Sculpted Horned Dragon Head + Open Jaw + Volumetric Fire Breath!
  const neckGroup = new THREE.Group();
  neckGroup.position.set(0, 0.04, 0.17);
  root.add(neckGroup);

  const neckCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0.08, 0.09),
    new THREE.Vector3(0, 0.14, 0.19),
  ]);
  const neckMesh = new THREE.Mesh(new THREE.TubeGeometry(neckCurve, 10, 0.054, 10, false), scaleMat);
  neckGroup.add(neckMesh);

  // Dorsal neck fin spikes
  [0.05, 0.12].forEach((nz, idx) => {
    const ns = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.058, 6), spineGoldMat);
    ns.position.set(0, 0.085 + idx * 0.055, nz);
    ns.rotation.x = -0.55;
    neckGroup.add(ns);
  });

  // Sculpted Dragon Skull & Tapered Snout
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.15, 0.21);
  neckGroup.add(headGroup);

  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 10), scaleMat);
  cranium.scale.set(0.95, 0.85, 1.18);
  headGroup.add(cranium);

  const snout = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.052, 0.13, 10), scaleMat);
  snout.rotation.x = Math.PI / 2;
  snout.scale.set(1.05, 0.78, 1.0);
  snout.position.set(0, 0.008, 0.088);
  headGroup.add(snout);

  // Fierce open lower jaw with molten-gold mouth interior
  const jaw = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.042, 0.115, 8), scaleMat);
  jaw.rotation.x = Math.PI / 2 + 0.28;
  jaw.scale.set(0.95, 0.55, 1.0);
  jaw.position.set(0, -0.036, 0.075);
  headGroup.add(jaw);

  // Swept-back Curved Horns (TubeGeometry!), Glowing Eyes & Cheek Frills
  [-1, 1].forEach((side) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 8), eyeGlow);
    eye.position.set(side * 0.046, 0.022, 0.055);
    headGroup.add(eye);

    const hornCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.038, 0.048, -0.01),
      new THREE.Vector3(side * 0.068, 0.095, -0.08),
      new THREE.Vector3(side * 0.095, 0.115, -0.17),
    ]);
    const horn = new THREE.Mesh(new THREE.TubeGeometry(hornCurve, 8, 0.014, 7, false), hornBoneMat);
    headGroup.add(horn);

    const hornTip = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.05, 6), spineGoldMat);
    hornTip.position.set(side * 0.10, 0.118, -0.19);
    hornTip.rotation.x = -Math.PI * 0.55;
    hornTip.rotation.z = -side * 0.25;
    headGroup.add(hornTip);

    const frill = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.065, 5), spineGoldMat);
    frill.position.set(side * 0.064, -0.005, -0.03);
    frill.rotation.x = -Math.PI * 0.55;
    frill.rotation.z = -side * 0.45;
    headGroup.add(frill);
  });

  // Layered Volumetric Fire-Breath Plume (white-hot core + golden-orange mid + crimson outer glow!)
  const flameMouth = new THREE.Group();
  flameMouth.position.set(0, -0.012, 0.145);
  const outerFlame = new THREE.Mesh(
    new THREE.ConeGeometry(0.064, 0.28, 10),
    new THREE.MeshBasicMaterial({ color: 0xff4418, transparent: true, opacity: 0.52 })
  );
  outerFlame.rotation.x = Math.PI / 2;
  outerFlame.position.z = 0.14;
  flameMouth.add(outerFlame);

  const midFlame = new THREE.Mesh(
    new THREE.ConeGeometry(0.042, 0.21, 10),
    new THREE.MeshBasicMaterial({ color: 0xffb824, transparent: true, opacity: 0.78 })
  );
  midFlame.rotation.x = Math.PI / 2;
  midFlame.position.z = 0.10;
  flameMouth.add(midFlame);

  const coreFlame = new THREE.Mesh(
    new THREE.ConeGeometry(0.022, 0.12, 8),
    new THREE.MeshBasicMaterial({ color: 0xfff8b8, transparent: true, opacity: 0.95 })
  );
  coreFlame.rotation.x = Math.PI / 2;
  coreFlame.position.z = 0.055;
  flameMouth.add(coreFlame);
  headGroup.add(flameMouth);

  // 3. Sculpted Scalloped Bat/Dragon Wings with Bone Spars & Finger Ribs!
  function buildWingSide(side) {
    const wing = new THREE.Group();
    wing.position.set(side * 0.088, 0.058, 0.045);

    // Scalloped glowing membrane
    const mem = new THREE.Mesh(createDragonWingMembraneGeo(side), membraneMat);
    wing.add(mem);

    // Leading-edge wing arm & bone spar
    const sparCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.008, 0.04),
      new THREE.Vector3(side * 0.23, 0.018, 0.155),
      new THREE.Vector3(side * 0.56, 0.004, 0.06),
    ]);
    const spar = new THREE.Mesh(new THREE.TubeGeometry(sparCurve, 10, 0.015, 7, false), scaleMat);
    wing.add(spar);

    // Wrist thumb claw
    const thumbClaw = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.055, 6), hornBoneMat);
    thumbClaw.position.set(side * 0.24, 0.02, 0.18);
    thumbClaw.rotation.x = Math.PI * 0.42;
    wing.add(thumbClaw);

    // 3 radiating wing finger bones fanning from wrist to scalloped points
    [
      [0.41, -0.165],
      [0.25, -0.195],
      [0.08, -0.165],
    ].forEach(([tx, tz]) => {
      const ribCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.23, 0.012, 0.15),
        new THREE.Vector3(side * ((0.23 + tx) * 0.5), 0.01, (0.15 + tz) * 0.5),
        new THREE.Vector3(side * tx, 0.004, tz),
      ]);
      const rib = new THREE.Mesh(new THREE.TubeGeometry(ribCurve, 6, 0.0075, 5, false), spineGoldMat);
      wing.add(rib);
    });

    return wing;
  }

  const leftWing = buildWingSide(-1);
  const rightWing = buildWingSide(1);
  root.add(leftWing, rightWing);

  // 4. Multi-Segment Articulated Waving Tail with Golden Arrow Spade Tip!
  const tailSegments = [];
  let parentTail = root;
  const segSpecs = [
    { len: 0.12, r1: 0.052, r2: 0.042, zOff: -0.19 },
    { len: 0.12, r1: 0.042, r2: 0.032, zOff: -0.11 },
    { len: 0.11, r1: 0.032, r2: 0.022, zOff: -0.11 },
    { len: 0.10, r1: 0.022, r2: 0.012, zOff: -0.10 },
  ];
  segSpecs.forEach((sp, idx) => {
    const segGroup = new THREE.Group();
    segGroup.position.set(0, idx === 0 ? -0.01 : 0, sp.zOff);
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(sp.r2, sp.r1, sp.len, 8), scaleMat);
    cyl.rotation.x = -Math.PI / 2;
    cyl.position.z = -sp.len * 0.5;
    segGroup.add(cyl);

    const ridge = new THREE.Mesh(new THREE.ConeGeometry(0.01, 0.038, 5), spineGoldMat);
    ridge.position.set(0, sp.r1 * 0.85, -sp.len * 0.45);
    ridge.rotation.x = -0.5;
    segGroup.add(ridge);

    if (idx === segSpecs.length - 1) {
      // Razor-sharp golden spade tail blade
      const spadeShape = new THREE.Shape();
      spadeShape.moveTo(0, 0);
      spadeShape.lineTo(0.048, -0.04);
      spadeShape.lineTo(0, -0.13);
      spadeShape.lineTo(-0.048, -0.04);
      spadeShape.closePath();
      const spadeGeo = new THREE.ExtrudeGeometry(spadeShape, { depth: 0.008, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 1 });
      spadeGeo.rotateX(Math.PI / 2);
      const spade = new THREE.Mesh(spadeGeo, spineGoldMat);
      spade.position.set(0, 0.004, -sp.len);
      segGroup.add(spade);
    }

    parentTail.add(segGroup);
    tailSegments.push(segGroup);
    parentTail = segGroup;
  });

  root.scale.setScalar(1.12);
  return { root, leftWing, rightWing, flameMouth, tailSegments, neckGroup };
}

// 7. Blazing 3D Interceptor Missile / Cannonball Projectile
export function buildProjectile3D(colorHex = 0x72f2ff) {
  const mat = new THREE.MeshBasicMaterial({ color: colorHex });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), mat);
  const trail = new THREE.Mesh(
    new THREE.ConeGeometry(0.042, 0.24, 6),
    new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.65 })
  );
  trail.rotation.x = -Math.PI / 2;
  trail.position.z = -0.12;
  mesh.add(trail);
  return mesh;
}
