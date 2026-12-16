import { DEFAULT_TREE_CONFIG } from '../data/catalog.js';

const STORAGE_KEY = 'el_arbolito_prod_v1';

/**
 * Clean production storage adapter: starts with 0 gifts and a bare snow tree
 * until the user registers and decorates or receives real gifts.
 */
export const TreeStore = {
  load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          tree: { ...DEFAULT_TREE_CONFIG, ...(parsed.tree || {}) },
          gifts: Array.isArray(parsed.gifts) ? parsed.gifts : [],
          lang: parsed.lang || 'es',
        };
      }
    } catch {
      // Ignore storage parse failures and fall back to clean defaults
    }
    return {
      tree: { ...DEFAULT_TREE_CONFIG },
      gifts: [],
      lang: 'es',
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
