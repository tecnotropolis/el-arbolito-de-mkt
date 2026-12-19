import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { createGlowTexture } from './textures.js';

const gltfLoader = new GLTFLoader();
const modelCache = new Map();

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Builds an 8-bone hierarchical THREE.Skeleton tuned for our normalized (y ∈ [0, 1]) volumetric
 * Pixar / UE5 character .glb meshes and computes smooth, tear-free skinning weights so every
 * character's legs, hips, spine, arms/wings, head, and hat tip articulate organically on the GPU!
 *
 * Bone indices:
 *   0: hips      (pelvis root)
 *   1: spine     (child of hips — chest & waist twist/lean)
 *   2: head      (child of spine — expressive look, nod, tilt)
 *   3: hatTip    (child of head — floppy hat pom-pom / antlers / crown bounce)
 *   4: leftArm   (child of spine — left arm OR left fairy wing OR front-left reindeer leg)
 *   5: rightArm  (child of spine — right arm OR right fairy wing OR front-right reindeer leg)
 *   6: leftLeg   (child of hips — left leg OR rear-left reindeer leg)
 *   7: rightLeg  (child of hips — right leg OR rear-right reindeer leg)
 */
function createCharacterSkeleton(rigType = 'biped') {
  const hips = new THREE.Bone();
  const spine = new THREE.Bone();
  const head = new THREE.Bone();
  const hatTip = new THREE.Bone();
  const leftArm = new THREE.Bone();
  const rightArm = new THREE.Bone();
  const leftLeg = new THREE.Bone();
  const rightLeg = new THREE.Bone();

  if (rigType === 'fairy') {
    hips.position.set(0, 0.28, 0);
    spine.position.set(0, 0.18, 0);
    head.position.set(0, 0.16, 0);
    hatTip.position.set(0, 0.2, 0);
    leftArm.position.set(-0.12, 0.08, 0);
    rightArm.position.set(0.12, 0.08, 0);
    leftLeg.position.set(-0.07, -0.02, 0);
    rightLeg.position.set(0.07, -0.02, 0);
  } else if (rigType === 'quadruped') {
    hips.position.set(0, 0.34, 0);
    spine.position.set(0, 0.12, 0);
    head.position.set(-0.04, 0.14, 0);
    hatTip.position.set(0, 0.2, 0);
    leftArm.position.set(-0.1, -0.14, 0);
    rightArm.position.set(0.04, -0.14, 0);
    leftLeg.position.set(0.12, -0.04, 0);
    rightLeg.position.set(0.2, -0.04, 0);
  } else {
    hips.position.set(0, 0.25, 0);
    spine.position.set(0, 0.17, 0);
    head.position.set(0, 0.16, 0);
    hatTip.position.set(0, 0.22, 0);
    leftArm.position.set(-0.14, 0.07, 0);
    rightArm.position.set(0.14, 0.07, 0);
    leftLeg.position.set(-0.075, -0.02, 0);
    rightLeg.position.set(0.075, -0.02, 0);
  }

  hips.add(spine);
  spine.add(head);
  head.add(hatTip);
  spine.add(leftArm);
  spine.add(rightArm);
  hips.add(leftLeg);
  hips.add(rightLeg);

  const bones = [hips, spine, head, hatTip, leftArm, rightArm, leftLeg, rightLeg];
  return {
    rootBone: hips,
    bones,
    named: { hips, spine, head, hatTip, leftArm, rightArm, leftLeg, rightLeg },
  };
}

