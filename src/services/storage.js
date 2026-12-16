import { DEFAULT_TREE_CONFIG, STARTER_GIFTS } from '../data/catalog.js';

const STORAGE_KEY = 'el_arbolito_mkt_v5';

/**
 * Storage adapter structured with async-compatible methods so we can
 * seamlessly swap localStorage for Firebase Firestore / Supabase / REST API
 * in the next integration phase without changing UI components.
 */
export const TreeStore = {
  load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        let gifts =
          Array.isArray(parsed.gifts) && parsed.gifts.length > 0
            ? parsed.gifts
            : structuredClone(STARTER_GIFTS);
        gifts = gifts.map((g) => {
          if (g.attachments !== undefined) return g;
          const starter = STARTER_GIFTS.find((s) => s.id === g.id);
          return starter?.attachments ? { ...g, attachments: structuredClone(starter.attachments) } : g;
        });
        return {
          tree: { ...DEFAULT_TREE_CONFIG, ...(parsed.tree || {}) },
          gifts,
          lang: parsed.lang || 'es',
          isOwnerMode: Boolean(parsed.isOwnerMode),
          previewUnlock: parsed.previewUnlock ?? false,
        };
      }
    } catch {
      // Ignore storage parse failures and fall back to defaults
    }
    return {
      tree: { ...DEFAULT_TREE_CONFIG },
      gifts: structuredClone(STARTER_GIFTS),
      lang: 'es',
      isOwnerMode: false,
      previewUnlock: false,
    };
  },

  save(state) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore quota errors in restricted sandboxes
    }
  },

  reset() {
    localStorage.removeItem(STORAGE_KEY);
    return this.load();
  },
};
