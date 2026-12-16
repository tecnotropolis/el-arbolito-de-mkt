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

// 5. ✈️ 3D Medieval Rocket Biplane (spinning propeller + glowing wing rockets)
export function buildMedievalPlane3D({ enemy = false } = {}) {
  const root = new THREE.Group();
  root.userData.battleKind = enemy ? 'enemy_plane' : 'medieval_planes';

  const hullMat = new THREE.MeshStandardMaterial({
    color: enemy ? 0xb42428 : 0xa66b32,
    roughness: 0.45,
    metalness: 0.35,
  });
  const wingMat = new THREE.MeshStandardMaterial({
    color: enemy ? 0x421518 : 0xd6a64c,
    roughness: 0.42,
    metalness: 0.4,
  });
  const rocketGlow = new THREE.MeshStandardMaterial({
    color: enemy ? 0xff4c32 : 0xffe484,
    emissive: enemy ? 0xff3010 : 0xff9820,
    emissiveIntensity: 1.2,
  });

  // Fuselage
  const fuselage = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.065, 0.42, 8), hullMat);
  fuselage.rotation.x = Math.PI / 2;
  root.add(fuselage);

  // Double biplane wings
  const topWing = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.018, 0.13), wingMat);
  topWing.position.set(0, 0.075, 0.05);
  const botWing = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.018, 0.12), wingMat);
  botWing.position.set(0, -0.04, 0.04);
  root.add(topWing, botWing);

  // Tail fin
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.11, 0.11), wingMat);
  tail.position.set(0, 0.05, -0.18);
  root.add(tail);

  // Wing-mounted rockets
  [-0.17, 0.17].forEach((rx) => {
    const rocket = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.14, 7), rocketGlow);
    rocket.rotation.x = Math.PI / 2;
    rocket.position.set(rx, -0.065, 0.09);
    root.add(rocket);
  });

  // Spinning nose propeller
  const propeller = new THREE.Group();
  propeller.position.set(0, 0, 0.22);
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.022, 0.01), new THREE.MeshStandardMaterial({ color: 0xf4e4c2, metalness: 0.6 }));
  propeller.add(blade);
  root.add(propeller);

  return { root, propeller };
}

// 6. 🐉 3D Fire-Breathing Dragon (flapping articulated wings, horned head, fiery ember core!)
export function buildFireDragon3D({ enemy = false } = {}) {
  const root = new THREE.Group();
  root.userData.battleKind = enemy ? 'enemy_dragon' : 'fire_dragons';

  const scaleMat = new THREE.MeshStandardMaterial({
    color: enemy ? 0x8f1224 : 0xc83226,
    roughness: 0.38,
    metalness: 0.35,
  });
  const bellyMat = new THREE.MeshStandardMaterial({
    color: enemy ? 0xff7838 : 0xf4c254,
    emissive: enemy ? 0xaa2400 : 0x994a00,
    emissiveIntensity: 0.45,
    roughness: 0.4,
  });
  const wingMembrane = new THREE.MeshStandardMaterial({
    color: enemy ? 0xff4628 : 0xe87b28,
    emissive: 0x882400,
    emissiveIntensity: 0.5,
    side: THREE.DoubleSide,
    roughness: 0.5,
  });
  const eyeGlow = new THREE.MeshBasicMaterial({ color: 0xfff08a });

  // Torso
  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), scaleMat);
  torso.scale.set(0.85, 0.8, 1.55);
  root.add(torso);

  // Neck + horned head
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.065, 0.18, 7), scaleMat);
  neck.position.set(0, 0.06, 0.17);
  neck.rotation.x = 0.65;
  root.add(neck);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.085, 0.14), scaleMat);
  head.position.set(0, 0.12, 0.25);
  root.add(head);

  const flameMouth = new THREE.Mesh(new THREE.ConeGeometry(0.038, 0.15, 7), bellyMat);
  flameMouth.rotation.x = Math.PI / 2;
  flameMouth.position.set(0, 0.1, 0.36);
  root.add(flameMouth);

  [-0.036, 0.036].forEach((ex) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.016, 6, 6), eyeGlow);
    eye.position.set(ex, 0.14, 0.31);
    root.add(eye);
    const horn = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.08, 6), bellyMat);
    horn.position.set(ex * 1.15, 0.18, 0.22);
    horn.rotation.x = -0.45;
    root.add(horn);
  });

  // Tail
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.34, 7), scaleMat);
  tail.rotation.x = -Math.PI / 2;
  tail.position.set(0, -0.01, -0.28);
  root.add(tail);

  // Articulated flapping wings
  const leftWing = new THREE.Group();
  leftWing.position.set(-0.08, 0.05, 0.02);
  const lwMesh = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.014, 0.22), wingMembrane);
  lwMesh.position.set(-0.18, 0, -0.02);
  leftWing.add(lwMesh);
  root.add(leftWing);

  const rightWing = new THREE.Group();
  rightWing.position.set(0.08, 0.05, 0.02);
  const rwMesh = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.014, 0.22), wingMembrane);
  rwMesh.position.set(0.18, 0, -0.02);
  rightWing.add(rwMesh);
  root.add(rightWing);

  return { root, leftWing, rightWing, flameMouth };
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
