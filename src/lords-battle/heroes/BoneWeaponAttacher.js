import * as THREE from 'three';

/**
 * TOOL 1: BoneWeaponAttacher — Acoplador Dinámico de Armas a Huesos en Three.js
 * - Escanea el esqueleto de un personaje `.glb` buscando huesos de mano estándar (Mixamo, Meshy, Rigify, UE/Unity)
 * - Si el personaje viene con las manos vacías y existe su arma en `/api/assets/weapon/:weaponId`,
 *   descarga el `.glb` firmado por HMAC, lo clona y lo acopla automáticamente con `bone.add(weaponModel)`
 *   aplicando los offsets de escala, posición y rotación definidos en `HeroRegistry`.
 */

const BONE_PATTERNS = {
  rightHand: /mixamorig:?RightHand$|(?:^|[._:\-\s])RightHand$|(?:^|[._:\-\s])hand[._\-]?r$|Hand\.R$|R_Hand$|Wrist_R$/i,
  leftHand: /mixamorig:?LeftHand$|(?:^|[._:\-\s])LeftHand$|(?:^|[._:\-\s])hand[._\-]?l$|Hand\.L$|L_Hand$|Wrist_L$/i,
  leftForeArm: /mixamorig:?LeftForeArm$|(?:^|[._:\-\s])LeftForeArm$|(?:^|[._:\-\s])forearm[._\-]?l$|ForeArm\.L$|L_Forearm$/i,
  rightForeArm: /mixamorig:?RightForeArm$|(?:^|[._:\-\s])RightForeArm$|(?:^|[._:\-\s])forearm[._\-]?r$|ForeArm\.R$|R_Forearm$/i,
};

// Fallback looser patterns if exact end-anchored match didn't trigger
const LOOSE_PATTERNS = {
  rightHand: /RightHand|hand_r|Hand\.R|mixamorig:RightHand/i,
  leftHand: /LeftHand|hand_l|Hand\.L|mixamorig:LeftHand/i,
  leftForeArm: /LeftForeArm|forearm_l|ForeArm\.L|mixamorig:LeftForeArm/i,
  rightForeArm: /RightForeArm|forearm_r|ForeArm\.R|mixamorig:RightForeArm/i,
};

const weaponTemplateCache = new Map();
const missingWeaponIds = new Set();

export function findStandardHandBones(root) {
  const bones = {
    rightHand: null,
    leftHand: null,
    leftForeArm: null,
    rightForeArm: null,
  };
  if (!root) return bones;

  const candidates = [];
  root.traverse((obj) => {
    if (obj.isBone || obj.type === 'Bone' || obj.isObject3D) {
      if (obj.name) candidates.push(obj);
    }
  });

  // Pass 1: strict bone-only exact-suffix matches
  for (const key of Object.keys(bones)) {
    const strict = candidates.find((o) => (o.isBone || o.type === 'Bone') && BONE_PATTERNS[key].test(o.name));
    if (strict) bones[key] = strict;
  }

  // Pass 2: looser regex on bones or socket nodes (e.g., handSocketR)
  for (const key of Object.keys(bones)) {
    if (bones[key]) continue;
    const loose = candidates.find((o) => LOOSE_PATTERNS[key].test(o.name));
    if (loose) bones[key] = loose;
  }

  return bones;
}

/**
 * Checks if the target hand bone already carries an attached non-body weapon mesh so we don't duplicate weapons.
 */
function hasEmbeddedWeaponOnBone(bone) {
  if (!bone) return false;
  let found = false;
  for (const child of bone.children || []) {
    if (child.userData?.isDynamicWeapon) return true;
    if (child.isMesh && !child.isSkinnedMesh) {
      found = true;
      break;
    }
    if (/weapon|sword|axe|mace|lance|scythe|dagger|katana|bow|rifle|staff|shield|grimoire|lantern|wrench|halberd/i.test(child.name || '')) {
      found = true;
      break;
    }
  }
  return found;
}

async function fetchSignedWeaponUrl(weaponId) {
  if (!weaponId || missingWeaponIds.has(weaponId)) return null;
  try {
    const res = await fetch(`./api/assets/weapon-token/${encodeURIComponent(weaponId)}`, {
      cache: 'no-store',
    });
    if (!res.ok) {
      missingWeaponIds.add(weaponId);
      return null;
    }
    const data = await res.json();
    if (!data?.ok || !data.url) {
      missingWeaponIds.add(weaponId);
      return null;
    }
    return data.url;
  } catch {
    missingWeaponIds.add(weaponId);
    return null;
  }
}

