const COMMUNITY_KEY = 'el_arbolito_mkt_community_v1';
const CHANNEL_NAME = 'el_arbolito_mkt_live_v1';

export const DEFAULT_PARTICIPANTS = [
  {
    id: 'part-sofi',
    name: 'Sofi · Diseño',
    shortName: 'Sofi',
    role: 'Diseño & Brand',
    initials: 'SD',
    avatarBg: 'linear-gradient(135deg, #f3d5a5, #c98d93)',
    online: true,
    activity: 'Decorando su árbol',
    tree: {
      name: 'El Arbolito de Navidad de Sofi',
      subtitle: 'Diseño & Brand · Edición 2026',
      atmosphere: 'velada',
      glaze: 'ivory',
      topper: 'star',
      lights: 'warm',
      baubles: 'vintage',
      snowEnabled: true,
    },
    gifts: [
      { id: 'sofi-g1', sender: 'Valeria · Contenido', size: 'small', category: 'gratitude', shape: 'cube', material: 'matte', color: 'ink_blue', ribbon: 'charcoal' },
      { id: 'sofi-g2', sender: 'Mateo · Paid Media', size: 'large', category: 'win', shape: 'tall', material: 'matte', color: 'ivory', ribbon: 'charcoal' },
      { id: 'sofi-g3', sender: 'Camila · Social', size: 'large', category: 'memory', shape: 'hatbox', material: 'matte', color: 'champagne', ribbon: 'charcoal' },
      { id: 'sofi-g4', sender: 'Lucas · Brand', size: 'small', category: 'wish', shape: 'flat', material: 'matte', color: 'charcoal', ribbon: 'brass' },
      { id: 'sofi-g5', sender: 'Elena · CRM', size: 'small', category: 'gratitude', shape: 'cube', material: 'matte', color: 'ivory', ribbon: 'charcoal' },
    ],
  },
  {
    id: 'part-mateo',
    name: 'Mateo · Paid Media',
    shortName: 'Mateo',
    role: 'Growth & Paid',
    initials: 'MP',
    avatarBg: 'linear-gradient(135deg, #7cd8e6, #284b7a)',
    online: true,
    activity: 'Viendo regalos en vivo',
    tree: {
      name: 'El Arbolito de Navidad de Mateo',
      subtitle: 'Paid Media · Edición 2026',
      atmosphere: 'aurora',
      glaze: 'ink',
      topper: 'diamond',
      lights: 'aurora',
      baubles: 'glass',
      snowEnabled: true,
    },
    gifts: [
      { id: 'mat-g1', sender: 'Sofi · Diseño', size: 'large', category: 'win', shape: 'tall', material: 'matte', color: 'ink_blue', ribbon: 'charcoal' },
      { id: 'mat-g2', sender: 'Diego · SEO & Data', size: 'small', category: 'wish', shape: 'cube', material: 'matte', color: 'ivory', ribbon: 'charcoal' },
      { id: 'mat-g3', sender: 'Andrés · Producto', size: 'small', category: 'memory', shape: 'flat', material: 'matte', color: 'charcoal', ribbon: 'brass' },
      { id: 'mat-g4', sender: 'Valeria · Contenido', size: 'small', category: 'gratitude', shape: 'cube', material: 'matte', color: 'champagne', ribbon: 'charcoal' },
    ],
  },
  {
    id: 'part-valeria',
    name: 'Valeria · Contenido',
    shortName: 'Valeria',
    role: 'Editorial & Copy',
    initials: 'VC',
    avatarBg: 'linear-gradient(135deg, #e8d8c4, #8ca692)',
    online: true,
    activity: 'Escribiendo un deseo',
    tree: {
      name: 'El Arbolito de Navidad de Valeria',
      subtitle: 'Contenido · Edición 2026',
      atmosphere: 'nordic',
      glaze: 'snow_white',
      topper: 'moon',
      lights: 'warm',
      baubles: 'ceramic',
      snowEnabled: true,
    },
    gifts: [
      { id: 'val-g1', sender: 'Camila · Social', size: 'large', category: 'memory', shape: 'hatbox', material: 'matte', color: 'ivory', ribbon: 'charcoal' },
      { id: 'val-g2', sender: 'Sofi · Diseño', size: 'small', category: 'gratitude', shape: 'cube', material: 'matte', color: 'ink_blue', ribbon: 'charcoal' },
      { id: 'val-g3', sender: 'Elena · CRM', size: 'large', category: 'wish', shape: 'tall', material: 'matte', color: 'champagne', ribbon: 'charcoal' },
      { id: 'val-g4', sender: 'Lucas · Brand', size: 'small', category: 'win', shape: 'cube', material: 'matte', color: 'charcoal', ribbon: 'brass' },
      { id: 'val-g5', sender: 'Diego · SEO & Data', size: 'small', category: 'gratitude', shape: 'flat', material: 'matte', color: 'ivory', ribbon: 'charcoal' },
      { id: 'val-g6', sender: 'Andrés · Producto', size: 'small', category: 'wish', shape: 'cube', material: 'matte', color: 'ink_blue', ribbon: 'charcoal' },
    ],
  },
  {
    id: 'part-diego',
    name: 'Diego · SEO & Data',
    shortName: 'Diego',
    role: 'Analytics & SEO',
    initials: 'DS',
    avatarBg: 'linear-gradient(135deg, #c6b8e8, #584c7c)',
    online: true,
    activity: 'En línea ahora',
    tree: {
      name: 'El Arbolito de Navidad de Diego',
      subtitle: 'SEO & Data · Edición 2026',
      atmosphere: 'sunset_snow',
      glaze: 'sage',
      topper: 'star',
      lights: 'warm',
      baubles: 'glass',
      snowEnabled: true,
    },
    gifts: [
      { id: 'die-g1', sender: 'Mateo · Paid Media', size: 'small', category: 'win', shape: 'cube', material: 'matte', color: 'charcoal', ribbon: 'brass' },
      { id: 'die-g2', sender: 'Sofi · Diseño', size: 'small', category: 'gratitude', shape: 'flat', material: 'matte', color: 'ivory', ribbon: 'charcoal' },
      { id: 'die-g3', sender: 'Camila · Social', size: 'large', category: 'memory', shape: 'tall', material: 'matte', color: 'ink_blue', ribbon: 'charcoal' },
    ],
  },
  {
    id: 'part-camila',
    name: 'Camila · Social',
    shortName: 'Camila',
    role: 'Social & Community',
    initials: 'CS',
    avatarBg: 'linear-gradient(135deg, #f6c4cf, #b26e84)',
    online: true,
    activity: 'Enviando un regalo',
    tree: {
      name: 'El Arbolito de Navidad de Camila',
      subtitle: 'Social Media · Edición 2026',
      atmosphere: 'sunset_snow',
      glaze: 'rose',
      topper: 'heart',
      lights: 'colorful',
      baubles: 'glass',
      snowEnabled: true,
    },
    gifts: [
      { id: 'cam-g1', sender: 'Valeria · Contenido', category: 'memory', shape: 'cube', material: 'matte', color: 'ivory', ribbon: 'charcoal' },
      { id: 'cam-g2', sender: 'Lucas · Brand', category: 'gratitude', shape: 'hatbox', material: 'matte', color: 'ink_blue', ribbon: 'charcoal' },
      { id: 'cam-g3', sender: 'Sofi · Diseño', category: 'wish', shape: 'tall', material: 'matte', color: 'champagne', ribbon: 'charcoal' },
      { id: 'cam-g4', sender: 'Mateo · Paid Media', category: 'win', shape: 'cube', material: 'matte', color: 'charcoal', ribbon: 'brass' },
    ],
  },
];

