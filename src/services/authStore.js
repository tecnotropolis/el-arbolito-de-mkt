const SESSION_KEY = 'el_arbolito_session_prod_v1';
const WALLET_KEY = 'el_arbolito_hearts_prod_v1';

/**
 * SHA-256 password hash via Web Crypto (deterministic fallback when subtle is unavailable)
 * so raw passwords never leave the client in plain text.
 */
export async function hashPassword(email, password) {
  const payload = `arbolito-2026::${email.trim().toLowerCase()}::${password}`;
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
  let h = 2166136261;
  for (let i = 0; i < payload.length; i++) {
    h ^= payload.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `fnv-${(h >>> 0).toString(16)}`;
}

export const AuthStore = {
  getSession() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  },

  saveSession(user) {
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify(user));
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

    try {
      const res = await fetch('./api/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: cleanName,
          email: cleanEmail,
          passHash,
          acceptedTerms: true,
          adminCode: String(adminCode || '').trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        return { ok: false, error: data?.error || 'No se pudo completar el registro.' };
      }
      this.saveSession(data.user);
      return { ok: true, user: data.user, snapshot: data.snapshot };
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

    const passHash = await hashPassword(cleanEmail, cleanPass);

    try {
      const res = await fetch('./api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: cleanEmail,
          passHash,
          adminCode: String(adminCode || '').trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        return { ok: false, error: data?.error || 'Correo o clave incorrectos.' };
      }
      this.saveSession(data.user);
      return { ok: true, user: data.user, snapshot: data.snapshot };
    } catch {
      return { ok: false, error: 'No pudimos conectar con el servidor en vivo. Intenta de nuevo.' };
    }
  },

  logout() {
    try {
      localStorage.removeItem(SESSION_KEY);
      localStorage.removeItem(WALLET_KEY);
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
