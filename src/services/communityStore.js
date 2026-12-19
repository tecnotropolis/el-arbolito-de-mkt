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
          giftMarket: Array.isArray(parsed.giftMarket) ? parsed.giftMarket : [],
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
      giftMarket: [],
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
        giftMarket: Array.isArray(snap.giftMarket) ? snap.giftMarket : [],
        appVersion: snap.appVersion || '',
        revealAt: snap.revealAt || PUBLIC_REVEAL_ISO,
        isPublicRevealOpen: Boolean(snap.isPublicRevealOpen),
        onlineClients: Number(snap.onlineClients) || 1,
        viewerBanned: Boolean(snap.viewerBanned),
        viewerApprovalStatus: snap.viewerApprovalStatus || 'guest',
        viewerRole: snap.viewerRole || 'guest',
        pendingCount: Number(snap.pendingCount) || 0,
        pendingResetCount: Number(snap.pendingResetCount) || 0,
        passwordResetRequests: Array.isArray(snap.passwordResetRequests) ? snap.passwordResetRequests : [],
        battleLog: Array.isArray(snap.battleLog) ? snap.battleLog : [],
        gardenCooldownMs: Number(snap.gardenCooldownMs) || 1 * 60 * 60 * 1000,
        latestBonusNotice: snap.latestBonusNotice || null,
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

  async approveParticipant(adminId, targetId, decision = 'approved') {
    const res = await fetch('./api/admin/approve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ adminId, targetId, decision }),
    });
    return res.json();
  },

  async resetParticipantPassword(adminId, targetId, customTempPassword = '') {
    const res = await fetch('./api/admin/reset-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ adminId, targetId, customTempPassword }),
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

  async reactGift(targetId, giftId, emoji, actorId = '') {
    const res = await fetch('./api/gift/react', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetId, giftId, emoji, actorId }),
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

  async getAppVersion() {
    try {
      const res = await fetch(`./api/version?t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  },

  async broadcastRefresh(adminId, message = '') {
    const res = await fetch('./api/admin/broadcast-refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ adminId, message }),
    });
    return res.json();
  },

  async plantPoopGarden(userId) {
    const res = await fetch('./api/battle/garden/plant', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId }),
    });
    return res.json();
  },

  async harvestPoopGarden(userId) {
    const res = await fetch('./api/battle/garden/harvest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId }),
    });
    return res.json();
  },

  async buyBattleUnit(buyerId, unitKey, packs = 1, targetId = '') {
    const res = await fetch('./api/battle/buy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ buyerId, unitKey, packs, targetId: targetId || buyerId }),
    });
    return res.json();
  },

  async repairTerritory(userId) {
    const res = await fetch('./api/battle/repair', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId }),
    });
    return res.json();
  },

  async launchBattleAttack(attackerId, targetId, deployment, formation = 'balanced') {
    const res = await fetch('./api/battle/attack', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ attackerId, targetId, deployment, formation }),
    });
    return res.json();
  },

  async invokeJefeSupremo(attackerId, { destroyIds = [], stealGiftsIds = [], stealHeartsId = '' } = {}) {
    const res = await fetch('./api/battle/jefe-supremo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ attackerId, destroyIds, stealGiftsIds, stealHeartsId }),
    });
    return res.json();
  },

  async finishArenaMatch(payload) {
    const res = await fetch('./api/battle/arena-finish', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return res.json();
  },

  async createMarketListing(payload) {
    const res = await fetch('./api/market/list', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return res.json();
  },

  async cancelMarketListing(sellerId, listingId) {
    const res = await fetch('./api/market/cancel', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sellerId, listingId }),
    });
    return res.json();
  },

  async buyMarketListing(buyerId, listingId, mode = 'store', targetParticipantId = '') {
    const res = await fetch('./api/market/buy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ buyerId, listingId, mode, targetParticipantId }),
    });
    return res.json();
  },

  async sendInventoryGift(ownerId, inventoryGiftId, targetParticipantId) {
    const res = await fetch('./api/market/inventory/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ownerId, inventoryGiftId, targetParticipantId }),
    });
    return res.json();
  },

  initLiveSync(getViewerId, onSync, onAppUpdate = null) {
    this._getViewerId = getViewerId;
    this._onStateUpdate = onSync;
    this._onAppUpdate = onAppUpdate;
    this._knownAppVersion = null;
    this._updateTriggered = false;

    const handleIncomingVersion = (incomingVersion, reason = 'new_deploy', message = '') => {
      if (!incomingVersion) return;
      if (!this._knownAppVersion) {
        this._knownAppVersion = incomingVersion;
        return;
      }
      if (incomingVersion !== this._knownAppVersion && !this._updateTriggered) {
        this._updateTriggered = true;
        if (this._onAppUpdate) {
          this._onAppUpdate({ reason, appVersion: incomingVersion, message });
        }
      }
    };

    const refresh = async (meta = null) => {
      const fresh = await this.pullState(this._getViewerId());
      if (fresh) {
        handleIncomingVersion(fresh.appVersion, 'new_deploy');
        if (this._onStateUpdate) {
          this._onStateUpdate(fresh, meta);
        }
      }
    };

    const checkVersionNow = async () => {
      const info = await this.getAppVersion();
      if (info?.appVersion) {
        handleIncomingVersion(info.appVersion, 'new_deploy');
      }
    };

    // Hydrate immediately on boot
    refresh({ reason: 'boot' });

    // Real-time Server-Sent Events stream with auto-reconnect + live deploy/refresh broadcast
    const connectSSE = () => {
      if (typeof EventSource === 'undefined') return;
      try {
        if (this._sse) this._sse.close();
        const es = new EventSource('./api/events');
        this._sse = es;

        es.addEventListener('connected', (ev) => {
          try {
            const data = JSON.parse(ev.data);
            handleIncomingVersion(data?.appVersion, 'new_deploy');
          } catch {
            // ignore
          }
        });

        es.addEventListener('app_refresh', (ev) => {
          if (this._updateTriggered) return;
          this._updateTriggered = true;
          let data = {};
          try {
            data = JSON.parse(ev.data) || {};
          } catch {
            // ignore
          }
          if (this._onAppUpdate) {
            this._onAppUpdate({
              reason: 'admin_broadcast',
              appVersion: data.appVersion || this._knownAppVersion,
              message: data.message || '',
            });
          }
        });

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

    // Background safety net for mobile PWAs coming back from sleep/background
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          checkVersionNow();
          refresh({ reason: 'visibility' });
        }
      });
    }
    if (this._versionPollTimer) clearInterval(this._versionPollTimer);
    this._versionPollTimer = setInterval(checkVersionNow, 45000);

    return { refresh, checkVersionNow };
  },
};
