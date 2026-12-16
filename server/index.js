import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const MAX_BODY_BYTES = 6 * 1024 * 1024; // 6 MB safe cap for gift media payloads
const DRIVE_WEBHOOK_URL = (process.env.DRIVE_WEBHOOK_URL || '').trim();

// Prefer Railway persistent volume at /data if mounted, otherwise local server/data
const DATA_DIR = fs.existsSync('/data') ? '/data' : path.join(ROOT_DIR, 'server', 'data');
const DB_PATH = path.join(DATA_DIR, 'arbolito-db.json');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4',
  '.txt': 'text/plain; charset=utf-8',
};

// Crash immunity — log safely and keep serving in real time
process.on('uncaughtException', (err) => {
  console.error('[server] uncaughtException (recovered):', err?.message || err);
});
process.on('unhandledRejection', (reason) => {
  console.error('[server] unhandledRejection (recovered):', reason);
});

const startedAt = Date.now();
const sseClients = new Set();

let dbState = {
  version: 1,
  updatedAt: new Date().toISOString(),
  community: null,
  users: [],
};

let persistQueue = Promise.resolve();

async function ensureDataDir() {
  try {
    await fsp.mkdir(DATA_DIR, { recursive: true });
  } catch (err) {
    console.warn('[server] Could not create data dir:', err?.message);
  }
}

async function loadInitialDb() {
  await ensureDataDir();
  try {
    const raw = await fsp.readFile(DB_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      dbState = {
        version: Number(parsed.version) || 1,
        updatedAt: parsed.updatedAt || new Date().toISOString(),
        community: parsed.community || null,
        users: Array.isArray(parsed.users) ? parsed.users : [],
      };
    }
    console.log(`[server] Loaded DB from ${DB_PATH} (v${dbState.version})`);
  } catch {
    // Seed from repo's initial server/data/arbolito-db.json if /data is brand new
    const seedPath = path.join(ROOT_DIR, 'server', 'data', 'arbolito-db.json');
    try {
      if (seedPath !== DB_PATH && fs.existsSync(seedPath)) {
        const rawSeed = await fsp.readFile(seedPath, 'utf8');
        const parsedSeed = JSON.parse(rawSeed);
        dbState = {
          version: Number(parsedSeed.version) || 1,
          updatedAt: parsedSeed.updatedAt || new Date().toISOString(),
          community: parsedSeed.community || null,
          users: Array.isArray(parsedSeed.users) ? parsedSeed.users : [],
        };
      }
    } catch {
      // keep clean empty default
    }
    await persistDbAtomic();
    console.log(`[server] Initialized fresh DB at ${DB_PATH}`);
  }
}

function persistDbAtomic() {
  const snapshot = JSON.stringify(dbState, null, 2);
  persistQueue = persistQueue
    .then(async () => {
      await ensureDataDir();
      const tmpPath = `${DB_PATH}.${process.pid}.${Date.now()}.tmp`;
      await fsp.writeFile(tmpPath, snapshot, 'utf8');
      await fsp.rename(tmpPath, DB_PATH);
    })
    .catch((err) => {
      console.error('[server] Atomic persist failed:', err?.message);
    });
  return persistQueue;
}

function mirrorToGoogleDriveAsync(payload) {
  if (!DRIVE_WEBHOOK_URL) return;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  fetch(DRIVE_WEBHOOK_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      action: 'sync',
      source: 'realtime-server',
      updatedAt: dbState.updatedAt,
      ...payload,
    }),
    signal: controller.signal,
  })
    .catch((err) => {
      console.warn('[server] Drive webhook mirror warning:', err?.message);
    })
    .finally(() => clearTimeout(timeout));
}

function broadcastEvent(eventName, data) {
  const frame = `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(frame);
    } catch {
      sseClients.delete(res);
    }
  }
}

// Keep SSE connections alive across proxies/CDNs
const heartbeatTimer = setInterval(() => {
  const payload = JSON.stringify({ online: sseClients.size, ts: Date.now() });
  const frame = `event: ping\ndata: ${payload}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(frame);
    } catch {
      sseClients.delete(res);
    }
  }
}, 20000);
heartbeatTimer.unref?.();

function sendJson(res, status, data, extraHeaders = {}) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store, no-cache, must-revalidate',
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders,
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(Object.assign(new Error('Payload too large'), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(Object.assign(new Error('Invalid JSON'), { statusCode: 400 }));
      }
    });
    req.on('error', (err) => reject(err));
  });
}

