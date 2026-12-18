/**
 * Client-side IndexedDB media vault + URL embed parsers + curated holiday GIF & melody presets.
 * Stores uploaded photos, animated GIFs, videos, and audio files cleanly without
 * hitting localStorage's 5 MB quota, ready to swap to Firebase Storage / S3 later.
 */

const DB_NAME = 'el_arbolito_mkt_media_v1';
const STORE_NAME = 'blobs';
const urlCache = new Map();

function openMediaDB() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveMediaFile(file) {
  const id = `media_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const objectUrl = URL.createObjectURL(file);
  urlCache.set(id, objectUrl);

  try {
    const db = await openMediaDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put({
        id,
        blob: file,
        name: file.name || 'archivo',
        mimeType: file.type || 'application/octet-stream',
        size: file.size || 0,
        createdAt: Date.now(),
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Keep session objectUrl even if IndexedDB is restricted in private browsing
  }

  return {
    mediaKey: id,
    objectUrl,
    name: file.name || 'archivo',
    mimeType: file.type || '',
    size: file.size || 0,
  };
}

export async function getMediaObjectUrl(mediaKey) {
  if (!mediaKey) return null;
  if (urlCache.has(mediaKey)) return urlCache.get(mediaKey);
  try {
    const db = await openMediaDB();
    const record = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(mediaKey);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
    if (record?.blob) {
      const url = URL.createObjectURL(record.blob);
      urlCache.set(mediaKey, url);
      return url;
    }
  } catch {
    return null;
  }
  return null;
}

export async function deleteMediaFile(mediaKey) {
  if (!mediaKey) return;
  const cached = urlCache.get(mediaKey);
  if (cached) {
    URL.revokeObjectURL(cached);
    urlCache.delete(mediaKey);
  }
  try {
    const db = await openMediaDB();
    await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(mediaKey);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore cleanup failures
  }
}

export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB exact

export async function uploadMediaFile(file) {
  if (!file) throw new Error('Selecciona un archivo primero.');
  if (file.size > MAX_UPLOAD_BYTES) {
    const mb = (file.size / (1024 * 1024)).toFixed(1);
    throw new Error(`El archivo pesa ${mb} MB y supera el límite de 15 MB.`);
  }
  const resp = await fetch('./api/upload', {
    method: 'POST',
    headers: {
      'Content-Type': file.type || 'application/octet-stream',
      'X-File-Name': encodeURIComponent(file.name || 'archivo'),
    },
    body: file,
  });
  let data = null;
  try {
    data = await resp.json();
  } catch {
    data = null;
  }
  if (!resp.ok || !data?.ok || !data.url) {
    throw new Error(data?.error || 'No se pudo subir el archivo (máximo 15 MB).');
  }
  return data;
}

export function sanitizeExternalUrl(raw) {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('./uploads/') || trimmed.startsWith('/uploads/')) {
    return trimmed;
  }
  try {
    const u = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return '';
    return u.toString();
  } catch {
    return '';
  }
}

export function parseVideoUrl(rawUrl) {
  const clean = sanitizeExternalUrl(rawUrl);
  if (!clean) return null;
  if (clean.startsWith('./uploads/') || clean.startsWith('/uploads/')) {
    return { provider: 'direct', src: clean };
  }
  try {
    const u = new URL(clean);
    const host = u.hostname.replace(/^www\./, '');
    // YouTube watch / shorts / embed / youtu.be
    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com') {
      const v = u.searchParams.get('v');
      if (v) return { provider: 'youtube', embedUrl: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(v)}` };
      const m = u.pathname.match(/\/(shorts|embed)\/([a-zA-Z0-9_-]{6,})/);
      if (m) return { provider: 'youtube', embedUrl: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(m[2])}` };
    }
    if (host === 'youtu.be') {
      const id = u.pathname.replace(/^\//, '').split('/')[0];
      if (id) return { provider: 'youtube', embedUrl: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}` };
    }
    if (host === 'vimeo.com') {
      const id = u.pathname.replace(/^\//, '').split('/')[0];
      if (/^\d+$/.test(id)) return { provider: 'vimeo', embedUrl: `https://player.vimeo.com/video/${id}` };
    }
    return { provider: 'direct', src: clean };
  } catch {
    return null;
  }
}

export function parseMusicUrl(rawUrl) {
  const clean = sanitizeExternalUrl(rawUrl);
  if (!clean) return null;
  if (clean.startsWith('./uploads/') || clean.startsWith('/uploads/')) {
    return { provider: 'audio', src: clean };
  }
  try {
    const u = new URL(clean);
    const host = u.hostname.replace(/^www\./, '');
    if (host === 'open.spotify.com') {
      const m = u.pathname.match(/\/(track|album|playlist|episode)\/([a-zA-Z0-9]+)/);
      if (m) {
        return {
          provider: 'spotify',
          embedUrl: `https://open.spotify.com/embed/${m[1]}/${m[2]}?utm_source=generator&theme=0`,
        };
      }
    }
    const yt = parseVideoUrl(clean);
    if (yt && yt.provider === 'youtube') {
      return { provider: 'youtube', embedUrl: yt.embedUrl };
    }
    return { provider: 'audio', src: clean };
  } catch {
    return null;
  }
}

