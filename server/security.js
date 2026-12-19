import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
export const PRIVATE_HERO_ASSETS_DIR = path.join(__dirname, 'private-assets', 'heroes');
export const PRIVATE_WEAPON_ASSETS_DIR = path.join(__dirname, 'private-assets', 'weapons');
const DIST_INTROS_DIR = path.join(ROOT_DIR, 'dist', 'assets', 'lords-battle', 'intros');
const PUBLIC_INTROS_DIR = path.join(ROOT_DIR, 'public', 'assets', 'lords-battle', 'intros');

// Authoritative HMAC secret lives ONLY in server memory / process.env (never exposed to client bundle)
const ASSET_HMAC_SECRET =
  (process.env.ASSET_HMAC_SECRET || '').trim() ||
  crypto.randomBytes(32).toString('hex');

const PRODUCTION_ORIGINS = new Set([
  'https://mi-arbol-de-navidad.up.railway.app',
  ...(process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean),
]);

const LOCAL_ORIGIN_RE = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/i;

export function isAllowedOrigin(origin) {
  if (!origin || typeof origin !== 'string') return false;
  const clean = origin.trim();
  if (PRODUCTION_ORIGINS.has(clean)) return true;
  if (LOCAL_ORIGIN_RE.test(clean)) return true;
  return false;
}

/**
 * Helmet-equivalent HTTP Security Headers compatible with Three.js / WebGL / Draco WASM / SSE / WSS.
 */
const CSP_HEADER = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' blob:",
  "worker-src 'self' blob:",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: blob: https:",
  "media-src 'self' data: blob: https:",
  "connect-src 'self' blob: data: https://mi-arbol-de-navidad.up.railway.app wss://mi-arbol-de-navidad.up.railway.app ws://localhost:* ws://127.0.0.1:* http://localhost:* http://127.0.0.1:*",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
].join('; ');

export function applySecurityHeaders(req, res) {
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Content-Security-Policy', CSP_HEADER);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
}

/**
 * Strict CORS guard:
 * - Only allows https://mi-arbol-de-navidad.up.railway.app + localhost/127.0.0.1 dev origins
 * - Blocks unauthorized cross-origin browser requests to /api/* with 403
 * - Handles OPTIONS preflight cleanly
 */
export function handleStrictCors(req, res, pathname) {
  const origin = req.headers.origin;
  if (origin) {
    if (isAllowedOrigin(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      res.setHeader('Access-Control-Max-Age', '600');
    } else if (pathname.startsWith('/api/')) {
      res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: false, error: 'Origen CORS no autorizado.' }));
      return { handled: true };
    }
  }

  if (req.method === 'OPTIONS' && pathname.startsWith('/api/')) {
    if (origin && !isAllowedOrigin(origin)) {
      res.writeHead(403);
      res.end();
      return { handled: true };
    }
    res.writeHead(204);
    res.end();
    return { handled: true };
  }

  return { handled: false };
}

/**
 * Blocks any request ending in `.map` (source maps) with 404 in production & dev.
 */
export function isBlockedSourceMapPath(pathname) {
  return typeof pathname === 'string' && pathname.toLowerCase().endsWith('.map');
}

/**
 * Lightweight Sliding-Window IP Rate Limiter (zero external deps) for Auth, Chat, Gifts, Battle & Assets.
 */
const rateBuckets = new Map();

function getClientIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

function getRatePolicy(pathname, method) {
  if (method === 'GET' && (pathname === '/api/health' || pathname === '/api/version' || pathname === '/api/events')) {
    return null;
  }
  if (pathname.startsWith('/api/auth/')) return { group: 'auth', max: 25, windowMs: 60_000 };
  if (pathname.startsWith('/api/chat')) return { group: 'chat', max: 45, windowMs: 60_000 };
  if (pathname.startsWith('/api/gifts') || pathname.startsWith('/api/market') || pathname.startsWith('/api/shop')) {
    return { group: 'gifts', max: 50, windowMs: 60_000 };
  }
  if (pathname.startsWith('/api/battle') || pathname.startsWith('/api/arena')) {
    return { group: 'battle', max: 60, windowMs: 60_000 };
  }
  if (pathname.startsWith('/api/assets/')) {
    return { group: 'assets', max: 90, windowMs: 60_000 };
  }
  return null;
}

