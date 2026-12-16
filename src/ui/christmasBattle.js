import {
  BATTLE_UNITS,
  EMPTY_BATTLE_STATE,
  GARDEN_COOLDOWN_MS,
  GARDEN_REWARD_HEARTS,
  TERRITORY_REPAIR_COST,
} from '../data/battleCatalog.js';
import { CommunityStore } from '../services/communityStore.js';

const WORLD_W = 920;
const WORLD_H = 540;

const FORMATIONS = [
  {
    id: 'balanced',
    icon: '⚔️',
    name: 'Asalto Real',
    bonus: '+12% daño muralla · −15% bajas',
  },
  {
    id: 'ground_phalanx',
    icon: '🛡️',
    name: 'Falange Tierra',
    bonus: '+18% poder Asedio y Lanzapopó',
  },
  {
    id: 'air_wedge',
    icon: '✈️',
    name: 'Cuña Aérea',
    bonus: '+18% poder Aviones y Dragones',
  },
];

function formatCountdown(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m ${String(sec).padStart(2, '0')}s`;
}

function getParticipantBattle(p) {
  const b = p?.battle || {};
  return {
    territoryHp: typeof b.territoryHp === 'number' ? b.territoryHp : 100,
    conqueredBy: b.conqueredBy || null,
    army: { ...EMPTY_BATTLE_STATE.army, ...(b.army || {}) },
    defenses: { ...EMPTY_BATTLE_STATE.defenses, ...(b.defenses || {}) },
    garden: { ...EMPTY_BATTLE_STATE.garden, ...(b.garden || {}) },
    stats: { ...EMPTY_BATTLE_STATE.stats, ...(b.stats || {}) },
  };
}

function computeMight(b) {
  return (
    (Number(b?.army?.siege_troops) || 0) * 40 +
    (Number(b?.army?.poop_elves) || 0) * 50 +
    (Number(b?.army?.medieval_planes) || 0) * 160 +
    (Number(b?.army?.fire_dragons) || 0) * 260 +
    (Number(b?.defenses?.anti_air) || 0) * 180 +
    (Number(b?.defenses?.ground_defense) || 0) * 200
  );
}

function sumValues(obj) {
  if (!obj) return 0;
  return Object.values(obj).reduce((s, v) => s + (Number(v) || 0), 0);
}

function summarizeCasualties(lostMap) {
  if (!lostMap) return 'Sin bajas';
  const parts = [];
  if (lostMap.siege_troops) parts.push(`${lostMap.siege_troops} ⚔️ Asedio`);
  if (lostMap.poop_elves) parts.push(`${lostMap.poop_elves} 💩 Popó`);
  if (lostMap.medieval_planes) parts.push(`${lostMap.medieval_planes} ✈️ Aviones`);
  if (lostMap.fire_dragons) parts.push(`${lostMap.fire_dragons} 🐉 Dragones`);
  if (lostMap.anti_air) parts.push(`${lostMap.anti_air} 🎯 Antiaéreas`);
  if (lostMap.ground_defense) parts.push(`${lostMap.ground_defense} 🏰 Def. Tierra`);
  return parts.length ? parts.join(' · ') : 'Sin bajas';
}

function getFormationLabel(id) {
  const f = FORMATIONS.find((x) => x.id === id) || FORMATIONS[0];
  return `${f.icon} ${f.name}`;
}

export function createChristmasBattleController({
  dialog,
  getCommunity,
  getCurrentUser,
  getHeartsBalance,
  applyLiveSnapshot,
  showToast,
  sound,
  onVisitTree,
  openAuthModal,
  openDialogSmoothly,
}) {
  if (!dialog) {
    return {
      open: () => {},
      sync: () => {},
      playLiveBattle: () => {},
      updateGardenBadge: () => {},
    };
  }

  const tabs = Array.from(dialog.querySelectorAll('[data-battle-tab]'));
  const panels = {
    map: dialog.querySelector('#battle-panel-map'),
    garden: dialog.querySelector('#battle-panel-garden'),
    armory: dialog.querySelector('#battle-panel-armory'),
    warlog: dialog.querySelector('#battle-panel-warlog'),
  };

  const canvas = dialog.querySelector('#battle-map-canvas');
  const ctx = canvas?.getContext('2d') || null;
  const balanceEl = dialog.querySelector('#battle-hearts-balance');
  const mightEl = dialog.querySelector('#battle-might-value');
  const coordsEl = dialog.querySelector('#battle-map-coords');
  const armyStripEl = dialog.querySelector('#battle-my-army-strip');
  const territoryChipsEl = dialog.querySelector('#battle-territory-chips');
  const selectedCardEl = dialog.querySelector('#battle-selected-territory');
  const reportBoxEl = dialog.querySelector('#battle-last-report');
  const gardenBoxEl = dialog.querySelector('#battle-garden-card');
  const armoryGridEl = dialog.querySelector('#battle-armory-grid');
  const rankingListEl = dialog.querySelector('#battle-ranking-list');
  const logListEl = dialog.querySelector('#battle-warlog-list');
  const gardenTabBadge = dialog.querySelector('#battle-garden-ready-dot');
  const topbarBattleBadge = document.getElementById('battle-ready-badge');

  let activeTab = 'map';
  let selectedTerritoryId = null;
  let selectedFormation = 'balanced';
  let deployment = { siege_troops: 0, poop_elves: 0, medieval_planes: 0, fire_dragons: 0 };
  let territoryNodes = []; // [{ id, wx, wy, sx, sy, r, participant }]
  let activeAnimation = null; // { battle, startMs, durationMs }
  let rafId = null;
  let lastBattleReport = null;
  let isBusy = false;

  // Lords Mobile Kingdom Map Camera (pan + zoom in world space)
  const cam = {
    x: WORLD_W / 2,
    y: WORLD_H / 2,
    zoom: 1,
    targetX: WORLD_W / 2,
    targetY: WORLD_H / 2,
    targetZoom: 1,
  };

  // Ambient floating magical dust motes (inspired by lordsmobile.igg.com particles)
  const dustMotes = Array.from({ length: 34 }, (_, i) => ({
    wx: ((i * 197) % WORLD_W),
    wy: ((i * 131) % WORLD_H),
    r: 1.2 + (i % 3) * 0.85,
    vx: 4 + (i % 5) * 2.2,
    vy: -6 - (i % 4) * 2.5,
    hue: i % 3 === 0 ? 'rgba(255, 224, 130, 0.55)' : i % 3 === 1 ? 'rgba(130, 232, 255, 0.45)' : 'rgba(255, 255, 255, 0.4)',
  }));

  // Decorative Kingdom Terrain Props (mountains + pine clusters around the Wonder)
  const mountainPeaks = [
    { x: 95, y: 74, s: 1.05 },
    { x: 165, y: 58, s: 0.85 },
    { x: 760, y: 66, s: 1.15 },
    { x: 830, y: 92, s: 0.88 },
    { x: 86, y: 465, s: 0.92 },
    { x: 834, y: 458, s: 1.02 },
  ];
  const pineGroves = [
    { x: 240, y: 90 }, { x: 262, y: 102 }, { x: 660, y: 88 }, { x: 685, y: 104 },
    { x: 140, y: 265 }, { x: 785, y: 255 }, { x: 230, y: 460 }, { x: 695, y: 452 },
    { x: 350, y: 486 }, { x: 585, y: 482 },
  ];

  const getActiveParticipants = () => {
    const comm = getCommunity();
    return (comm?.participants || []).filter((p) => !p.banned && p.approvalStatus !== 'pending');
  };

  const getMe = () => {
    const cu = getCurrentUser();
    if (!cu?.id) return null;
    return getActiveParticipants().find((p) => p.id === cu.id) || null;
  };

  const getGardenCooldown = () => {
    const comm = getCommunity();
    return Number(comm?.gardenCooldownMs) || GARDEN_COOLDOWN_MS;
  };

  function clampCamera() {
    cam.targetZoom = Math.max(0.85, Math.min(2.15, cam.targetZoom));
    const padX = WORLD_W * 0.42;
    const padY = WORLD_H * 0.42;
    cam.targetX = Math.max(WORLD_W / 2 - padX, Math.min(WORLD_W / 2 + padX, cam.targetX));
    cam.targetY = Math.max(WORLD_H / 2 - padY, Math.min(WORLD_H / 2 + padY, cam.targetY));
  }

  function updateCoordsBadge() {
    if (!coordsEl) return;
    const tx = Math.round((cam.x / WORLD_W) * 999);
    const ty = Math.round((cam.y / WORLD_H) * 999);
    coordsEl.textContent = `K:24 · X:${String(tx).padStart(3, '0')} Y:${String(ty).padStart(3, '0')}`;
  }

  function centerOnTerritory(id, zoom = 1.32) {
    const node = territoryNodes.find((n) => n.id === id);
    if (!node) return;
    cam.targetX = node.wx;
    cam.targetY = node.wy;
    cam.targetZoom = zoom;
    clampCamera();
  }

  function resetCamera() {
    cam.targetX = WORLD_W / 2;
    cam.targetY = WORLD_H / 2;
    cam.targetZoom = 1;
    clampCamera();
  }

  dialog.querySelector('#btn-map-zoom-in')?.addEventListener('click', () => {
    sound?.playSoftClick?.();
    cam.targetZoom += 0.28;
    clampCamera();
  });
  dialog.querySelector('#btn-map-zoom-out')?.addEventListener('click', () => {
    sound?.playSoftClick?.();
    cam.targetZoom -= 0.28;
    clampCamera();
  });
  dialog.querySelector('#btn-map-center-me')?.addEventListener('click', () => {
    sound?.playSoftClick?.();
    const me = getMe();
    if (me) {
      selectedTerritoryId = me.id;
      centerOnTerritory(me.id, 1.35);
      renderSelectedTerritory();
      renderTerritoryChips();
    } else {
      resetCamera();
    }
  });
  dialog.querySelector('#btn-map-reset')?.addEventListener('click', () => {
    sound?.playSoftClick?.();
    resetCamera();
  });

  const setActiveTab = (tabId) => {
    activeTab = tabId;
    tabs.forEach((btn) => {
      const sel = btn.dataset.battleTab === tabId;
      btn.setAttribute('aria-selected', String(sel));
      btn.classList.toggle('is-active', sel);
    });
    Object.entries(panels).forEach(([id, node]) => {
      if (node) node.hidden = id !== tabId;
    });
    if (tabId === 'map') {
      resizeMapCanvas();
      startMapLoop();
    }
    renderAll();
  };

  tabs.forEach((btn) => {
    btn.addEventListener('click', () => {
      sound?.playSoftClick?.();
      setActiveTab(btn.dataset.battleTab || 'map');
    });
  });

  // Concentric Lords Mobile Kingdom ring layout around the Central Golden Christmas Wonder!
  function computeKingdomLayout(list) {
    const n = list.length;
    if (n === 0) return [];
    const cx = WORLD_W / 2;
    const cy = WORLD_H / 2;

    return list.map((p, idx) => {
      let hash = 0;
      for (let i = 0; i < p.id.length; i++) hash = (hash * 31 + p.id.charCodeAt(i)) % 997;

      // Arrange castles in an elliptical inner + outer royal ring around the central Golden Wonder
      const innerCount = Math.min(n, 8);
      let wx;
      let wy;
      if (idx < innerCount) {
        const angle = (idx / innerCount) * Math.PI * 2 - Math.PI * 0.5 + ((hash % 7) - 3) * 0.03;
        const rx = innerCount <= 4 ? 210 : 285;
        const ry = innerCount <= 4 ? 135 : 172;
        wx = cx + Math.cos(angle) * rx;
        wy = cy + Math.sin(angle) * ry;
      } else {
        const outerIdx = idx - innerCount;
        const outerTotal = Math.max(1, n - innerCount);
        const angle = (outerIdx / outerTotal) * Math.PI * 2 - Math.PI * 0.35;
        wx = cx + Math.cos(angle) * 395;
        wy = cy + Math.sin(angle) * 218;
      }

      return {
        id: p.id,
        wx: Math.max(84, Math.min(WORLD_W - 84, wx)),
        wy: Math.max(74, Math.min(WORLD_H - 86, wy)),
        r: 32,
        participant: p,
      };
    });
  }

  function resizeMapCanvas() {
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 10) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(rect.width);
    const h = Math.round(rect.height);
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
    }
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function worldToScreen(wx, wy, w, h, shakeX = 0, shakeY = 0) {
    const baseScale = Math.min(w / WORLD_W, h / WORLD_H);
    const scale = baseScale * cam.zoom;
    return {
      x: (wx - cam.x) * scale + w / 2 + shakeX,
      y: (wy - cam.y) * scale + h / 2 + shakeY,
      scale,
    };
  }

  // Draw painterly snow-capped mountain peaks (Lords Mobile realm border)
  function drawMountain(x, y, s) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    ctx.beginPath();
    ctx.moveTo(-34, 22);
    ctx.lineTo(-4, -26);
    ctx.lineTo(30, 22);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, -26, 0, 22);
    g.addColorStop(0, '#eef7ff');
    g.addColorStop(0.4, '#7d9ab8');
    g.addColorStop(1, '#263a52');
    ctx.fillStyle = g;
    ctx.fill();
    // Sunlit right snow ridge
    ctx.beginPath();
    ctx.moveTo(-4, -26);
    ctx.lineTo(10, -4);
    ctx.lineTo(1, -9);
    ctx.lineTo(-10, -2);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    ctx.fill();
    ctx.restore();
  }

  function drawPineCluster(x, y) {
    ctx.save();
    ctx.translate(x, y);
    [
      [-8, 3, 0.8],
      [7, 4, 0.75],
      [0, -2, 1.0],
    ].forEach(([ox, oy, sc]) => {
      ctx.fillStyle = '#194538';
      ctx.beginPath();
      ctx.moveTo(ox, oy - 13 * sc);
      ctx.lineTo(ox - 7 * sc, oy + 4 * sc);
      ctx.lineTo(ox + 7 * sc, oy + 4 * sc);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(235, 248, 255, 0.75)';
      ctx.beginPath();
      ctx.moveTo(ox, oy - 13 * sc);
      ctx.lineTo(ox - 3.5 * sc, oy - 5 * sc);
      ctx.lineTo(ox + 3.5 * sc, oy - 5 * sc);
      ctx.closePath();
      ctx.fill();
    });
    ctx.restore();
  }

  // Draw Central Golden Christmas Wonder Palace (inspired by Lords Mobile 'Conquer Realms' Golden Wonder)
  function drawGoldenWonder(cx, cy, tSec) {
    ctx.save();
    ctx.translate(cx, cy);

    // Radiant golden pulsing floor aura
    const pulse = 1 + Math.sin(tSec * 2.4) * 0.08;
    const aura = ctx.createRadialGradient(0, 0, 10, 0, 0, 62 * pulse);
    aura.addColorStop(0, 'rgba(255, 224, 120, 0.45)');
    aura.addColorStop(0.55, 'rgba(240, 152, 52, 0.16)');
    aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, 62 * pulse, 0, Math.PI * 2);
    ctx.fill();

    // Octagonal gilded Wonder plaza platform
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const px = Math.cos(a) * 38;
      const py = Math.sin(a) * 26;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = '#25334a';
    ctx.fill();
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = '#f2c762';
    ctx.stroke();

    // Golden Palace Citadel Keep
    const wallGrad = ctx.createLinearGradient(-22, -26, 22, 16);
    wallGrad.addColorStop(0, '#ffe496');
    wallGrad.addColorStop(0.5, '#d69738');
    wallGrad.addColorStop(1, '#7c4e18');
    ctx.fillStyle = wallGrad;
    ctx.fillRect(-18, -14, 36, 24);
    // Flanking golden spires
    ctx.fillRect(-24, -18, 9, 26);
    ctx.fillRect(15, -18, 9, 26);
    // Central royal roof spire
    ctx.beginPath();
    ctx.moveTo(0, -38);
    ctx.lineTo(-14, -14);
    ctx.lineTo(14, -14);
    ctx.closePath();
    ctx.fillStyle = '#c83434';
    ctx.fill();
    ctx.strokeStyle = '#ffe59c';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    // Gate arch
    ctx.fillStyle = '#201818';
    ctx.beginPath();
    ctx.arc(0, 10, 6, Math.PI, 0);
    ctx.fill();

    // Crown star atop Wonder
    ctx.fillStyle = '#fff5be';
    ctx.beginPath();
    ctx.arc(0, -40, 4.2, 0, Math.PI * 2);
    ctx.fill();

    // Wonder label plate
    ctx.font = '800 8.5px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffe59c';
    ctx.fillText('👑 WONDER REINO #24', 0, 36);
    ctx.restore();
  }

  // Draw 2.5D Isometric Stone Castle Fortress + Participant's Pantone Christmas Tree Keep + Defense Turrets!
  function drawCastleFortress(node, isMe, isSel, tSec) {
    const p = node.participant;
    const b = getParticipantBattle(p);
    const hp = b.territoryHp;
    const isConquered = Boolean(b.conqueredBy);
    const isBurning = (hp > 0 && hp < 65) || isConquered;
    const isRuined = hp === 0;
    const might = computeMight(b);
    const treeHex = /^#[0-9a-f]{6}$/i.test(p.treeConfig?.branchColor || '')
      ? p.treeConfig.branchColor
      : '#26694a';

    ctx.save();
    ctx.translate(node.wx, node.wy);

    // 1. Isometric Turf Hex/Diamond Tile under the Castle
    ctx.beginPath();
    ctx.moveTo(0, -28);
    ctx.lineTo(40, 0);
    ctx.lineTo(0, 28);
    ctx.lineTo(-40, 0);
    ctx.closePath();
    ctx.fillStyle = isMe
      ? 'rgba(246, 204, 106, 0.24)'
      : isRuined
        ? 'rgba(90, 34, 34, 0.42)'
        : isConquered
          ? 'rgba(218, 68, 56, 0.24)'
          : 'rgba(66, 146, 128, 0.22)';
    ctx.fill();
    ctx.lineWidth = isSel ? 2.8 : isMe ? 2 : 1.2;
    ctx.strokeStyle = isSel
      ? '#ffe68c'
      : isMe
        ? '#f4c55c'
        : isConquered || isRuined
          ? '#ff6b5e'
          : 'rgba(170, 218, 255, 0.42)';
    ctx.stroke();

    // Pulsing golden selection halo (Lords Mobile target lock)
    if (isSel) {
      const pulse = 4 + Math.sin(tSec * 5.2) * 3;
      ctx.beginPath();
      ctx.ellipse(0, 2, 42 + pulse, 28 + pulse * 0.65, 0, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 228, 126, 0.78)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // 2. 2.5D Stone Curtain Wall & Battlements
    ctx.fillStyle = isRuined ? '#4b454c' : isMe ? '#8c9eb4' : '#73859c';
    ctx.strokeStyle = isMe ? '#f6d27a' : '#2a3748';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(-24, -4, 48, 20, 4);
    ctx.fill();
    ctx.stroke();

    // Crenellations / Merlons across castle wall
    for (let mx = -22; mx <= 16; mx += 9) {
      if (isRuined && mx === -4) continue; // breached wall gap at 0% HP!
      ctx.fillStyle = isRuined ? '#5c5259' : '#a4b5c9';
      ctx.fillRect(mx, -8, 6, 5);
    }

    // Corner Stone Watchtowers
    [
      [-26, -12],
      [18, -12],
    ].forEach(([tx, ty]) => {
      ctx.fillStyle = isRuined ? '#4f4850' : '#7d8fa8';
      ctx.fillRect(tx, ty, 8, 24);
      ctx.fillStyle = isMe ? '#d99e32' : isConquered ? '#c43b3b' : '#2e6cb8';
      ctx.beginPath();
      ctx.moveTo(tx - 1, ty);
      ctx.lineTo(tx + 4, ty - 8);
      ctx.lineTo(tx + 9, ty);
      ctx.closePath();
      ctx.fill();
    });

    // Castle Gatehouse Arch
    ctx.fillStyle = '#1b1d26';
    ctx.beginPath();
    ctx.arc(0, 16, 6, Math.PI, 0);
    ctx.fill();

    // 3. Christmas Tree Keep rising inside the Castle Courtyard (with participant's Pantone color!)
    ctx.fillStyle = '#5c381f';
    ctx.fillRect(-2.5, -6, 5, 7);
    ctx.fillStyle = treeHex;
    ctx.beginPath();
    ctx.moveTo(0, -34);
    ctx.lineTo(-14, -4);
    ctx.lineTo(14, -4);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.68)';
    ctx.lineWidth = 1;
    ctx.stroke();
    // Top golden star (absent if stripped to 0% HP!)
    if (!isRuined) {
      ctx.fillStyle = '#ffe58f';
      ctx.beginPath();
      ctx.arc(0, -36, 3.3, 0, Math.PI * 2);
      ctx.fill();
    }

    // 4. Visible Mounted Self-Defense Turrets flanking the Fortress!
    if (b.defenses.anti_air > 0) {
      // Glowing Anti-Air Flak Turret (left bastion)
      ctx.fillStyle = 'rgba(30, 118, 200, 0.92)';
      ctx.beginPath();
      ctx.arc(-32, -10, 9.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#8ce0ff';
      ctx.lineWidth = 1.3;
      ctx.stroke();
      ctx.font = '11px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('🎯', -32, -10);
    }
    if (b.defenses.ground_defense > 0) {
      // Fortified Ground Bastion Tower (right bastion)
      ctx.fillStyle = 'rgba(180, 118, 36, 0.94)';
      ctx.beginPath();
      ctx.arc(32, -10, 9.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffe194';
      ctx.lineWidth = 1.3;
      ctx.stroke();
      ctx.font = '11px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('🏰', 32, -10);
    }

    // 5. Animated Castle Fire & Smoke Plumes when damaged or conquered!
    if (isBurning) {
      const flick = Math.sin(tSec * 14 + node.wx) * 2.5;
      ctx.fillStyle = 'rgba(255, 118, 32, 0.85)';
      ctx.beginPath();
      ctx.arc(-10, -2 + flick * 0.4, 5.5, 0, Math.PI * 2);
      ctx.arc(11, -3 - flick * 0.4, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 224, 110, 0.9)';
      ctx.beginPath();
      ctx.arc(-10, -2, 2.8, 0, Math.PI * 2);
      ctx.arc(11, -3, 2.5, 0, Math.PI * 2);
      ctx.fill();
      // Rising smoke wisps
      const smokeY = -14 - ((tSec * 18 + node.wy) % 18);
      ctx.fillStyle = 'rgba(40, 44, 54, 0.42)';
      ctx.beginPath();
      ctx.arc(-9, smokeY, 5, 0, Math.PI * 2);
      ctx.arc(10, smokeY - 4, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // 6. Lords Mobile Wall HP Bar (beveled metallic track + % label)
    const barW = 60;
    const barH = 8;
    const bx = -barW / 2;
    const by = 20;
    ctx.fillStyle = 'rgba(8, 12, 20, 0.88)';
    ctx.fillRect(bx - 1.5, by - 1.5, barW + 3, barH + 3);
    ctx.strokeStyle = 'rgba(242, 200, 108, 0.65)';
    ctx.lineWidth = 0.9;
    ctx.strokeRect(bx - 1.5, by - 1.5, barW + 3, barH + 3);
    ctx.fillStyle = hp > 60 ? '#3ee082' : hp > 30 ? '#f6be44' : '#ff4444';
    ctx.fillRect(bx, by, (barW * hp) / 100, barH);
    ctx.font = '800 8px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(`${hp}%`, 0, by + barH / 2 + 0.5);

    // 7. Royal Heraldic Nameplate + Might Badge
    const shortName = p.name.length > 12 ? `${p.name.slice(0, 11)}…` : p.name;
    const labelText = isMe ? `★ ${shortName}` : shortName;
    ctx.font = isMe ? '800 10.5px Inter, sans-serif' : '700 10px Inter, sans-serif';
    const plateW = Math.max(66, ctx.measureText(labelText).width + 16);
    ctx.fillStyle = isMe
      ? 'rgba(136, 92, 18, 0.92)'
      : isRuined
        ? 'rgba(116, 26, 28, 0.92)'
        : 'rgba(14, 24, 42, 0.9)';
    ctx.beginPath();
    ctx.roundRect(-plateW / 2, by + 11, plateW, 16, 5);
    ctx.fill();
    ctx.strokeStyle = isMe ? '#ffe188' : 'rgba(176, 214, 255, 0.45)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = isMe ? '#fff4cc' : '#f2f7ff';
    ctx.fillText(labelText, 0, by + 19.5);

    if (might > 0) {
      ctx.font = '700 8px Inter, sans-serif';
      ctx.fillStyle = '#ffd978';
      ctx.fillText(`⚡ ${might}`, 0, by + 33);
    }

    ctx.restore();
  }

  // Draw animated Lords Mobile Marching Lane with moving glowing chevrons!
  function drawMarchingLane(src, dst, color, tSec, dashed = false) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = dashed ? 2 : 3.2;
    if (dashed) ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(src.wx, src.wy);
    ctx.lineTo(dst.wx, dst.wy);
    ctx.stroke();
    ctx.setLineDash([]);

    // Animated directional chevrons marching toward target
    const dx = dst.wx - src.wx;
    const dy = dst.wy - src.wy;
    const dist = Math.hypot(dx, dy);
    const angle = Math.atan2(dy, dx);
    const step = 36;
    const offset = (tSec * 52) % step;
    for (let d = offset; d < dist - 20; d += step) {
      const px = src.wx + (dx / dist) * d;
      const py = src.wy + (dy / dist) * d;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(angle);
      ctx.strokeStyle = '#ffe594';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-4, -4);
      ctx.lineTo(2, 0);
      ctx.lineTo(-4, 4);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  function drawMapFrame(nowMs) {
    if (!canvas || !ctx || !dialog.open || activeTab !== 'map') {
      rafId = null;
      return;
    }
    const rect = canvas.getBoundingClientRect();
    const w = rect.width;
    const h = rect.height;
    if (w < 10 || h < 10) {
      rafId = requestAnimationFrame(drawMapFrame);
      return;
    }
    resizeMapCanvas();

    // Smooth camera interpolation
    cam.x += (cam.targetX - cam.x) * 0.16;
    cam.y += (cam.targetY - cam.y) * 0.16;
    cam.zoom += (cam.targetZoom - cam.zoom) * 0.16;
    updateCoordsBadge();

    const participants = getActiveParticipants();
    const me = getMe();
    territoryNodes = computeKingdomLayout(participants);
    const tSec = nowMs * 0.001;

    // Screen shake during siege impact phase!
    let shakeX = 0;
    let shakeY = 0;
    if (activeAnimation) {
      const pAnim = (nowMs - activeAnimation.startMs) / activeAnimation.durationMs;
      if (pAnim > 0.42 && pAnim < 0.78) {
        const intensity = Math.sin(((pAnim - 0.42) / 0.36) * Math.PI) * 5.5;
        shakeX = Math.sin(nowMs * 0.09) * intensity;
        shakeY = Math.cos(nowMs * 0.11) * intensity;
      }
    }

    // 1. Rich Lords Mobile Dark-Slate & Frosted-Emerald Kingdom Backdrop
    const bgGrad = ctx.createRadialGradient(w * 0.5, h * 0.45, 20, w * 0.5, h * 0.5, Math.max(w, h) * 0.78);
    bgGrad.addColorStop(0, '#1e3e4d');
    bgGrad.addColorStop(0.55, '#13283c');
    bgGrad.addColorStop(1, '#0b1626');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // Transform into interactive Kingdom World Space
    const baseScale = Math.min(w / WORLD_W, h / WORLD_H);
    const scale = baseScale * cam.zoom;
    ctx.save();
    ctx.translate(w / 2 + shakeX, h / 2 + shakeY);
    ctx.scale(scale, scale);
    ctx.translate(-cam.x, -cam.y);

    // Isometric Kingdom Diamond Tile Grid (classic Lords Mobile Kingdom Map look)
    ctx.strokeStyle = 'rgba(154, 212, 240, 0.08)';
    ctx.lineWidth = 1;
    const tileW = 64;
    const tileH = 38;
    for (let gx = -WORLD_W; gx < WORLD_W * 2; gx += tileW) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx + WORLD_H * (tileW / tileH), WORLD_H);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx - WORLD_H * (tileW / tileH), WORLD_H);
      ctx.stroke();
    }

    // Winding Glacial Kingdom River
    ctx.strokeStyle = 'rgba(92, 188, 242, 0.25)';
    ctx.lineWidth = 22;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-40, WORLD_H * 0.78);
    ctx.bezierCurveTo(WORLD_W * 0.26, WORLD_H * 0.54, WORLD_W * 0.64, WORLD_H * 0.86, WORLD_W + 40, WORLD_H * 0.24);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(196, 240, 255, 0.22)';
    ctx.lineWidth = 5;
    ctx.stroke();

    // Painterly Mountains & Pine Groves around Kingdom Edges
    mountainPeaks.forEach((m) => drawMountain(m.x, m.y, m.s));
    pineGroves.forEach((g) => drawPineCluster(g.x, g.y));

    // Kingdom Supply Roads radiating from the Central Wonder
    ctx.strokeStyle = 'rgba(244, 206, 120, 0.14)';
    ctx.setLineDash([4, 7]);
    ctx.lineWidth = 1.5;
    territoryNodes.forEach((n) => {
      ctx.beginPath();
      ctx.moveTo(WORLD_W / 2, WORLD_H / 2);
      ctx.lineTo(n.wx, n.wy);
      ctx.stroke();
    });
    ctx.setLineDash([]);

    // Central Golden Christmas Wonder Citadel
    drawGoldenWonder(WORLD_W / 2, WORLD_H / 2, tSec);

    // Tactical Marching Preview Lane (when player selects an enemy castle before launching!)
    if (!activeAnimation && me && selectedTerritoryId && selectedTerritoryId !== me.id) {
      const myNode = territoryNodes.find((n) => n.id === me.id);
      const tgtNode = territoryNodes.find((n) => n.id === selectedTerritoryId);
      if (myNode && tgtNode) {
        drawMarchingLane(myNode, tgtNode, 'rgba(255, 96, 76, 0.65)', tSec, true);
      }
    }

    // Draw Every Participant's 2.5D Stone Castle Fortress (sorted back-to-front by Y for clean isometric depth!)
    const sortedNodes = [...territoryNodes].sort((a, b) => a.wy - b.wy);
    sortedNodes.forEach((node) => {
      const isMe = Boolean(me && node.id === me.id);
      const isSel = selectedTerritoryId === node.id;
      drawCastleFortress(node, isMe, isSel, tSec);
    });

    // Save screen positions for crisp hit-testing
    territoryNodes.forEach((n) => {
      const sc = worldToScreen(n.wx, n.wy, w, h);
      n.sx = sc.x;
      n.sy = sc.y;
      n.sr = n.r * sc.scale;
    });

    // 2. CINEMATIC LORDS MOBILE SIEGE CHOREOGRAPHY (March → Turret Flak & Cannon Clash → Impact → Verdict Crest)
    if (activeAnimation) {
      const elapsed = nowMs - activeAnimation.startMs;
      const progress = elapsed / activeAnimation.durationMs;
      if (progress >= 1) {
        activeAnimation = null;
      } else {
        const bat = activeAnimation.battle;
        const src = territoryNodes.find((n) => n.id === bat.attackerId) || { wx: 120, wy: WORLD_H / 2 };
        const dst = territoryNodes.find((n) => n.id === bat.defenderId) || { wx: WORLD_W - 120, wy: WORLD_H / 2 };
        const dep = bat.deployed || {};
        const defBefore = bat.defenderBefore || { anti_air: 0, ground_defense: 0 };

        // Active Crimson Battle March Line!
        drawMarchingLane(src, dst, 'rgba(255, 68, 52, 0.88)', tSec * 2.2, false);

        const marchT = Math.min(1, progress * 1.9);
        const lerpPt = (t, arcH = 0) => {
          const mt = 1 - t;
          const mx = (src.wx + dst.wx) / 2;
          const my = (src.wy + dst.wy) / 2 - arcH;
          return {
            x: mt * mt * src.wx + 2 * mt * t * mx + t * t * dst.wx,
            y: mt * mt * src.wy + 2 * mt * t * my + t * t * dst.wy,
          };
        };

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        // Ground Siege Vanguard + Flaming Catapult Fireballs
        if (dep.siege_troops > 0 && marchT < 0.98) {
          for (let s = 0; s < Math.min(3, Math.ceil(dep.siege_troops / 4)); s++) {
            const pt = lerpPt(Math.max(0, marchT - s * 0.08), 8);
            ctx.font = '18px sans-serif';
            ctx.fillText('⚔️', pt.x, pt.y + (s - 1) * 7);
          }
          // Catapult fireball volley arcing into castle walls
          if (progress > 0.2 && progress < 0.72) {
            const fbT = ((progress - 0.2) / 0.52) % 1;
            const fb = lerpPt(fbT, 85);
            ctx.font = '16px sans-serif';
            ctx.fillText('☄️', fb.x, fb.y);
          }
        }

        // Poop Elf Saboteurs hurling poop bombs
        if (dep.poop_elves > 0 && marchT < 0.98) {
          const pt = lerpPt(Math.min(1, marchT + 0.03), -26);
          ctx.font = '17px sans-serif';
          ctx.fillText('💩', pt.x, pt.y);
        }

        // Medieval Rocket Biplanes firing glowing missile streaks
        if (dep.medieval_planes > 0 && marchT < 0.98) {
          const pt = lerpPt(marchT, 76);
          ctx.font = '22px sans-serif';
          ctx.fillText('✈️', pt.x, pt.y);
          const rocketPt = lerpPt(Math.min(1, marchT + 0.14), 68);
          ctx.font = '14px sans-serif';
          ctx.fillText('🚀', rocketPt.x, rocketPt.y);
        }

        // Armored Fire Dragons sweeping flame cones!
        if (dep.fire_dragons > 0 && marchT < 0.98) {
          const pt = lerpPt(Math.max(0, marchT - 0.06), 54);
          ctx.font = '24px sans-serif';
          ctx.fillText('🐉', pt.x, pt.y);
          const flamePt = lerpPt(Math.min(1, marchT + 0.09), 44);
          ctx.font = '18px sans-serif';
          ctx.fillText('🔥', flamePt.x, flamePt.y);
        }

        // Defender Anti-Air & Ground Tower Counter-Fire! (0.25 → 0.68)
        if (progress > 0.24 && progress < 0.72) {
          if (defBefore.anti_air > 0 && (dep.medieval_planes > 0 || dep.fire_dragons > 0)) {
            const targetAir = lerpPt(Math.min(0.95, marchT), 62);
            ctx.save();
            ctx.strokeStyle = 'rgba(104, 232, 255, 0.92)';
            ctx.lineWidth = 2.4;
            ctx.setLineDash([8, 6]);
            ctx.beginPath();
            ctx.moveTo(dst.wx - 32, dst.wy - 10);
            ctx.lineTo(targetAir.x, targetAir.y);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.fillStyle = 'rgba(255, 240, 140, 0.85)';
            ctx.beginPath();
            ctx.arc(targetAir.x, targetAir.y, 10 + Math.sin(nowMs * 0.04) * 4, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
          if (defBefore.ground_defense > 0 && (dep.siege_troops > 0 || dep.poop_elves > 0)) {
            const targetGrd = lerpPt(Math.min(0.95, marchT), 6);
            ctx.save();
            ctx.strokeStyle = 'rgba(255, 198, 86, 0.88)';
            ctx.lineWidth = 2.4;
            ctx.beginPath();
            ctx.moveTo(dst.wx + 32, dst.wy - 10);
            ctx.quadraticCurveTo((dst.wx + targetGrd.x) / 2, dst.wy - 48, targetGrd.x, targetGrd.y);
            ctx.stroke();
            ctx.restore();
          }
        }

        // Fiery Siege Impact Shockwaves + Floating Damage Numbers (0.42 → 0.95)
        if (progress > 0.42) {
          const boomP = Math.min(1, (progress - 0.42) / 0.52);
          const rad = 16 + Math.sin(boomP * Math.PI) * 52;
          const grad = ctx.createRadialGradient(dst.wx, dst.wy, 4, dst.wx, dst.wy, rad);
          grad.addColorStop(0, bat.attackerWon ? 'rgba(255, 232, 128, 0.96)' : 'rgba(116, 224, 255, 0.9)');
          grad.addColorStop(0.55, bat.attackerWon ? 'rgba(255, 76, 36, 0.62)' : 'rgba(46, 128, 255, 0.48)');
          grad.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(dst.wx, dst.wy, rad, 0, Math.PI * 2);
          ctx.fill();

          // Floating damage callout
          ctx.font = '900 15px Inter, sans-serif';
          ctx.fillStyle = '#ffdf78';
          ctx.strokeStyle = 'rgba(22, 10, 10, 0.92)';
          ctx.lineWidth = 4;
          const dmgLabel = `−${bat.hpDamage}% MURALLA`;
          const floatY = dst.wy - 44 - boomP * 26;
          ctx.strokeText(dmgLabel, dst.wx, floatY);
          ctx.fillText(dmgLabel, dst.wx, floatY);
        }
      }
    }

    // Floating Magical Kingdom Dust Motes
    dustMotes.forEach((m) => {
      const mx = (m.wx + tSec * m.vx) % WORLD_W;
      const my = ((m.wy + tSec * m.vy) % WORLD_H + WORLD_H) % WORLD_H;
      ctx.fillStyle = m.hue;
      ctx.beginPath();
      ctx.arc(mx, my, m.r, 0, Math.PI * 2);
      ctx.fill();
    });

    ctx.restore();

    // 3. SCREEN-SPACE LORDS MOBILE `VS` CLASH BAR & ROYAL VERDICT BANNER OVERLAY (during active siege!)
    if (activeAnimation) {
      const bat = activeAnimation.battle;
      const progress = Math.min(1, (nowMs - activeAnimation.startMs) / activeAnimation.durationMs);
      const atkPow = Math.max(1, Number(bat.attackerPowerBefore) || 100);
      const defPow = Math.max(1, Number(bat.defenderPowerBefore) || 100);
      const totalPow = atkPow + defPow;
      const atkRatio = Math.max(0.18, Math.min(0.82, atkPow / totalPow));

      // Top Lords Mobile Crimson vs Royal-Blue Clash Bar
      const hudW = Math.min(w - 32, 420);
      const hudX = (w - hudW) / 2;
      const hudY = 44;
      ctx.save();
      ctx.fillStyle = 'rgba(10, 14, 24, 0.88)';
      ctx.beginPath();
      ctx.roundRect(hudX - 6, hudY - 6, hudW + 12, 34, 10);
      ctx.fill();
      ctx.strokeStyle = 'rgba(246, 206, 112, 0.78)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Crimson Attacker bar
      const splitX = hudX + hudW * atkRatio;
      ctx.fillStyle = '#c83232';
      ctx.fillRect(hudX, hudY, splitX - hudX, 22);
      // Royal-Blue Defender bar
      ctx.fillStyle = '#2569c2';
      ctx.fillRect(splitX, hudY, hudX + hudW - splitX, 22);

      // Names inside bar
      ctx.font = '800 10.5px Inter, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fff5e0';
      ctx.textAlign = 'left';
      ctx.fillText(`⚔️ ${bat.attackerName} (${atkPow})`, hudX + 8, hudY + 11);
      ctx.textAlign = 'right';
      ctx.fillText(`(${defPow}) ${bat.defenderName} 🛡️`, hudX + hudW - 8, hudY + 11);

      // Center Gold Crossed-Swords VS Emblem
      ctx.fillStyle = '#f2c154';
      ctx.beginPath();
      ctx.arc(splitX, hudY + 11, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#3c2108';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.font = '900 9.5px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#281404';
      ctx.fillText('VS', splitX, hudY + 11.5);

      // Royal Gold-Beveled Siege Verdict Crest (0.64 → 1.0)
      if (progress > 0.62) {
        const alpha = Math.min(1, (progress - 0.62) / 0.14);
        ctx.globalAlpha = alpha;
        const bw = Math.min(w - 36, 360);
        const bx = (w - bw) / 2;
        const by = h - 76;
        const banGrad = ctx.createLinearGradient(bx, by, bx, by + 54);
        if (bat.treeStripped) {
          banGrad.addColorStop(0, '#a81c1c');
          banGrad.addColorStop(1, '#4c0a0e');
        } else if (bat.attackerWon) {
          banGrad.addColorStop(0, '#c88d24');
          banGrad.addColorStop(1, '#68410c');
        } else {
          banGrad.addColorStop(0, '#1e5ba8');
          banGrad.addColorStop(1, '#0e2c5c');
        }
        ctx.fillStyle = banGrad;
        ctx.beginPath();
        ctx.roundRect(bx, by, bw, 54, 12);
        ctx.fill();
        ctx.strokeStyle = '#ffe59c';
        ctx.lineWidth = 2.2;
        ctx.stroke();

        ctx.font = '900 14px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#fff9df';
        const mainText = bat.treeStripped
          ? '💥 ¡MURALLA DESTRUIDA · 0% HP!'
          : bat.attackerWon
            ? '🏆 ¡VICTORIA DE ASEDIO!'
            : '🛡️ ¡LA MURALLA RESISTIÓ!';
        ctx.fillText(mainText, w / 2, by + 20);

        ctx.font = '700 10.5px Inter, sans-serif';
        ctx.fillStyle = '#ffdf9e';
        const subText = bat.treeStripped
          ? `El árbol de ${bat.defenderName} perdió sus adornos (regalos intactos 🎁)`
          : bat.attackerWon
            ? `Daño −${bat.hpDamage}% HP · Queda ${bat.defenderHpAfter}% · Botín +${bat.lootHearts} ❤️`
            : `Daño −${bat.hpDamage}% HP · Queda ${bat.defenderHpAfter}% · Defensor +10 ❤️`;
        ctx.fillText(subText, w / 2, by + 39);
      }
      ctx.restore();
    }

    rafId = requestAnimationFrame(drawMapFrame);
  }

  function startMapLoop() {
    if (!rafId && dialog.open && activeTab === 'map') {
      rafId = requestAnimationFrame(drawMapFrame);
    }
  }

  // Interactive Pan + Tap-to-Select Castle on Canvas Map
  let dragState = null;

  canvas?.addEventListener('pointerdown', (ev) => {
    canvas.setPointerCapture?.(ev.pointerId);
    dragState = {
      id: ev.pointerId,
      startX: ev.clientX,
      startY: ev.clientY,
      camStartX: cam.targetX,
      camStartY: cam.targetY,
      moved: false,
    };
  });

  canvas?.addEventListener('pointermove', (ev) => {
    if (!dragState || dragState.id !== ev.pointerId) return;
    const dx = ev.clientX - dragState.startX;
    const dy = ev.clientY - dragState.startY;
    if (Math.hypot(dx, dy) > 6) dragState.moved = true;
    if (dragState.moved) {
      const rect = canvas.getBoundingClientRect();
      const scale = Math.min(rect.width / WORLD_W, rect.height / WORLD_H) * cam.zoom;
      cam.targetX = dragState.camStartX - dx / Math.max(0.2, scale);
      cam.targetY = dragState.camStartY - dy / Math.max(0.2, scale);
      clampCamera();
    }
  });

  canvas?.addEventListener('pointerup', (ev) => {
    if (!dragState || dragState.id !== ev.pointerId) return;
    const wasTap = !dragState.moved;
    dragState = null;
    if (wasTap) {
      const rect = canvas.getBoundingClientRect();
      const cx = ev.clientX - rect.left;
      const cy = ev.clientY - rect.top;
      const hit = territoryNodes.find((n) => Math.hypot(cx - n.sx, cy - n.sy) <= Math.max(26, n.sr + 10));
      if (hit) {
        sound?.playSoftClick?.();
        selectedTerritoryId = hit.id;
        renderSelectedTerritory();
        renderTerritoryChips();
      }
    }
  });

  canvas?.addEventListener('pointercancel', () => {
    dragState = null;
  });

  canvas?.addEventListener(
    'wheel',
    (ev) => {
      ev.preventDefault();
      cam.targetZoom += ev.deltaY < 0 ? 0.14 : -0.14;
      clampCamera();
    },
    { passive: false }
  );

  function renderMyArmyStrip() {
    if (!armyStripEl) return;
    const me = getMe();
    if (!me) {
      if (mightEl) mightEl.textContent = '0';
      armyStripEl.innerHTML = `<span class="battle-pill">Inicia sesión para reclutar tu ejército y defender tu castillo</span>`;
      return;
    }
    const b = getParticipantBattle(me);
    if (mightEl) mightEl.textContent = computeMight(b).toLocaleString('es-VE');
    armyStripEl.innerHTML = `
      <span class="battle-pill">⚔️ ${b.army.siege_troops} Asedio</span>
      <span class="battle-pill">💩 ${b.army.poop_elves} Popó</span>
      <span class="battle-pill">✈️ ${b.army.medieval_planes} Aviones</span>
      <span class="battle-pill">🐉 ${b.army.fire_dragons} Dragones</span>
      <span class="battle-pill battle-pill--def">🎯 ${b.defenses.anti_air} Antiaéreas</span>
      <span class="battle-pill battle-pill--def">🏰 ${b.defenses.ground_defense} Def. Tierra</span>
    `;
  }

  function renderTerritoryChips() {
    if (!territoryChipsEl) return;
    const participants = getActiveParticipants();
    const me = getMe();
    territoryChipsEl.innerHTML = '';
    participants.forEach((p) => {
      const b = getParticipantBattle(p);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `battle-territory-chip${selectedTerritoryId === p.id ? ' is-selected' : ''}${me && p.id === me.id ? ' is-mine' : ''}`;
      btn.innerHTML = `
        <span>${b.territoryHp === 0 ? '💥' : b.conqueredBy ? '🔥' : '🏰'} ${p.name}</span>
        <small>${b.territoryHp}% HP</small>
      `;
      btn.addEventListener('click', () => {
        sound?.playSoftClick?.();
        selectedTerritoryId = p.id;
        centerOnTerritory(p.id, Math.max(1.15, cam.targetZoom));
        renderSelectedTerritory();
        renderTerritoryChips();
      });
      territoryChipsEl.appendChild(btn);
    });
  }

  function renderSelectedTerritory() {
    if (!selectedCardEl) return;
    const participants = getActiveParticipants();
    const me = getMe();
    if (!participants.length) {
      selectedCardEl.innerHTML = `<p class="drawer__sub">Aún no hay castillos desplegados en el Reino.</p>`;
      return;
    }
    let target = participants.find((p) => p.id === selectedTerritoryId);
    if (!target) {
      target = participants.find((p) => !me || p.id !== me.id) || participants[0];
      selectedTerritoryId = target.id;
    }

    const tb = getParticipantBattle(target);
    const isOwn = Boolean(me && target.id === me.id);
    const myB = me ? getParticipantBattle(me) : EMPTY_BATTLE_STATE;
    const targetMight = computeMight(tb);

    Object.keys(deployment).forEach((k) => {
      deployment[k] = Math.max(0, Math.min(myB.army[k] || 0, deployment[k] || 0));
    });

    const totalSelected =
      deployment.siege_troops +
      deployment.poop_elves +
      deployment.medieval_planes +
      deployment.fire_dragons;

    selectedCardEl.innerHTML = '';

    const hpTone = tb.territoryHp > 60 ? 'is-high' : tb.territoryHp > 30 ? 'is-mid' : 'is-low';
    const head = document.createElement('div');
    head.className = 'battle-target-head';
    head.innerHTML = `
      <div style="flex:1;min-width:190px">
        <div class="battle-target-title">
          ${tb.territoryHp === 0 ? '💥' : tb.conqueredBy ? '🔥' : '🏰'} Castillo de ${target.name} ${isOwn ? '<span class="lords-you-tag">TU CASTILLO</span>' : ''}
        </div>
        <div class="battle-hp-wrap">
          <div class="battle-hp-row">
            <span>🛡️ Muralla del Territorio · ⚡ ${targetMight.toLocaleString('es-VE')} Poder</span>
            <strong>${tb.territoryHp} / 100% HP</strong>
          </div>
          <div class="battle-hp-track">
            <div class="battle-hp-fill ${hpTone}" style="width:${tb.territoryHp}%"></div>
          </div>
          <div class="battle-hp-rule">
            ${tb.territoryHp === 0 ? '💥 ¡Muralla destruida! Este árbol perdió todas sus personalizaciones (sus regalos siguen intactos 🎁).' : '⚠️ Si la Muralla llega a 0% HP, el árbol pierde todas sus personalizaciones pero conserva sus regalos 🎁.'}
          </div>
        </div>
        <div class="battle-target-meta">
          🎯 ${tb.defenses.anti_air} Antiaéreas · 🏰 ${tb.defenses.ground_defense} Def. Tierra · 🎁 ${target.giftsCount || 0} Regalos · 🏆 ${tb.stats.wins} Victorias
          ${tb.conqueredBy ? `<br/><span class="battle-conquered-tag">🚩 Conquistado por ${tb.conqueredBy.name}</span>` : ''}
        </div>
      </div>
      <button type="button" class="pill-toggle battle-visit-btn">🎄 Ver Árbol 3D</button>
    `;
    head.querySelector('.battle-visit-btn').addEventListener('click', () => {
      dialog.close();
      onVisitTree?.(target.id);
    });
    selectedCardEl.appendChild(head);

    if (!me) {
      const note = document.createElement('p');
      note.className = 'drawer__sub';
      note.style.marginTop = '8px';
      note.textContent = 'Inicia sesión para formar tu ejército, cosechar +100 ❤️ cada 6h en el Jardín de Popó y asediar castillos enemigos.';
      selectedCardEl.appendChild(note);
      return;
    }

    if (isOwn) {
      const ownWrap = document.createElement('div');
      ownWrap.className = 'battle-own-actions';
      if (tb.territoryHp < 100 || tb.conqueredBy) {
        const repBtn = document.createElement('button');
        repBtn.type = 'button';
        repBtn.className = 'btn btn--primary btn--full';
        repBtn.textContent = `🛠️ Reconstruir Muralla al 100% HP (❤️ ${TERRITORY_REPAIR_COST})`;
        repBtn.addEventListener('click', async () => {
          if (isBusy) return;
          isBusy = true;
          try {
            const res = await CommunityStore.repairTerritory(me.id);
            if (!res?.ok) {
              showToast(res?.error || 'No se pudo reparar.', 4000);
              return;
            }
            if (res.snapshot) applyLiveSnapshot(res.snapshot);
            sound?.playSparkle?.();
            showToast(res.message || '🛠️ Muralla reparada al 100%.', 4000);
          } finally {
            isBusy = false;
          }
        });
        ownWrap.appendChild(repBtn);
      } else {
        const tip = document.createElement('p');
        tip.className = 'drawer__sub';
        tip.textContent = '🛡️ Tu castillo está al 100%. Compra Torres Antiaéreas 🎯 y Defensas Terrestres 🏰 en la Armería o selecciona un castillo enemigo en el mapa para iniciar un asedio.';
        ownWrap.appendChild(tip);
      }
      selectedCardEl.appendChild(ownWrap);
      return;
    }

    // Enemy Castle Siege Planner (Lords Mobile Formation + Troop Deployment!)
    const atkUnits = BATTLE_UNITS.filter((u) => u.role === 'attack');
    const planner = document.createElement('div');
    planner.className = 'battle-attack-planner';

    const totalOwnedAtk =
      myB.army.siege_troops + myB.army.poop_elves + myB.army.medieval_planes + myB.army.fire_dragons;

    if (totalOwnedAtk <= 0) {
      planner.innerHTML = `
        <p class="drawer__sub" style="margin:6px 0 8px">
          Aún no tienes tropas de asedio. Recluta en <strong>🛒 Armería</strong> (¡desde 10 ❤️!) o cosecha <strong>+100 ❤️</strong> en el <strong>💩 Jardín de Popó</strong>.
        </p>
        <div class="battle-quick-btns">
          <button type="button" class="btn btn--primary" id="btn-go-armory">🛒 Ir a la Armería</button>
          <button type="button" class="btn btn--ghost" id="btn-go-garden">💩 Jardín (+100 ❤️)</button>
        </div>
      `;
      planner.querySelector('#btn-go-armory').addEventListener('click', () => setActiveTab('armory'));
      planner.querySelector('#btn-go-garden').addEventListener('click', () => setActiveTab('garden'));
      selectedCardEl.appendChild(planner);
      return;
    }

    // Tactical Formation Selector (Lords Mobile signature!)
    const formWrap = document.createElement('div');
    formWrap.className = 'lords-formations';
    formWrap.innerHTML = `<span class="lords-formations__label">📜 Formación Táctica de Asedio</span>`;
    const formGrid = document.createElement('div');
    formGrid.className = 'lords-formations__grid';
    FORMATIONS.forEach((f) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `lords-formation-btn${selectedFormation === f.id ? ' is-active' : ''}`;
      btn.innerHTML = `<strong>${f.icon} ${f.name}</strong><small>${f.bonus}</small>`;
      btn.addEventListener('click', () => {
        sound?.playSoftClick?.();
        selectedFormation = f.id;
        renderSelectedTerritory();
      });
      formGrid.appendChild(btn);
    });
    formWrap.appendChild(formGrid);
    planner.appendChild(formWrap);

    const grid = document.createElement('div');
    grid.className = 'battle-deploy-grid';
    atkUnits.forEach((u) => {
      const owned = myB.army[u.key] || 0;
      const cur = deployment[u.key] || 0;
      const row = document.createElement('div');
      row.className = 'battle-deploy-row';
      row.innerHTML = `
        <span class="battle-deploy-name">${u.icon} ${u.shortName} <small>(tienes ${owned})</small></span>
        <div class="battle-stepper">
          <button type="button" class="battle-step-btn" data-delta="-1" ${cur <= 0 ? 'disabled' : ''}>−</button>
          <strong class="battle-step-val">${cur}</strong>
          <button type="button" class="battle-step-btn" data-delta="1" ${cur >= owned ? 'disabled' : ''}>+</button>
          <button type="button" class="battle-step-btn battle-step-btn--max" data-max="1" ${owned <= 0 ? 'disabled' : ''}>Máx</button>
        </div>
      `;
      row.querySelector('[data-delta="-1"]').addEventListener('click', () => {
        deployment[u.key] = Math.max(0, (deployment[u.key] || 0) - 1);
        renderSelectedTerritory();
      });
      row.querySelector('[data-delta="1"]').addEventListener('click', () => {
        deployment[u.key] = Math.min(owned, (deployment[u.key] || 0) + 1);
        renderSelectedTerritory();
      });
      row.querySelector('[data-max="1"]').addEventListener('click', () => {
        deployment[u.key] = owned;
        renderSelectedTerritory();
      });
      grid.appendChild(row);
    });
    planner.appendChild(grid);

    const actions = document.createElement('div');
    actions.className = 'battle-quick-btns';
    actions.style.marginTop = '10px';

    const allInBtn = document.createElement('button');
    allInBtn.type = 'button';
    allInBtn.className = 'btn btn--ghost';
    allInBtn.textContent = '🔥 Todo el ejército';
    allInBtn.addEventListener('click', () => {
      atkUnits.forEach((u) => {
        deployment[u.key] = myB.army[u.key] || 0;
      });
      renderSelectedTerritory();
    });

    const launchBtn = document.createElement('button');
    launchBtn.type = 'button';
    launchBtn.className = 'btn btn--primary btn--grow lords-march-btn';
    launchBtn.disabled = totalSelected <= 0 || isBusy;
    launchBtn.textContent =
      totalSelected > 0
        ? `⚔️ ¡LANZAR ASEDIO A ${target.name.toUpperCase()}! (${totalSelected})`
        : 'Selecciona tropas arriba';

    launchBtn.addEventListener('click', async () => {
      if (isBusy || totalSelected <= 0) return;
      isBusy = true;
      launchBtn.disabled = true;
      try {
        const res = await CommunityStore.launchBattleAttack(
          me.id,
          target.id,
          { ...deployment },
          selectedFormation
        );
        if (!res?.ok) {
          showToast(res?.error || 'No se pudo lanzar el asedio.', 4200);
          return;
        }
        deployment = { siege_troops: 0, poop_elves: 0, medieval_planes: 0, fire_dragons: 0 };
        resetCamera();
        if (res.snapshot) applyLiveSnapshot(res.snapshot);
        if (res.battle) {
          lastBattleReport = res.battle;
          playLiveBattle(res.battle);
          renderBattleReport();
        }
        sound?.playElfDelivery?.();
      } catch {
        showToast('Error de red al lanzar el asedio.', 4000);
      } finally {
        isBusy = false;
        renderAll();
      }
    });

    actions.appendChild(allInBtn);
    actions.appendChild(launchBtn);
    planner.appendChild(actions);
    selectedCardEl.appendChild(planner);
  }

  function renderBattleReport() {
    if (!reportBoxEl) return;
    if (!lastBattleReport) {
      reportBoxEl.hidden = true;
      return;
    }
    const b = lastBattleReport;
    const atkSent = sumValues(b.deployed);
    const atkLost = sumValues(b.attackerLost);
    const atkSurv = Math.max(0, atkSent - atkLost);
    const defLost = sumValues(b.defenderLost);
    const hpFrom = typeof b.hpBefore === 'number' ? b.hpBefore : Math.min(100, b.defenderHpAfter + b.hpDamage);

    reportBoxEl.hidden = false;
    reportBoxEl.className = `battle-report lords-report ${b.attackerWon ? 'battle-report--win' : 'battle-report--def'}`;
    reportBoxEl.innerHTML = `
      <div class="battle-report__head">
        <strong>${b.treeStripped ? '💥 ¡MURALLA DESTRUIDA · 0% HP!' : b.attackerWon ? '🏆 ¡VICTORIA DE ASEDIO!' : '🛡️ ¡MURALLA RESISTIÓ!'}</strong>
        <button type="button" class="lords-replay-btn" id="btn-replay-siege">🎬 Ver Asedio</button>
      </div>
      <div class="lords-report-vs">
        <div class="lords-report-side lords-report-side--atk">
          <div class="lords-report-name">⚔️ ${b.attackerName}</div>
          <div class="lords-report-stat">Formación: <strong>${getFormationLabel(b.formation)}</strong></div>
          <div class="lords-report-stat">Enviadas: <strong>${atkSent}</strong> · Vivas: <strong>${atkSurv}</strong> · 💀 <strong>${atkLost}</strong></div>
          <div class="lords-report-detail">${summarizeCasualties(b.attackerLost)}</div>
        </div>
        <div class="lords-vs-badge">VS</div>
        <div class="lords-report-side lords-report-side--def">
          <div class="lords-report-name">🛡️ ${b.defenderName}</div>
          <div class="lords-report-stat">Muralla: <strong>${hpFrom}% → ${b.defenderHpAfter}%</strong> (−${b.hpDamage}%)</div>
          <div class="lords-report-stat">Destruido: 💥 <strong>${defLost}</strong></div>
          <div class="lords-report-detail">${summarizeCasualties(b.defenderLost)}</div>
        </div>
      </div>
      ${b.treeStripped ? `<div class="battle-stripped-alert">🎄💥 <strong>El árbol de ${b.defenderName} perdió TODAS sus personalizaciones</strong> al caer a 0% HP (sus regalos siguen intactos 🎁).</div>` : ''}
      <div class="lords-report-foot">
        ${b.attackerWon ? `🏆 Botín de conquista: <strong>+${b.lootHearts} ❤️</strong> para ${b.attackerName}` : `🛡️ Bono de defensa heroica: <strong>+10 ❤️</strong> para ${b.defenderName}`}
      </div>
    `;
    reportBoxEl.querySelector('#btn-replay-siege')?.addEventListener('click', () => {
      sound?.playSoftClick?.();
      resetCamera();
      playLiveBattle(b);
    });
  }

  function renderGarden() {
    if (!gardenBoxEl) return;
    const me = getMe();
    const cooldown = getGardenCooldown();
    if (!me) {
      gardenBoxEl.innerHTML = `
        <div class="garden-stage">💩🌱</div>
        <h3>Jardín Mágico de Popó (+${GARDEN_REWARD_HEARTS} ❤️ cada 6h)</h3>
        <p class="drawer__sub">Inicia sesión para sembrar popó diario en tu jardín y cosechar 100 Corazones cada 6 horas.</p>
        <button type="button" class="btn btn--primary" id="btn-garden-login">✦ Ingresar</button>
      `;
      gardenBoxEl.querySelector('#btn-garden-login')?.addEventListener('click', () => {
        dialog.close();
        openAuthModal?.('Inicia sesión para sembrar en tu Jardín de Popó (+100 ❤️ cada 6 horas).');
      });
      return;
    }

    const b = getParticipantBattle(me);
    const plantedAt = b.garden.plantedAt;
    const now = Date.now();
    const elapsed = plantedAt ? now - plantedAt : 0;
    const remaining = plantedAt ? Math.max(0, cooldown - elapsed) : 0;
    const pct = plantedAt ? Math.min(100, Math.round((elapsed / cooldown) * 100)) : 0;
    const isReady = Boolean(plantedAt && remaining <= 0);

    let stageIcon = '🕳️';
    let stageLabel = 'Tierra lista para sembrar popó navideño';
    if (isReady) {
      stageIcon = '💩✨💰';
      stageLabel = `¡COSECHA LISTA! Recoge tus +${GARDEN_REWARD_HEARTS} Corazones`;
    } else if (plantedAt) {
      stageIcon = pct < 35 ? '💩🌱' : pct < 75 ? '🌿✨' : '🎄💩✨';
      stageLabel = `Creciendo mágicamente… Faltan ${formatCountdown(remaining)}`;
    }

    gardenBoxEl.innerHTML = `
      <div class="garden-stage">${stageIcon}</div>
      <h3 class="garden-title">Jardín Diario de Popó de ${me.name}</h3>
      <p class="garden-status">${stageLabel}</p>
      <div class="garden-progress-track" aria-hidden="true">
        <div class="garden-progress-fill" style="width:${isReady ? 100 : pct}%"></div>
      </div>
      <div class="garden-meta">
        <span>❤️ Recompensa: <strong>+${GARDEN_REWARD_HEARTS} Corazones</strong> cada 6 horas</span>
        <span>🌾 Cosechas totales: <strong>${b.garden.harvestCount}</strong></span>
      </div>
      <button type="button" id="btn-garden-action" class="btn btn--primary btn--full" ${plantedAt && !isReady ? 'disabled' : ''}>
        ${!plantedAt ? '💩🌱 Sembrar Popó Ahora' : isReady ? `💩✨ Cosechar +${GARDEN_REWARD_HEARTS} Corazones` : `⏳ Madurando (${formatCountdown(remaining)})`}
      </button>
    `;

    const actionBtn = gardenBoxEl.querySelector('#btn-garden-action');
    actionBtn?.addEventListener('click', async () => {
      if (isBusy) return;
      isBusy = true;
      actionBtn.disabled = true;
      try {
        const res = !plantedAt
          ? await CommunityStore.plantPoopGarden(me.id)
          : await CommunityStore.harvestPoopGarden(me.id);
        if (!res?.ok) {
          showToast(res?.error || 'Error en el jardín.', 4000);
          return;
        }
        if (res.snapshot) applyLiveSnapshot(res.snapshot);
        sound?.playSparkle?.();
        showToast(res.message || '💩✨ ¡Listo!', 4800);
      } finally {
        isBusy = false;
        renderAll();
      }
    });
  }

  function renderArmory() {
    if (!armoryGridEl) return;
    const me = getMe();
    const myB = me ? getParticipantBattle(me) : EMPTY_BATTLE_STATE;
    const bal = getHeartsBalance();

    armoryGridEl.innerHTML = '';
    BATTLE_UNITS.forEach((u) => {
      const owned = u.role === 'defense' ? myB.defenses[u.key] || 0 : myB.army[u.key] || 0;
      const canAfford = Boolean(me) && bal >= u.price;
      const card = document.createElement('div');
      card.className = `battle-armory-card ${u.role === 'defense' ? 'battle-armory-card--def' : ''}`;
      card.innerHTML = `
        <div class="battle-armory-card__top">
          <span class="battle-armory-card__icon">${u.icon}</span>
          <div class="battle-armory-card__head">
            <span class="battle-armory-card__badge">${u.badge} · Tienes: ${owned}</span>
            <strong>${u.name}</strong>
          </div>
          <button type="button" class="shop-item__buy ${canAfford ? '' : 'is-locked-price'}">❤️ ${u.price}</button>
        </div>
        <p class="battle-armory-card__desc">${u.desc}</p>
      `;
      card.querySelector('.shop-item__buy').addEventListener('click', async () => {
        if (!me) {
          dialog.close();
          openAuthModal?.('Inicia sesión para reclutar tropas y defensas.');
          return;
        }
        if (isBusy) return;
        isBusy = true;
        try {
          const res = await CommunityStore.buyBattleUnit(me.id, u.key, 1, me.id);
          if (!res?.ok) {
            showToast(res?.error || 'No se pudo comprar.', 4200);
            return;
          }
          if (res.snapshot) applyLiveSnapshot(res.snapshot);
          sound?.playSparkle?.();
          showToast(res.message || `${u.icon} ¡Reclutado!`, 3800);
        } finally {
          isBusy = false;
          renderAll();
        }
      });
      armoryGridEl.appendChild(card);
    });
  }

  function renderWarLogAndRanking() {
    if (rankingListEl) {
      const list = [...getActiveParticipants()].sort((a, b) => {
        const ba = getParticipantBattle(a);
        const bb = getParticipantBattle(b);
        const scoreA = ba.stats.wins * 500 + ba.stats.defensesWon * 300 + computeMight(ba);
        const scoreB = bb.stats.wins * 500 + bb.stats.defensesWon * 300 + computeMight(bb);
        return scoreB - scoreA;
      });
      rankingListEl.innerHTML = '';
      list.slice(0, 12).forEach((p, idx) => {
        const b = getParticipantBattle(p);
        const row = document.createElement('div');
        row.className = 'battle-rank-row';
        row.innerHTML = `
          <span><strong>#${idx + 1}</strong> ${p.name} <small style="color:#ffd878">⚡${computeMight(b)}</small></span>
          <span>🏆 ${b.stats.wins} · 🛡️ ${b.stats.defensesWon} · 💀 ${b.stats.enemiesDestroyed}</span>
        `;
        rankingListEl.appendChild(row);
      });
    }

    if (logListEl) {
      const comm = getCommunity();
      const logs = Array.isArray(comm?.battleLog) ? comm.battleLog : [];
      logListEl.innerHTML = '';
      if (!logs.length) {
        logListEl.innerHTML = `<p class="drawer__sub">Aún no ha estallado ningún asedio. ¡Recluta tu ejército en Armería y marcha sobre el primer castillo!</p>`;
        return;
      }
      logs.slice(0, 20).forEach((b) => {
        const item = document.createElement('div');
        item.className = `battle-log-item ${b.attackerWon ? 'is-win' : 'is-def'}`;
        item.innerHTML = `
          <div class="battle-log-item__title">
            ${b.treeStripped ? '💥' : b.attackerWon ? '🏆' : '🛡️'} <strong>${b.attackerName}</strong> ⚔️ <strong>${b.defenderName}</strong>
            <span>(−${b.hpDamage}% HP)</span>
          </div>
          <div class="battle-log-item__sub">
            💀 Bajas atacante: ${summarizeCasualties(b.attackerLost)}<br/>
            💥 Destruido defensor: ${summarizeCasualties(b.defenderLost)}
          </div>
        `;
        item.style.cursor = 'pointer';
        item.title = 'Toca para reproducir el asedio en el mapa';
        item.addEventListener('click', () => {
          lastBattleReport = b;
          setActiveTab('map');
          resetCamera();
          playLiveBattle(b);
        });
        logListEl.appendChild(item);
      });
    }
  }

  function updateGardenBadge() {
    const me = getMe();
    const cooldown = getGardenCooldown();
    let ready = false;
    if (me) {
      const b = getParticipantBattle(me);
      if (b.garden.plantedAt && Date.now() - b.garden.plantedAt >= cooldown) {
        ready = true;
      }
    }
    if (gardenTabBadge) gardenTabBadge.hidden = !ready;
    if (topbarBattleBadge) {
      topbarBattleBadge.hidden = !ready;
      topbarBattleBadge.textContent = '💩';
    }
  }

  function renderAll() {
    if (balanceEl) balanceEl.textContent = String(getHeartsBalance());
    updateGardenBadge();
    if (!dialog.open) return;
    renderMyArmyStrip();
    renderTerritoryChips();
    renderSelectedTerritory();
    renderBattleReport();
    renderGarden();
    renderArmory();
    renderWarLogAndRanking();
  }

  function playLiveBattle(battleRecord) {
    if (!battleRecord) return;
    lastBattleReport = battleRecord;
    activeAnimation = {
      battle: battleRecord,
      startMs: performance.now(),
      durationMs: 4600,
    };
    startMapLoop();
    if (dialog.open) renderBattleReport();
  }

  setInterval(() => {
    updateGardenBadge();
    if (dialog.open && activeTab === 'garden') {
      renderGarden();
    }
  }, 1000);

  dialog.addEventListener('close', () => {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  });

  return {
    open(defaultTab = 'map', focusTerritoryId = null) {
      if (focusTerritoryId) {
        selectedTerritoryId = focusTerritoryId;
      }
      if (typeof openDialogSmoothly === 'function') {
        openDialogSmoothly(dialog);
      } else if (!dialog.open) {
        dialog.showModal();
      }
      resetCamera();
      setActiveTab(defaultTab);
      requestAnimationFrame(() => {
        resizeMapCanvas();
        if (focusTerritoryId) {
          territoryNodes = computeKingdomLayout(getActiveParticipants());
          centerOnTerritory(focusTerritoryId, 1.25);
        }
        startMapLoop();
      });
    },
    sync() {
      renderAll();
    },
    playLiveBattle,
    updateGardenBadge,
  };
}