/**
 * Curated instant animated festive GIF-style vector stickers (zero external hotlink failures!).
 */
function svgDataUri(svg) {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.trim())}`;
}

export const GIF_PRESETS = [
  {
    id: 'sparkle_cheers',
    label: 'Brindis MKT ✨',
    url: svgDataUri(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180">
        <defs>
          <linearGradient id="bg1" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#2c1938"/>
            <stop offset="100%" stop-color="#6b3b5c"/>
          </linearGradient>
        </defs>
        <rect width="320" height="180" rx="18" fill="url(#bg1)"/>
        <g fill="#ffe4a0">
          <circle cx="52" cy="40" r="3"><animate attributeName="opacity" values="0.2;1;0.2" dur="1.6s" repeatCount="indefinite"/></circle>
          <circle cx="268" cy="44" r="3.5"><animate attributeName="opacity" values="1;0.2;1" dur="1.9s" repeatCount="indefinite"/></circle>
          <circle cx="90" cy="144" r="2.5"><animate attributeName="opacity" values="0.3;1;0.3" dur="1.4s" repeatCount="indefinite"/></circle>
          <circle cx="242" cy="138" r="2.8"><animate attributeName="opacity" values="0.9;0.1;0.9" dur="1.7s" repeatCount="indefinite"/></circle>
        </g>
        <g transform="translate(160 80)">
          <text text-anchor="middle" font-size="44" y="6">🥂
            <animateTransform attributeName="transform" type="rotate" values="-8;8;-8" dur="1.8s" repeatCount="indefinite"/>
          </text>
        </g>
        <text x="160" y="142" text-anchor="middle" font-family="Georgia,serif" font-style="italic" font-size="20" fill="#fff3d6">¡Salud por MKT 2026!</text>
      </svg>
    `),
  },
  {
    id: 'winter_magic',
    label: 'Nieve Mágica ❄️',
    url: svgDataUri(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180">
        <defs>
          <linearGradient id="bg2" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#192a46"/>
            <stop offset="100%" stop-color="#4e5d84"/>
          </linearGradient>
        </defs>
        <rect width="320" height="180" rx="18" fill="url(#bg2)"/>
        <g fill="#ffffff" opacity="0.88">
          <circle cx="60" cy="0" r="4"><animate attributeName="cy" values="0;190" dur="3.4s" repeatCount="indefinite"/></circle>
          <circle cx="130" cy="0" r="3"><animate attributeName="cy" values="30;210" dur="2.9s" repeatCount="indefinite"/></circle>
          <circle cx="205" cy="0" r="4.5"><animate attributeName="cy" values="-10;195" dur="3.8s" repeatCount="indefinite"/></circle>
          <circle cx="270" cy="0" r="3.2"><animate attributeName="cy" values="15;200" dur="3.1s" repeatCount="indefinite"/></circle>
        </g>
        <text x="160" y="92" text-anchor="middle" font-size="44">❄️
          <animateTransform attributeName="transform" type="scale" values="1;1.14;1" additive="sum" dur="2.2s" repeatCount="indefinite"/>
        </text>
        <text x="160" y="144" text-anchor="middle" font-family="Georgia,serif" font-style="italic" font-size="19" fill="#eef6ff">Felices Fiestas ✨</text>
      </svg>
    `),
  },
  {
    id: 'elf_surprise',
    label: 'Regalo Duende 🎁',
    url: svgDataUri(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180">
        <defs>
          <linearGradient id="bg3" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#3b1620"/>
            <stop offset="100%" stop-color="#7a2a36"/>
          </linearGradient>
        </defs>
        <rect width="320" height="180" rx="18" fill="url(#bg3)"/>
        <g transform="translate(160 88)">
          <text text-anchor="middle" font-size="46">🎁
            <animateTransform attributeName="transform" type="translate" values="0 0;0 -12;0 0" dur="1.1s" repeatCount="indefinite"/>
          </text>
        </g>
        <text x="160" y="144" text-anchor="middle" font-family="Georgia,serif" font-style="italic" font-size="19" fill="#ffe7c2">Entregado con magia</text>
      </svg>
    `),
  },
  {
    id: 'star_burst',
    label: 'Estrella 2026 ⭐',
    url: svgDataUri(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180">
        <defs>
          <linearGradient id="bg4" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#0f292e"/>
            <stop offset="100%" stop-color="#22585c"/>
          </linearGradient>
        </defs>
        <rect width="320" height="180" rx="18" fill="url(#bg4)"/>
        <g transform="translate(160 84)">
          <text text-anchor="middle" font-size="46">🌟
            <animateTransform attributeName="transform" type="rotate" values="-12;12;-12" dur="2.1s" repeatCount="indefinite"/>
          </text>
        </g>
        <text x="160" y="144" text-anchor="middle" font-family="Georgia,serif" font-style="italic" font-size="19" fill="#e5fff6">¡A brillar en 2026!</text>
      </svg>
    `),
  },
];

export const MUSIC_PRESETS = [
  { id: 'jingle_bells', label: 'Cascabeles Mágicos', subtitle: 'Caja musical · 12s' },
  { id: 'silent_night', label: 'Noche de Paz', subtitle: 'Celesta invernal · 14s' },
  { id: 'winter_waltz', label: 'Vals de Invierno', subtitle: 'Arpa navideña · 12s' },
];