const DEFAULT_REQUESTS = [
  {
    id: 'req-welcome-1',
    direction: 'incoming', // 'incoming' | 'outgoing'
    participantId: 'part-sofi',
    participantName: 'Sofi · Diseño',
    giftId: 'gift-3',
    giftLabel: 'Regalo de Valeria · Contenido',
    message:
      '¡Hola! Vi que Valeria te dejó una caja preciosa bajo tu árbol ✨ ¿Me la cederías o intercambiamos? ¡Te dejo un paquete con música!',
    status: 'pending', // 'pending' | 'accepted' | 'declined'
    createdAt: '2026-12-16T15:30:00Z',
  },
];

function cloneDefault() {
  return {
    participants: structuredClone(DEFAULT_PARTICIPANTS),
    requests: structuredClone(DEFAULT_REQUESTS),
  };
}

export const CommunityStore = {
  channel: null,

  load() {
    try {
      const raw = localStorage.getItem(COMMUNITY_KEY);
      if (!raw) return cloneDefault();
      const parsed = JSON.parse(raw);
      return {
        participants:
          Array.isArray(parsed.participants) && parsed.participants.length > 0
            ? parsed.participants
            : structuredClone(DEFAULT_PARTICIPANTS),
        requests: Array.isArray(parsed.requests) ? parsed.requests : structuredClone(DEFAULT_REQUESTS),
      };
    } catch {
      return cloneDefault();
    }
  },

  clientId: `cli-${Math.random().toString(36).slice(2, 10)}-${Date.now().toString(36)}`,
  _syncTimer: null,
  _sse: null,
  _reconnectTimer: null,

  save(data, { skipRemote = false } = {}) {
    try {
      localStorage.setItem(COMMUNITY_KEY, JSON.stringify(data));
      this.broadcast({ type: 'community_sync', ts: Date.now() });
    } catch {
      // Ignore quota errors
    }
    if (!skipRemote) {
      this.pushRemote({ community: data });
    }
  },

  pushRemote(payload) {
    try {
      if (this._syncTimer) clearTimeout(this._syncTimer);
      this._syncTimer = setTimeout(() => {
        fetch('./api/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ clientId: this.clientId, ...payload }),
        }).catch(() => {
          // Offline-safe: localStorage remains source of truth until reconnected
        });
      }, 120);
    } catch {
      // Ignore offline errors
    }
  },

  syncUser(user) {
    if (!user?.email) return;
    try {
      fetch('./api/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientId: this.clientId, user }),
      }).catch(() => {});
    } catch {
      // Ignore
    }
  },

  initLiveSync(onSync) {
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        this.channel = new BroadcastChannel(CHANNEL_NAME);
        this.channel.onmessage = (ev) => {
          if (ev.data?.type === 'community_sync') {
            onSync(this.load());
          }
        };
      }
      window.addEventListener('storage', (ev) => {
        if (ev.key === COMMUNITY_KEY) {
          onSync(this.load());
        }
      });
    } catch {
      // Graceful fallback when BroadcastChannel is unavailable
    }

    // Hydrate from real-time server on startup
    fetch('./api/state', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((snap) => {
        if (snap?.community?.participants?.length) {
          const merged = {
            participants: snap.community.participants,
            requests: Array.isArray(snap.community.requests) ? snap.community.requests : [],
          };
          this.save(merged, { skipRemote: true });
          onSync(merged);
        }
      })
      .catch(() => {});

    // Real-time Server-Sent Events stream with auto-reconnect
    const connectSSE = () => {
      if (typeof EventSource === 'undefined') return;
      try {
        if (this._sse) this._sse.close();
        const es = new EventSource('./api/events');
        this._sse = es;

        es.addEventListener('state_update', (ev) => {
          try {
            const payload = JSON.parse(ev.data);
            if (payload.senderId === this.clientId) return;
            if (payload?.community?.participants?.length) {
              const merged = {
                participants: payload.community.participants,
                requests: Array.isArray(payload.community.requests) ? payload.community.requests : [],
              };
              this.save(merged, { skipRemote: true });
              onSync(merged);
            }
          } catch {
            // Ignore malformed SSE frame
          }
        });

        es.onerror = () => {
          try {
            es.close();
          } catch {
            // ignore
          }
          if (this._reconnectTimer) clearTimeout(this._reconnectTimer);
          this._reconnectTimer = setTimeout(connectSSE, 3500);
        };
      } catch {
        // Offline or static-only mode fallback
      }
    };

    connectSSE();
  },

  broadcast(payload) {
    try {
      this.channel?.postMessage(payload);
    } catch {
      // Ignore
    }
  },
};
