#!/usr/bin/env node
/**
 * Utility script to embed copyright metadata into binary glTF (.glb) 3D hero models.
 * Usage: node scripts/stamp-glb-copyright.mjs <path/to/model.glb> [output.glb]
 */
import fs from 'node:fs/promises';

const COPYRIGHT_TEXT = '© 2026 Marlon Pérez Gómez - All Rights Reserved';
const DOMAIN_LOCK = 'mi-arbol-de-navidad.up.railway.app';
const GLB_MAGIC = 0x46546c67; // "glTF"
const CHUNK_JSON = 0x4e4f534a; // "JSON"

export async function stampGlb(inputPath, outputPath) {
  const buf = await fs.readFile(inputPath);
  if (buf.length < 20 || buf.readUInt32LE(0) !== GLB_MAGIC) {
    throw new Error(`Archivo inválido (no es un binario .glb válido): ${inputPath}`);
  }

  const version = buf.readUInt32LE(4);
  const jsonChunkLen = buf.readUInt32LE(12);
  const jsonChunkType = buf.readUInt32LE(16);
  if (jsonChunkType !== CHUNK_JSON) {
    throw new Error('El primer chunk del .glb no es JSON.');
  }

  const jsonStart = 20;
  const jsonEnd = jsonStart + jsonChunkLen;
  const jsonText = buf.subarray(jsonStart, jsonEnd).toString('utf8').replace(/\0+$/, '').trim();
  const gltf = JSON.parse(jsonText);

  gltf.asset = {
    ...(gltf.asset || { version: '2.0' }),
    copyright: COPYRIGHT_TEXT,
    extras: {
      ...(gltf.asset?.extras || {}),
      domainLock: DOMAIN_LOCK,
      author: 'Marlon Pérez Gómez',
    },
  };

  let newJsonBuf = Buffer.from(JSON.stringify(gltf), 'utf8');
  const pad = (4 - (newJsonBuf.length % 4)) % 4;
  if (pad > 0) {
    newJsonBuf = Buffer.concat([newJsonBuf, Buffer.alloc(pad, 0x20)]); // space-padded per glTF 2.0 spec
  }

  const restChunks = buf.subarray(jsonEnd);
  const totalLen = 12 + 8 + newJsonBuf.length + restChunks.length;

  const header = Buffer.alloc(20);
  header.writeUInt32LE(GLB_MAGIC, 0);
  header.writeUInt32LE(version, 4);
  header.writeUInt32LE(totalLen, 8);
  header.writeUInt32LE(newJsonBuf.length, 12);
  header.writeUInt32LE(CHUNK_JSON, 16);

  const outBuf = Buffer.concat([header, newJsonBuf, restChunks]);
  await fs.writeFile(outputPath, outBuf);
  console.log(`[stamp-glb-copyright] Stamped "${COPYRIGHT_TEXT}" -> ${outputPath} (${outBuf.length} bytes)`);
}

const [, , input, output] = process.argv;
if (!input) {
  console.log('Uso: node scripts/stamp-glb-copyright.mjs <archivo.glb> [salida.glb]');
  process.exit(0);
}
stampGlb(input, output || input).catch((err) => {
  console.error('[stamp-glb-copyright] Error:', err.message);
  process.exit(1);
});