function attachSmoothSkinWeights(geometry, rigType = 'biped') {
  const pos = geometry.attributes.position;
  const count = pos.count;
  const skinIndices = new Uint16Array(count * 4);
  const skinWeights = new Float32Array(count * 4);

  for (let i = 0; i < count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);

    // 8 bone candidate weights: [hips, spine, head, hatTip, leftArm, rightArm, leftLeg, rightLeg]
    const w = [0, 0, 0, 0, 0, 0, 0, 0];

    if (rigType === 'fairy') {
      // Battle Fairy: dramatic articulated wings (bones 4 & 5) + fluid torso/head/legs!
      const wingBand = smoothstep(0.26, 0.42, y) * (1 - smoothstep(0.84, 0.96, y));
      const leftWingW = smoothstep(-0.11, -0.22, x) * wingBand;
      const rightWingW = smoothstep(0.11, 0.22, x) * wingBand;

      const legMask = 1 - smoothstep(0.18, 0.34, y);
      const leftLegW = legMask * (1 - smoothstep(-0.025, 0.025, x));
      const rightLegW = legMask * smoothstep(-0.025, 0.025, x);

      const coreMask = Math.max(0, 1 - leftWingW - rightWingW - legMask);
      const hatW = coreMask * smoothstep(0.78, 0.9, y);
      const headW = coreMask * smoothstep(0.55, 0.67, y) * (1 - smoothstep(0.78, 0.9, y));
      const spineW = coreMask * smoothstep(0.3, 0.46, y) * (1 - smoothstep(0.55, 0.67, y));
      const hipsW = Math.max(0, coreMask - hatW - headW - spineW);

      w[0] = hipsW;
      w[1] = spineW;
      w[2] = headW;
      w[3] = hatW;
      w[4] = leftWingW;
      w[5] = rightWingW;
      w[6] = leftLegW;
      w[7] = rightLegW;
    } else if (rigType === 'quadruped') {
      // Zombie Reindeer: prancing front/back legs, bobbing head & frosted antlers!
      const legMask = 1 - smoothstep(0.2, 0.36, y);
      const isFront = 1 - smoothstep(-0.02, 0.08, x);
      const frontL = legMask * isFront * (1 - smoothstep(-0.1, -0.02, x));
      const frontR = legMask * isFront * smoothstep(-0.1, -0.02, x);
      const rearL = legMask * (1 - isFront) * (1 - smoothstep(0.1, 0.18, x));
      const rearR = legMask * (1 - isFront) * smoothstep(0.1, 0.18, x);

      const coreMask = Math.max(0, 1 - legMask);
      const antlerW = coreMask * smoothstep(0.72, 0.86, y);
      const headW = coreMask * smoothstep(0.46, 0.6, y) * (1 - smoothstep(0.72, 0.86, y));
      const spineW = coreMask * (1 - smoothstep(0.46, 0.6, y)) * (1 - smoothstep(0.06, 0.18, x));
      const hipsW = Math.max(0, coreMask - antlerW - headW - spineW);

      w[0] = hipsW;
      w[1] = spineW;
      w[2] = headW;
      w[3] = antlerW;
      w[4] = frontL;
      w[5] = frontR;
      w[6] = rearL;
      w[7] = rearR;
    } else {
      // Biped Nordic Elves (Noel, Nieve, Beto), Krampus & Cyborg Elf:
      // Smooth independent arms, striding legs, flexible waist/spine, turning head & floppy hat tip!
      const armBand = smoothstep(0.2, 0.32, y) * (1 - smoothstep(0.52, 0.62, y));
      const leftArmW = smoothstep(-0.11, -0.19, x) * armBand;
      const rightArmW = smoothstep(0.11, 0.19, x) * armBand;

      const legMask = 1 - smoothstep(0.14, 0.28, y);
      const leftLegW = legMask * (1 - smoothstep(-0.025, 0.025, x));
      const rightLegW = legMask * smoothstep(-0.025, 0.025, x);

      const coreMask = Math.max(0, 1 - leftArmW - rightArmW - legMask);
      const hatW = coreMask * smoothstep(0.74, 0.87, y);
      const headW = coreMask * smoothstep(0.49, 0.61, y) * (1 - smoothstep(0.74, 0.87, y));
      const spineW = coreMask * smoothstep(0.25, 0.4, y) * (1 - smoothstep(0.49, 0.61, y));
      const hipsW = Math.max(0, coreMask - hatW - headW - spineW);

      w[0] = hipsW;
      w[1] = spineW;
      w[2] = headW;
      w[3] = hatW;
      w[4] = leftArmW;
      w[5] = rightArmW;
      w[6] = leftLegW;
      w[7] = rightLegW;
    }

    // Pick top 4 weights and normalize strictly to 1.0
    const ranked = w
      .map((val, idx) => ({ idx, val }))
      .sort((a, b) => b.val - a.val)
      .slice(0, 4);
    const sum = ranked.reduce((s, r) => s + r.val, 0) || 1;
    for (let k = 0; k < 4; k++) {
      skinIndices[i * 4 + k] = ranked[k].idx;
      skinWeights[i * 4 + k] = ranked[k].val / sum;
    }
  }

  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
}

