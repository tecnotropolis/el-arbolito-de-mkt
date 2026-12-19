#!/usr/bin/env node
/**
 * Batch 3D Hero .glb Optimization & IP Protection Pipeline (`npm run build:heroes`).
 * - Reads raw sculpted/rigged models from `raw/<heroId>.glb`
 * - Optimizes via `@gltf-transform/cli` (`--compress draco --texture-compress webp --texture-size 1024`)
 *   into `server/private-assets/heroes/<heroId>.glb` (fallback direct copy if CLI not installed)
 * - Stamps copyright & domainLock into glTF 2.0 `asset.copyright` & `asset.extras.domainLock`
 * - Regenerates `AUTHORSHIP_PROOF.json` SHA-256 manifest automatically
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const RAW_DIR = path.join(ROOT_DIR, 'raw');
const OUT_DIR = path.join(ROOT_DIR, 'server', 'private-assets', 'heroes');

async function main() {
  await fs.mkdir(OUT_DIR, { recursive: true });

  let entries = [];
  try {
    entries = (await fs.readdir(RAW_DIR)).filter((f) => f.toLowerCase().endsWith('.glb'));
  } catch {
    console.log('[build-heroes-batch] Carpeta raw/ aún vacía o no creada. Coloca tus modelos raw/<heroId>.glb y ejecuta `npm run build:heroes`.');
    return;
  }

  if (entries.length === 0) {
    console.log('[build-heroes-batch] No se encontraron archivos .glb en raw/.');
    return;
  }

  for (const file of entries) {
    const src = path.join(RAW_DIR, file);
    const dst = path.join(OUT_DIR, file);
    console.log(`[build-heroes-batch] Optimizando ${file} (Draco + WebP 1024px)...`);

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
      console.warn(`[build-heroes-batch] Aviso: gltf-transform falló para ${file} (${err.message}); copiando binario para sellado.`);
      await fs.copyFile(src, dst);
    }

    // Stamp Marlon Pérez Gómez copyright + domainLock directly into glTF JSON chunk
    execFileSync('node', [path.join(ROOT_DIR, 'scripts', 'stamp-glb-copyright.mjs'), dst, dst], {
      stdio: 'inherit',
      cwd: ROOT_DIR,
    });
  }

  // Update AUTHORSHIP_PROOF.json with newly built protected .glb hashes
  execFileSync('node', [path.join(ROOT_DIR, 'scripts', 'generate-authorship-proof.mjs')], {
    stdio: 'inherit',
    cwd: ROOT_DIR,
  });

  console.log(`[build-heroes-batch] Completado — ${entries.length} modelo(s) .glb optimizados y sellados en server/private-assets/heroes/.`);
}

main().catch((err) => {
  console.error('[build-heroes-batch] Fatal error:', err);
  process.exit(1);
});