export function checkRateLimit(req, pathname) {
  const policy = getRatePolicy(pathname, req.method);
  if (!policy) return { allowed: true };

  const ip = getClientIp(req);
  const key = `${policy.group}:${ip}`;
  const now = Date.now();
  let bucket = rateBuckets.get(key);
  if (!bucket || now - bucket.windowStart >= policy.windowMs) {
    bucket = { count: 0, windowStart: now };
    rateBuckets.set(key, bucket);
  }
  bucket.count += 1;
  if (bucket.count > policy.max) {
    const retryAfterSec = Math.max(1, Math.ceil((bucket.windowStart + policy.windowMs - now) / 1000));
    return { allowed: false, retryAfterSec };
  }
  return { allowed: true };
}

// Periodic bucket cleanup to prevent unbounded memory growth
setInterval(() => {
  const cutoff = Date.now() - 120_000;
  for (const [k, b] of rateBuckets.entries()) {
    if (b.windowStart < cutoff) rateBuckets.delete(k);
  }
}, 60_000).unref?.();

/**
 * HMAC-Signed Protected 3D Hero Asset Streaming (`/api/assets/hero-token/:heroId` & `/api/assets/hero/:heroId`).
 * Keeps proprietary `.glb` models in `server/private-assets/heroes/` (NEVER exposed statically in `/public`).
 */
const HERO_ID_RE = /^[a-z0-9_-]{2,64}$/i;

export function signHeroAssetToken(assetKey, ttlSec = 120) {
  const exp = Math.floor(Date.now() / 1000) + ttlSec;
  const sig = crypto
    .createHmac('sha256', ASSET_HMAC_SECRET)
    .update(`${assetKey}:${exp}`)
    .digest('hex');
  return { exp, sig };
}

export function verifyHeroAssetToken(assetKey, expStr, sigStr) {
  if (!assetKey || typeof assetKey !== 'string') return false;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return false;
  if (typeof sigStr !== 'string' || sigStr.length !== 64) return false;
  const expected = crypto
    .createHmac('sha256', ASSET_HMAC_SECRET)
    .update(`${assetKey}:${exp}`)
    .digest('hex');
  try {
    return crypto.timingSafeEqual(Buffer.from(sigStr, 'utf8'), Buffer.from(expected, 'utf8'));
  } catch {
    return false;
  }
}

async function streamPrivateGlb(req, res, filePath, baseDir, downloadName, sendJson) {
  if (!filePath.startsWith(baseDir)) {
    sendJson(res, 403, { ok: false, error: 'Ruta denegada.' });
    return true;
  }
  let stat;
  try {
    stat = await fsp.stat(filePath);
  } catch {
    sendJson(res, 404, { ok: false, error: 'Modelo 3D no encontrado en repositorio privado.' });
    return true;
  }

  res.writeHead(200, {
    'Content-Type': 'model/gltf-binary',
    'Content-Length': stat.size,
    'Cache-Control': 'private, no-store, no-cache',
    'Content-Disposition': `inline; filename="${downloadName}"`,
  });
  if (req.method === 'HEAD') {
    res.end();
    return true;
  }
  const stream = fs.createReadStream(filePath);
  stream.on('error', () => {
    if (!res.headersSent) res.writeHead(500);
    res.end();
  });
  stream.pipe(res);
  return true;
}