/**
 * Injects a lightweight Mobile Legends–style Fresnel Rim-Light into any MeshStandardMaterial
 * so every 3D character pops with a crisp luminous studio edge outline at zero extra draw calls.
 */
export function applyMlbbRimShader(material, rimHex = 0xffd578, rimPower = 2.6, rimStrength = 0.72) {
  if (!material || material.userData?.mlbbRimApplied) return material;
  const rimColor = new THREE.Color(rimHex);
  material.userData = { ...(material.userData || {}), mlbbRimApplied: true, rimColor, rimStrength };
  material.customProgramCacheKey = () => `mlbb_rim_${rimColor.getHexString()}`;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uRimColor = { value: rimColor };
    shader.uniforms.uRimPower = { value: rimPower };
    shader.uniforms.uRimStrength = { value: rimStrength };
    shader.fragmentShader =
      `uniform vec3 uRimColor;\nuniform float uRimPower;\nuniform float uRimStrength;\n` +
      shader.fragmentShader.replace(
        '#include <dithering_fragment>',
        `
        vec3 mlbbN = normalize(normal);
        vec3 mlbbV = normalize(vViewPosition);
        float mlbbRim = pow(1.0 - clamp(abs(dot(mlbbN, mlbbV)), 0.0, 1.0), uRimPower);
        gl_FragColor.rgb += uRimColor * (mlbbRim * uRimStrength);
        #include <dithering_fragment>
        `
      );
  };
  material.needsUpdate = true;
  return material;
}

/**
 * Loads and caches a watertight volumetric PBR 3D character .glb once per session,
 * returning a freshly rigged THREE.SkinnedMesh group with an 8-bone skeleton, full PBR
 * normal/metallicRoughness/emissive maps, and MLBB Fresnel Rim-Light shader at 60fps!
 */
function loadRiggedHyperCharacter(
  url,
  {
    targetHeight = 0.9,
    roughness = 0.68,
    metalness = 0.06,
    emissiveIntensity = 1.35,
    rimColor = 0xffd584,
    rimStrength = 0.62,
    elfId = '',
    rigType = 'biped',
  } = {}
) {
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
    const container = new THREE.Group();
    container.scale.setScalar(targetHeight);

    const { rootBone, bones, named } = createCharacterSkeleton(rigType);
    container.add(rootBone);
    container.updateMatrixWorld(true);

    const skeleton = new THREE.Skeleton(bones);

    templateScene.traverse((child) => {
      if (!child.isMesh || !child.geometry) return;
      const geom = child.geometry.clone();
      attachSmoothSkinWeights(geom, rigType);

      let mat;
      if (child.material) {
        mat = child.material.clone();
        const hasPbrMaps = Boolean(mat.normalMap || mat.roughnessMap || mat.metalnessMap);
        if (mat.map) {
          mat.map.colorSpace = THREE.SRGBColorSpace;
          mat.map.anisotropy = 4;
        }
        if (hasPbrMaps) {
          // Preserve our AAA glTF 2.0 PBR maps (normal, metallicRoughness, selective emissive)!
          mat.envMapIntensity = 1.48;
          if (mat.emissiveMap) {
            mat.emissive = new THREE.Color(0xffffff);
            mat.emissiveIntensity = emissiveIntensity;
          }
        } else {
          mat.roughness = roughness;
          mat.metalness = metalness;
          mat.envMapIntensity = 1.25;
          if (mat.map) {
            mat.emissive = new THREE.Color(0xffffff);
            mat.emissiveMap = mat.map;
            mat.emissiveIntensity = 0.22;
          }
        }
        applyMlbbRimShader(mat, rimColor, 2.55, rimStrength);
        mat.needsUpdate = true;
      } else {
        mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness, metalness });
        applyMlbbRimShader(mat, rimColor, 2.55, rimStrength);
      }

      const skinned = new THREE.SkinnedMesh(geom, mat);
      skinned.castShadow = true;
      skinned.receiveShadow = true;
      skinned.frustumCulled = false;
      skinned.userData.elfId = elfId;
      skinned.bind(skeleton);
      container.add(skinned);
    });

    return { container, bones: named, rigType };
  });
}

