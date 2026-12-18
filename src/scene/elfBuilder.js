import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { createGlowTexture } from './textures.js';

const gltfLoader = new GLTFLoader();
const modelCache = new Map();

/**
 * Loads and caches a watertight volumetric hyper-realistic 3D character .glb once per session,
 * returning a freshly cloned scene with cinema-balanced PBR + warm self-illumination fill so the
 * Pixar / Unreal Engine 5 details stay vivid across Sunset Snow, Aurora Boreal, Bosque Nórdico,
 * and Velada Dorada lighting modes.
 */
function loadHyperCharacter(url, { targetHeight = 0.9, roughness = 0.68, metalness = 0.06, emissiveIntensity = 0.28, elfId = '' } = {}) {
  if (!modelCache.has(url)) {
    const promise = new Promise((resolve, reject) => {
      gltfLoader.load(
        url,
        (gltf) => resolve(gltf.scene),
        undefined,
        (err) => {
          console.warn(`[HyperCharacters] Could not load ${url}:`, err);
          reject(err);
        }
      );
    });
    modelCache.set(url, promise);
  }

  return modelCache.get(url).then((templateScene) => {
    const clone = templateScene.clone(true);
    clone.scale.setScalar(targetHeight);
    clone.traverse((child) => {
      if (!child.isMesh) return;
      child.castShadow = true;
      child.receiveShadow = true;
      child.userData.elfId = elfId;
      if (child.material) {
        const mat = child.material.clone();
        mat.roughness = roughness;
        mat.metalness = metalness;
        if (mat.map) {
          mat.map.colorSpace = THREE.SRGBColorSpace;
          mat.map.anisotropy = 4;
          mat.emissive = new THREE.Color(0xffffff);
          mat.emissiveMap = mat.map;
          mat.emissiveIntensity = emissiveIntensity;
        }
        mat.needsUpdate = true;
        child.material = mat;
      }
    });
    return clone;
  });
}

/**
 * Miniature detailed 3D antique brass lantern with warm flickering inner flame & halo,
 * held beside the resident Nordic elves and hidden automatically while carrying a gift box.
 */
function createMiniatureBrassLantern() {
  const lanternGroup = new THREE.Group();

  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xe6bf6e,
    metalness: 0.88,
    roughness: 0.24,
  });

  // Top hanging ring
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.014, 0.003, 6, 12), brassMat);
  ring.position.y = 0.052;
  lanternGroup.add(ring);

  // Tapered pagoda roof cap
  const roof = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.032, 6), brassMat);
  roof.position.y = 0.026;
  lanternGroup.add(roof);

  // Warm frosted glass & glowing candle core
  const glass = new THREE.Mesh(
    new THREE.CylinderGeometry(0.026, 0.023, 0.062, 8),
    new THREE.MeshBasicMaterial({ color: 0xffe6a6, transparent: true, opacity: 0.94 })
  );
  glass.position.y = -0.02;
  lanternGroup.add(glass);

  // 4 delicate brass vertical corner struts
  for (let s = 0; s < 4; s++) {
    const a = (s * Math.PI) / 2 + Math.PI / 4;
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.0024, 0.0024, 0.066, 5), brassMat);
    strut.position.set(Math.cos(a) * 0.028, -0.02, Math.sin(a) * 0.028);
    lanternGroup.add(strut);
  }

  // Stepped brass base
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.038, 0.015, 6), brassMat);
  base.position.y = -0.056;
  lanternGroup.add(base);

  // Soft additive candlelight glow sprite
  const glow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: createGlowTexture(),
      color: 0xffd578,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  glow.position.y = -0.02;
  glow.scale.set(0.32, 0.32, 1);
  lanternGroup.add(glow);

  return lanternGroup;
}

/**
 * Shared rig builder for all hyper-realistic volumetric 3D characters (.glb).
 * Preserves 100% of TreeScene.js animation, delivery, crying teardrop, and raycast hooks
 * while enabling expressive Pixar squash-and-stretch living motion.
 */
