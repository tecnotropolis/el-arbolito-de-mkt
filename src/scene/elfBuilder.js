import * as THREE from 'three';
import { createGlowTexture } from './textures.js';

/**
 * Generates a woven Nordic Fair-Isle knit sweater texture on Canvas2D
 * so the 3D articulated elves have rich tactile textile detail.
 */
function createKnitTexture(primaryHex, stripeHex, accentHex) {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = primaryHex;
  ctx.fillRect(0, 0, size, size);

  // Nordic diamond & snowflake knit bands
  ctx.fillStyle = stripeHex;
  ctx.fillRect(0, 26, size, 16);
  ctx.fillRect(0, 74, size, 12);

  ctx.fillStyle = accentHex;
  for (let x = 4; x < size; x += 16) {
    // Diamond motif
    ctx.beginPath();
    ctx.moveTo(x + 4, 28);
    ctx.lineTo(x + 8, 34);
    ctx.lineTo(x + 4, 40);
    ctx.lineTo(x, 34);
    ctx.closePath();
    ctx.fill();

    // Small stitches
    ctx.fillRect(x + 2, 78, 4, 4);
  }

  // Subtle knit weave grain
  ctx.fillStyle = 'rgba(0,0,0,0.08)';
  for (let y = 0; y < size; y += 4) {
    ctx.fillRect(0, y, size, 1);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export const ELF_ROSTER = [
  {
    id: 'elf-noel',
    name: 'Noel',
    coatHex: '#a82830',
    stripeHex: '#f5ece0',
    accentHex: '#e6c072',
    hatHex: '#b42c34',
    beardHex: '#f8f4ee',
    quotes: [
      '🎅 Noel: ¡Acomodé el lazo de esta caja para que brille con la nieve! ✨',
      '🎅 Noel: ¡Si giras el árbol 360°, siento el vientito helado en mi gorro!',
      '🎅 Noel: ¡Shhh! Escuché una cajita musical sonando dentro de un regalo 🎵',
    ],
  },
  {
    id: 'elf-nieve',
    name: 'Nieve',
    coatHex: '#4f6d8c',
    stripeHex: '#eef4fb',
    accentHex: '#f2d492',
    hatHex: '#3f5a78',
    beardHex: '#ffffff',
    quotes: [
      '❄️ Nieve: ¡Cada vez que tocas una rama caen destellos sobre nosotros! ✨',
      '❄️ Nieve: ¡Cuidamos todos los regalos del equipo hasta el gran día!',
      '❄️ Nieve: ¿Viste los árboles en "Participantes"? ¡Puedes buscar a tus amigos!',
    ],
  },
  {
    id: 'elf-beto',
    name: 'Beto',
    coatHex: '#2f5944',
    stripeHex: '#f3e8d4',
    accentHex: '#e5b864',
    hatHex: '#254836',
    beardHex: '#f5efe6',
    quotes: [
      '🎄 Beto: ¡Cuando dejas un regalo nuevo, salimos corriendo a entregarlo! 🎁',
      '🎄 Beto: ¡Hola! Estaba charlando con Noel sobre cuál caja es más elegante.',
      '🎄 Beto: ¡Toca la estrella de la cima para ver el show de luces doradas! ⭐',
    ],
  },
];

/**
 * Builds a true articulated, movie-style 3D Nordic Christmas Elf (~900 tris, 60fps friendly)
 * with independent legs, arms, head, expressive eyes, fluffy 3D beard, floppy knit hat + swaying pom-pom,
 * and a warm glowing pocket lantern — ready for bipedal walking, waving, chatting, inspecting & gift carrying!
 */
export function buildArticulatedElf(spec) {
  const root = new THREE.Group();
  root.name = spec.id;
  root.userData.elfId = spec.id;

  const knitTex = createKnitTexture(spec.coatHex, spec.stripeHex, spec.accentHex);

  const coatMat = new THREE.MeshLambertMaterial({ map: knitTex });
  const hatMat = new THREE.MeshLambertMaterial({ color: spec.hatHex, map: knitTex });
  const furMat = new THREE.MeshLambertMaterial({ color: 0xfbf7f2 });
  const skinMat = new THREE.MeshLambertMaterial({ color: 0xf6c9ae });
  const cheekMat = new THREE.MeshLambertMaterial({ color: 0xec9292 });
  const bootMat = new THREE.MeshLambertMaterial({ color: 0x3b2418 });
  const beltMat = new THREE.MeshLambertMaterial({ color: 0x261812 });
  const goldMat = new THREE.MeshPhongMaterial({
    color: 0xf2d082,
    emissive: 0x5c3f0c,
    emissiveIntensity: 0.35,
    specular: 0xfff6dc,
    shininess: 95,
  });
  const eyeMat = new THREE.MeshPhongMaterial({ color: 0x161218, specular: 0xffffff, shininess: 120 });
  const glintMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const beardMat = new THREE.MeshLambertMaterial({ color: spec.beardHex });

  // Articulated body container (bounces & leans during walk/hop/bow)
  const rig = new THREE.Group();
  root.add(rig);

  // --- LEGS (hip pivots at y = 0.22 so feet touch y = 0 cleanly) ---
  const buildLeg = (xSign) => {
    const hip = new THREE.Group();
    hip.position.set(xSign * 0.082, 0.22, 0);

    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.032, 0.14, 8), coatMat);
    leg.position.y = -0.07;
    hip.add(leg);

    const boot = new THREE.Mesh(new THREE.SphereGeometry(0.052, 8, 6), bootMat);
    boot.scale.set(0.88, 0.72, 1.38);
    boot.position.set(0, -0.17, 0.025);
    hip.add(boot);

    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.038, 0.014, 6, 10), furMat);
    cuff.rotation.x = Math.PI / 2;
    cuff.position.y = -0.135;
    hip.add(cuff);

    rig.add(hip);
    return hip;
  };
  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  // --- TORSO (chubby cozy knitted Nordic coat) ---
  const torso = new THREE.Group();
  torso.position.y = 0.2;
  rig.add(torso);

  const belly = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.175, 0.34, 12), coatMat);
  belly.position.y = 0.17;
  torso.add(belly);

  // Fluffy white coat hem trim
  const hem = new THREE.Mesh(new THREE.TorusGeometry(0.172, 0.028, 6, 16), furMat);
  hem.rotation.x = Math.PI / 2;
  hem.position.y = 0.015;
  torso.add(hem);

  // Leather belt + gleaming gold buckle
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.152, 0.158, 0.045, 12), beltMat);
  belt.position.y = 0.115;
  torso.add(belt);

  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.056, 0.024), goldMat);
  buckle.position.set(0, 0.115, 0.152);
  torso.add(buckle);

  // Cozy collar scarf
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.118, 0.028, 6, 14), furMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.335;
  torso.add(collar);

  // --- ARMS (shoulder pivots at y = 0.30 inside torso) ---
  const buildArm = (xSign) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(xSign * 0.138, 0.305, 0);

    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.032, 0.19, 8), coatMat);
    sleeve.position.y = -0.085;
    shoulder.add(sleeve);

    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.034, 0.014, 6, 10), furMat);
    cuff.rotation.x = Math.PI / 2;
    cuff.position.y = -0.175;
    shoulder.add(cuff);

    const mitten = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), bootMat);
    mitten.position.y = -0.205;
    shoulder.add(mitten);

    torso.add(shoulder);
    return shoulder;
  };
  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // Tiny warm glowing winter lantern dangling gently from left hand (hidden when carrying a gift!)
  const lanternGroup = new THREE.Group();
  lanternGroup.position.set(0, -0.24, 0.03);
  const lanternGlass = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.036, 0),
    new THREE.MeshBasicMaterial({ color: 0xffe49a })
  );
  lanternGroup.add(lanternGlass);
  const lanternHalo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: createGlowTexture(),
      color: 0xffd678,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  lanternHalo.scale.set(0.32, 0.32, 1);
  lanternGroup.add(lanternHalo);
  leftArm.add(lanternGroup);

  // Anchor where the elf holds a real 3D gift box with both arms while delivering!
  const carryAnchor = new THREE.Group();
  carryAnchor.position.set(0, 0.25, 0.24);
  torso.add(carryAnchor);

  // --- HEAD (neck pivot at y = 0.35 inside torso) ---
  const head = new THREE.Group();
  head.position.set(0, 0.355, 0);
  torso.add(head);

  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.118, 12, 10), skinMat);
  cranium.position.y = 0.095;
  head.add(cranium);

  // Cute round rosy nose
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 6), cheekMat);
  nose.position.set(0, 0.088, 0.118);
  head.add(nose);

  // Rosy winter cheeks
  const cheekL = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 5), cheekMat);
  cheekL.scale.set(1.2, 0.8, 0.5);
  cheekL.position.set(-0.068, 0.072, 0.095);
  const cheekR = cheekL.clone();
  cheekR.position.x = 0.068;
  head.add(cheekL, cheekR);

  // Expressive glossy eyes with twinkling white catchlights
  const addEye = (xSign) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.017, 8, 6), eyeMat);
    eye.position.set(xSign * 0.044, 0.114, 0.105);
    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.0055, 5, 4), glintMat);
    glint.position.set(xSign * 0.04 + 0.005, 0.12, 0.119);
    head.add(eye, glint);
  };
  addEye(-1);
  addEye(1);

  // Fluffy sculpted Nordic beard + mustache
  const beardMain = new THREE.Mesh(new THREE.ConeGeometry(0.105, 0.19, 10), beardMat);
  beardMain.rotation.x = Math.PI;
  beardMain.scale.set(1.05, 1.0, 0.78);
  beardMain.position.set(0, -0.015, 0.078);
  head.add(beardMain);

  const mustacheL = new THREE.Mesh(new THREE.SphereGeometry(0.044, 8, 6), beardMat);
  mustacheL.scale.set(1.35, 0.65, 0.72);
  mustacheL.position.set(-0.042, 0.052, 0.11);
  mustacheL.rotation.z = 0.25;
  const mustacheR = mustacheL.clone();
  mustacheR.position.x = 0.042;
  mustacheR.rotation.z = -0.25;
  head.add(mustacheL, mustacheR);

  // --- KNITTED NORDIC CONE HAT + SWAYING TIP ---
  const hatTrim = new THREE.Mesh(new THREE.TorusGeometry(0.116, 0.032, 7, 14), furMat);
  hatTrim.rotation.x = Math.PI / 2;
  hatTrim.position.set(0, 0.165, 0);
  head.add(hatTrim);

  const hatBase = new THREE.Mesh(new THREE.ConeGeometry(0.112, 0.22, 10), hatMat);
  hatBase.position.set(0, 0.265, -0.012);
  hatBase.rotation.x = -0.14;
  head.add(hatBase);

  const hatTipPivot = new THREE.Group();
  hatTipPivot.position.set(0, 0.355, -0.025);
  head.add(hatTipPivot);

  const hatFlop = new THREE.Mesh(new THREE.ConeGeometry(0.056, 0.17, 8), hatMat);
  hatFlop.position.set(0, 0.06, -0.045);
  hatFlop.rotation.x = -0.78;
  hatTipPivot.add(hatFlop);

  const pom = new THREE.Mesh(new THREE.SphereGeometry(0.038, 8, 6), furMat);
  pom.position.set(0, 0.105, -0.115);
  hatTipPivot.add(pom);

  // Invisible generous click target so users can easily click any elf to interact!
  const hitMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.24, 0.92, 10),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitMesh.position.y = 0.46;
  hitMesh.userData.elfId = spec.id;
  root.add(hitMesh);

  // Tag all child meshes for easy raycasting too
  root.traverse((obj) => {
    if (obj.isMesh) obj.userData.elfId = spec.id;
  });

  // Scale elves nicely beside the Chanel gift boxes (~0.78 world units tall — charming storybook scale!)
  root.scale.setScalar(0.86);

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
 * Builds the mischievous 3D Krampus Elf (200 ❤️ one-time heist character):
 * obsidian-crimson cloak, curved ivory-gold Krampus horns, glowing ember eyes,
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
    beardHex: '#2e2428',
    quotes: [
      '😈 Krampus: ¡Jejeje! Ese regalo ahora tiene nuevo dueño... ¡a correr! 🔥',
    ],
  });

  // Curved Krampus horns protruding from head
  const hornMat = new THREE.MeshPhongMaterial({
    color: 0xd8b47c,
    emissive: 0x3b1808,
    emissiveIntensity: 0.3,
    specular: 0xffe8c2,
    shininess: 85,
  });
  const addHorn = (xSign) => {
    const horn = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.19, 8), hornMat);
    horn.position.set(xSign * 0.085, 0.21, 0.02);
    horn.rotation.z = -xSign * 0.48;
    horn.rotation.x = -0.25;
    krampus.head.add(horn);
  };
  addHorn(-1);
  addHorn(1);

  // Glowing mischievous ember eyes
  const emberMat = new THREE.MeshBasicMaterial({ color: 0xff5a28 });
  [-1, 1].forEach((xSign) => {
    const ember = new THREE.Mesh(new THREE.SphereGeometry(0.019, 8, 6), emberMat);
    ember.position.set(xSign * 0.044, 0.112, 0.106);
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

