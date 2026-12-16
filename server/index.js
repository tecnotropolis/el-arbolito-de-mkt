import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');

function computeAppBuildVersion() {
  try {
    const indexPath = path.join(DIST_DIR, 'index.html');
    if (fs.existsSync(indexPath)) {
      const content = fs.readFileSync(indexPath);
      return `v-${crypto.createHash('sha256').update(content).digest('hex').slice(0, 12)}`;
    }
  } catch {
    // fallback below
  }
  return `v-${Date.now().toString(36)}`;
}

const APP_BUILD_VERSION = (process.env.APP_BUILD_VERSION || '').trim() || computeAppBuildVersion();

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const MAX_BODY_BYTES = 6 * 1024 * 1024;
const DRIVE_WEBHOOK_URL = (process.env.DRIVE_WEBHOOK_URL || '').trim();

// Public Christmas Reveal: December 25, 2026 at 10:00 AM Venezuela Time (UTC-4)
const PUBLIC_REVEAL_ISO = '2026-12-25T10:00:00-04:00';
const PUBLIC_REVEAL_MS = Date.parse(PUBLIC_REVEAL_ISO);

const WELCOME_HEARTS = 50;
const MAX_GIFTS_SENT_PER_USER = 5;
const KRAMPUS_PRICE = 200;
const SUPER_KRAMPUS_PRICE = 500;

// Stealth Admin configuration: ONLY exclusive owner account (never exposed to other users)
const ADMIN_EMAILS = new Set(
  (
    process.env.ADMIN_EMAILS ||
    'genrenciamercadeo.vipphone@gmail.com,gerenciamercadeo.vipphone@gmail.com'
  )
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
);
const ADMIN_NAMES = new Set(['marlitosea']);

const BARE_TREE_CONFIG = {
  glaze: 'snow_white',
  topper: 'none',
  lights: 'none',
  baubles: 'none',
  atmosphere: 'sunset_snow',
  snowEnabled: true,
};

const DATA_DIR = process.env.DATA_DIR || (fs.existsSync('/data') ? '/data' : path.join(ROOT_DIR, 'server', 'data'));
const DB_PATH = path.join(DATA_DIR, 'arbolito-db-prod-v3.json');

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

process.on('uncaughtException', (err) => {
  console.error('[server] uncaughtException (recovered):', err?.message || err);
});
process.on('unhandledRejection', (reason) => {
  console.error('[server] unhandledRejection (recovered):', reason);
});

const startedAt = Date.now();
const sseClients = new Set();

/**
 * Clean production database — starts strictly at ZERO participants, ZERO gifts, ZERO chat!
 */
let dbState = {
  schemaVersion: 3,
  version: 1,
  updatedAt: new Date().toISOString(),
  participants: [],
  chat: [],
  krampusLog: [],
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
    if (parsed && parsed.schemaVersion === 3 && Array.isArray(parsed.participants)) {
      dbState = {
        schemaVersion: 3,
        version: Number(parsed.version) || 1,
        updatedAt: parsed.updatedAt || new Date().toISOString(),
        participants: parsed.participants.map((p) => ({
          ...p,
          role: isEmailAdmin(p.email) ? 'admin' : 'member',
          giftsSentCount: Number(p.giftsSentCount) || 0,
          usedSuperKrampus: Boolean(p.usedSuperKrampus),
        })),
        chat: Array.isArray(parsed.chat) ? parsed.chat : [],
        krampusLog: Array.isArray(parsed.krampusLog) ? parsed.krampusLog : [],
      };
      console.log(`[server] Loaded clean production DB v3 (${dbState.participants.length} participants)`);
      return;
    }
  } catch {
    // Fresh clean DB
  }
  await persistDbAtomic();
  console.log(`[server] Initialized brand-new empty production DB v3 at ${DB_PATH}`);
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

