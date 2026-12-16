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