/**
 * Shared AAA 3D Hero loader for Hero Showcase 3D & MOBA Arena 3D.
 */
export function loadMlbbHero3D(heroConfig, { targetHeight = 1.85, rimStrength = 0.82 } = {}) {
  return loadRiggedHyperCharacter(heroConfig.glbUrl, {
    targetHeight,
    rimColor: heroConfig.rimHex || 0xffd578,
    rimStrength,
    emissiveIntensity: 1.55,
    elfId: heroConfig.id,
    rigType: heroConfig.rigType || 'biped',
  });
}

/**
 * Fluid 8-bone procedural combat & showcase animation controller (idle, run, attack, skill, ult, victory, stun).
 */
export function animateHeroBones(bones, rigType, state, t, actionProgress = 0) {
  if (!bones) return;
  const { hips, spine, head, hatTip, leftArm, rightArm, leftLeg, rightLeg } = bones;

  // Reset rotations smoothly
  hips.position.y = rigType === 'fairy' ? 0.28 : rigType === 'quadruped' ? 0.34 : 0.25;
  hips.rotation.set(0, 0, 0);
  spine.rotation.set(0, 0, 0);
  head.rotation.set(0, 0, 0);
  hatTip.rotation.set(0, 0, 0);
  leftArm.rotation.set(0, 0, 0);
  rightArm.rotation.set(0, 0, 0);
  leftLeg.rotation.set(0, 0, 0);
  rightLeg.rotation.set(0, 0, 0);

  if (state === 'run') {
    const stride = t * 11.5;
    const s = Math.sin(stride);
    const c = Math.cos(stride);
    hips.position.y += Math.abs(c) * 0.032;
    hips.rotation.y = s * 0.14;
    spine.rotation.x = 0.14;
    spine.rotation.y = -s * 0.16;
    head.rotation.x = -0.08;
    hatTip.rotation.x = -0.18 + Math.sin(stride - 0.8) * 0.18;
    if (rigType === 'fairy') {
      leftArm.rotation.y = -0.35 - Math.sin(t * 16) * 0.42;
      rightArm.rotation.y = 0.35 + Math.sin(t * 16) * 0.42;
      leftLeg.rotation.x = s * 0.32;
      rightLeg.rotation.x = -s * 0.32;
    } else if (rigType === 'quadruped') {
      leftArm.rotation.x = s * 0.55;
      rightArm.rotation.x = -s * 0.55;
      leftLeg.rotation.x = -s * 0.55;
      rightLeg.rotation.x = s * 0.55;
    } else {
      leftLeg.rotation.x = s * 0.52;
      rightLeg.rotation.x = -s * 0.52;
      leftArm.rotation.x = -s * 0.46;
      rightArm.rotation.x = s * 0.46;
    }
    return;
  }

  if (state === 'attack' || state === 'skill' || state === 'ult') {
    const p = Math.max(0, Math.min(1, actionProgress));
    const swing = Math.sin(p * Math.PI);
    const amp = state === 'ult' ? 1.45 : state === 'skill' ? 1.2 : 0.9;
    hips.position.y += swing * (state === 'ult' ? 0.16 : 0.05);
    spine.rotation.x = -0.12 + swing * 0.34 * amp;
    spine.rotation.y = Math.sin(p * Math.PI * 2) * 0.36 * amp;
    head.rotation.x = -swing * 0.14;
    hatTip.rotation.x = -swing * 0.25;
    if (rigType === 'fairy') {
      leftArm.rotation.y = -0.6 - swing * 0.65;
      rightArm.rotation.y = 0.6 + swing * 0.65;
    } else {
      rightArm.rotation.x = -swing * 1.15 * amp;
      rightArm.rotation.z = swing * 0.32;
      leftArm.rotation.x = -swing * 0.55 * amp;
    }
    return;
  }

  if (state === 'stun') {
    const wob = Math.sin(t * 18);
    spine.rotation.z = wob * 0.18;
    head.rotation.z = -wob * 0.26;
    head.rotation.x = 0.22;
    return;
  }

  // Heroic MLBB breathing idle
  const breath = Math.sin(t * 2.6);
  const sway = Math.sin(t * 1.35);
  hips.position.y += breath * 0.012;
  spine.rotation.x = breath * 0.04;
  spine.rotation.y = sway * 0.08;
  head.rotation.y = -sway * 0.12;
  head.rotation.z = Math.sin(t * 1.8) * 0.04;
  hatTip.rotation.z = Math.sin(t * 2.2 - 0.6) * 0.08;
  if (rigType === 'fairy') {
    leftArm.rotation.y = -0.25 - Math.sin(t * 7.2) * 0.26;
    rightArm.rotation.y = 0.25 + Math.sin(t * 7.2) * 0.26;
  } else {
    leftArm.rotation.z = -0.06 - breath * 0.04;
    rightArm.rotation.z = 0.06 + breath * 0.04;
  }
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

  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.014, 0.003, 6, 12), brassMat);
  ring.position.y = 0.052;
  lanternGroup.add(ring);

  const roof = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.032, 6), brassMat);
  roof.position.y = 0.026;
  lanternGroup.add(roof);

  const glass = new THREE.Mesh(
    new THREE.CylinderGeometry(0.026, 0.023, 0.062, 8),
    new THREE.MeshBasicMaterial({ color: 0xffe6a6, transparent: true, opacity: 0.94 })
  );
  glass.position.y = -0.02;
  lanternGroup.add(glass);

  for (let s = 0; s < 4; s++) {
    const a = (s * Math.PI) / 2 + Math.PI / 4;
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.0024, 0.0024, 0.066, 5), brassMat);
    strut.position.set(Math.cos(a) * 0.028, -0.02, Math.sin(a) * 0.028);
    lanternGroup.add(strut);
  }

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.038, 0.015, 6), brassMat);
  base.position.y = -0.056;
  lanternGroup.add(base);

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
  lanternGroup.userData.glowSprite = glow;

  return lanternGroup;
}

