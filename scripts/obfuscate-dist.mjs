import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JavaScriptObfuscator from 'javascript-obfuscator';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DIST_ASSETS_DIR = path.resolve(__dirname, '..', 'dist', 'assets');

const LEGAL_BANNER =
  '/*! © 2026 Marlon Pérez Gómez. Todos los derechos reservados. Prohibida su copia o ingeniería inversa. */\n';

async function main() {
  const isProd = process.env.NODE_ENV === 'production' || process.env.OBFUSCATE === '1';
  if (!isProd) {
    console.log('[obfuscate-dist] Skipped (NODE_ENV !== production).');
    return;
  }

  let files;
  try {
    files = await fs.readdir(DIST_ASSETS_DIR);
  } catch (err) {
    console.error('[obfuscate-dist] dist/assets not found:', err.message);
    process.exit(1);
  }

  const jsFiles = files.filter((f) => f.endsWith('.js'));
  let obfuscatedCount = 0;

  for (const file of jsFiles) {
    const fullPath = path.join(DIST_ASSETS_DIR, file);
    const code = await fs.readFile(fullPath, 'utf8');

    // Keep vendor-3d (Three.js + loaders) and Draco WASM wrappers cleanly minified without obfuscation to preserve 60 FPS!
    if (file.startsWith('vendor-3d') || file.startsWith('vendor-react') || file.startsWith('draco_')) {
      if (!code.startsWith('/*! © 2026 Marlon Pérez Gómez')) {
        await fs.writeFile(fullPath, LEGAL_BANNER + code, 'utf8');
      }
      console.log(`[obfuscate-dist] Kept fast 60fps vendor/WASM chunk: ${file} (${(code.length / 1024).toFixed(1)} KB)`);
      continue;
    }

    const result = JavaScriptObfuscator.obfuscate(code, {
      compact: true,
      simplify: true,
      stringArray: true,
      stringArrayEncoding: ['base64'],
      stringArrayThreshold: 0.75,
      controlFlowFlattening: true,
      controlFlowFlatteningThreshold: 0.3,
      deadCodeInjection: false,
      selfDefending: false,
      domainLock: ['.up.railway.app', 'localhost', '127.0.0.1'],
      domainLockRedirectUrl: 'about:blank',
      sourceMap: false,
      target: 'browser',
      renameGlobals: false,
    });

    const out = LEGAL_BANNER + result.getObfuscatedCode();
    await fs.writeFile(fullPath, out, 'utf8');
    obfuscatedCount += 1;
    console.log(`[obfuscate-dist] Obfuscated app chunk: ${file} (${(out.length / 1024).toFixed(1)} KB)`);
  }

  // Ensure zero .map files remain in dist/
  const allDist = await fs.readdir(DIST_ASSETS_DIR);
  for (const f of allDist) {
    if (f.endsWith('.map')) {
      await fs.unlink(path.join(DIST_ASSETS_DIR, f));
    }
  }

  console.log(`[obfuscate-dist] Complete — ${obfuscatedCount} app chunk(s) protected with domainLock & legal banner.`);
}

main().catch((err) => {
  console.error('[obfuscate-dist] Fatal error:', err);
  process.exit(1);
});
