import { PUBLIC_REVEAL_ISO } from '../data/catalog.js';

const COMMUNITY_KEY = 'el_arbolito_community_prod_v1';

/**
 * Clean real-time production store (ZERO demo/test participants, ZERO fake gifts).
 * Talks directly to the always-on Node SSE + REST backend so every Web, Android, and iPhone
 * client stays synchronized in real time while enforcing strict server-side gift anonymity.
 */
export const CommunityStore = {
  _sse: null,
  _reconnectTimer: null,
  _onStateUpdate: null,
  _getViewerId: () => '',

  load() {
    try {
      const raw = localStorage.getItem(COMMUNITY_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          participants: Array.isArray(parsed.participants) ? parsed.participants : [],
          chat: Array.isArray(parsed.chat) ? parsed.chat : [],
          revealAt: parsed.revealAt || PUBLIC_REVEAL_ISO,
          isPublicRevealOpen: Boolean(parsed.isPublicRevealOpen),
          onlineClients: Number(parsed.onlineClients) || 1,
        };
      }
    } catch {
      // clean default below
    }
    return {
      participants: [],
      chat: [],
      revealAt: PUBLIC_REVEAL_ISO,
      isPublicRevealOpen: Date.now() >= Date.parse(PUBLIC_REVEAL_ISO),
      onlineClients: 1,
    };
  },

  save(data) {
    try {
      localStorage.setItem(COMMUNITY_KEY, JSON.stringify(data));
    } catch {
      // ignore quota errors
    }
  },

  async pullState(viewerId = '') {
    try {
      const q = viewerId ? `?viewerId=${encodeURIComponent(viewerId)}` : '';
      const res = await fetch(`./api/state${q}`, { cache: 'no-store' });
      if (!res.ok) return null;
      const snap = await res.json();
      if (!snap?.ok) return null;
      const normalized = {
        participants: Array.isArray(snap.participants) ? snap.participants : [],
        chat: Array.isArray(snap.chat) ? snap.chat : [],
        krampusLog: Array.isArray(snap.krampusLog) ? snap.krampusLog : [],
        revealAt: snap.revealAt || PUBLIC_REVEAL_ISO,
        isPublicRevealOpen: Boolean(snap.isPublicRevealOpen),
        onlineClients: Number(snap.onlineClients) || 1,
        viewerBanned: Boolean(snap.viewerBanned),
        viewerRole: snap.viewerRole || 'guest',
      };
      this.save(normalized);
      return normalized;
    } catch {
      return null;
    }
  },

  async unlockAdmin(userId, adminCode) {
    const res = await fetch('./api/admin/unlock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId, adminCode }),
    });
    return res.json();
  },

  async banParticipant(adminId, targetId, banned, reason = '') {
    const res = await fetch('./api/admin/ban', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ adminId, targetId, banned, reason }),
    });
    return res.json();
  },

  async deleteGift(adminId, targetId, giftId) {
    const res = await fetch('./api/admin/delete-gift', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ adminId, targetId, giftId }),
    });
    return res.json();
  },

  async deleteChat(adminId, chatId) {
    const res = await fetch('./api/admin/delete-chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ adminId, chatId }),
    });
    return res.json();
  },

  async saveTree(ownerId, treeConfig, treeName) {
    const res = await fetch('./api/tree', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ownerId, treeConfig, treeName }),
    });
    return res.json();
  },

  async sendGift(targetId, gift, viewerId = '', senderId = '') {
    const res = await fetch('./api/gift', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetId, gift, viewerId, senderId: senderId || viewerId }),
    });
    return res.json();
  },

  async reactGift(targetId, giftId, emoji) {
    const res = await fetch('./api/gift/react', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetId, giftId, emoji }),
    });
    return res.json();
  },

  async redeemShop(buyerId, targetId, item) {
    const res = await fetch('./api/shop/redeem', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ buyerId, targetId, item }),
    });
    return res.json();
  },

  async sendChat(authorId, text, giftRequest = null) {
    const res = await fetch('./api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ authorId, text, giftRequest }),
    });
    return res.json();
  },

  async respondChatRequest(chatId, actorId, decision) {
    const res = await fetch('./api/chat/respond', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chatId, actorId, decision }),
    });
    return res.json();
  },

  initLiveSync(getViewerId, onSync) {
    this._getViewerId = getViewerId;
    this._onStateUpdate = onSync;

    const refresh = async (meta = null) => {
      const fresh = await this.pullState(this._getViewerId());
      if (fresh && this._onStateUpdate) {
        this._onStateUpdate(fresh, meta);
      }
    };

    // Hydrate immediately on boot
    refresh({ reason: 'boot' });

    // Real-time Server-Sent Events stream with auto-reconnect
    const connectSSE = () => {
      if (typeof EventSource === 'undefined') return;
      try {
        if (this._sse) this._sse.close();
        const es = new EventSource('./api/events');
        this._sse = es;

        es.addEventListener('state_changed', (ev) => {
          let meta = null;
          try {
            meta = JSON.parse(ev.data);
          } catch {
            // ignore
          }
          refresh(meta);
        });

        es.onerror = () => {
          try {
            es.close();
          } catch {
            // ignore
          }
          if (this._reconnectTimer) clearTimeout(this._reconnectTimer);
          this._reconnectTimer = setTimeout(connectSSE, 3000);
        };
      } catch {
        // Offline safe
      }
    };

    connectSSE();
    return { refresh };
  },
};