function mergeParticipants(existing = [], incoming = []) {
  const byId = new Map();
  for (const p of existing) {
    if (p && p.id) byId.set(p.id, p);
  }
  for (const p of incoming) {
    if (p && p.id) {
      byId.set(p.id, p);
    }
  }
  return Array.from(byId.values());
}

function mergeRequests(existing = [], incoming = []) {
  const byId = new Map();
  for (const r of existing) {
    if (r && r.id) byId.set(r.id, r);
  }
  for (const r of incoming) {
    if (r && r.id) byId.set(r.id, r);
  }
  return Array.from(byId.values())
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
    .slice(0, 120);
}

function buildUsersCsv() {
  const header = 'id,nombre,correo,nombre_arbol,creado_en';
  const rows = (dbState.users || []).map((u) => {
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    return [esc(u.id), esc(u.name), esc(u.email), esc(u.treeName), esc(u.createdAt)].join(',');
  });
  return [header, ...rows].join('\n') + '\n';
}

async function handleApi(req, res, url) {
  const pathname = url.pathname;

  // Always-on healthcheck endpoint for Railway & uptime monitors
  if (pathname === '/api/health' && (req.method === 'GET' || req.method === 'HEAD')) {
    const payload = {
      status: 'ok',
      service: 'mi-arbol-de-navidad',
      uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
      onlineClients: sseClients.size,
      version: dbState.version,
      storage: DATA_DIR === '/data' ? 'persistent-volume' : 'local-disk',
      driveMirrorConfigured: Boolean(DRIVE_WEBHOOK_URL),
      ts: new Date().toISOString(),
    };
    if (req.method === 'HEAD') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end();
      return;
    }
    sendJson(res, 200, payload);
    return;
  }

  // Real-time Server-Sent Events stream
  if (pathname === '/api/events' && req.method === 'GET') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.flushHeaders?.();
    sseClients.add(res);

    res.write(
      `event: connected\ndata: ${JSON.stringify({
        onlineClients: sseClients.size,
        version: dbState.version,
        updatedAt: dbState.updatedAt,
      })}\n\n`
    );
    broadcastEvent('presence', { onlineClients: sseClients.size });

    req.on('close', () => {
      sseClients.delete(res);
      broadcastEvent('presence', { onlineClients: sseClients.size });
    });
    return;
  }

  // Pull current real-time state
  if (pathname === '/api/state' && req.method === 'GET') {
    sendJson(res, 200, {
      ok: true,
      version: dbState.version,
      updatedAt: dbState.updatedAt,
      onlineClients: Math.max(1, sseClients.size),
      community: dbState.community,
      usersCount: dbState.users.length,
    });
    return;
  }

  // Push real-time state mutation (community, gifts, swaps, decorations, or user registration)
  if (pathname === '/api/sync' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      let changed = false;

      if (body.community && typeof body.community === 'object') {
        const prev = dbState.community || { participants: [], requests: [] };
        const nextParticipants = Array.isArray(body.community.participants)
          ? mergeParticipants(prev.participants, body.community.participants)
          : prev.participants;
        const nextRequests = Array.isArray(body.community.requests)
          ? mergeRequests(prev.requests, body.community.requests)
          : prev.requests;

        dbState.community = {
          participants: nextParticipants,
          requests: nextRequests,
        };
        changed = true;
      }

      if (body.user && typeof body.user === 'object' && body.user.email) {
        const cleanEmail = String(body.user.email).trim().toLowerCase();
        const exists = dbState.users.find((u) => u.email === cleanEmail);
        const safeUser = {
          id: String(body.user.id || `usr-${Date.now()}`),
          name: String(body.user.name || 'Participante').slice(0, 60),
          email: cleanEmail.slice(0, 120),
          treeName: String(body.user.treeName || `El Arbolito de Navidad de ${body.user.name || 'Amigo'}`).slice(0, 90),
          createdAt: body.user.createdAt || new Date().toISOString(),
        };
        if (exists) {
          Object.assign(exists, safeUser);
        } else {
          dbState.users.push(safeUser);
        }
        changed = true;
      }

      if (changed) {
        dbState.version = (dbState.version || 1) + 1;
        dbState.updatedAt = new Date().toISOString();
        await persistDbAtomic();

        broadcastEvent('state_update', {
          version: dbState.version,
          updatedAt: dbState.updatedAt,
          onlineClients: Math.max(1, sseClients.size),
          senderId: body.clientId || null,
          community: dbState.community,
        });

        mirrorToGoogleDriveAsync({
          version: dbState.version,
          community: dbState.community,
          users: dbState.users,
        });
      }

      sendJson(res, 200, {
        ok: true,
        version: dbState.version,
        updatedAt: dbState.updatedAt,
        onlineClients: Math.max(1, sseClients.size),
      });
    } catch (err) {
      sendJson(res, err?.statusCode || 500, { ok: false, error: err?.message || 'Sync error' });
    }
    return;
  }

  // Export endpoints for Google Drive backup / auditing
  if (pathname === '/api/export/db.json' && req.method === 'GET') {
    sendJson(res, 200, dbState);
    return;
  }

  if (pathname === '/api/export/usuarios.csv' && req.method === 'GET') {
    res.writeHead(200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="usuarios-registrados.csv"',
      'Cache-Control': 'no-store',
    });
    res.end(buildUsersCsv());
    return;
  }

  sendJson(res, 404, { ok: false, error: 'Endpoint not found' });
}

