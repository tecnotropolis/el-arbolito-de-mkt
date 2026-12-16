const ACCOUNTS_KEY = 'el_arbolito_accounts_v1';
const SESSION_KEY = 'el_arbolito_session_v1';
const WALLET_KEY = 'el_arbolito_hearts_v1';

/**
 * Lightweight client-side password hash (SHA-256 via Web Crypto with deterministic fallback)
 * so passwords are never stored in plain text in localStorage.
 */
async function hashPassword(email, password) {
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

function loadAccounts() {
  try {
    const raw = localStorage.getItem(ACCOUNTS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveAccounts(accounts) {
  try {
    localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
  } catch {
    // ignore storage quota
  }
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

  async register({ name, email, password }) {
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

    const accounts = loadAccounts();
    if (accounts.some((a) => a.email === cleanEmail)) {
      return { ok: false, error: 'Ese correo ya está registrado. Prueba en "Ingresar".' };
    }

    const passHash = await hashPassword(cleanEmail, cleanPass);
    const account = {
      id: `usr-${Date.now()}`,
      name: cleanName,
      email: cleanEmail,
      passHash,
      createdAt: new Date().toISOString(),
    };
    accounts.push(account);
    saveAccounts(accounts);

    const session = { id: account.id, name: account.name, email: account.email };
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    return { ok: true, user: session };
  },

  async login({ email, password }) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanPass = String(password || '');
    if (!cleanEmail || !cleanPass) {
      return { ok: false, error: 'Ingresa tu correo y clave.' };
    }
    const accounts = loadAccounts();
    const account = accounts.find((a) => a.email === cleanEmail);
    if (!account) {
      return { ok: false, error: 'No encontramos ese correo. Puedes crear tu árbol en "Crear mi árbol".' };
    }
    const passHash = await hashPassword(cleanEmail, cleanPass);
    if (account.passHash !== passHash) {
      return { ok: false, error: 'Clave incorrecta. Intenta de nuevo.' };
    }
    const session = { id: account.id, name: account.name, email: account.email };
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    return { ok: true, user: session };
  },

  logout() {
    try {
      localStorage.removeItem(SESSION_KEY);
    } catch {
      // ignore
    }
  },
};

export function getGiftHeartValue(gift) {
  if (gift?.size === 'large') return 20;
  if (gift?.size === 'small') return 10;
  // Backwards-compatible mapping from box shape
  return gift?.shape === 'tall' || gift?.shape === 'hatbox' ? 20 : 10;
}

export const HeartsStore = {
  load(initialGifts = []) {
    try {
      const raw = localStorage.getItem(WALLET_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (typeof parsed.balance === 'number') {
          return {
            balance: parsed.balance,
            history: Array.isArray(parsed.history) ? parsed.history : [],
          };
        }
      }
    } catch {
      // fallback
    }
    // Initial balance automatically mirrors starter gifts (10 per small, 20 per large)
    const starterHearts = initialGifts.reduce((sum, g) => sum + getGiftHeartValue(g), 0) || 110;
    return {
      balance: starterHearts,
      history: [
        {
          id: 'h-init',
          delta: starterHearts,
          label: `Regalos recibidos bajo tu árbol (${initialGifts.length})`,
          createdAt: new Date().toISOString(),
        },
      ],
    };
  },

  save(wallet) {
    try {
      localStorage.setItem(WALLET_KEY, JSON.stringify(wallet));
    } catch {
      // ignore
    }
  },
};
