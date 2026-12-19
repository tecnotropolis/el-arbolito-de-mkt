import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { getHeroSpec } from './HeroRegistry.js';
import { buildProceduralHero } from './ProceduralHeroBuilder.js';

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
 * Hybrid Lazy Hero Asset Loader:
 * 1. Requests a short-lived HMAC-signed URL for `/api/assets/hero/:heroId`
 * 2. Loads external `.glb` via GLTFLoader + DRACOLoader + SkeletonUtils.clone() with memory cache
 * 3. Automatically falls back to AAA 14-pivot `ProceduralHeroBuilder` when no server `.glb` exists yet
 */
export async function loadHeroModel(heroId) {
  const spec = getHeroSpec(heroId);

  if (glbTemplateCache.has(spec.id)) {
    const cached = glbTemplateCache.get(spec.id);
    const cloned = cloneSkeleton(cached.scene);
    cloned.scale.setScalar(spec.build?.scale || 1.0);
    return {
      object: cloned,
      pivots: null,
      animParts: null,
      weaponTipR: cloned,
      weaponTipL: cloned,
      animations: cached.animations || [],
      isGlb: true,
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
        glbTemplateCache.set(spec.id, { scene: gltf.scene, animations: gltf.animations || [] });
        const cloned = cloneSkeleton(gltf.scene);
        cloned.scale.setScalar(spec.build?.scale || 1.0);
        return {
          object: cloned,
          pivots: null,
          animParts: null,
          weaponTipR: cloned,
          weaponTipL: cloned,
          animations: gltf.animations || [],
          isGlb: true,
          spec,
        };
      }
      missingGlbIds.add(spec.id);
    } catch {
      missingGlbIds.add(spec.id);
    }
  }

  // Immediate AAA 14-pivot articulated procedural hero fallback
  return buildProceduralHero(spec);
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