async function serveStatic(req, res, url) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Method Not Allowed');
    return;
  }

  let decodedPath;
  try {
    decodedPath = decodeURIComponent(url.pathname);
  } catch {
    res.writeHead(400);
    res.end('Bad Request');
    return;
  }

  if (decodedPath === '/' || decodedPath === '') {
    decodedPath = '/index.html';
  }

  // Strict path-traversal protection
  const normalized = path.normalize(decodedPath).replace(/^(\.\.[/\\])+/, '');
  let filePath = path.join(DIST_DIR, normalized);
  if (!filePath.startsWith(DIST_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  let stat;
  try {
    stat = await fsp.stat(filePath);
    if (stat.isDirectory()) {
      filePath = path.join(filePath, 'index.html');
      stat = await fsp.stat(filePath);
    }
  } catch {
    // SPA fallback to index.html for clean client routes
    filePath = path.join(DIST_DIR, 'index.html');
    try {
      stat = await fsp.stat(filePath);
    } catch {
      res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Build not ready — dist/index.html missing');
      return;
    }
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';

  // Hashed Vite assets get immutable caching; HTML/SW/manifest stay always fresh
  let cacheControl = 'public, max-age=3600';
  if (filePath.includes(`${path.sep}assets${path.sep}`)) {
    cacheControl = 'public, max-age=31536000, immutable';
  } else if (ext === '.html' || path.basename(filePath) === 'sw.js' || ext === '.webmanifest') {
    cacheControl = 'no-cache, no-store, must-revalidate';
  }

  res.writeHead(200, {
    'Content-Type': contentType,
    'Content-Length': stat.size,
    'Cache-Control': cacheControl,
    'X-Content-Type-Options': 'nosniff',
  });

  if (req.method === 'HEAD') {
    res.end();
    return;
  }

  const stream = fs.createReadStream(filePath);
  stream.on('error', (err) => {
    console.error('[server] Stream error:', err?.message);
    if (!res.headersSent) {
      res.writeHead(500);
    }
    res.end();
  });
  stream.pipe(res);
}

const server = http.createServer(async (req, res) => {
  try {
    const host = req.headers.host || `localhost:${PORT}`;
    const url = new URL(req.url || '/', `http://${host}`);

    if (url.pathname.startsWith('/api/')) {
      await handleApi(req, res, url);
      return;
    }
    await serveStatic(req, res, url);
  } catch (err) {
    console.error('[server] Request error:', err?.message || err);
    if (!res.headersSent) {
      sendJson(res, 500, { ok: false, error: 'Internal server error' });
    }
  }
});

// Proper keep-alive timeouts for Railway edge proxy
server.keepAliveTimeout = 65000;
server.headersTimeout = 66000;

await loadInitialDb();

server.listen(PORT, HOST, () => {
  console.log(`[server] Mi Árbol de Navidad realtime server listening on http://${HOST}:${PORT}`);
});

function gracefulShutdown(signal) {
  console.log(`[server] Received ${signal}, draining connections gracefully...`);
  clearInterval(heartbeatTimer);
  for (const res of sseClients) {
    try {
      res.end();
    } catch {
      // ignore
    }
  }
  sseClients.clear();
  server.close(() => {
    persistQueue.finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(0), 8000).unref?.();
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
