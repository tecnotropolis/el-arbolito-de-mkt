const SESSION_KEY = 'el_arbolito_session_prod_v1';
const WALLET_KEY = 'el_arbolito_hearts_prod_v1';
const ACTIVITY_KEY = 'el_arbolito_last_activity_prod_v1';
const HAS_ACCOUNT_KEY = 'el_arbolito_has_account_v1';

export const INACTIVITY_TIMEOUT_MS = 10 * 60 * 1000; // 10 minutes
export const INACTIVITY_WARNING_MS = 9 * 60 * 1000; // warn 1 minute before auto-logout

function hashPasswordFnv(email, password) {
  const payload = `arbolito-2026::${String(email || '').trim().toLowerCase()}::${String(password || '')}`;
  let h = 2166136261;
  for (let i = 0; i < payload.length; i++) {
    h ^= payload.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `fnv-${(h >>> 0).toString(16)}`;
}

/**
 * SHA-256 password hash via Web Crypto (deterministic fallback when subtle is unavailable)
 * so raw passwords never leave the client in plain text.
 */
export async function hashPassword(email, password) {
  const payload = `arbolito-2026::${String(email || '').trim().toLowerCase()}::${String(password || '')}`;
  try {
    if (crypto?.subtle) {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload));
      return Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // Fallback below
  }
  return hashPasswordFnv(email, password);
}

async function buildPasswordHashCandidates(email, password) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const rawPass = String(password || '');
  const trimmedPass = rawPass.trim();
  const list = [await hashPassword(cleanEmail, rawPass), hashPasswordFnv(cleanEmail, rawPass)];
  if (trimmedPass && trimmedPass !== rawPass) {
    list.push(await hashPassword(cleanEmail, trimmedPass), hashPasswordFnv(cleanEmail, trimmedPass));
  }
  return [...new Set(list.filter(Boolean))];
}

const DEVICE_ID_KEY = 'el_arbolito_device_id_v1';

function readCookie(name) {
  try {
    const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
    return match ? decodeURIComponent(match[1]) : '';
  } catch {
    return '';
  }
}

function writeCookie(name, value) {
  try {
    document.cookie = `${name}=${encodeURIComponent(value)}; path=/; max-age=31536000; SameSite=Lax`;
  } catch {
    // ignore
  }
}