function buildHyperCharacterRig({
  spec,
  glbUrl,
  targetHeight = 0.9,
  roughness = 0.68,
  metalness = 0.06,
  emissiveIntensity = 0.28,
  eyeHeight = 0.56,
  eyeZ = 0.09,
  carryY = 0.34,
  carryZ = 0.24,
  withLantern = false,
  lanternPos = [-0.22, 0.34, 0.14],
  auraColor = null,
  auraScale = 0.95,
  auraY = 0.46,
  auraOpacity = 0.5,
  hoverOffset = 0,
  isQuadruped = false,
}) {
  const root = new THREE.Group();
  root.name = spec.id;
  root.userData.elfId = spec.id;

  const rig = new THREE.Group();
  root.add(rig);

  // Torso pivots right from the boots on the snow (y = 0) so leaning, waddling,
  // inspecting gifts, and sobbing feel organic and grounded!
  const torso = new THREE.Group();
  rig.add(torso);

  // Subtle warm shimmer placeholder only visible during the ~100ms initial .glb fetch
  const loaderOrb = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: createGlowTexture(),
      color: auraColor || 0xffe4a8,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  loaderOrb.position.set(0, targetHeight * 0.45, 0);
  loaderOrb.scale.set(0.45, 0.45, 1);
  torso.add(loaderOrb);

  const modelHolder = new THREE.Group();
  torso.add(modelHolder);

  loadHyperCharacter(glbUrl, {
    targetHeight,
    roughness,
    metalness,
    emissiveIntensity,
    elfId: spec.id,
  })
    .then((model) => {
      modelHolder.add(model);
      loaderOrb.visible = false;
    })
    .catch(() => {
      // Keep warm glow visible if network fetch fails offline
    });

  // Lightweight anchor groups for full TreeScene.js compatibility (teardrops, gifts, lantern)
  const head = new THREE.Group();
  head.position.set(0, eyeHeight, eyeZ);
  torso.add(head);

  const hatTipPivot = new THREE.Group();
  hatTipPivot.position.set(0, targetHeight * 0.92, 0);
  torso.add(hatTipPivot);

  const leftLeg = new THREE.Group();
  const rightLeg = new THREE.Group();
  const leftArm = new THREE.Group();
  const rightArm = new THREE.Group();
  torso.add(leftLeg, rightLeg, leftArm, rightArm);

  const carryAnchor = new THREE.Group();
  carryAnchor.position.set(0, carryY, carryZ);
  torso.add(carryAnchor);

  const lanternGroup = withLantern ? createMiniatureBrassLantern() : new THREE.Group();
  if (withLantern) {
    lanternGroup.position.set(lanternPos[0], lanternPos[1], lanternPos[2]);
  }
  torso.add(lanternGroup);

  if (auraColor) {
    const aura = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: createGlowTexture(),
        color: auraColor,
        transparent: true,
        opacity: auraOpacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    aura.scale.set(auraScale, auraScale, 1);
    aura.position.set(0, auraY, -0.02);
    torso.add(aura);
  }

  // Generous invisible raycast collider so tapping any character triggers quotes & joyful jump
  const hitMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.28, Math.max(0.88, targetHeight + 0.08), 10),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitMesh.position.y = targetHeight * 0.5;
  hitMesh.userData.elfId = spec.id;
  root.add(hitMesh);

  root.traverse((obj) => {
    if (obj.isMesh) obj.userData.elfId = spec.id;
  });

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
    isHyperModel: true,
    isQuadruped,
    hoverOffset,
    hyperHeight: targetHeight,
  };
}