function mirrorToGoogleDriveAsync() {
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
      version: dbState.version,
      participantsCount: dbState.participants.length,
      users: dbState.participants.map((p) => ({
        id: p.id,
        name: p.name,
        email: p.email,
        role: p.role || 'member',
        banned: Boolean(p.banned),
        treeName: p.treeName,
        hearts: p.hearts,
        giftsCount: p.gifts.length,
        createdAt: p.createdAt,
      })),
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

const heartbeatTimer = setInterval(() => {
  const frame = `event: ping\ndata: ${JSON.stringify({ online: sseClients.size, ts: Date.now() })}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(frame);
    } catch {
      sseClients.delete(res);
    }
  }
}, 20000);
heartbeatTimer.unref?.();

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store, no-cache, must-revalidate',
    'X-Content-Type-Options': 'nosniff',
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
        reject(Object.assign(new Error('Payload demasiado grande'), { statusCode: 413 }));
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
        reject(Object.assign(new Error('JSON inválido'), { statusCode: 400 }));
      }
    });
    req.on('error', (err) => reject(err));
  });
}

function getGiftHeartValue(gift) {
  if (gift?.size === 'large') return 20;
  if (gift?.size === 'small') return 10;
  return gift?.shape === 'tall' || gift?.shape === 'hatbox' ? 20 : 10;
}

function isEmailAdmin(email) {
  return ADMIN_EMAILS.has(String(email || '').trim().toLowerCase());
}

function isUserAdmin(participant) {
  return Boolean(participant && !participant.banned && isEmailAdmin(participant.email));
}

/**
 * STRICT SERVER-SIDE PRIVACY, ANONYMITY & STEALTH ADMIN SANITIZER:
 * - Exclusive Stealth Admin (genrenciamercadeo.vipphone@gmail.com / gerenciamercadeo.vipphone@gmail.com):
 *   full visibility to inspect ALL gifts (content + sender) for community safety/moderation,
 *   while NEVER exposing their admin status to any other participant!
 * - Own tree (viewerId === participant.id): owner ALWAYS sees content AND who sent it.
 * - Visitor BEFORE Dec 25 10:00 AM VET: 100% locked (NO content, NO sender).
 * - Visitor ON/AFTER Dec 25 10:00 AM VET: content unlocked, SENDER PERMANENTLY HIDDEN!
 */
function sanitizeGiftForViewer(gift, idx, { isOwnTree, isAdmin, isPublicRevealOpen }) {
  const base = {
    id: gift.id,
    shape: gift.shape || 'cube',
    material: gift.material || 'matte',
    color: gift.color || 'ivory',
    ribbon: gift.ribbon || 'charcoal',
    size: gift.size || 'small',
    createdAt: gift.createdAt,
    reactions: gift.reactions || {},
    anonymousIndex: idx + 1,
    stolenByKrampus: Boolean(gift.stolenByKrampus),
    stolenBySuperKrampus: Boolean(gift.stolenBySuperKrampus),
    krampusSenderName: gift.krampusSenderName || null,
    stolenFromName: gift.stolenFromName || null,
  };

  if (isOwnTree || isAdmin) {
    return {
      ...base,
      sender: gift.sender || 'Amigo Secreto',
      category: gift.category || 'gratitude',
      message: gift.message || '',
      attachments: Array.isArray(gift.attachments) ? gift.attachments : [],
      isLocked: false,
      senderHidden: false,
      adminView: isAdmin && !isOwnTree,
    };
  }

  if (isPublicRevealOpen) {
    return {
      ...base,
      sender: 'Regalo anónimo',
      category: gift.category || 'gratitude',
      message: gift.message || '',
      attachments: Array.isArray(gift.attachments) ? gift.attachments : [],
      isLocked: false,
      senderHidden: true,
    };
  }

  return {
    ...base,
    sender: null,
    category: null,
    message: null,
    attachments: [],
    isLocked: true,
    senderHidden: true,
  };
}

function buildSanitizedSnapshot(viewerId) {
  const isPublicRevealOpen = Date.now() >= PUBLIC_REVEAL_MS;
  const viewer = viewerId ? dbState.participants.find((p) => p.id === viewerId) : null;
  const isLoggedIn = Boolean(viewer && !viewer.banned);
  const isAdmin = isUserAdmin(viewer);

  // Regular members & guests only see active (non-banned) participants; Admin sees everyone including banned
  const visibleList = isAdmin
    ? dbState.participants
    : dbState.participants.filter((p) => !p.banned);

  const participants = visibleList.map((p) => {
    const isOwnTree = Boolean(isLoggedIn && p.id === viewer.id);
    const pIsAdmin = isUserAdmin(p);
    const sentCount = Number(p.giftsSentCount) || 0;
    return {
      id: p.id,
      name: p.name,
      // 100% STEALTH: non-admins ALWAYS see 'member' for everyone so nobody knows who is Admin!
      role: isAdmin ? (pIsAdmin ? 'admin' : 'member') : 'member',
      banned: Boolean(p.banned),
      banReason: isAdmin ? p.banReason || '' : undefined,
      email: isAdmin || isOwnTree ? p.email : undefined,
      treeName: p.treeName,
      treeConfig: { ...BARE_TREE_CONFIG, ...(p.treeConfig || {}) },
      giftsCount: p.gifts.length,
      gifts: p.gifts.map((g, idx) =>
        sanitizeGiftForViewer(g, idx, {
          isOwnTree,
          isAdmin,
          // Guests without login can NEVER open gift contents — ONLY admire the 3D tree & wrapped gift boxes!
          isPublicRevealOpen: isLoggedIn && isPublicRevealOpen,
        })
      ),
      online: !p.banned,
      createdAt: p.createdAt,
      ...(isOwnTree || isAdmin
        ? {
            hearts: Number(p.hearts) || 0,
            heartsHistory: Array.isArray(p.heartsHistory) ? p.heartsHistory : [],
            usedKrampus: Boolean(p.usedKrampus),
            usedSuperKrampus: Boolean(p.usedSuperKrampus),
            giftsSentCount: sentCount,
            giftsRemaining: Math.max(0, MAX_GIFTS_SENT_PER_USER - sentCount),
          }
        : {}),
    };
  });

  // Guests without login CANNOT read Group Chat or Krampus Log!
  const sanitizedChat = isLoggedIn
    ? dbState.chat.slice(0, 120).map((m) => ({
        ...m,
        authorRole: 'member',
      }))
    : [];

  return {
    ok: true,
    version: dbState.version,
    appVersion: APP_BUILD_VERSION,
    updatedAt: dbState.updatedAt,
    serverNow: new Date().toISOString(),
    revealAt: PUBLIC_REVEAL_ISO,
    isPublicRevealOpen,
    maxGiftsPerUser: MAX_GIFTS_SENT_PER_USER,
    onlineClients: Math.max(1, sseClients.size),
    viewerBanned: Boolean(viewer?.banned),
    viewerRole: isAdmin ? 'admin' : isLoggedIn ? 'member' : 'guest',
    participants,
    chat: sanitizedChat,
    krampusLog: isLoggedIn ? (dbState.krampusLog || []).slice(0, 60) : [],
  };
}

function buildUsersCsv() {
  const header = 'id,nombre,correo,rol,baneado,nombre_arbol,corazones,regalos,uso_krampus,creado_en';
  const rows = dbState.participants.map((u) => {
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    return [
      esc(u.id),
      esc(u.name),
      esc(u.email),
      esc(u.role || 'member'),
      esc(u.banned ? 'si' : 'no'),
      esc(u.treeName),
      esc(u.hearts),
      esc(u.gifts.length),
      esc(u.usedKrampus ? 'si' : 'no'),
      esc(u.createdAt),
    ].join(',');
  });
  return [header, ...rows].join('\n') + '\n';
}

function notifyAllClients(reason, extra = {}) {
  dbState.version += 1;
  dbState.updatedAt = new Date().toISOString();
  persistDbAtomic();
  mirrorToGoogleDriveAsync();
  broadcastEvent('state_changed', {
    reason,
    version: dbState.version,
    appVersion: APP_BUILD_VERSION,
    updatedAt: dbState.updatedAt,
    onlineClients: Math.max(1, sseClients.size),
    ...extra,
  });
}

async function handleApi(req, res, url) {
  const pathname = url.pathname;

  // 1. Always-on healthcheck
  if (pathname === '/api/health' && (req.method === 'GET' || req.method === 'HEAD')) {
    const payload = {
      status: 'ok',
      service: 'mi-arbol-de-navidad',
      appVersion: APP_BUILD_VERSION,
      uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
      onlineClients: sseClients.size,
      participantsCount: dbState.participants.filter((p) => !p.banned).length,
      chatCount: dbState.chat.length,
      revealAt: PUBLIC_REVEAL_ISO,
      isPublicRevealOpen: Date.now() >= PUBLIC_REVEAL_MS,
      version: dbState.version,
      storage: DATA_DIR === '/data' ? 'persistent-volume' : 'local-disk',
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

  // 1B. Lightweight build version check for instant Web + Mobile auto-updates
  if (pathname === '/api/version' && req.method === 'GET') {
    sendJson(res, 200, {
      ok: true,
      appVersion: APP_BUILD_VERSION,
      onlineClients: sseClients.size,
      ts: new Date().toISOString(),
    });
    return;
  }

  // 1C. Admin-only real-time broadcast refresh to sync all connected users at once
  if (pathname === '/api/admin/broadcast-refresh' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const admin = dbState.participants.find((p) => p.id === body.adminId);
      if (!isUserAdmin(admin)) {
        return sendJson(res, 403, { ok: false, error: 'Solo el administrador puede enviar actualizaciones globales.' });
      }
      const message = String(
        body.message || '✨ ¡Nueva integración lista! Actualizando la app para todo el equipo...'
      ).slice(0, 200);
      broadcastEvent('app_refresh', {
        appVersion: APP_BUILD_VERSION,
        message,
        ts: new Date().toISOString(),
      });
      sendJson(res, 200, {
        ok: true,
        notifiedClients: sseClients.size,
        appVersion: APP_BUILD_VERSION,
      });
    } catch (err) {
      sendJson(res, err?.statusCode || 500, { ok: false, error: err?.message || 'Error al enviar actualización' });
    }
    return;
  }

  // 2. Real-time Server-Sent Events stream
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
        appVersion: APP_BUILD_VERSION,
        revealAt: PUBLIC_REVEAL_ISO,
        isPublicRevealOpen: Date.now() >= PUBLIC_REVEAL_MS,
      })}\n\n`
    );
    broadcastEvent('presence', { onlineClients: sseClients.size });

    req.on('close', () => {
      sseClients.delete(res);
      broadcastEvent('presence', { onlineClients: sseClients.size });
    });
    return;
  }

  // 3. Get sanitized state for current viewer (strict anonymity + admin privileges!)
  if (pathname === '/api/state' && req.method === 'GET') {
    const viewerId = (url.searchParams.get('viewerId') || '').trim();
    sendJson(res, 200, buildSanitizedSnapshot(viewerId));
    return;
  }

  // 4. Register new participant (+50 ❤️ welcome bonus, bare tree, requires accepting Condiciones!)
  if (pathname === '/api/register' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const cleanName = String(body.name || '').trim().slice(0, 48);
      const cleanEmail = String(body.email || '').trim().toLowerCase().slice(0, 120);
      const passHash = String(body.passHash || '').trim();
      const acceptedTerms = Boolean(body.acceptedTerms);
      const adminCode = String(body.adminCode || '').trim();

      if (cleanName.length < 2) return sendJson(res, 400, { ok: false, error: 'Escribe tu nombre (mínimo 2 letras).' });
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        return sendJson(res, 400, { ok: false, error: 'Ingresa un correo electrónico válido.' });
      }
      if (passHash.length < 6) return sendJson(res, 400, { ok: false, error: 'Clave inválida.' });
      if (!acceptedTerms) {
        return sendJson(res, 400, {
          ok: false,
          error: 'Debes aceptar las Condiciones de Participación y Convivencia para unirte.',
        });
      }

      if (dbState.participants.some((p) => p.email === cleanEmail)) {
        return sendJson(res, 409, { ok: false, error: 'Ese correo ya está registrado. Prueba en "Ya tengo cuenta".' });
      }

      const isAdmin = isEmailAdmin(cleanEmail);
      const nowIso = new Date().toISOString();
      const participant = {
        id: `usr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: cleanName,
        email: cleanEmail,
        passHash,
        role: isAdmin ? 'admin' : 'member',
        banned: false,
        banReason: '',
        acceptedTermsAt: nowIso,
        treeName: `El Arbolito de Navidad de ${cleanName}`,
        treeConfig: { ...BARE_TREE_CONFIG },
        gifts: [],
        hearts: WELCOME_HEARTS,
        heartsHistory: [
          {
            id: `h-welcome-${Date.now()}`,
            delta: WELCOME_HEARTS,
            label: 'Bono de bienvenida por registrarte 🎄',
            createdAt: nowIso,
          },
        ],
        usedKrampus: false,
        createdAt: nowIso,
      };

      dbState.participants.push(participant);
      notifyAllClients('participant_joined', { participantId: participant.id, name: participant.name });

      sendJson(res, 200, {
        ok: true,
        user: {
          id: participant.id,
          name: participant.name,
          email: participant.email,
          role: participant.role,
          treeName: participant.treeName,
          hearts: participant.hearts,
          usedKrampus: false,
          createdAt: participant.createdAt,
        },
        snapshot: buildSanitizedSnapshot(participant.id),
      });
    } catch (err) {
      sendJson(res, err?.statusCode || 500, { ok: false, error: err?.message || 'Error al registrar' });
    }
    return;
  }

  // 5. Login existing participant across any device (blocks banned participants!)
  if (pathname === '/api/login' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const cleanEmail = String(body.email || '').trim().toLowerCase();
      const passHash = String(body.passHash || '').trim();

      const participant = dbState.participants.find((p) => p.email === cleanEmail);
      if (!participant) {
        return sendJson(res, 404, {
          ok: false,
          error: 'No encontramos ese correo. Crea tu árbol en "Crear mi árbol" y recibe 50 ❤️.',
        });
      }
      if (participant.passHash !== passHash) {
        return sendJson(res, 401, { ok: false, error: 'Clave incorrecta. Intenta de nuevo.' });
      }
      if (participant.banned) {
        return sendJson(res, 403, {
          ok: false,
          error: `Tu cuenta fue suspendida por incumplir las normas de convivencia.${participant.banReason ? ` Motivo: ${participant.banReason}` : ''}`,
        });
      }

      const expectedRole = isEmailAdmin(cleanEmail) ? 'admin' : 'member';
      if (participant.role !== expectedRole) {
        participant.role = expectedRole;
        persistDbAtomic();
      }

      sendJson(res, 200, {
        ok: true,
        user: {
          id: participant.id,
          name: participant.name,
          email: participant.email,
          role: expectedRole,
          treeName: participant.treeName,
          hearts: participant.hearts,
          usedKrampus: Boolean(participant.usedKrampus),
          createdAt: participant.createdAt,
        },
        snapshot: buildSanitizedSnapshot(participant.id),
      });
    } catch (err) {
      sendJson(res, err?.statusCode || 500, { ok: false, error: err?.message || 'Error al ingresar' });
    }
    return;
  }

  // 6. Public code unlock disabled — Admin role is exclusively bound to owner email
  if (pathname === '/api/admin/unlock' && req.method === 'POST') {
    sendJson(res, 403, { ok: false, error: 'Acceso no autorizado.' });
    return;
  }

  // 7. Admin: Ban or Unban a participant
  if (pathname === '/api/admin/ban' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const admin = dbState.participants.find((p) => p.id === body.adminId);
      if (!isUserAdmin(admin)) {
        return sendJson(res, 403, { ok: false, error: 'Requiere rol de Administrador.' });
      }
      const target = dbState.participants.find((p) => p.id === body.targetId);
      if (!target) return sendJson(res, 404, { ok: false, error: 'Participante no encontrado.' });
      if (target.id === admin.id) {
        return sendJson(res, 400, { ok: false, error: 'No puedes banearte a ti mismo.' });
      }

      target.banned = Boolean(body.banned);
      target.banReason = target.banned
        ? String(body.reason || 'Incumplimiento de las normas de amabilidad y convivencia.').slice(0, 180)
        : '';

      if (target.banned) {
        dbState.chat.unshift({
          id: `chat-mod-${Date.now()}`,
          type: 'moderation',
          authorId: admin.id,
          authorName: 'Administración',
          text: `🛡️ El participante ${target.name} fue suspendido por el administrador para cuidar el ambiente amable del equipo.`,
          createdAt: new Date().toISOString(),
        });
      }

      notifyAllClients('participant_moderation', { targetId: target.id, banned: target.banned });
      sendJson(res, 200, { ok: true, snapshot: buildSanitizedSnapshot(admin.id) });
    } catch (err) {
      sendJson(res, err?.statusCode || 500, { ok: false, error: err?.message || 'Error al moderar' });
    }
    return;
  }

  // 8. Admin: Delete an inappropriate gift from any tree
  if (pathname === '/api/admin/delete-gift' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const admin = dbState.participants.find((p) => p.id === body.adminId);
      if (!isUserAdmin(admin)) return sendJson(res, 403, { ok: false, error: 'Requiere rol de Administrador.' });
      const target = dbState.participants.find((p) => p.id === body.targetId);
      if (!target) return sendJson(res, 404, { ok: false, error: 'Árbol no encontrado.' });
      const before = target.gifts.length;
      target.gifts = target.gifts.filter((g) => g.id !== body.giftId);
      if (target.gifts.length === before) return sendJson(res, 404, { ok: false, error: 'Regalo no encontrado.' });
      notifyAllClients('admin_gift_deleted', { targetId: target.id, giftId: body.giftId });
      sendJson(res, 200, { ok: true, snapshot: buildSanitizedSnapshot(admin.id) });
    } catch (err) {
      sendJson(res, err?.statusCode || 500, { ok: false, error: err?.message || 'Error al eliminar regalo' });
    }
    return;
  }

  // 9. Admin: Delete an inappropriate chat message
  if (pathname === '/api/admin/delete-chat' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const admin = dbState.participants.find((p) => p.id === body.adminId);
      if (!isUserAdmin(admin)) return sendJson(res, 403, { ok: false, error: 'Requiere rol de Administrador.' });
      dbState.chat = dbState.chat.filter((m) => m.id !== body.chatId);
      notifyAllClients('admin_chat_deleted', { chatId: body.chatId });
      sendJson(res, 200, { ok: true, snapshot: buildSanitizedSnapshot(admin.id) });
    } catch (err) {
      sendJson(res, err?.statusCode || 500, { ok: false, error: err?.message || 'Error al eliminar mensaje' });
    }
    return;
  }

  // 10. Update own tree decorations (requires active non-banned registered owner)
  if (pathname === '/api/tree' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const owner = dbState.participants.find((p) => p.id === body.ownerId);
      if (!owner) return sendJson(res, 401, { ok: false, error: 'Debes registrarte para decorar tu árbol.' });
      if (owner.banned) return sendJson(res, 403, { ok: false, error: 'Cuenta suspendida por el administrador.' });

      const cfg = body.treeConfig || {};
      owner.treeConfig = {
        ...owner.treeConfig,
        ...(cfg.glaze ? { glaze: String(cfg.glaze) } : {}),
        ...(cfg.topper ? { topper: String(cfg.topper) } : {}),
        ...(cfg.lights ? { lights: String(cfg.lights) } : {}),
        ...(cfg.baubles ? { baubles: String(cfg.baubles) } : {}),
        ...(cfg.atmosphere ? { atmosphere: String(cfg.atmosphere) } : {}),
        ...(typeof cfg.snowEnabled === 'boolean' ? { snowEnabled: cfg.snowEnabled } : {}),
      };
      if (body.treeName && String(body.treeName).trim().length >= 2) {
        owner.treeName = String(body.treeName).trim().slice(0, 80);
      }

      notifyAllClients('tree_updated', { participantId: owner.id });
      sendJson(res, 200, { ok: true, snapshot: buildSanitizedSnapshot(owner.id) });
    } catch (err) {
      sendJson(res, err?.statusCode || 500, { ok: false, error: err?.message || 'Error al guardar árbol' });
    }
    return;
  }

  // 11. Leave a gift on a participant's tree (max 5 gifts per sender across small +10 ❤️ & large +20 ❤️)
  if (pathname === '/api/gift' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const senderId = String(body.senderId || body.viewerId || '').trim();
      const senderUser = senderId ? dbState.participants.find((p) => p.id === senderId) : null;
      if (!senderUser) {
        return sendJson(res, 401, {
          ok: false,
          error: 'Regístrate o ingresa primero para enviar tus 5 regalos navideños.',
        });
      }
      if (senderUser.banned) {
        return sendJson(res, 403, { ok: false, error: 'Cuenta suspendida por incumplir las normas de convivencia.' });
      }

      const sentSoFar = Number(senderUser.giftsSentCount) || 0;
      if (sentSoFar >= MAX_GIFTS_SENT_PER_USER) {
        return sendJson(res, 400, {
          ok: false,
          error: `🎁 Ya enviaste tus ${MAX_GIFTS_SENT_PER_USER} regalos disponibles (${sentSoFar}/${MAX_GIFTS_SENT_PER_USER}). Cada participante puede enviar máximo ${MAX_GIFTS_SENT_PER_USER} regalos en total.`,
        });
      }

      const target = dbState.participants.find((p) => p.id === body.targetId && !p.banned);
      if (!target) {
        return sendJson(res, 404, { ok: false, error: 'Participante destino no encontrado.' });
      }

      const raw = body.gift || {};
      const gift = {
        id: String(raw.id || `gift-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`),
        senderId: senderUser.id,
        sender: String(raw.sender || senderUser.name || 'Amigo Secreto').trim().slice(0, 60),
        category: String(raw.category || 'gratitude').slice(0, 30),
        message: String(raw.message || '').trim().slice(0, 600),
        shape: String(raw.shape || 'cube'),
        material: String(raw.material || 'matte'),
        color: String(raw.color || 'ivory'),
        ribbon: String(raw.ribbon || 'charcoal'),
        size: raw.size === 'large' ? 'large' : 'small',
        attachments: Array.isArray(raw.attachments) ? raw.attachments.slice(0, 4) : [],
        reactions: {},
        createdAt: new Date().toISOString(),
      };

      senderUser.giftsSentCount = sentSoFar + 1;
      target.gifts.push(gift);
      const earned = getGiftHeartValue(gift);
      target.hearts = (Number(target.hearts) || 0) + earned;
      target.heartsHistory = target.heartsHistory || [];
      target.heartsHistory.unshift({
        id: `h-gift-${Date.now()}`,
        delta: earned,
        label: `Regalo ${gift.size === 'large' ? 'grande' : 'pequeño'} recibido (+${earned} ❤️)`,
        createdAt: gift.createdAt,
      });

      notifyAllClients('gift_added', { targetId: target.id, giftId: gift.id });
      sendJson(res, 200, {
        ok: true,
        earnedHearts: earned,
        giftId: gift.id,
        giftsSentCount: senderUser.giftsSentCount,
        giftsRemaining: Math.max(0, MAX_GIFTS_SENT_PER_USER - senderUser.giftsSentCount),
        snapshot: buildSanitizedSnapshot(senderUser.id),
      });
    } catch (err) {
      sendJson(res, err?.statusCode || 500, { ok: false, error: err?.message || 'Error al dejar regalo' });
    }
    return;
  }

  // 12. React to a gift (requires authenticated participant)
  if (pathname === '/api/gift/react' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const actorId = String(body.actorId || body.viewerId || '').trim();
      const actor = actorId ? dbState.participants.find((p) => p.id === actorId) : null;
      if (!actor) {
        return sendJson(res, 401, { ok: false, error: 'Inicia sesión para reaccionar a los regalos.' });
      }
      if (actor.banned) {
        return sendJson(res, 403, { ok: false, error: 'Cuenta suspendida por incumplir las normas de convivencia.' });
      }
      const target = dbState.participants.find((p) => p.id === body.targetId);
      const gift = target?.gifts.find((g) => g.id === body.giftId);
      const emoji = String(body.emoji || '').slice(0, 8);
      if (!gift || !emoji) return sendJson(res, 404, { ok: false, error: 'Regalo no encontrado.' });
      gift.reactions = gift.reactions || {};
      gift.reactions[emoji] = (gift.reactions[emoji] || 0) + 1;
      notifyAllClients('gift_reacted', { targetId: target.id, giftId: gift.id });
      sendJson(res, 200, { ok: true, reactions: gift.reactions });
    } catch (err) {
      sendJson(res, err?.statusCode || 500, { ok: false, error: err?.message || 'Error en reacción' });
    }
    return;
  }

  // 13. Boutique de Corazones: decorations, Duende Krampus (200 ❤️) OR Súper Krampus (500 ❤️ · steals ALL gifts!)
  if (pathname === '/api/shop/redeem' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const buyer = dbState.participants.find((p) => p.id === body.buyerId);
      if (!buyer) return sendJson(res, 401, { ok: false, error: 'Regístrate para canjear Corazones.' });
      if (buyer.banned) return sendJson(res, 403, { ok: false, error: 'Cuenta suspendida.' });

      const target = dbState.participants.find((p) => p.id === body.targetId && !p.banned);
      if (!target) return sendJson(res, 404, { ok: false, error: 'Elige un árbol destino válido.' });

      const item = body.item || {};
      const price = Math.max(0, Number(item.price) || 0);
      const effect = item.effect || {};

      if (buyer.hearts < price) {
        return sendJson(res, 400, {
          ok: false,
          error: `Te faltan ${price - buyer.hearts} ❤️ para canjear ${item.name || 'este artículo'}.`,
        });
      }

      if (effect.type === 'krampus_heist') {
        if (buyer.usedKrampus) {
          return sendJson(res, 400, {
            ok: false,
            error: 'Solo puedes comprar al Duende Krampus una sola vez por participante.',
          });
        }
        if (buyer.id === target.id) {
          return sendJson(res, 400, {
            ok: false,
            error: 'Elige el árbol de otro participante para que Krampus le robe un regalo.',
          });
        }
        if (target.gifts.length === 0) {
          return sendJson(res, 400, {
            ok: false,
            error: `${target.name} aún no tiene regalos bajo su árbol para robar.`,
          });
        }
        if (buyer.hearts < KRAMPUS_PRICE) {
          return sendJson(res, 400, {
            ok: false,
            error: `Necesitas ${KRAMPUS_PRICE} ❤️ para invocar al Duende Krampus.`,
          });
        }

        const stealIdx = Math.floor(Math.random() * target.gifts.length);
        const [stolenGift] = target.gifts.splice(stealIdx, 1);
        stolenGift.stolenByKrampus = true;
        stolenGift.stolenBySuperKrampus = false;
        stolenGift.krampusSenderName = buyer.name;
        stolenGift.stolenFromName = target.name;
        buyer.gifts.push(stolenGift);

        buyer.hearts -= KRAMPUS_PRICE;
        buyer.usedKrampus = true;
        const nowIso = new Date().toISOString();
        buyer.heartsHistory = buyer.heartsHistory || [];
        buyer.heartsHistory.unshift({
          id: `h-krampus-${Date.now()}`,
          delta: -KRAMPUS_PRICE,
          label: `😈 Le mandaste al Duende Krampus a ${target.name} (1 regalo robado)`,
          createdAt: nowIso,
        });

        dbState.krampusLog = dbState.krampusLog || [];
        dbState.krampusLog.unshift({
          id: `klog-${Date.now()}`,
          type: 'krampus',
          attackerId: buyer.id,
          attackerName: buyer.name,
          victimId: target.id,
          victimName: target.name,
          stolenCount: 1,
          createdAt: nowIso,
        });
        if (dbState.krampusLog.length > 100) dbState.krampusLog.length = 100;

        dbState.chat.unshift({
          id: `chat-krampus-${Date.now()}`,
          type: 'krampus_alert',
          authorId: buyer.id,
          authorName: buyer.name,
          authorRole: 'member',
          text: `😈 ¡KRAMPUS EN ACCIÓN! @${buyer.name} le mandó al Duende Krampus (200 ❤️) a @${target.name} y le robó 1 regalo misterioso para su árbol 🎁🔥`,
          mentions: [buyer.name, target.name],
          createdAt: nowIso,
        });

        notifyAllClients('krampus_heist', {
          buyerId: buyer.id,
          buyerName: buyer.name,
          targetId: target.id,
          targetName: target.name,
          stolenGiftId: stolenGift.id,
        });

        return sendJson(res, 200, {
          ok: true,
          krampusHeist: true,
          stolenCount: 1,
          stolenGiftId: stolenGift.id,
          attackerName: buyer.name,
          victimName: target.name,
          snapshot: buildSanitizedSnapshot(buyer.id),
        });
      }

      if (effect.type === 'super_krampus_heist') {
        if (buyer.usedSuperKrampus) {
          return sendJson(res, 400, {
            ok: false,
            error: 'Solo puedes comprar al Súper Krampus una sola vez por participante.',
          });
        }
        if (buyer.id === target.id) {
          return sendJson(res, 400, {
            ok: false,
            error: 'Elige el árbol de otro participante para enviarle al Súper Krampus.',
          });
        }
        if (target.gifts.length === 0) {
          return sendJson(res, 400, {
            ok: false,
            error: `${target.name} no tiene regalos bajo su árbol en este momento.`,
          });
        }
        if (buyer.hearts < SUPER_KRAMPUS_PRICE) {
          return sendJson(res, 400, {
            ok: false,
            error: `Necesitas ${SUPER_KRAMPUS_PRICE} ❤️ para invocar al Súper Krampus.`,
          });
        }

        const stolenGifts = target.gifts.splice(0, target.gifts.length);
        const nowIso = new Date().toISOString();
        stolenGifts.forEach((g) => {
          g.stolenByKrampus = true;
          g.stolenBySuperKrampus = true;
          g.krampusSenderName = buyer.name;
          g.stolenFromName = target.name;
          buyer.gifts.push(g);
        });

        buyer.hearts -= SUPER_KRAMPUS_PRICE;
        buyer.usedSuperKrampus = true;
        buyer.heartsHistory = buyer.heartsHistory || [];
        buyer.heartsHistory.unshift({
          id: `h-super-krampus-${Date.now()}`,
          delta: -SUPER_KRAMPUS_PRICE,
          label: `👑🔥 Le mandaste al SÚPER KRAMPUS a ${target.name} (${stolenGifts.length} regalos robados)`,
          createdAt: nowIso,
        });

        dbState.krampusLog = dbState.krampusLog || [];
        dbState.krampusLog.unshift({
          id: `sklog-${Date.now()}`,
          type: 'super_krampus',
          attackerId: buyer.id,
          attackerName: buyer.name,
          victimId: target.id,
          victimName: target.name,
          stolenCount: stolenGifts.length,
          createdAt: nowIso,
        });
        if (dbState.krampusLog.length > 100) dbState.krampusLog.length = 100;

        dbState.chat.unshift({
          id: `chat-super-krampus-${Date.now()}`,
          type: 'krampus_alert',
          authorId: buyer.id,
          authorName: buyer.name,
          authorRole: 'member',
          text: `🔥👑😈 ¡ALERTA SÚPER KRAMPUS! @${buyer.name} le mandó al SÚPER KRAMPUS (500 ❤️) a @${target.name} y se robó TODOS sus regalos (${stolenGifts.length} 🎁) para su árbol 💥🎄`,
          mentions: [buyer.name, target.name],
          createdAt: nowIso,
        });

        notifyAllClients('super_krampus_heist', {
          buyerId: buyer.id,
          buyerName: buyer.name,
          targetId: target.id,
          targetName: target.name,
          stolenCount: stolenGifts.length,
          stolenGiftId: stolenGifts[stolenGifts.length - 1]?.id,
        });

        return sendJson(res, 200, {
          ok: true,
          krampusHeist: true,
          superKrampusHeist: true,
          stolenCount: stolenGifts.length,
          stolenGiftId: stolenGifts[stolenGifts.length - 1]?.id,
          attackerName: buyer.name,
          victimName: target.name,
          snapshot: buildSanitizedSnapshot(buyer.id),
        });
      }

      buyer.hearts -= price;
      if (effect.type === 'baubles') target.treeConfig.baubles = effect.value;
      if (effect.type === 'lights') target.treeConfig.lights = effect.value;
      if (effect.type === 'topper') target.treeConfig.topper = effect.value;
      if (effect.type === 'glaze') target.treeConfig.glaze = effect.value;
      if (effect.type === 'atmosphere') target.treeConfig.atmosphere = effect.value;

      const nowIso = new Date().toISOString();
      const isGiftToOther = buyer.id !== target.id;
      const itemIcon = item.icon || '✨';
      const itemName = item.name || 'Decoración navideña';

      buyer.heartsHistory = buyer.heartsHistory || [];
      buyer.heartsHistory.unshift({
        id: `h-shop-${Date.now()}`,
        delta: -price,
        label: `${itemIcon} ${itemName} → ${isGiftToOther ? `Regalo para ${target.name}` : 'Tu árbol'}`,
        createdAt: nowIso,
      });

      if (isGiftToOther) {
        // Record in recipient's history + pending notifications so they get notified even if offline
        target.heartsHistory = target.heartsHistory || [];
        target.heartsHistory.unshift({
          id: `h-shop-rx-${Date.now()}`,
          delta: 0,
          label: `🎁 ${buyer.name} te regaló ${itemIcon} ${itemName} desde la Boutique`,
          createdAt: nowIso,
        });

        // Public announcement in Group Chat!
        dbState.chat.unshift({
          id: `chat-shop-${Date.now()}`,
          type: 'shop_gift',
          authorId: buyer.id,
          authorName: buyer.name,
          authorRole: 'member',
          text: `🎁✨ ¡REGALO DE LA BOUTIQUE! @${buyer.name} le envió ${itemIcon} ${itemName} al árbol de @${target.name} usando sus Corazones ❤️🎄`,
          mentions: [buyer.name, target.name],
          createdAt: nowIso,
        });
        if (dbState.chat.length > 180) dbState.chat.length = 180;

        notifyAllClients('shop_gift_received', {
          buyerId: buyer.id,
          buyerName: buyer.name,
          targetId: target.id,
          targetName: target.name,
          itemName,
          itemIcon,
          effect,
        });
      } else {
        notifyAllClients('shop_redeemed', { buyerId: buyer.id, targetId: target.id, effect });
      }

      sendJson(res, 200, {
        ok: true,
        giftedToOther: isGiftToOther,
        targetName: target.name,
        itemName,
        itemIcon,
        snapshot: buildSanitizedSnapshot(buyer.id),
      });
    } catch (err) {
      sendJson(res, err?.statusCode || 500, { ok: false, error: err?.message || 'Error al canjear' });
    }
    return;
  }

  // 14. Internal TEXT-ONLY Real-Time Group Chat with @Participant mentions + optional anonymous gift request
  if (pathname === '/api/chat' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const author = dbState.participants.find((p) => p.id === body.authorId);
      if (!author) return sendJson(res, 401, { ok: false, error: 'Regístrate para escribir en el Chat Grupal.' });
      if (author.banned) return sendJson(res, 403, { ok: false, error: 'Cuenta suspendida por el administrador.' });

      // Strictly TEXT-ONLY: reject any media attachments or audio payloads
      const rawText = String(body.text || '').replace(/\s+/g, ' ').trim().slice(0, 320);
      if (rawText.length < 2) return sendJson(res, 400, { ok: false, error: 'Escribe un mensaje de texto para el grupo.' });

      // Extract valid @mentions matching registered active participants
      const mentions = [];
      for (const p of dbState.participants) {
        if (!p.banned && rawText.toLowerCase().includes(`@${p.name.toLowerCase()}`)) {
          mentions.push(p.name);
        }
      }

      let giftRequest = null;
      if (body.giftRequest && body.giftRequest.targetOwnerId && body.giftRequest.giftId) {
        const owner = dbState.participants.find((p) => p.id === body.giftRequest.targetOwnerId && !p.banned);
        const giftIdx = owner ? owner.gifts.findIndex((g) => g.id === body.giftRequest.giftId) : -1;
        if (owner && giftIdx >= 0 && owner.id !== author.id) {
          const g = owner.gifts[giftIdx];
          const sizeLabel = g.size === 'large' ? 'Grande' : 'Pequeño';
          giftRequest = {
            targetOwnerId: owner.id,
            targetOwnerName: owner.name,
            giftId: g.id,
            giftAnonymousLabel: `Regalo #${giftIdx + 1} (${sizeLabel} · 🔒 Anónimo)`,
            status: 'pending',
          };
        }
      }

      const msg = {
        id: `chat-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        type: giftRequest ? 'gift_request' : 'message',
        authorId: author.id,
        authorName: author.name,
        authorRole: author.role || 'member',
        text: rawText,
        mentions,
        giftRequest,
        createdAt: new Date().toISOString(),
      };

      dbState.chat.unshift(msg);
      if (dbState.chat.length > 180) dbState.chat.length = 180;

      notifyAllClients('chat_message', { chatId: msg.id });
      sendJson(res, 200, { ok: true, message: msg, snapshot: buildSanitizedSnapshot(author.id) });
    } catch (err) {
      sendJson(res, err?.statusCode || 500, { ok: false, error: err?.message || 'Error en chat grupal' });
    }
    return;
  }

  // 15. Respond to a Group Chat Gift Request (ONLY tree owner or Admin)
  if (pathname === '/api/chat/respond' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const chatMsg = dbState.chat.find((m) => m.id === body.chatId);
      if (!chatMsg?.giftRequest || chatMsg.giftRequest.status !== 'pending') {
        return sendJson(res, 404, { ok: false, error: 'Solicitud no encontrada o ya respondida.' });
      }
      const actor = dbState.participants.find((p) => p.id === body.actorId);
      if (chatMsg.giftRequest.targetOwnerId !== body.actorId && !isUserAdmin(actor)) {
        return sendJson(res, 403, { ok: false, error: 'Solo el dueño del árbol puede responder esta solicitud.' });
      }

      const decision = body.decision === 'accepted' ? 'accepted' : 'declined';
      chatMsg.giftRequest.status = decision;

      if (decision === 'accepted') {
        const owner = dbState.participants.find((p) => p.id === chatMsg.giftRequest.targetOwnerId);
        const requester = dbState.participants.find((p) => p.id === chatMsg.authorId);
        if (owner && requester) {
          const idx = owner.gifts.findIndex((g) => g.id === chatMsg.giftRequest.giftId);
          if (idx >= 0) {
            const [movedGift] = owner.gifts.splice(idx, 1);
            requester.gifts.push(movedGift);
          }
        }
      }

      notifyAllClients('chat_request_resolved', { chatId: chatMsg.id, decision });
      sendJson(res, 200, { ok: true, snapshot: buildSanitizedSnapshot(body.actorId) });
    } catch (err) {
      sendJson(res, err?.statusCode || 500, { ok: false, error: err?.message || 'Error al responder solicitud' });
    }
    return;
  }

  // 16. Export CSV for Google Drive backup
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

  if (decodedPath === '/' || decodedPath === '') decodedPath = '/index.html';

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
    if (!res.headersSent) res.writeHead(500);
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
