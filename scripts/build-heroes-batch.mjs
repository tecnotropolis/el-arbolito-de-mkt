#!/usr/bin/env node
/**
 * Batch 3D Hero, Weapon & Clip .glb Optimization + IP Protection Pipeline (`npm run build:heroes`).
 * - Optimizes `raw/<heroId>.glb` -> `server/private-assets/heroes/<heroId>.glb`
 * - Optimizes `raw/weapons/<weaponId>.glb` -> `server/private-assets/weapons/<weaponId>.glb`
 * - Optimizes individual per-action clips `raw/<heroId>/<Action>.glb` -> `server/private-assets/heroes/<heroId>/<Action>.glb`
 * - Uses `@gltf-transform/cli` (`--compress draco --texture-compress webp --texture-size 1024`),
 *   stamps copyright + domainLock via `stamp-glb-copyright.mjs`, and refreshes `AUTHORSHIP_PROOF.json`.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const RAW_DIR = path.join(ROOT_DIR, 'raw');
const OUT_HEROES_DIR = path.join(ROOT_DIR, 'server', 'private-assets', 'heroes');
const OUT_WEAPONS_DIR = path.join(ROOT_DIR, 'server', 'private-assets', 'weapons');

async function optimizeAndStamp(src, dst, label) {
  await fs.mkdir(path.dirname(dst), { recursive: true });
  console.log(`[build-heroes-batch] Optimizando ${label} (Draco + WebP 1024px)...`);
  try {
    execFileSync(
      'npx',
      [
        '-y',
        '@gltf-transform/cli',
        'optimize',
        src,
        dst,
        '--compress',
        'draco',
        '--texture-compress',
        'webp',
        '--texture-size',
        '1024',
      ],
      { stdio: 'inherit', cwd: ROOT_DIR }
    );
  } catch (err) {
    console.warn(`[build-heroes-batch] Aviso: gltf-transform falló para ${label} (${err.message}); copiando binario para sellado.`);
    await fs.copyFile(src, dst);
  }

  execFileSync('node', [path.join(ROOT_DIR, 'scripts', 'stamp-glb-copyright.mjs'), dst, dst], {
    stdio: 'inherit',
    cwd: ROOT_DIR,
  });
}

async function main() {
  await fs.mkdir(OUT_HEROES_DIR, { recursive: true });
  await fs.mkdir(OUT_WEAPONS_DIR, { recursive: true });

  let rootEntries = [];
  try {
    rootEntries = await fs.readdir(RAW_DIR, { withFileTypes: true });
  } catch {
    console.log('[build-heroes-batch] Carpeta raw/ aún vacía o no creada. Coloca raw/<heroId>.glb o raw/weapons/<weaponId>.glb y ejecuta `npm run build:heroes`.');
    return;
  }

  let processed = 0;

  // 1. Packed single-file Hero GLBs: raw/<heroId>.glb
  for (const ent of rootEntries) {
    if (ent.isFile() && ent.name.toLowerCase().endsWith('.glb')) {
      await optimizeAndStamp(
        path.join(RAW_DIR, ent.name),
        path.join(OUT_HEROES_DIR, ent.name),
        `hero/${ent.name}`
      );
      processed += 1;
    }
  }

  // 2. Weapon GLBs: raw/weapons/<weaponId>.glb
  const rawWeaponsDir = path.join(RAW_DIR, 'weapons');
  try {
    const wFiles = (await fs.readdir(rawWeaponsDir)).filter((f) => f.toLowerCase().endsWith('.glb'));
    for (const wf of wFiles) {
      await optimizeAndStamp(
        path.join(rawWeaponsDir, wf),
        path.join(OUT_WEAPONS_DIR, wf),
        `weapon/${wf}`
      );
      processed += 1;
    }
  } catch {}

  // 3. Individual per-action Hero Clip GLBs: raw/<heroId>/<Action>.glb
  for (const ent of rootEntries) {
    if (!ent.isDirectory() || ent.name === 'weapons') continue;
    const subDir = path.join(RAW_DIR, ent.name);
    const clipFiles = (await fs.readdir(subDir)).filter((f) => f.toLowerCase().endsWith('.glb'));
    for (const cf of clipFiles) {
      await optimizeAndStamp(
        path.join(subDir, cf),
        path.join(OUT_HEROES_DIR, ent.name, cf),
        `clip/${ent.name}/${cf}`
      );
      processed += 1;
    }
  }

  if (processed === 0) {
    console.log('[build-heroes-batch] No se encontraron archivos .glb en raw/.');
    return;
  }

  execFileSync('node', [path.join(ROOT_DIR, 'scripts', 'generate-authorship-proof.mjs')], {
    stdio: 'inherit',
    cwd: ROOT_DIR,
  });

  console.log(`[build-heroes-batch] Completado — ${processed} activo(s) .glb optimizados y sellados.`);
}

main().catch((err) => {
  console.error('[build-heroes-batch] Fatal error:', err);
  process.exit(1);
});