export function getDeviceIdentity() {
  let deviceId = '';
  try {
    deviceId = localStorage.getItem(DEVICE_ID_KEY) || readCookie(DEVICE_ID_KEY) || '';
    if (!deviceId || deviceId.length < 12) {
      const rand =
        typeof crypto?.randomUUID === 'function'
          ? crypto.randomUUID()
          : `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
      deviceId = rand;
    }
    localStorage.setItem(DEVICE_ID_KEY, deviceId);
    writeCookie(DEVICE_ID_KEY, deviceId);
  } catch {
    deviceId = readCookie(DEVICE_ID_KEY) || `dev-${Date.now().toString(36)}`;
  }

  let fpRaw = 'unknown';
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    const plat = navigator.userAgentData?.platform || navigator.platform || '';
    const lang = navigator.language || '';
    const cores = navigator.hardwareConcurrency || 0;
    const scr = `${window.screen?.width || 0}x${window.screen?.height || 0}x${window.screen?.colorDepth || 0}`;
    fpRaw = `${plat}|${lang}|${cores}|${scr}|${tz}`;
  } catch {
    // ignore
  }
  let h = 2166136261;
  for (let i = 0; i < fpRaw.length; i++) {
    h ^= fpRaw.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const deviceFingerprint = `fp-${(h >>> 0).toString(16)}-${fpRaw.length}`;
  return { deviceId, deviceFingerprint };
}

export const AuthStore = {
  hasPreviousAccount() {
    try {
      return localStorage.getItem(HAS_ACCOUNT_KEY) === '1' || readCookie(HAS_ACCOUNT_KEY) === '1';
    } catch {
      return readCookie(HAS_ACCOUNT_KEY) === '1';
    }
  },

  markHasAccount() {
    try {
      localStorage.setItem(HAS_ACCOUNT_KEY, '1');
      writeCookie(HAS_ACCOUNT_KEY, '1');
    } catch {
      writeCookie(HAS_ACCOUNT_KEY, '1');
    }
  },

  getLastActivity() {
    try {
      const raw = localStorage.getItem(ACTIVITY_KEY);
      const ts = raw ? Number(raw) : 0;
      return Number.isFinite(ts) && ts > 0 ? ts : 0;
    } catch {
      return 0;
    }
  },

  touchActivity(now = Date.now()) {
    try {
      localStorage.setItem(ACTIVITY_KEY, String(now));
    } catch {
      // ignore
    }
  },

  isSessionExpired(now = Date.now()) {
    const last = this.getLastActivity();
    if (!last) return false;
    return now - last >= INACTIVITY_TIMEOUT_MS;
  },

  getSession() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      if (this.isSessionExpired()) {
        this.logout();
        return null;
      }
      this.touchActivity();
      return JSON.parse(raw);
    } catch {
      return null;
    }
  },

  saveSession(user) {
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify(user));
      this.markHasAccount();
      this.touchActivity();
    } catch {
      // ignore
    }
  },

  async register({ name, email, password, acceptedTerms = false, adminCode = '' }) {
    const cleanName = String(name || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanPass = String(password || '');

    if (cleanName.length < 2) return { ok: false, error: 'Escribe tu nombre (mínimo 2 letras).' };
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return { ok: false, error: 'Ingresa un correo electrónico válido.' };
    }
    if (cleanPass.length < 4) {
      return { ok: false, error: 'La clave debe tener al menos 4 caracteres.' };
    }
    if (!acceptedTerms) {
      return { ok: false, error: 'Debes aceptar las Condiciones de Participación y Convivencia.' };
    }

    const passHash = await hashPassword(cleanEmail, cleanPass);
    const { deviceId, deviceFingerprint } = getDeviceIdentity();

    try {
      const res = await fetch('./api/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: cleanName,
          email: cleanEmail,
          passHash,
          acceptedTerms: true,
          deviceId,
          deviceFingerprint,
          adminCode: String(adminCode || '').trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        return {
          ok: false,
          code: data?.code || '',
          error: data?.error || 'No se pudo completar el registro.',
        };
      }
      this.saveSession(data.user);
      return { ok: true, pendingApproval: Boolean(data.pendingApproval), user: data.user, snapshot: data.snapshot };
    } catch {
      return { ok: false, error: 'No pudimos conectar con el servidor en vivo. Revisa tu conexión e intenta de nuevo.' };
    }
  },

  async login({ email, password, adminCode = '' }) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanPass = String(password || '');
    if (!cleanEmail || !cleanPass) {
      return { ok: false, error: 'Ingresa tu correo y clave.' };
    }

    const attemptLogin = async (targetEmail, isRetry = false) => {
      const passHashes = await buildPasswordHashCandidates(targetEmail, cleanPass);
      const res = await fetch('./api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: targetEmail,
          passHash: passHashes[0],
          passHashes,
          adminCode: String(adminCode || '').trim(),
          _retriedCanonical: isRetry,
        }),
      });
      const data = await res.json();
      return { res, data };
    };

    try {
      let { res, data } = await attemptLogin(cleanEmail, false);
      if (data?.code === 'CANONICAL_EMAIL_RETRY' && data.retryEmail) {
        ({ res, data } = await attemptLogin(String(data.retryEmail).trim().toLowerCase(), true));
      }
      if (!res.ok || !data.ok) {
        return { ok: false, error: data?.error || 'Correo o clave incorrectos.' };
      }
      this.saveSession(data.user);
      return {
        ok: true,
        pendingApproval: Boolean(data.pendingApproval),
        mustChangePassword: Boolean(data.mustChangePassword),
        user: data.user,
        snapshot: data.snapshot,
      };
    } catch {
      return { ok: false, error: 'No pudimos conectar con el servidor en vivo. Intenta de nuevo.' };
    }
  },

  async requestPasswordReset(email) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return { ok: false, error: 'Ingresa tu correo electrónico registrado.' };
    }
    try {
      const res = await fetch('./api/password/request-reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleanEmail }),
      });
      return await res.json();
    } catch {
      return { ok: false, error: 'Error de conexión al solicitar recuperación.' };
    }
  },

  async confirmPasswordReset({ email, code, newPassword }) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanCode = String(code || '').replace(/\s+/g, '').trim();
    const cleanPass = String(newPassword || '');
    if (cleanCode.length !== 6) {
      return { ok: false, error: 'Ingresa el código de 6 dígitos.' };
    }
    if (cleanPass.length < 4) {
      return { ok: false, error: 'La nueva clave debe tener al menos 4 caracteres.' };
    }

    const attemptConfirm = async (targetEmail, isRetry = false) => {
      const newPassHash = await hashPassword(targetEmail, cleanPass);
      const res = await fetch('./api/password/confirm-reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: targetEmail,
          code: cleanCode,
          newPassHash,
          _retriedCanonical: isRetry,
        }),
      });
      return await res.json();
    };

    try {
      let data = await attemptConfirm(cleanEmail, false);
      if (data?.code === 'CANONICAL_EMAIL_RETRY' && data.retryEmail) {
        data = await attemptConfirm(String(data.retryEmail).trim().toLowerCase(), true);
      }
      return data;
    } catch {
      return { ok: false, error: 'Error de conexión al restablecer clave.' };
    }
  },

  async changePassword({ userId, email, currentPassword, newPassword }) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (String(newPassword || '').length < 4) {
      return { ok: false, error: 'La nueva clave debe tener al menos 4 caracteres.' };
    }
    const currentPassHashes = await buildPasswordHashCandidates(cleanEmail, String(currentPassword || ''));
    const newPassHash = await hashPassword(cleanEmail, String(newPassword || ''));
    try {
      const res = await fetch('./api/password/change', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId,
          currentPassHash: currentPassHashes[0],
          currentPassHashes,
          newPassHash,
        }),
      });
      return await res.json();
    } catch {
      return { ok: false, error: 'Error de conexión al cambiar clave.' };
    }
  },

  logout() {
    try {
      localStorage.removeItem(SESSION_KEY);
      localStorage.removeItem(WALLET_KEY);
      localStorage.removeItem(ACTIVITY_KEY);
    } catch {
      // ignore
    }
  },
};

export function getGiftHeartValue(gift) {
  if (gift?.size === 'large') return 20;
  if (gift?.size === 'small') return 10;
  return gift?.shape === 'tall' || gift?.shape === 'hatbox' ? 20 : 10;
}

export const HeartsStore = {
  load() {
    try {
      const raw = localStorage.getItem(WALLET_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (typeof parsed.balance === 'number') {
          return {
            balance: parsed.balance,
            usedKrampus: Boolean(parsed.usedKrampus),
            history: Array.isArray(parsed.history) ? parsed.history : [],
          };
        }
      }
    } catch {
      // fallback
    }
    return { balance: 0, usedKrampus: false, history: [] };
  },

  save(wallet) {
    try {
      localStorage.setItem(WALLET_KEY, JSON.stringify(wallet));
    } catch {
      // ignore
    }
  },
};
