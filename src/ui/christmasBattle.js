import {
  BATTLE_UNITS,
  EMPTY_BATTLE_STATE,
  GARDEN_COOLDOWN_MS,
  GARDEN_REWARD_HEARTS,
  TERRITORY_REPAIR_COST,
} from '../data/battleCatalog.js';
import { CommunityStore } from '../services/communityStore.js';

const WORLD_W = 1120;
const WORLD_H = 630;

// Preloaded painterly Lords Mobile Kingdom Map assets (cached once across sessions)
function loadMapImage(src) {
  const img = new Image();
  img.decoding = 'async';
  img.src = src;
  return img;
}
const MAP_BG_IMG = loadMapImage('./battle/kingdom_map_bg.jpg');
const CASTLE_SPRITE_IMG = loadMapImage('./battle/castle_sprite.png');
const BOSS_DRAGON_IMG = loadMapImage('./battle/boss_dragon.png');
const FIRE_DRAGON_IMG = loadMapImage('./battle/fire_dragon.png');
const BIPLANE_IMG = loadMapImage('./battle/biplane.png');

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

function computeCastleLevel(b) {
  const might = computeMight(b);
  const wins = Number(b?.stats?.wins) || 0;
  const lv = 1 + Math.min(8, Math.floor(might / 220) + wins);
  return Math.max(1, lv);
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
  const hudHeartsEl = dialog.querySelector('#battle-hud-hearts');
  const hudArmyEl = dialog.querySelector('#battle-hud-army');
  const hudDefsEl = dialog.querySelector('#battle-hud-defs');
  const dockWarBadge = dialog.querySelector('#battle-dock-war-badge');
  const dockGardenDot = dialog.querySelector('#battle-dock-garden-dot');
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

  // Roaming World Boss Frost Dragons (iconic Lords Mobile monsters with HP bars!)
  const worldBosses = [
    { wx: 292, wy: 158, level: 1, hpText: '86.62%', hpPct: 0.8662, flip: false },
    { wx: 965, wy: 345, level: 1, hpText: '99.23%', hpPct: 0.9923, flip: true },
  ];

  // Decorative Resource Tiles (Crystal veins, stone quarries, timber camps with blue level ribbons!)
  const resourceNodes = [
    { wx: 695, wy: 68, kind: 'crystal', lv: 1 },
    { wx: 472, wy: 242, kind: 'ruins', lv: 1 },
    { wx: 392, wy: 382, kind: 'stone', lv: 1 },
    { wx: 214, wy: 396, kind: 'timber', lv: 1 },
    { wx: 928, wy: 102, kind: 'gold', lv: 2 },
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
    cam.targetZoom = Math.max(0.85, Math.min(2.2, cam.targetZoom));
    const padX = WORLD_W * 0.4;
    const padY = WORLD_H * 0.4;
    cam.targetX = Math.max(WORLD_W / 2 - padX, Math.min(WORLD_W / 2 + padX, cam.targetX));
    cam.targetY = Math.max(WORLD_H / 2 - padY, Math.min(WORLD_H / 2 + padY, cam.targetY));
  }

  function updateCoordsBadge() {
    if (!coordsEl) return;
    const tx = Math.round(120 + (cam.x / WORLD_W) * 420);
    const ty = Math.round(740 + (cam.y / WORLD_H) * 480);
    coordsEl.textContent = `X:${tx}  Y:${ty}`;
  }

  function centerOnTerritory(id, zoom = 1.28) {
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
      centerOnTerritory(me.id, 1.32);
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

  // Wire Bottom Lords Mobile Quick Dock buttons
  dialog.querySelectorAll('[data-dock-action]').forEach((btn) => {
    btn.addEventListener('click', () => {
      sound?.playSoftClick?.();
      const act = btn.dataset.dockAction;
      if (act === 'warlog' || act === 'garden' || act === 'armory') {
        setActiveTab(act);
      } else if (act === 'center-me') {
        const me = getMe();
        if (me) {
          selectedTerritoryId = me.id;
          centerOnTerritory(me.id, 1.32);
          renderSelectedTerritory();
          renderTerritoryChips();
        } else {
          resetCamera();
        }
      } else if (act === 'back-tree') {
        dialog.close();
      }
    });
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

  // Spacious Isometric Staggered Kingdom Slots on Sunlit Emerald Plains (clear of left turquoise coastal bays!)
  const ISOMETRIC_SLOTS = [
    { wx: 560, wy: 146 },
    { wx: 745, wy: 148 },
    { wx: 392, wy: 215 },
    { wx: 572, wy: 240 },
    { wx: 758, wy: 268 },
    { wx: 295, wy: 292 },
    { wx: 492, wy: 342 },
    { wx: 688, wy: 368 },
    { wx: 862, wy: 334 },
    { wx: 328, wy: 452 },
    { wx: 538, wy: 472 },
    { wx: 742, wy: 486 },
    { wx: 912, wy: 222 },
    { wx: 890, wy: 470 },
    { wx: 218, wy: 194 },
    { wx: 422, wy: 120 },
  ];

  function computeKingdomLayout(list) {
    const n = list.length;
    if (n === 0) return [];
    return list.map((p, idx) => {
      let wx;
      let wy;
      if (idx < ISOMETRIC_SLOTS.length) {
        wx = ISOMETRIC_SLOTS[idx].wx;
        wy = ISOMETRIC_SLOTS[idx].wy;
      } else {
        const extra = idx - ISOMETRIC_SLOTS.length;
        const col = extra % 4;
        const row = Math.floor(extra / 4);
        wx = 300 + col * 200 + (row % 2) * 80;
        wy = 175 + row * 125;
      }
      return {
        id: p.id,
        wx: Math.max(180, Math.min(WORLD_W - 110, wx)),
        wy: Math.max(92, Math.min(WORLD_H - 96, wy)),
        r: 44,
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
    // Cover-fit horizontally/vertically so the emerald meadow fills the whole viewport cleanly!
    const baseScale = Math.max(w / WORLD_W, h / WORLD_H);
    const scale = baseScale * cam.zoom;
    return {
      x: (wx - cam.x) * scale + w / 2 + shakeX,
      y: (wy - cam.y) * scale + h / 2 + shakeY,
      scale,
    };
  }

  // Draw small Lords Mobile Blue Diagonal Level Ribbon Badge (e.g., [1] on resource tiles & [2],[3],[6] on castles!)
  function drawLevelRibbon(x, y, label, bgColor = '#2874c8', borderColor = '#8ed8ff') {
    ctx.save();
    ctx.translate(x, y);
    ctx.beginPath();
    ctx.moveTo(-10, -10);
    ctx.lineTo(12, -10);
    ctx.lineTo(9, 10);
    ctx.lineTo(-13, 10);
    ctx.closePath();
    ctx.fillStyle = bgColor;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = borderColor;
    ctx.stroke();

    ctx.font = '900 11.5px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = 'rgba(0,0,0,0.75)';
    ctx.shadowBlur = 2;
    ctx.fillText(String(label), -1, 0.5);
    ctx.restore();
  }

  // Draw decorative Lords Mobile Resource Nodes (Purple Crystal Vein, Ruins, Quarry, Timber Camp)
  function drawResourceTile(res, tSec) {
    ctx.save();
    ctx.translate(res.wx, res.wy);

    // Subtle ground shadow
    ctx.fillStyle = 'rgba(20, 46, 16, 0.34)';
    ctx.beginPath();
    ctx.ellipse(0, 12, 26, 12, 0, 0, Math.PI * 2);
    ctx.fill();

    if (res.kind === 'crystal') {
      // Glowing amethyst crystal cluster
      const glow = 0.25 + Math.sin(tSec * 3.2) * 0.1;
      const g = ctx.createRadialGradient(0, 0, 4, 0, 0, 30);
      g.addColorStop(0, `rgba(196, 104, 255, ${glow + 0.25})`);
      g.addColorStop(1, 'rgba(150, 60, 240, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, 30, 0, Math.PI * 2);
      ctx.fill();

      [
        [-12, 8, -4, -14, 4, 8, '#7b2cbf'],
        [4, 9, 14, -10, 20, 9, '#9d4edd'],
        [-6, 10, 3, -22, 12, 10, '#c77dff'],
      ].forEach(([x1, y1, tx, ty, x2, y2, col]) => {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(tx, ty);
        ctx.lineTo(x2, y2);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 224, 255, 0.65)';
        ctx.lineWidth = 1;
        ctx.stroke();
      });
    } else if (res.kind === 'ruins') {
      // Sandy ancient ziggurat ruin
      ctx.fillStyle = '#c89b62';
      ctx.beginPath();
      ctx.moveTo(-22, 12);
      ctx.lineTo(-10, -16);
      ctx.lineTo(10, -16);
      ctx.lineTo(22, 12);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#6c4924';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.fillStyle = '#e5be82';
      ctx.fillRect(-8, -22, 16, 8);
      ctx.fillStyle = '#3b2412';
      ctx.fillRect(-4, -2, 8, 14);
    } else if (res.kind === 'stone') {
      // Rocky silver-gray quarry outcrop
      ctx.fillStyle = '#8b96a0';
      ctx.beginPath();
      ctx.moveTo(-20, 10);
      ctx.lineTo(-10, -10);
      ctx.lineTo(4, -6);
      ctx.lineTo(16, -12);
      ctx.lineTo(22, 10);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#4c5660';
      ctx.lineWidth = 1.3;
      ctx.stroke();
    } else if (res.kind === 'gold') {
      // Gleaming gold ore vein
      ctx.fillStyle = '#e8b339';
      ctx.beginPath();
      ctx.moveTo(-18, 10);
      ctx.lineTo(-6, -12);
      ctx.lineTo(8, -14);
      ctx.lineTo(18, 10);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#fff0a8';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    } else {
      // Timber camp
      ctx.fillStyle = '#7e522d';
      ctx.fillRect(-16, -4, 32, 14);
      ctx.fillStyle = '#a46c3a';
      ctx.fillRect(-12, -10, 24, 8);
      ctx.strokeStyle = '#422814';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(-16, -4, 32, 14);
    }

    drawLevelRibbon(22, 10, res.lv);
    ctx.restore();
  }

  // Draw Roaming Silver Frost-Dragon World Bosses (just like the reference screenshot with `1  86.62%` red bars!)
  function drawWorldBoss(boss, tSec) {
    ctx.save();
    ctx.translate(boss.wx, boss.wy);
    const bob = Math.sin(tSec * 2.6 + boss.wx) * 2.5;

    // Ground shadow
    ctx.fillStyle = 'rgba(18, 40, 14, 0.36)';
    ctx.beginPath();
    ctx.ellipse(0, 22, 32, 14, 0, 0, Math.PI * 2);
    ctx.fill();

    // Transparent armored silver dragon sprite!
    if (BOSS_DRAGON_IMG.complete && BOSS_DRAGON_IMG.naturalWidth > 0) {
      ctx.save();
      if (boss.flip) ctx.scale(-1, 1);
      ctx.drawImage(BOSS_DRAGON_IMG, -44, -46 + bob, 88, 84);
      ctx.restore();
    } else {
      ctx.font = '38px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('🐉', 0, bob);
    }

    // Iconic Lords Mobile Dark Badge `1` + Crimson HP Percentage Bar (`86.62%` / `99.23%`)
    const barW = 58;
    const barH = 14;
    const bx = -20;
    const by = 24;
    // Level square
    ctx.fillStyle = 'rgba(24, 24, 28, 0.92)';
    ctx.fillRect(bx - 18, by, 17, barH);
    ctx.strokeStyle = '#6c7280';
    ctx.lineWidth = 1;
    ctx.strokeRect(bx - 18, by, 17, barH);
    ctx.font = '900 10.5px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(String(boss.level), bx - 9.5, by + barH / 2 + 0.5);

    // Crimson HP bar
    ctx.fillStyle = 'rgba(30, 12, 14, 0.88)';
    ctx.fillRect(bx, by, barW, barH);
    ctx.fillStyle = '#cc2c2c';
    ctx.fillRect(bx + 1, by + 1, (barW - 2) * boss.hpPct, barH - 2);
    ctx.strokeStyle = 'rgba(255, 190, 180, 0.5)';
    ctx.strokeRect(bx, by, barW, barH);
    ctx.font = '800 9.5px Inter, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(boss.hpText, bx + barW / 2, by + barH / 2 + 0.5);

    ctx.restore();
  }

  // Draw Isometric 3D Stone Castle Fortress (`castle_sprite.png`) + Luminous Emerald Shield Dome + Blue Level Badge + Nameplate!
  function drawCastleFortress(node, isMe, isSel, tSec) {
    const p = node.participant;
    const b = getParticipantBattle(p);
    const hp = b.territoryHp;
    const isConquered = Boolean(b.conqueredBy);
    const isBurning = (hp > 0 && hp < 55) || isConquered;
    const isRuined = hp === 0;
    const hasShield = hp >= 55 && !isConquered;
    const level = computeCastleLevel(b);
    const treeHex = /^#[0-9a-f]{6}$/i.test(p.treeConfig?.branchColor || '')
      ? p.treeConfig.branchColor
      : '#1f7a46';

    ctx.save();
    ctx.translate(node.wx, node.wy);

    // 1. Soft sunlit meadow ground contact shadow & golden selection ring
    ctx.fillStyle = 'rgba(22, 52, 16, 0.36)';
    ctx.beginPath();
    ctx.ellipse(0, 16, 46, 22, 0, 0, Math.PI * 2);
    ctx.fill();

    if (isSel) {
      const pulse = 4 + Math.sin(tSec * 5.2) * 3;
      ctx.beginPath();
      ctx.ellipse(0, 14, 52 + pulse, 28 + pulse * 0.5, 0, 0, Math.PI * 2);
      ctx.strokeStyle = '#fff08a';
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    // 2. Crisp Transparent 2.5D Isometric Medieval Stone Castle Sprite!
    if (CASTLE_SPRITE_IMG.complete && CASTLE_SPRITE_IMG.naturalWidth > 0) {
      ctx.save();
      if (isRuined) {
        ctx.filter = 'brightness(0.55) saturate(0.4)';
      }
      ctx.drawImage(CASTLE_SPRITE_IMG, -49, -46, 98, 82);
      ctx.restore();
    } else {
      ctx.fillStyle = '#c8bca6';
      ctx.fillRect(-30, -20, 60, 34);
    }

    // Tiny Participant Pantone Christmas Tree crest beside the castle courtyard gate!
    ctx.save();
    ctx.translate(-22, 14);
    ctx.fillStyle = treeHex;
    ctx.beginPath();
    ctx.moveTo(0, -19);
    ctx.lineTo(-9, 1);
    ctx.lineTo(9, 1);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 0.9;
    ctx.stroke();
    if (!isRuined) {
      ctx.fillStyle = '#ffe878';
      ctx.beginPath();
      ctx.arc(0, -20.5, 2.3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 3. LUMINOUS TRANSLUCENT EMERALD PROTECTIVE SHIELD DOME (EXACT Lords Mobile bubble look!)
    if (hasShield) {
      const shimmer = 0.96 + Math.sin(tSec * 2.4 + node.wx * 0.02) * 0.04;
      const rDome = 51 * shimmer;
      const domeY = -2;

      // Soft radial bubble body (hollow bright center → glowing luminous green rim!)
      const bubbleGrad = ctx.createRadialGradient(-10, domeY - 16, 10, 0, domeY, rDome);
      bubbleGrad.addColorStop(0, 'rgba(235, 255, 224, 0.06)');
      bubbleGrad.addColorStop(0.58, 'rgba(156, 255, 134, 0.14)');
      bubbleGrad.addColorStop(0.86, 'rgba(164, 255, 128, 0.34)');
      bubbleGrad.addColorStop(0.96, 'rgba(220, 255, 198, 0.62)');
      bubbleGrad.addColorStop(1, 'rgba(140, 255, 120, 0.02)');

      ctx.fillStyle = bubbleGrad;
      ctx.beginPath();
      ctx.arc(0, domeY, rDome, 0, Math.PI * 2);
      ctx.fill();

      // Subtle crisp outer green-white dome rim arc
      ctx.strokeStyle = isMe ? 'rgba(152, 255, 232, 0.72)' : 'rgba(202, 255, 178, 0.68)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, domeY, rDome - 1.5, Math.PI * 0.92, Math.PI * 2.08);
      ctx.stroke();

      // Top glossy bubble specular crescent highlight
      ctx.strokeStyle = 'rgba(244, 255, 238, 0.52)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, domeY, rDome - 6, -Math.PI * 0.78, -Math.PI * 0.28);
      ctx.stroke();
    }

    // 4. Mounted Self-Defense Badges (🎯 AA / 🏰 Ground Defense) when active
    if (b.defenses.anti_air > 0) {
      ctx.fillStyle = 'rgba(18, 92, 176, 0.92)';
      ctx.beginPath();
      ctx.arc(-44, -18, 9.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#9ee8ff';
      ctx.lineWidth = 1.3;
      ctx.stroke();
      ctx.font = '10.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('🎯', -44, -18);
    }
    if (b.defenses.ground_defense > 0) {
      ctx.fillStyle = 'rgba(168, 102, 20, 0.92)';
      ctx.beginPath();
      ctx.arc(44, -18, 9.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffe394';
      ctx.lineWidth = 1.3;
      ctx.stroke();
      ctx.font = '10.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('🏰', 44, -18);
    }

    // 5. Animated Fire & Smoke Plumes when damaged or conquered!
    if (isBurning) {
      const flick = Math.sin(tSec * 14 + node.wx) * 2.5;
      ctx.fillStyle = 'rgba(255, 110, 24, 0.88)';
      ctx.beginPath();
      ctx.arc(-14, -6 + flick * 0.4, 7, 0, Math.PI * 2);
      ctx.arc(12, -10 - flick * 0.4, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 234, 118, 0.92)';
      ctx.beginPath();
      ctx.arc(-14, -6, 3.4, 0, Math.PI * 2);
      ctx.arc(12, -10, 3, 0, Math.PI * 2);
      ctx.fill();
      const smokeY = -22 - ((tSec * 18 + node.wy) % 22);
      ctx.fillStyle = 'rgba(34, 38, 46, 0.42)';
      ctx.beginPath();
      ctx.arc(-12, smokeY, 6, 0, Math.PI * 2);
      ctx.arc(11, smokeY - 5, 5.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // 6. Iconic Blue Diagonal Castle Level Badge on Lower-Right Corner (like `2`, `3`, `6` in reference!)
    drawLevelRibbon(
      34,
      19,
      level,
      isRuined ? '#8f2424' : isMe ? '#1c88d8' : '#246cc2',
      isRuined ? '#ff9c9c' : '#9ee6ff'
    );

    // 7. Authentic Shadowed Lords Mobile Nameplate (Bright Cyan for YOU, Warm Gold-Yellow for others!)
    const shortName = p.name.length > 13 ? `${p.name.slice(0, 12)}…` : p.name;
    ctx.font = isMe ? '900 12.5px Inter, sans-serif' : '800 11.5px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = 'rgba(14, 24, 10, 0.92)';
    ctx.strokeText(shortName, 0, 39);
    ctx.fillStyle = isMe ? '#5ceeff' : isRuined ? '#ff8b82' : '#ffde4d';
    ctx.fillText(shortName, 0, 39);

    // 8. Sleek Micro Wall-HP Bar cleanly beneath Nameplate (shows exact territory HP at a glance!)
    const barW = 54;
    const barH = 5.5;
    const bx = -barW / 2;
    const by = 48;
    ctx.fillStyle = 'rgba(12, 20, 10, 0.78)';
    ctx.fillRect(bx - 1, by - 1, barW + 2, barH + 2);
    ctx.fillStyle = hp > 60 ? '#4ae67a' : hp > 30 ? '#f6be44' : '#ff4444';
    ctx.fillRect(bx, by, (barW * hp) / 100, barH);

    // 9. Illustrated Battle Air Units (Fire Dragons & Medieval Biplanes) patrolling ONLY inside Battle Mode!
    if (b.army.medieval_planes > 0 && BIPLANE_IMG.complete && BIPLANE_IMG.naturalWidth > 0) {
      const pa = tSec * 1.35 + node.wx * 0.03;
      const px = Math.cos(pa) * 46;
      const py = -36 + Math.sin(pa) * 16;
      const facingLeft = Math.sin(pa) > 0;
      ctx.save();
      ctx.translate(px, py);
      if (facingLeft) ctx.scale(-1, 1);
      ctx.drawImage(BIPLANE_IMG, -24, -17, 48, 34);
      ctx.restore();
    }
    if (b.army.fire_dragons > 0 && FIRE_DRAGON_IMG.complete && FIRE_DRAGON_IMG.naturalWidth > 0) {
      const da = -tSec * 1.05 + node.wy * 0.04;
      const dx = Math.cos(da) * 52;
      const dy = -42 + Math.sin(da) * 18;
      const facingLeft = Math.sin(da) < 0;
      ctx.save();
      ctx.translate(dx, dy);
      if (facingLeft) ctx.scale(-1, 1);
      ctx.drawImage(FIRE_DRAGON_IMG, -28, -24, 56, 48);
      ctx.restore();
    }

    ctx.restore();
  }

  // Draw Bright-Blue / Crimson Lords Mobile Directional Arrowhead March Trail (`▶ ▶ ▶`) + Marching Cavalry Squad!
  function drawMarchingArrows(src, dst, { isSiege = false, marcherName = '', progress = null, tSec = 0 } = {}) {
    const dx = dst.wx - src.wx;
    const dy = dst.wy - src.wy;
    const dist = Math.hypot(dx, dy);
    if (dist < 20) return;
    const angle = Math.atan2(dy, dx);
    const ux = dx / dist;
    const uy = dy / dist;

    ctx.save();
    const step = 28;
    const offset = (tSec * (isSiege ? 85 : 44)) % step;
    for (let d = 24 + offset; d < dist - 24; d += step) {
      const px = src.wx + ux * d;
      const py = src.wy + uy * d;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(angle);
      ctx.beginPath();
      ctx.moveTo(-6, -4.5);
      ctx.lineTo(7, 0);
      ctx.lineTo(-6, 4.5);
      ctx.lineTo(-2.5, 0);
      ctx.closePath();
      ctx.fillStyle = isSiege ? '#ff3c2e' : '#1894ff';
      ctx.fill();
      ctx.strokeStyle = isSiege ? '#ffe588' : '#a8e8ff';
      ctx.lineWidth = 1.1;
      ctx.stroke();
      ctx.restore();
    }

    // Animated Mounted Hero Cavalry Squad marching along the arrow trail (just like `Molavide` in screenshot!)
    const squadT = progress !== null ? Math.min(0.92, Math.max(0.08, progress)) : 0.45 + Math.sin(tSec * 1.1) * 0.12;
    const sx = src.wx + dx * squadT;
    const sy = src.wy + dy * squadT;
    const gallop = Math.abs(Math.sin(tSec * 12)) * 2.5;

    ctx.save();
    ctx.translate(sx, sy);
    // Shadow
    ctx.fillStyle = 'rgba(15, 36, 12, 0.42)';
    ctx.beginPath();
    ctx.ellipse(0, 8, 16, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    // Mounted armored horse & lance knight silhouette
    const dir = dx >= 0 ? 1 : -1;
    ctx.save();
    ctx.scale(dir, 1);
    ctx.translate(0, -gallop);
    // Warhorse body
    ctx.fillStyle = '#7e522d';
    ctx.beginPath();
    ctx.ellipse(0, 1, 10, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();
    // Horse neck & head
    ctx.beginPath();
    ctx.moveTo(6, -1);
    ctx.lineTo(13, -7);
    ctx.lineTo(15, -3);
    ctx.lineTo(9, 3);
    ctx.closePath();
    ctx.fill();
    // Knight torso & blue/crimson banner
    ctx.fillStyle = isSiege ? '#d42c2c' : '#2688ee';
    ctx.fillRect(-4, -10, 8, 9);
    ctx.fillStyle = '#e8f2ff';
    ctx.beginPath();
    ctx.arc(0, -13, 3.5, 0, Math.PI * 2);
    ctx.fill();
    // Lance & fluttering pennant
    ctx.strokeStyle = '#f8df94';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(3, -5);
    ctx.lineTo(14, -16);
    ctx.stroke();
    ctx.fillStyle = isSiege ? '#ff4636' : '#3ecbff';
    ctx.beginPath();
    ctx.moveTo(14, -16);
    ctx.lineTo(6, -14);
    ctx.lineTo(10, -11);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Floating cyan player label above marching squad (exact Lords Mobile touch!)
    if (marcherName) {
      ctx.font = '800 10.5px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(10, 22, 10, 0.9)';
      ctx.strokeText(marcherName, 0, -24);
      ctx.fillStyle = isSiege ? '#ffdf6e' : '#58ebff';
      ctx.fillText(marcherName, 0, -24);
    }
    ctx.restore();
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

    // 1. Sunlit Emerald Grass Fallback Fill
    ctx.fillStyle = '#629a43';
    ctx.fillRect(0, 0, w, h);

    // Transform into interactive 16:9 Lords Mobile Kingdom World Space
    const baseScale = Math.max(w / WORLD_W, h / WORLD_H);
    const scale = baseScale * cam.zoom;
    ctx.save();
    ctx.translate(w / 2 + shakeX, h / 2 + shakeY);
    ctx.scale(scale, scale);
    ctx.translate(-cam.x, -cam.y);

    // Draw Lush Generated Lords Mobile Sunlit Emerald & Turquoise-Bay Kingdom Backdrop!
    if (MAP_BG_IMG.complete && MAP_BG_IMG.naturalWidth > 0) {
      ctx.drawImage(MAP_BG_IMG, 0, 0, WORLD_W, WORLD_H);
    } else {
      const g = ctx.createLinearGradient(0, 0, WORLD_W, WORLD_H);
      g.addColorStop(0, '#5a923e');
      g.addColorStop(1, '#72aa4e');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, WORLD_W, WORLD_H);
    }

    // Ultra-subtle isometric diamond meadow grid overlay (keeps painterly terrain crystal clear!)
    ctx.strokeStyle = 'rgba(220, 255, 190, 0.065)';
    ctx.lineWidth = 1;
    const tileW = 84;
    const tileH = 46;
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

    // Resource Tiles (Purple Crystals, Ruins, Quarry, Timber, Gold)
    resourceNodes.forEach((res) => drawResourceTile(res, tSec));

    // Roaming Silver Frost-Dragon World Bosses with HP bars (`86.62%` / `99.23%`)
    worldBosses.forEach((boss) => drawWorldBoss(boss, tSec));

    // Bright-Blue Directional Arrow March Trail + Mounted Knight Squad when targeting an enemy castle!
    if (!activeAnimation && me && selectedTerritoryId && selectedTerritoryId !== me.id) {
      const myNode = territoryNodes.find((n) => n.id === me.id);
      const tgtNode = territoryNodes.find((n) => n.id === selectedTerritoryId);
      if (myNode && tgtNode) {
        drawMarchingArrows(myNode, tgtNode, { isSiege: false, marcherName: me.name, tSec });
      }
    } else if (!activeAnimation && territoryNodes.length >= 2) {
      // Ambient patrolling allied march between the first two castles so the map always feels alive!
      drawMarchingArrows(territoryNodes[0], territoryNodes[1], {
        isSiege: false,
        marcherName: territoryNodes[0].participant.name,
        tSec,
      });
    }

    // Draw Every Participant's Isometric Stone Castle + Luminous Emerald Shield Dome (sorted back-to-front by Y!)
    const sortedNodes = [...territoryNodes].sort((a, b) => a.wy - b.wy);
    sortedNodes.forEach((node) => {
      const isMe = Boolean(me && node.id === me.id);
      const isSel = selectedTerritoryId === node.id;
      drawCastleFortress(node, isMe, isSel, tSec);
    });

    // Save screen positions for crisp tap hit-testing
    territoryNodes.forEach((n) => {
      const sc = worldToScreen(n.wx, n.wy, w, h);
      n.sx = sc.x;
      n.sy = sc.y;
      n.sr = n.r * sc.scale;
    });

    // 2. CINEMATIC LORDS MOBILE SIEGE CHOREOGRAPHY (Crimson Arrow March → Air & Ground Volley → Turret Flak → Impact!)
    if (activeAnimation) {
      const elapsed = nowMs - activeAnimation.startMs;
      const progress = elapsed / activeAnimation.durationMs;
      if (progress >= 1) {
        activeAnimation = null;
      } else {
        const bat = activeAnimation.battle;
        const src = territoryNodes.find((n) => n.id === bat.attackerId) || { wx: 260, wy: WORLD_H / 2 };
        const dst = territoryNodes.find((n) => n.id === bat.defenderId) || { wx: WORLD_W - 220, wy: WORLD_H / 2 };
        const dep = bat.deployed || {};
        const defBefore = bat.defenderBefore || { anti_air: 0, ground_defense: 0 };
        const marchT = Math.min(1, progress * 1.9);

        // Fiery Crimson Directional Arrow March Line + Mounted Cavalry!
        drawMarchingArrows(src, dst, {
          isSiege: true,
          marcherName: bat.attackerName,
          progress: marchT,
          tSec,
        });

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

        if (dep.siege_troops > 0 && progress > 0.2 && progress < 0.72) {
          const fbT = ((progress - 0.2) / 0.52) % 1;
          const fb = lerpPt(fbT, 95);
          ctx.font = '18px sans-serif';
          ctx.fillText('☄️', fb.x, fb.y);
        }
        if (dep.poop_elves > 0 && marchT < 0.98) {
          const pt = lerpPt(Math.min(1, marchT + 0.03), -26);
          ctx.font = '18px sans-serif';
          ctx.fillText('💩', pt.x, pt.y);
        }
        if (dep.medieval_planes > 0 && marchT < 0.98) {
          const pt = lerpPt(marchT, 84);
          const dirRight = dst.wx >= src.wx;
          if (BIPLANE_IMG.complete && BIPLANE_IMG.naturalWidth > 0) {
            ctx.save();
            ctx.translate(pt.x, pt.y);
            if (!dirRight) ctx.scale(-1, 1);
            ctx.drawImage(BIPLANE_IMG, -34, -24, 68, 48);
            ctx.restore();
          } else {
            ctx.font = '24px sans-serif';
            ctx.fillText('✈️', pt.x, pt.y);
          }
          const rocketPt = lerpPt(Math.min(1, marchT + 0.14), 74);
          ctx.font = '15px sans-serif';
          ctx.fillText('🚀', rocketPt.x, rocketPt.y);
        }
        if (dep.fire_dragons > 0 && marchT < 0.98) {
          const pt = lerpPt(Math.max(0, marchT - 0.06), 60);
          const dirRight = dst.wx >= src.wx;
          if (FIRE_DRAGON_IMG.complete && FIRE_DRAGON_IMG.naturalWidth > 0) {
            ctx.save();
            ctx.translate(pt.x, pt.y);
            if (!dirRight) ctx.scale(-1, 1);
            ctx.drawImage(FIRE_DRAGON_IMG, -40, -34, 80, 68);
            ctx.restore();
          } else {
            ctx.font = '26px sans-serif';
            ctx.fillText('🐉', pt.x, pt.y);
          }
        }

        // Defender Anti-Air & Ground Tower Counter-Fire!
        if (progress > 0.24 && progress < 0.72) {
          if (defBefore.anti_air > 0 && (dep.medieval_planes > 0 || dep.fire_dragons > 0)) {
            const targetAir = lerpPt(Math.min(0.95, marchT), 68);
            ctx.save();
            ctx.strokeStyle = 'rgba(104, 238, 255, 0.95)';
            ctx.lineWidth = 2.6;
            ctx.setLineDash([8, 6]);
            ctx.beginPath();
            ctx.moveTo(dst.wx - 44, dst.wy - 18);
            ctx.lineTo(targetAir.x, targetAir.y);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.fillStyle = 'rgba(255, 244, 150, 0.9)';
            ctx.beginPath();
            ctx.arc(targetAir.x, targetAir.y, 11 + Math.sin(nowMs * 0.04) * 4, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
          if (defBefore.ground_defense > 0 && (dep.siege_troops > 0 || dep.poop_elves > 0)) {
            const targetGrd = lerpPt(Math.min(0.95, marchT), 8);
            ctx.save();
            ctx.strokeStyle = 'rgba(255, 206, 90, 0.92)';
            ctx.lineWidth = 2.6;
            ctx.beginPath();
            ctx.moveTo(dst.wx + 44, dst.wy - 18);
            ctx.quadraticCurveTo((dst.wx + targetGrd.x) / 2, dst.wy - 55, targetGrd.x, targetGrd.y);
            ctx.stroke();
            ctx.restore();
          }
        }

        // Impact Shockwaves + Floating Damage Numbers
        if (progress > 0.42) {
          const boomP = Math.min(1, (progress - 0.42) / 0.52);
          const rad = 18 + Math.sin(boomP * Math.PI) * 60;
          const grad = ctx.createRadialGradient(dst.wx, dst.wy, 4, dst.wx, dst.wy, rad);
          grad.addColorStop(0, bat.attackerWon ? 'rgba(255, 236, 134, 0.96)' : 'rgba(120, 232, 255, 0.92)');
          grad.addColorStop(0.55, bat.attackerWon ? 'rgba(255, 76, 36, 0.62)' : 'rgba(46, 128, 255, 0.48)');
          grad.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(dst.wx, dst.wy, rad, 0, Math.PI * 2);
          ctx.fill();

          ctx.font = '900 17px Inter, sans-serif';
          ctx.fillStyle = '#ffdf78';
          ctx.strokeStyle = 'rgba(22, 10, 10, 0.95)';
          ctx.lineWidth = 4.5;
          const dmgLabel = `−${bat.hpDamage}% MURALLA`;
          const floatY = dst.wy - 54 - boomP * 28;
          ctx.strokeText(dmgLabel, dst.wx, floatY);
          ctx.fillText(dmgLabel, dst.wx, floatY);
        }
      }
    }

    ctx.restore();

    // 3. SCREEN-SPACE LORDS MOBILE `VS` CLASH BAR & ROYAL VERDICT BANNER OVERLAY (during active siege!)
    if (activeAnimation) {
      const bat = activeAnimation.battle;
      const progress = Math.min(1, (nowMs - activeAnimation.startMs) / activeAnimation.durationMs);
      const atkPow = Math.max(1, Number(bat.attackerPowerBefore) || 100);
      const defPow = Math.max(1, Number(bat.defenderPowerBefore) || 100);
      const totalPow = atkPow + defPow;
      const atkRatio = Math.max(0.18, Math.min(0.82, atkPow / totalPow));

      const hudW = Math.min(w - 32, 420);
      const hudX = (w - hudW) / 2;
      const hudY = 48;
      ctx.save();
      ctx.fillStyle = 'rgba(10, 14, 24, 0.88)';
      ctx.beginPath();
      ctx.roundRect(hudX - 6, hudY - 6, hudW + 12, 34, 10);
      ctx.fill();
      ctx.strokeStyle = 'rgba(246, 206, 112, 0.78)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      const splitX = hudX + hudW * atkRatio;
      ctx.fillStyle = '#c83232';
      ctx.fillRect(hudX, hudY, splitX - hudX, 22);
      ctx.fillStyle = '#2569c2';
      ctx.fillRect(splitX, hudY, hudX + hudW - splitX, 22);

      ctx.font = '800 10.5px Inter, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fff5e0';
      ctx.textAlign = 'left';
      ctx.fillText(`⚔️ ${bat.attackerName} (${atkPow})`, hudX + 8, hudY + 11);
      ctx.textAlign = 'right';
      ctx.fillText(`(${defPow}) ${bat.defenderName} 🛡️`, hudX + hudW - 8, hudY + 11);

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

      if (progress > 0.62) {
        const alpha = Math.min(1, (progress - 0.62) / 0.14);
        ctx.globalAlpha = alpha;
        const bw = Math.min(w - 36, 360);
        const bx = (w - bw) / 2;
        const by = h - 108;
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
      const scale = Math.max(rect.width / WORLD_W, rect.height / WORLD_H) * cam.zoom;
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
      const hit = territoryNodes.find((n) => Math.hypot(cx - n.sx, cy - n.sy) <= Math.max(28, n.sr + 10));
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
    if (hudHeartsEl) hudHeartsEl.textContent = String(getHeartsBalance());
    if (!me) {
      if (mightEl) mightEl.textContent = '0';
      if (hudArmyEl) hudArmyEl.textContent = '0';
      if (hudDefsEl) hudDefsEl.textContent = '0';
      armyStripEl.innerHTML = `<span class="battle-pill">Inicia sesión para reclutar tu ejército y defender tu castillo</span>`;
      return;
    }
    const b = getParticipantBattle(me);
    if (mightEl) mightEl.textContent = computeMight(b).toLocaleString('es-VE');
    if (hudArmyEl) hudArmyEl.textContent = String(sumValues(b.army));
    if (hudDefsEl) hudDefsEl.textContent = String(sumValues(b.defenses));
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
    if (dockGardenDot) dockGardenDot.hidden = !ready;
    if (dockWarBadge) {
      const logs = Array.isArray(getCommunity()?.battleLog) ? getCommunity().battleLog : [];
      dockWarBadge.hidden = logs.length === 0;
      dockWarBadge.textContent = String(Math.min(99, logs.length));
    }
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