export const ELF_ROSTER = [
  {
    id: 'elf-noel',
    name: 'Noel',
    glbUrl: './characters/elf_noel.glb',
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
    glbUrl: './characters/elf_nieve.glb',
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
    glbUrl: './characters/elf_beto.glb',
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
 * Builds a hyper-realistic Pixar / Unreal Engine 5 volumetric 3D Nordic Christmas Elf
 * (Noel, Nieve, or Beto) with embedded front & back studio PBR textures and a live
 * glowing brass miniature lantern!
 */
export function buildArticulatedElf(spec) {
  const glbUrl =
    spec.glbUrl ||
    (spec.id === 'elf-nieve'
      ? './characters/elf_nieve.glb'
      : spec.id === 'elf-beto'
        ? './characters/elf_beto.glb'
        : './characters/elf_noel.glb');

  return buildHyperCharacterRig({
    spec,
    glbUrl,
    targetHeight: 0.9,
    roughness: 0.72,
    metalness: 0.04,
    emissiveIntensity: 0.28,
    eyeHeight: 0.56,
    eyeZ: 0.09,
    carryY: 0.34,
    carryZ: 0.24,
    withLantern: true,
    lanternPos: [-0.22, 0.34, 0.14],
    hoverOffset: 0,
    isQuadruped: false,
  });
}

/**
 * Builds the hyper-realistic 3D Krampus character with crimson flame aura!
 */
export function buildKrampusElf() {
  return buildHyperCharacterRig({
    spec: {
      id: 'elf-krampus',
      name: 'Krampus',
      quotes: [
        '😈 Krampus: ¡Jejeje! Ese regalo ahora tiene nuevo dueño... ¡a correr! 🔥',
      ],
    },
    glbUrl: './characters/elf_krampus.glb',
    targetHeight: 0.98,
    roughness: 0.66,
    metalness: 0.1,
    emissiveIntensity: 0.3,
    eyeHeight: 0.6,
    eyeZ: 0.1,
    carryY: 0.36,
    carryZ: 0.25,
    withLantern: false,
    auraColor: 0xff3b2f,
    auraScale: 1.05,
    auraY: 0.48,
    auraOpacity: 0.62,
    hoverOffset: 0,
    isQuadruped: false,
  });
}

/**
 * Builds the hyper-realistic 3D Cyborg Christmas Elf (Boutique Companion · cyborg_elf)
 * with subtle cyan holographic aura!
 */
export function buildCyborgElf() {
  return buildHyperCharacterRig({
    spec: {
      id: 'companion-cyborg_elf',
      companionType: 'cyborg_elf',
      name: 'Duende Cyborg',
      sparkleHex: 0x38f4ff,
      quotes: [
        '🤖 Duende Cyborg: ¡Escaneando regalos con láser navideño... 100% magia detectada! ⚡',
        '🤖 Duende Cyborg: ¡Mis propulsores están listos para entregar regalos al instante! 🎁',
        '🤖 Duende Cyborg: ¡Protocolo Navidad 360° activado en este árbol! ✨',
      ],
    },
    glbUrl: './characters/cyborg_elf.glb',
    targetHeight: 0.92,
    roughness: 0.36,
    metalness: 0.42,
    emissiveIntensity: 0.32,
    eyeHeight: 0.62,
    eyeZ: 0.08,
    carryY: 0.36,
    carryZ: 0.24,
    withLantern: false,
    auraColor: 0x38f4ff,
    auraScale: 0.92,
    auraY: 0.48,
    auraOpacity: 0.44,
    hoverOffset: 0,
    isQuadruped: false,
  });
}

/**
 * Builds the hyper-realistic 3D Armored Battle Fairy (Boutique Companion · battle_fairy)
 * floating gently above the snow with a shimmering starlight aura!
 */
export function buildBattleFairy() {
  return buildHyperCharacterRig({
    spec: {
      id: 'companion-battle_fairy',
      companionType: 'battle_fairy',
      name: 'Hada de Batalla',
      sparkleHex: 0xff8ef0,
      quotes: [
        '🧚⚔️ Hada de Batalla: ¡Con mi espada de luz protejo cada regalo bajo este árbol! ✨',
        '🧚⚔️ Hada de Batalla: ¡Si el Krampus aparece, le lanzo polvo estelar! 🌟⚔️',
        '🧚⚔️ Hada de Batalla: ¡Patrullo los cielos nevados cuidando la magia de tu Navidad! ❄️',
      ],
    },
    glbUrl: './characters/battle_fairy.glb',
    targetHeight: 0.95,
    roughness: 0.44,
    metalness: 0.24,
    emissiveIntensity: 0.34,
    eyeHeight: 0.63,
    eyeZ: 0.08,
    carryY: 0.38,
    carryZ: 0.24,
    withLantern: false,
    auraColor: 0xff8ef0,
    auraScale: 1.05,
    auraY: 0.5,
    auraOpacity: 0.46,
    hoverOffset: 0.16,
    isQuadruped: false,
  });
}

/**
 * Builds the hyper-realistic 3D Zombie Reindeer (Boutique Companion · zombie_reindeer)
 * with subtle glowing emerald mist!
 */
export function buildZombieReindeer() {
  return buildHyperCharacterRig({
    spec: {
      id: 'companion-zombie_reindeer',
      companionType: 'zombie_reindeer',
      name: 'Reno Zombie',
      sparkleHex: 0x7eff5a,
      quotes: [
        '🦌🧟 Reno Zombie: ¡Brrr... digo... ¡Feliz Navidaaaad! ¡Solo cuido tus regalos! 🎁💚',
        '🦌🧟 Reno Zombie: ¡Mi nariz neón brilla más fuerte que las luces del árbol! 🔴✨',
        '🦌🧟 Reno Zombie: ¡Los duendes y yo somos el mejor escuadrón navideño! ❄️',
      ],
    },
    glbUrl: './characters/zombie_reindeer.glb',
    targetHeight: 0.96,
    roughness: 0.72,
    metalness: 0.04,
    emissiveIntensity: 0.3,
    eyeHeight: 0.58,
    eyeZ: 0.09,
    carryY: 0.36,
    carryZ: 0.24,
    withLantern: false,
    auraColor: 0x7eff5a,
    auraScale: 0.96,
    auraY: 0.46,
    auraOpacity: 0.4,
    hoverOffset: 0,
    isQuadruped: true,
  });
}

export function buildShopCompanion(companionType) {
  if (companionType === 'cyborg_elf') return buildCyborgElf();
  if (companionType === 'battle_fairy') return buildBattleFairy();
  if (companionType === 'zombie_reindeer') return buildZombieReindeer();
  return null;
}