async function loadWeaponTemplate(candidateIds, gltfLoader) {
  const ids = Array.isArray(candidateIds) ? candidateIds.filter(Boolean) : [candidateIds].filter(Boolean);
  for (const weaponId of ids) {
    if (weaponTemplateCache.has(weaponId)) {
      return weaponTemplateCache.get(weaponId);
    }
    if (missingWeaponIds.has(weaponId)) continue;

    const signedUrl = await fetchSignedWeaponUrl(weaponId);
    if (!signedUrl) continue;

    try {
      const gltf = await new Promise((resolve, reject) => {
        gltfLoader.load(signedUrl, resolve, undefined, reject);
      });
      gltf.scene.traverse((c) => {
        if (c.isMesh) {
          c.castShadow = true;
          c.receiveShadow = true;
          c.frustumCulled = false;
        }
      });
      weaponTemplateCache.set(weaponId, gltf.scene);
      return gltf.scene;
    } catch {
      missingWeaponIds.add(weaponId);
    }
  }
  return null;
}

function mountWeaponOnBone(bone, templateScene, cfg) {
  const weaponModel = templateScene.clone(true);
  weaponModel.userData.isDynamicWeapon = true;
  weaponModel.name = `attached_${cfg.weaponId || 'weapon'}`;

  const [px, py, pz] = cfg.pos || [0, 0, 0];
  const [rx, ry, rz] = cfg.rot || [0, 0, 0];
  const scale = cfg.scale ?? 1.0;

  weaponModel.position.set(px, py, pz);
  weaponModel.rotation.set(rx, ry, rz);
  if (Array.isArray(scale)) {
    weaponModel.scale.set(scale[0], scale[1], scale[2]);
  } else {
    weaponModel.scale.setScalar(scale);
  }

  // Add weapon tip anchor for VFXEngine slash ribbons
  const tip = new THREE.Object3D();
  tip.name = 'weaponTipAnchor';
  tip.position.set(0, 0.95, 0);
  weaponModel.add(tip);

  bone.add(weaponModel);
  return { weaponModel, tip };
}

/**
 * Inspects a loaded hero `.glb` scene and attaches right/left/forearm weapons automatically
 * from `/api/assets/weapon/:weaponId` whenever the hero's hands are empty.
 */
export async function attachWeaponsToHeroGlb(heroScene, spec, gltfLoader) {
  const result = {
    bones: findStandardHandBones(heroScene),
    attachedCount: 0,
    weaponTipR: null,
    weaponTipL: null,
  };
  if (!heroScene || !spec || !gltfLoader) return result;

  const attachCfg = spec.weaponAttach || {
    right: { weaponId: spec.id, bone: 'rightHand', pos: [0, 0, 0], rot: [0, 0, 0], scale: 1.0 },
  };

  const slots = [
    { side: 'right', cfg: attachCfg.right, defaultBone: 'rightHand' },
    { side: 'left', cfg: attachCfg.left, defaultBone: 'leftHand' },
  ];

  for (const slot of slots) {
    if (!slot.cfg) continue;
    const boneKey = slot.cfg.bone || slot.defaultBone;
    const bone =
      result.bones[boneKey] ||
      (boneKey === 'leftForeArm' ? result.bones.leftHand : null) ||
      result.bones[slot.defaultBone];
    if (!bone) continue;

    // Respect weapons already embedded in the character .glb
    if (hasEmbeddedWeaponOnBone(bone)) continue;

    // Try specific weaponId first, then `<heroId>_<side>`, then `<heroId>`
    const candidates = [
      slot.cfg.weaponId,
      `${spec.id}_${slot.side}`,
      slot.side === 'right' || !attachCfg.right ? spec.id : null,
    ];
    const template = await loadWeaponTemplate(candidates, gltfLoader);
    if (!template) continue;

    const { tip } = mountWeaponOnBone(bone, template, slot.cfg);
    result.attachedCount += 1;
    if (slot.side === 'right') result.weaponTipR = tip;
    else result.weaponTipL = tip;
  }

  return result;
}