/**
 * Shared rig builder for all hyper-realistic volumetric 3D characters (.glb) with
 * real 8-bone GPU Skeletal Articulation!
 */
function buildHyperCharacterRig({
  spec,
  glbUrl,
  rigType = 'biped',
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

  const torso = new THREE.Group();
  rig.add(torso);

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

  const handle = {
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
    rigType,
    bones: null,
    isQuadruped,
    hoverOffset,
    hyperHeight: targetHeight,
  };

  loadRiggedHyperCharacter(glbUrl, {
    targetHeight,
    roughness,
    metalness,
    emissiveIntensity: 1.35,
    rimColor: auraColor || spec.accentHex || 0xffd98a,
    rimStrength: auraColor ? 0.72 : 0.48,
    elfId: spec.id,
    rigType,
  })
    .then(({ container, bones }) => {
      modelHolder.add(container);
      handle.bones = bones;
      loaderOrb.visible = false;
    })
    .catch(() => {
      // Keep warm glow visible if offline
    });

  return handle;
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
    rigType: 'biped',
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

export function buildKrampusElf() {
  return buildHyperCharacterRig({
    spec: {
      id: 'elf-krampus',
      name: 'Krampus',
      quotes: ['😈 Krampus: ¡Jejeje! Ese regalo ahora tiene nuevo dueño... ¡a correr! 🔥'],
    },
    glbUrl: './characters/elf_krampus.glb',
    rigType: 'biped',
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
    rigType: 'biped',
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
    rigType: 'fairy',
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
    rigType: 'quadruped',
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