export async function handleHeroAssetRoutes(req, res, url, sendJson) {
  const pathname = url.pathname;

  // 1A. Hero `.glb` token check
  if (pathname.startsWith('/api/assets/hero-token/') && req.method === 'GET') {
    const heroId = decodeURIComponent(pathname.slice('/api/assets/hero-token/'.length));
    if (!HERO_ID_RE.test(heroId)) {
      sendJson(res, 400, { ok: false, error: 'heroId inválido' });
      return true;
    }
    const targetFile = path.join(PRIVATE_HERO_ASSETS_DIR, `${heroId}.glb`);
    const exists = targetFile.startsWith(PRIVATE_HERO_ASSETS_DIR) && fs.existsSync(targetFile);
    if (!exists) {
      sendJson(res, 200, { ok: true, hasGlb: false, url: null });
      return true;
    }
    const { exp, sig } = signHeroAssetToken(`hero:${heroId}`, 120);
    sendJson(res, 200, {
      ok: true,
      hasGlb: true,
      url: `./api/assets/hero/${encodeURIComponent(heroId)}?exp=${exp}&sig=${sig}`,
      expiresAt: exp * 1000,
    });
    return true;
  }

  // 1B. Stream Hero `.glb` strictly after verifying HMAC signature & expiration
  if (pathname.startsWith('/api/assets/hero/') && (req.method === 'GET' || req.method === 'HEAD')) {
    const heroId = decodeURIComponent(pathname.slice('/api/assets/hero/'.length));
    const exp = url.searchParams.get('exp');
    const sig = url.searchParams.get('sig');

    if (!HERO_ID_RE.test(heroId) || (!verifyHeroAssetToken(`hero:${heroId}`, exp, sig) && !verifyHeroAssetToken(heroId, exp, sig))) {
      sendJson(res, 403, { ok: false, error: 'Token HMAC inválido o expirado para activo 3D.' });
      return true;
    }
    const filePath = path.join(PRIVATE_HERO_ASSETS_DIR, `${heroId}.glb`);
    return streamPrivateGlb(req, res, filePath, PRIVATE_HERO_ASSETS_DIR, `${heroId}.glb`, sendJson);
  }

  // 2A. Weapon `.glb` token check (for BoneWeaponAttacher)
  if (pathname.startsWith('/api/assets/weapon-token/') && req.method === 'GET') {
    const weaponId = decodeURIComponent(pathname.slice('/api/assets/weapon-token/'.length));
    if (!HERO_ID_RE.test(weaponId)) {
      sendJson(res, 400, { ok: false, error: 'weaponId inválido' });
      return true;
    }
    const targetFile = path.join(PRIVATE_WEAPON_ASSETS_DIR, `${weaponId}.glb`);
    const exists = targetFile.startsWith(PRIVATE_WEAPON_ASSETS_DIR) && fs.existsSync(targetFile);
    if (!exists) {
      sendJson(res, 200, { ok: true, hasGlb: false, url: null });
      return true;
    }
    const { exp, sig } = signHeroAssetToken(`weapon:${weaponId}`, 120);
    sendJson(res, 200, {
      ok: true,
      hasGlb: true,
      url: `./api/assets/weapon/${encodeURIComponent(weaponId)}?exp=${exp}&sig=${sig}`,
      expiresAt: exp * 1000,
    });
    return true;
  }

  // 2B. Stream Weapon `.glb` strictly after verifying HMAC signature
  if (pathname.startsWith('/api/assets/weapon/') && (req.method === 'GET' || req.method === 'HEAD')) {
    const weaponId = decodeURIComponent(pathname.slice('/api/assets/weapon/'.length));
    const exp = url.searchParams.get('exp');
    const sig = url.searchParams.get('sig');

    if (!HERO_ID_RE.test(weaponId) || !verifyHeroAssetToken(`weapon:${weaponId}`, exp, sig)) {
      sendJson(res, 403, { ok: false, error: 'Token HMAC inválido o expirado para arma 3D.' });
      return true;
    }
    const filePath = path.join(PRIVATE_WEAPON_ASSETS_DIR, `${weaponId}.glb`);
    return streamPrivateGlb(req, res, filePath, PRIVATE_WEAPON_ASSETS_DIR, `${weaponId}.glb`, sendJson);
  }

  // 3A. Individual Per-Action Hero Animation Clips Manifest (`/api/assets/hero-clips/:heroId`)
  if (pathname.startsWith('/api/assets/hero-clips/') && req.method === 'GET') {
    const heroId = decodeURIComponent(pathname.slice('/api/assets/hero-clips/'.length));
    if (!HERO_ID_RE.test(heroId)) {
      sendJson(res, 400, { ok: false, error: 'heroId inválido' });
      return true;
    }
    const clipsDir = path.join(PRIVATE_HERO_ASSETS_DIR, heroId);
    if (!clipsDir.startsWith(PRIVATE_HERO_ASSETS_DIR) || !fs.existsSync(clipsDir)) {
      sendJson(res, 200, { ok: true, clips: [] });
      return true;
    }
    let files = [];
    try {
      files = (await fsp.readdir(clipsDir)).filter((f) => f.toLowerCase().endsWith('.glb'));
    } catch {
      files = [];
    }
    const clips = files.map((file) => {
      const clipName = path.basename(file, path.extname(file));
      const { exp, sig } = signHeroAssetToken(`clip:${heroId}:${clipName}`, 120);
      return {
        name: clipName,
        url: `./api/assets/hero-clip/${encodeURIComponent(heroId)}/${encodeURIComponent(clipName)}?exp=${exp}&sig=${sig}`,
      };
    });
    sendJson(res, 200, { ok: true, clips });
    return true;
  }

  // 3B. Stream Individual Per-Action `.glb` Clip (`/api/assets/hero-clip/:heroId/:clipName`)
  if (pathname.startsWith('/api/assets/hero-clip/') && (req.method === 'GET' || req.method === 'HEAD')) {
    const rest = pathname.slice('/api/assets/hero-clip/'.length).split('/');
    if (rest.length !== 2) {
      sendJson(res, 400, { ok: false, error: 'Ruta de clip inválida.' });
      return true;
    }
    const heroId = decodeURIComponent(rest[0]);
    const clipName = decodeURIComponent(rest[1]);
    const exp = url.searchParams.get('exp');
    const sig = url.searchParams.get('sig');

    if (!HERO_ID_RE.test(heroId) || !HERO_ID_RE.test(clipName) || !verifyHeroAssetToken(`clip:${heroId}:${clipName}`, exp, sig)) {
      sendJson(res, 403, { ok: false, error: 'Token HMAC inválido o expirado para clip de animación.' });
      return true;
    }
    const filePath = path.join(PRIVATE_HERO_ASSETS_DIR, heroId, `${clipName}.glb`);
    return streamPrivateGlb(req, res, filePath, PRIVATE_HERO_ASSETS_DIR, `${heroId}_${clipName}.glb`, sendJson);
  }

  // 4. Zero-404 Probe for Optional Hero Intro Cinematic (`/api/assets/hero-intro/:heroId`)
  if (pathname.startsWith('/api/assets/hero-intro/') && req.method === 'GET') {
    const heroId = decodeURIComponent(pathname.slice('/api/assets/hero-intro/'.length));
    if (!HERO_ID_RE.test(heroId)) {
      sendJson(res, 400, { ok: false, error: 'heroId inválido' });
      return true;
    }
    for (const ext of ['webm', 'mp4']) {
      const fname = `${heroId}_intro.${ext}`;
      const inDist = path.join(DIST_INTROS_DIR, fname);
      const inPub = path.join(PUBLIC_INTROS_DIR, fname);
      if (
        (inDist.startsWith(DIST_INTROS_DIR) && fs.existsSync(inDist)) ||
        (inPub.startsWith(PUBLIC_INTROS_DIR) && fs.existsSync(inPub))
      ) {
        sendJson(res, 200, {
          ok: true,
          hasIntro: true,
          url: `./assets/lords-battle/intros/${encodeURIComponent(fname)}`,
          format: ext,
        });
        return true;
      }
    }
    sendJson(res, 200, { ok: true, hasIntro: false, url: null });
    return true;
  }

  return false;
}
