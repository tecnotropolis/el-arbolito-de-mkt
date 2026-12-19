#!/usr/bin/env node
/**
 * Generates AUTHORSHIP_PROOF.json with UTC timestamp and SHA-256 cryptographic hashes
 * of every source file in the repository as verifiable proof of authorship.
 */
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const OUTPUT_FILE = path.join(ROOT_DIR, 'AUTHORSHIP_PROOF.json');

const INCLUDE_DIRS = ['src', 'server', 'scripts', 'public/assets/lords-battle'];
const INCLUDE_ROOT_FILES = ['index.html', 'package.json', 'vite.config.js', 'Dockerfile', 'COPYRIGHT.md'];
const SKIP_NAMES = new Set(['node_modules', 'dist', '.git', '__pycache__', '.DS_Store']);

async function walk(dir, results = []) {
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return results;
  }
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (SKIP_NAMES.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await walk(full, results);
    } else if (entry.isFile()) {
      results.push(full);
    }
  }
  return results;
}

async function main() {
  const filePaths = [];
  for (const f of INCLUDE_ROOT_FILES) {
    const full = path.join(ROOT_DIR, f);
    try {
      const st = await fs.stat(full);
      if (st.isFile()) filePaths.push(full);
    } catch {}
  }
  for (const d of INCLUDE_DIRS) {
    await walk(path.join(ROOT_DIR, d), filePaths);
  }

  filePaths.sort();
  const files = {};
  const masterHash = crypto.createHash('sha256');

  for (const absPath of filePaths) {
    const relPath = path.relative(ROOT_DIR, absPath).replace(/\\/g, '/');
    const content = await fs.readFile(absPath);
    const sha256 = crypto.createHash('sha256').update(content).digest('hex');
    files[relPath] = {
      sha256,
      bytes: content.length,
    };
    masterHash.update(`${relPath}:${sha256}\n`);
  }

  const proof = {
    project: 'Mi Árbol de Navidad · 3D — Lords Christmas Battle',
    author: 'Marlon Pérez Gómez',
    copyright: '© 2026 Marlon Pérez Gómez. Todos los derechos reservados.',
    license: 'UNLICENSED',
    generatedAtUtc: new Date().toISOString(),
    fileCount: Object.keys(files).length,
    masterSha256: masterHash.digest('hex'),
    files,
  };

  await fs.writeFile(OUTPUT_FILE, JSON.stringify(proof, null, 2) + '\n', 'utf8');
  console.log(
    `[generate-authorship-proof] Generated AUTHORSHIP_PROOF.json — ${proof.fileCount} source files hashed (master SHA-256: ${proof.masterSha256.slice(0, 16)}...).`
  );
}

main().catch((err) => {
  console.error('[generate-authorship-proof] Error:', err);
  process.exit(1);
});
