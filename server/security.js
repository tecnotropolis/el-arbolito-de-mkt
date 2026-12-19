import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const PRIVATE_HERO_ASSETS_DIR = path.join(__dirname, 'private-assets', 'heroes');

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
  "script-src 'self' 'unsafe-inline' blob: https://www.gstatic.com",
  "worker-src 'self' blob:",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: blob: https:",
  "media-src 'self' data: blob: https:",
  "connect-src 'self' blob: data: https://mi-arbol-de-navidad.up.railway.app wss://mi-arbol-de-navidad.up.railway.app ws://localhost:* ws://127.0.0.1:* http://localhost:* http://127.0.0.1:* https://www.gstatic.com",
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
const HERO_ID_RE = /^[a-z0-9_-]{2,48}$/i;

export function signHeroAssetToken(heroId, ttlSec = 120) {
  const exp = Math.floor(Date.now() / 1000) + ttlSec;
  const sig = crypto
    .createHmac('sha256', ASSET_HMAC_SECRET)
    .update(`${heroId}:${exp}`)
    .digest('hex');
  return { exp, sig };
}

export function verifyHeroAssetToken(heroId, expStr, sigStr) {
  if (!HERO_ID_RE.test(heroId)) return false;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return false;
  if (typeof sigStr !== 'string' || sigStr.length !== 64) return false;
  const expected = crypto
    .createHmac('sha256', ASSET_HMAC_SECRET)
    .update(`${heroId}:${exp}`)
    .digest('hex');
  try {
    return crypto.timingSafeEqual(Buffer.from(sigStr, 'utf8'), Buffer.from(expected, 'utf8'));
  } catch {
    return false;
  }
}

export async function handleHeroAssetRoutes(req, res, url, sendJson) {
  const pathname = url.pathname;

  // 1. Issue short-lived HMAC-signed URL only if the private `.glb` exists on disk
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
    const { exp, sig } = signHeroAssetToken(heroId, 120);
    sendJson(res, 200, {
      ok: true,
      hasGlb: true,
      url: `./api/assets/hero/${encodeURIComponent(heroId)}?exp=${exp}&sig=${sig}`,
      expiresAt: exp * 1000,
    });
    return true;
  }

  // 2. Stream `.glb` strictly after verifying HMAC signature & expiration
  if (pathname.startsWith('/api/assets/hero/') && (req.method === 'GET' || req.method === 'HEAD')) {
    const heroId = decodeURIComponent(pathname.slice('/api/assets/hero/'.length));
    const exp = url.searchParams.get('exp');
    const sig = url.searchParams.get('sig');

    if (!verifyHeroAssetToken(heroId, exp, sig)) {
      sendJson(res, 403, { ok: false, error: 'Token HMAC inválido o expirado para activo 3D.' });
      return true;
    }

    const filePath = path.join(PRIVATE_HERO_ASSETS_DIR, `${heroId}.glb`);
    if (!filePath.startsWith(PRIVATE_HERO_ASSETS_DIR)) {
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
      'Content-Disposition': `inline; filename="${heroId}.glb"`,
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

  return false;
}
