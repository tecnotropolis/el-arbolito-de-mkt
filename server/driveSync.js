import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { fileURLToPath } from 'url';

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.join(__dirname, 'data');
const MANIFEST_PATH = path.join(DATA_DIR, 'drive-manifest.json');
const DB_JSON_PATH = path.join(DATA_DIR, 'arbolito-db.json');

export async function syncToGoogleDrive(snapshot) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(DB_JSON_PATH, JSON.stringify({ updatedAt: new Date().toISOString(), ...snapshot }, null, 2));
  if (!fs.existsSync(MANIFEST_PATH)) return { ok: false, reason: 'missing_manifest' };

  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  if (manifest.dbFileId) {
    await execFileAsync('gdrive', ['mutate', 'update', manifest.dbFileId, DB_JSON_PATH], { timeout: 25000 });
  } else if (manifest.dataFolderId) {
    const { stdout } = await execFileAsync(
      'gdrive',
      ['mutate', 'upload', DB_JSON_PATH, '--parent', manifest.dataFolderId],
      { timeout: 25000 }
    );
    const match = stdout.match(/([a-zA-Z0-9_-]{22,})/);
    if (match) {
      manifest.dbFileId = match[1];
      fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2));
    }
  }
  return { ok: true, manifest };
}
