import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { getHeroSpec } from './HeroRegistry.js';
import { buildProceduralHero } from './ProceduralHeroBuilder.js';
import { buildUltraRealisticHero } from './UltraRealisticHeroBuilder.js';
import { attachWeaponsToHeroGlb } from './BoneWeaponAttacher.js';

const glbTemplateCache = new Map();
const missingGlbIds = new Set();

const gltfLoader = new GLTFLoader();
const dracoLoader = new DRACOLoader();
// 100% self-hosted local Draco WASM decoder from public/draco/ (zero external CDN dependency)
dracoLoader.setDecoderPath('/draco/');
gltfLoader.setDRACOLoader(dracoLoader);

/**
 * Disposes GPU geometries & non-shared materials cleanly when switching heroes or closing views.
 */
export function disposeHeroObject(root) {
  if (!root) return;
  root.traverse((obj) => {
    if (!obj.isMesh) return;
    obj.geometry?.dispose?.();
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats) {
      if (!m) continue;
      // ProceduralTextures are cached globally; only dispose material wrappers & non-cached maps
      m.dispose?.();
    }
  });
}

async function fetchSignedHeroAssetUrl(heroId) {
  const res = await fetch(`./api/assets/hero-token/${encodeURIComponent(heroId)}`, {
    cache: 'no-store',
  });
  if (!res.ok) return null;
  const data = await res.json();
  if (!data?.ok || !data.url) return null;
  return data.url;
}

/**
 * Fetches optional individual per-action `.glb` animation clips from `/api/assets/hero-clips/:heroId`
 * and merges their AnimationClips cleanly into the hero's animation array.
 */
async function loadExtraActionClips(heroId, baseAnimations = []) {
  const merged = [...baseAnimations];
  try {
    const res = await fetch(`./api/assets/hero-clips/${encodeURIComponent(heroId)}`, {
      cache: 'no-store',
    });
    if (!res.ok) return merged;
    const data = await res.json();
    if (!data?.ok || !Array.isArray(data.clips) || data.clips.length === 0) return merged;

    const existingNames = new Set(merged.map((c) => (c.name || '').toLowerCase()));
    await Promise.all(
      data.clips.map(async (entry) => {
        try {
          const clipGltf = await new Promise((resolve, reject) => {
            gltfLoader.load(entry.url, resolve, undefined, reject);
          });
          if (clipGltf.animations?.length) {
            const firstClip = clipGltf.animations[0].clone();
            firstClip.name = entry.name || firstClip.name;
            if (!existingNames.has(firstClip.name.toLowerCase())) {
              merged.push(firstClip);
              existingNames.add(firstClip.name.toLowerCase());
            }
          }
        } catch {
          // Ignore individual missing/corrupt optional clip without breaking hero load
        }
      })
    );
  } catch {
    // Non-fatal
  }
  return merged;
}

/**
 * Hybrid Lazy Hero Asset Loader:
 * 1. Requests a short-lived HMAC-signed URL for `/api/assets/hero/:heroId`
 * 2. Loads external `.glb` via GLTFLoader + local `/draco/` DRACOLoader + SkeletonUtils.clone()
 * 3. Merges any individual per-action `.glb` clips from `/api/assets/hero-clips/:heroId`
 * 4. Runs `BoneWeaponAttacher` to dynamically mount `/api/assets/weapon/:weaponId` onto empty hand/forearm bones
 * 5. Automatically falls back to AAA 14-pivot `ProceduralHeroBuilder` when no server `.glb` exists yet
 */
export async function loadHeroModel(heroId) {
  const spec = getHeroSpec(heroId);

  if (glbTemplateCache.has(spec.id)) {
    const cached = glbTemplateCache.get(spec.id);
    const cloned = cloneSkeleton(cached.scene);
    cloned.scale.setScalar(spec.build?.scale || 1.0);
    const weaponInfo = await attachWeaponsToHeroGlb(cloned, spec, gltfLoader);
    return {
      object: cloned,
      pivots: null,
      animParts: null,
      weaponTipR: weaponInfo.weaponTipR || weaponInfo.bones.rightHand || cloned,
      weaponTipL: weaponInfo.weaponTipL || weaponInfo.bones.leftHand || cloned,
      animations: cached.animations || [],
      isGlb: true,
      attachedWeaponsCount: weaponInfo.attachedCount,
      spec,
    };
  }

  if (!missingGlbIds.has(spec.id)) {
    try {
      const signedUrl = await fetchSignedHeroAssetUrl(spec.id);
      if (signedUrl) {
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
        const animations = await loadExtraActionClips(spec.id, gltf.animations || []);
        glbTemplateCache.set(spec.id, { scene: gltf.scene, animations });

        const cloned = cloneSkeleton(gltf.scene);
        cloned.scale.setScalar(spec.build?.scale || 1.0);
        const weaponInfo = await attachWeaponsToHeroGlb(cloned, spec, gltfLoader);
        return {
          object: cloned,
          pivots: null,
          animParts: null,
          weaponTipR: weaponInfo.weaponTipR || weaponInfo.bones.rightHand || cloned,
          weaponTipL: weaponInfo.weaponTipL || weaponInfo.bones.leftHand || cloned,
          animations,
          isGlb: true,
          attachedWeaponsCount: weaponInfo.attachedCount,
          spec,
        };
      }
      missingGlbIds.add(spec.id);
    } catch {
      missingGlbIds.add(spec.id);
    }
  }

  // Primary Ultra-Realistic 3D Volumetric SkinnedMesh Hero built from the 16 official Drive artworks
  try {
    return await buildUltraRealisticHero(spec);
  } catch (err) {
    console.warn('[HeroAssetLoader] Volumetric hero fallback to procedural:', spec.id, err);
    return buildProceduralHero(spec);
  }
}

export function clearUnusedHeroCache(keepHeroIds = []) {
  const keep = new Set(keepHeroIds);
  for (const [id, entry] of glbTemplateCache.entries()) {
    if (!keep.has(id)) {
      disposeHeroObject(entry.scene);
      glbTemplateCache.delete(id);
    }
  }
}
