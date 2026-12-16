import {
  BATTLE_UNITS,
  BATTLE_UNIT_MAP,
  EMPTY_BATTLE_STATE,
  GARDEN_COOLDOWN_MS,
  GARDEN_REWARD_HEARTS,
  TERRITORY_REPAIR_COST,
} from '../data/battleCatalog.js';
import { CommunityStore } from '../services/communityStore.js';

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

function summarizeCasualties(lostMap) {
  if (!lostMap) return 'Sin bajas';
  const parts = [];
  if (lostMap.siege_troops) parts.push(`${lostMap.siege_troops} ⚔️ Tropas`);
  if (lostMap.poop_elves) parts.push(`${lostMap.poop_elves} 💩 Lanzapopó`);
  if (lostMap.medieval_planes) parts.push(`${lostMap.medieval_planes} ✈️ Aviones`);
  if (lostMap.fire_dragons) parts.push(`${lostMap.fire_dragons} 🐉 Dragones`);
  if (lostMap.anti_air) parts.push(`${lostMap.anti_air} 🎯 Antiaéreas`);
  if (lostMap.ground_defense) parts.push(`${lostMap.ground_defense} 🏰 Def. Tierra`);
  return parts.length ? parts.join(' · ') : 'Sin bajas';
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
  let deployment = { siege_troops: 0, poop_elves: 0, medieval_planes: 0, fire_dragons: 0 };
  let territoryNodes = []; // [{ id, x, y, r, participant }]
  let activeAnimation = null; // { battle, startMs, durationMs }
  let rafId = null;
  let lastBattleReport = null;
  let isBusy = false;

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

  // Compute deterministic organic snow-island territory layout across canvas
  function computeTerritoryLayout(list, w, h) {
    const n = list.length;
    if (n === 0) return [];
    const padX = Math.max(54, w * 0.11);
    const padTop = Math.max(42, h * 0.14);
    const padBottom = Math.max(66, h * 0.24);
    const usableW = Math.max(120, w - padX * 2);
    const usableH = Math.max(100, h - padTop - padBottom);

    const cols = n <= 2 ? n : n <= 6 ? 3 : n <= 12 ? 4 : 5;
    const rows = Math.ceil(n / cols);

    return list.map((p, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      // Deterministic organic jitter per participant ID so territories feel like a living winter world map!
      let hash = 0;
      for (let i = 0; i < p.id.length; i++) hash = (hash * 31 + p.id.charCodeAt(i)) % 997;
      const jx = ((hash % 19) - 9) * (usableW * 0.01);
      const jy = (((Math.floor(hash / 19)) % 17) - 8) * (usableH * 0.012);

      const cellW = cols > 1 ? usableW / (cols - 1) : 0;
      const cellH = rows > 1 ? usableH / (rows - 1) : 0;
      const x = cols === 1 ? w / 2 : padX + col * cellW + jx;
      const y = rows === 1 ? padTop + usableH / 2 : padTop + row * cellH + jy;
      return {
        id: p.id,
        x: Math.max(46, Math.min(w - 46, x)),
        y: Math.max(40, Math.min(h - padBottom, y)),
        r: n > 12 ? 23 : 27,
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

    const participants = getActiveParticipants();
    const me = getMe();
    territoryNodes = computeTerritoryLayout(participants, w, h);

    // 1. Lush arctic twilight parchment/snow background
    const bgGrad = ctx.createLinearGradient(0, 0, w, h);
    bgGrad.addColorStop(0, '#102138');
    bgGrad.addColorStop(0.5, '#17304d');
    bgGrad.addColorStop(1, '#122238');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // Subtle tactical grid & frozen contour river
    ctx.strokeStyle = 'rgba(180, 220, 255, 0.08)';
    ctx.lineWidth = 1;
    for (let gx = 40; gx < w; gx += 48) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, h);
      ctx.stroke();
    }
    for (let gy = 40; gy < h; gy += 48) {
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(w, gy);
      ctx.stroke();
    }

    // Frozen winding river ribbon
    ctx.strokeStyle = 'rgba(122, 206, 250, 0.2)';
    ctx.lineWidth = 14;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-10, h * 0.72);
    ctx.bezierCurveTo(w * 0.28, h * 0.45, w * 0.62, h * 0.85, w + 10, h * 0.28);
    ctx.stroke();

    // Territory alliance/supply road lines between neighboring territories
    ctx.strokeStyle = 'rgba(244, 212, 138, 0.18)';
    ctx.setLineDash([4, 6]);
    ctx.lineWidth = 1.4;
    for (let i = 0; i < territoryNodes.length; i++) {
      for (let j = i + 1; j < territoryNodes.length; j++) {
        const a = territoryNodes[i];
        const b = territoryNodes[j];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        if (dist < Math.min(w, h) * 0.52) {
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }
    }
    ctx.setLineDash([]);

    // 2. Draw each participant's Snowy Territory Island + Christmas Tree + Defense Rings
    const tSec = nowMs * 0.001;
    territoryNodes.forEach((node) => {
      const p = node.participant;
      const b = getParticipantBattle(p);
      const isMe = me && p.id === me.id;
      const isSel = selectedTerritoryId === p.id;
      const isConquered = Boolean(b.conqueredBy);
      const treeHex = /^#[0-9a-f]{6}$/i.test(p.treeConfig?.branchColor || '')
        ? p.treeConfig.branchColor
        : '#2a6b4e';

      // Territory snowy land hex/circle aura
      ctx.save();
      ctx.beginPath();
      ctx.arc(node.x, node.y, node.r + (isSel ? 7 : 3), 0, Math.PI * 2);
      ctx.fillStyle = isMe
        ? 'rgba(246, 206, 114, 0.22)'
        : isConquered
          ? 'rgba(255, 84, 72, 0.22)'
          : 'rgba(186, 224, 255, 0.14)';
      ctx.fill();

      // Territory border ring
      ctx.beginPath();
      ctx.arc(node.x, node.y, node.r, 0, Math.PI * 2);
      ctx.fillStyle = isConquered ? 'rgba(66, 22, 28, 0.88)' : 'rgba(22, 42, 66, 0.9)';
      ctx.fill();
      ctx.lineWidth = isSel ? 3 : isMe ? 2.4 : 1.5;
      ctx.strokeStyle = isSel
        ? '#ffe082'
        : isMe
          ? '#f3c663'
          : isConquered
            ? '#ff6b6b'
            : 'rgba(176, 218, 255, 0.55)';
      ctx.stroke();

      // Pulsing selection halo
      if (isSel) {
        const pulse = 3 + Math.sin(tSec * 5) * 2.5;
        ctx.beginPath();
        ctx.arc(node.x, node.y, node.r + pulse + 4, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(255, 226, 138, 0.55)';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }

      // Stylized mini Christmas tree colored with participant's actual Pantone branchColor!
      const tx = node.x;
      const ty = node.y - 2;
      ctx.fillStyle = '#6b4226';
      ctx.fillRect(tx - 2.5, ty + 8, 5, 6);

      ctx.fillStyle = treeHex;
      ctx.beginPath();
      ctx.moveTo(tx, ty - 16);
      ctx.lineTo(tx - 12, ty + 9);
      ctx.lineTo(tx + 12, ty + 9);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Little golden star on top
      ctx.fillStyle = '#ffe28a';
      ctx.beginPath();
      ctx.arc(tx, ty - 17, 2.8, 0, Math.PI * 2);
      ctx.fill();

      // Defense indicator badges around territory perimeter
      const defTotal = b.defenses.anti_air + b.defenses.ground_defense;
      if (defTotal > 0) {
        ctx.font = '11px sans-serif';
        ctx.textAlign = 'center';
        if (b.defenses.anti_air > 0) ctx.fillText('🎯', node.x - node.r + 3, node.y - node.r + 10);
        if (b.defenses.ground_defense > 0) ctx.fillText('🏰', node.x + node.r - 3, node.y - node.r + 10);
      }
      if (isConquered) {
        ctx.font = '12px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('🔥', node.x + node.r - 2, node.y + 4);
      }

      // Prominent Territory Health Bar right under circle
      const barW = 54;
      const barH = 7;
      const bx = node.x - barW / 2;
      const by = node.y + node.r + 4;
      ctx.fillStyle = 'rgba(0,0,0,0.72)';
      ctx.fillRect(bx - 1, by - 1, barW + 2, barH + 2);
      ctx.fillStyle = b.territoryHp > 60 ? '#4be28a' : b.territoryHp > 30 ? '#f6c358' : '#ff4d4d';
      ctx.fillRect(bx, by, (barW * b.territoryHp) / 100, barH);
      ctx.font = '700 8.5px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(`${b.territoryHp}%`, node.x, by + 6.5);

      // Owner name tag
      ctx.font = isMe ? '700 11px Inter, sans-serif' : '600 10.5px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = isMe ? '#ffe496' : '#f2f6ff';
      const shortName = p.name.length > 13 ? p.name.slice(0, 12) + '…' : p.name;
      ctx.fillText(isMe ? `★ ${shortName}` : shortName, node.x, by + 18);
      ctx.restore();
    });

    // 3. Live Animated Battle Replay (Medieval Planes + Rockets, Fire Dragons, Poop Elves, AA Flak, Explosions!)
    if (activeAnimation) {
      const elapsed = nowMs - activeAnimation.startMs;
      const progress = elapsed / activeAnimation.durationMs;
      if (progress >= 1) {
        activeAnimation = null;
      } else {
        const bat = activeAnimation.battle;
        const src = territoryNodes.find((n) => n.id === bat.attackerId) || { x: 40, y: h / 2 };
        const dst = territoryNodes.find((n) => n.id === bat.defenderId) || { x: w - 40, y: h / 2 };
        const dep = bat.deployed || {};

        // Glowing tactical attack vector arc
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 118, 86, 0.7)';
        ctx.lineWidth = 2.2;
        ctx.setLineDash([7, 5]);
        ctx.beginPath();
        ctx.moveTo(src.x, src.y);
        ctx.quadraticCurveTo((src.x + dst.x) / 2, Math.min(src.y, dst.y) - 48, dst.x, dst.y);
        ctx.stroke();
        ctx.setLineDash([]);

        const flyT = Math.min(1, progress * 1.45);
        const lerpPt = (t, arcH = 0) => {
          const mt = 1 - t;
          const mx = (src.x + dst.x) / 2;
          const my = (src.y + dst.y) / 2 - arcH;
          return {
            x: mt * mt * src.x + 2 * mt * t * mx + t * t * dst.x,
            y: mt * mt * src.y + 2 * mt * t * my + t * t * dst.y,
          };
        };

        ctx.font = '20px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        // Medieval Planes firing rockets
        if (dep.medieval_planes > 0 && flyT < 0.98) {
          const pt = lerpPt(flyT, 54);
          ctx.fillText('✈️', pt.x, pt.y);
          const rocketPt = lerpPt(Math.min(1, flyT + 0.14), 48);
          ctx.font = '13px sans-serif';
          ctx.fillText('🚀', rocketPt.x, rocketPt.y);
          ctx.font = '20px sans-serif';
        }
        // Fire-breathing Dragon swooping
        if (dep.fire_dragons > 0 && flyT < 0.98) {
          const pt = lerpPt(Math.max(0, flyT - 0.08), 36);
          ctx.fillText('🐉', pt.x, pt.y);
          const flamePt = lerpPt(Math.min(1, flyT + 0.08), 30);
          ctx.font = '15px sans-serif';
          ctx.fillText('🔥', flamePt.x, flamePt.y);
          ctx.font = '20px sans-serif';
        }
        // Ground Siege Troops marching
        if (dep.siege_troops > 0 && flyT < 0.98) {
          const pt = lerpPt(flyT, 6);
          ctx.font = '17px sans-serif';
          ctx.fillText('⚔️', pt.x, pt.y);
        }
        // Poop Elves lobbing poop bombs!
        if (dep.poop_elves > 0 && flyT < 0.98) {
          const pt = lerpPt(Math.min(1, flyT + 0.04), -24);
          ctx.font = '17px sans-serif';
          ctx.fillText('💩', pt.x, pt.y);
        }

        // AA flak bursts & explosions at impact!
        if (progress > 0.45) {
          const boomP = (progress - 0.45) / 0.55;
          const r = 12 + Math.sin(boomP * Math.PI) * 34;
          const grad = ctx.createRadialGradient(dst.x, dst.y, 2, dst.x, dst.y, r);
          grad.addColorStop(0, bat.attackerWon ? 'rgba(255, 224, 110, 0.92)' : 'rgba(110, 224, 255, 0.85)');
          grad.addColorStop(0.6, bat.attackerWon ? 'rgba(255, 88, 48, 0.55)' : 'rgba(60, 140, 255, 0.45)');
          grad.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(dst.x, dst.y, r, 0, Math.PI * 2);
          ctx.fill();

          ctx.font = '700 13px Inter, sans-serif';
          ctx.fillStyle = '#fff9e6';
          ctx.fillText(
            bat.treeStripped
              ? '💥 ¡0% HP · ÁRBOL SIN ADORNOS!'
              : bat.attackerWon
                ? '💥 ¡CONQUISTADO!'
                : '🛡️ ¡DEFENSA EXITOSA!',
            dst.x,
            dst.y - 36 - boomP * 14
          );
        }
        ctx.restore();
      }
    }

    rafId = requestAnimationFrame(drawMapFrame);
  }

  function startMapLoop() {
    if (!rafId && dialog.open && activeTab === 'map') {
      rafId = requestAnimationFrame(drawMapFrame);
    }
  }

  // Click / tap territory directly on the Canvas Map
  canvas?.addEventListener('click', (ev) => {
    const rect = canvas.getBoundingClientRect();
    const cx = ev.clientX - rect.left;
    const cy = ev.clientY - rect.top;
    const hit = territoryNodes.find((n) => Math.hypot(cx - n.x, cy - n.y) <= n.r + 12);
    if (hit) {
      sound?.playSoftClick?.();
      selectedTerritoryId = hit.id;
      renderSelectedTerritory();
      renderTerritoryChips();
    }
  });

  function renderMyArmyStrip() {
    if (!armyStripEl) return;
    const me = getMe();
    if (!me) {
      armyStripEl.innerHTML = `<span class="battle-pill">Inicia sesión para reclutar tu ejército y defender tu territorio</span>`;
      return;
    }
    const b = getParticipantBattle(me);
    armyStripEl.innerHTML = `
      <span class="battle-pill">⚔️ ${b.army.siege_troops}</span>
      <span class="battle-pill">💩 ${b.army.poop_elves}</span>
      <span class="battle-pill">✈️ ${b.army.medieval_planes}</span>
      <span class="battle-pill">🐉 ${b.army.fire_dragons}</span>
      <span class="battle-pill battle-pill--def">🎯 ${b.defenses.anti_air} AA</span>
      <span class="battle-pill battle-pill--def">🏰 ${b.defenses.ground_defense} Tierra</span>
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
        <span>${b.territoryHp === 0 ? '💥' : b.conqueredBy ? '🔥' : '🎄'} ${p.name}</span>
        <small>${b.territoryHp}% HP</small>
      `;
      btn.addEventListener('click', () => {
        sound?.playSoftClick?.();
        selectedTerritoryId = p.id;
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
      selectedCardEl.innerHTML = `<p class="drawer__sub">Aún no hay territorios desplegados en el mapa.</p>`;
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

    // Clamp deployment sliders to current owned counts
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
        <div class="battle-target-title">${tb.territoryHp === 0 ? '💥' : tb.conqueredBy ? '🔥' : '🎄'} Territorio de ${target.name} ${isOwn ? '(Tu territorio)' : ''}</div>
        <div class="battle-hp-wrap">
          <div class="battle-hp-row">
            <span>❤️ Barra de Vida del Territorio</span>
            <strong>${tb.territoryHp} / 100%</strong>
          </div>
          <div class="battle-hp-track">
            <div class="battle-hp-fill ${hpTone}" style="width:${tb.territoryHp}%"></div>
          </div>
          <div class="battle-hp-rule">
            ${tb.territoryHp === 0 ? '💥 ¡Sin vida! Este árbol perdió sus personalizaciones (sus regalos siguen a salvo 🎁).' : '⚠️ Si llega a 0%, el árbol pierde todas sus personalizaciones pero conserva sus regalos 🎁.'}
          </div>
        </div>
        <div class="battle-target-meta">
          🎯 ${tb.defenses.anti_air} AA · 🏰 ${tb.defenses.ground_defense} Tierra · 🎁 ${target.giftsCount || 0} Regalos · 🏆 ${tb.stats.wins} Victorias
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
      note.textContent = 'Inicia sesión para crear tu ejército, sembrar en el Jardín de Popó (+100 ❤️) y atacar otros territorios.';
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
        repBtn.textContent = `🛠️ Reconstruir mi territorio al 100% (❤️ ${TERRITORY_REPAIR_COST})`;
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
            showToast(res.message || '🛠️ Territorio reparado al 100%.', 4000);
          } finally {
            isBusy = false;
          }
        });
        ownWrap.appendChild(repBtn);
      } else {
        const tip = document.createElement('p');
        tip.className = 'drawer__sub';
        tip.textContent = '🛡️ Tu territorio está al 100%. Compra Defensas Antiaéreas 🎯 y Terrestres 🏰 en la Armería o selecciona un territorio enemigo en el mapa para atacar.';
        ownWrap.appendChild(tip);
      }
      selectedCardEl.appendChild(ownWrap);
      return;
    }

    // Enemy Territory Attack Planner!
    const atkUnits = BATTLE_UNITS.filter((u) => u.role === 'attack');
    const planner = document.createElement('div');
    planner.className = 'battle-attack-planner';

    const totalOwnedAtk =
      myB.army.siege_troops + myB.army.poop_elves + myB.army.medieval_planes + myB.army.fire_dragons;

    if (totalOwnedAtk <= 0) {
      planner.innerHTML = `
        <p class="drawer__sub" style="margin:6px 0 8px">
          Aún no tienes tropas de ataque. Ve a <strong>🛒 Armería</strong> (¡desde 15 ❤️!) o cosecha <strong>+100 ❤️</strong> en el <strong>💩 Jardín de Popó</strong>.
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
    launchBtn.className = 'btn btn--primary btn--grow';
    launchBtn.disabled = totalSelected <= 0 || isBusy;
    launchBtn.textContent =
      totalSelected > 0
        ? `🚀 ¡ATACAR A ${target.name.toUpperCase()}! (${totalSelected})`
        : 'Selecciona tropas arriba';

    launchBtn.addEventListener('click', async () => {
      if (isBusy || totalSelected <= 0) return;
      isBusy = true;
      launchBtn.disabled = true;
      try {
        const res = await CommunityStore.launchBattleAttack(me.id, target.id, { ...deployment });
        if (!res?.ok) {
          showToast(res?.error || 'No se pudo lanzar el ataque.', 4200);
          return;
        }
        deployment = { siege_troops: 0, poop_elves: 0, medieval_planes: 0, fire_dragons: 0 };
        if (res.snapshot) applyLiveSnapshot(res.snapshot);
        if (res.battle) {
          lastBattleReport = res.battle;
          playLiveBattle(res.battle);
          renderBattleReport();
        }
        sound?.playElfDelivery?.();
      } catch {
        showToast('Error de red al lanzar el ataque.', 4000);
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
    reportBoxEl.hidden = false;
    reportBoxEl.className = `battle-report ${b.attackerWon ? 'battle-report--win' : 'battle-report--def'}`;
    reportBoxEl.innerHTML = `
      <div class="battle-report__head">
        <strong>${b.treeStripped ? '💥 ¡TERRITORIO A 0% HP!' : b.attackerWon ? '🏆 ¡VICTORIA ATACANTE!' : '🛡️ ¡DEFENSA VICTORIOSA!'}</strong>
        <span>${b.attackerName} ⚔️ ${b.defenderName}</span>
      </div>
      <div class="battle-report__body">
        ${b.treeStripped ? `<div class="battle-stripped-alert">🎄💥 <strong>El árbol de ${b.defenderName} perdió TODAS sus personalizaciones</strong> al quedarse sin vida (sus regalos siguen intactos 🎁).</div>` : ''}
        <div>💀 <strong>Bajas del atacante:</strong> ${summarizeCasualties(b.attackerLost)}</div>
        <div>💥 <strong>Bajas/Defensas destruidas del defensor:</strong> ${summarizeCasualties(b.defenderLost)}</div>
        <div>🏰 <strong>Daño al territorio:</strong> -${b.hpDamage}% HP (queda en ${b.defenderHpAfter}%) ${b.attackerWon ? `· Botín: +${b.lootHearts} ❤️` : '· Defensor gana +10 ❤️'}</div>
      </div>
    `;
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
        const sa = getParticipantBattle(a).stats;
        const sb = getParticipantBattle(b).stats;
        const scoreA = sa.wins * 3 + sa.defensesWon * 2 + sa.enemiesDestroyed;
        const scoreB = sb.wins * 3 + sb.defensesWon * 2 + sb.enemiesDestroyed;
        return scoreB - scoreA;
      });
      rankingListEl.innerHTML = '';
      list.slice(0, 12).forEach((p, idx) => {
        const b = getParticipantBattle(p);
        const row = document.createElement('div');
        row.className = 'battle-rank-row';
        row.innerHTML = `
          <span><strong>#${idx + 1}</strong> ${p.name}</span>
          <span>🏆 ${b.stats.wins} · 🛡️ ${b.stats.defensesWon} · 💀 ${b.stats.enemiesDestroyed} bajas</span>
        `;
        rankingListEl.appendChild(row);
      });
    }

    if (logListEl) {
      const comm = getCommunity();
      const logs = Array.isArray(comm?.battleLog) ? comm.battleLog : [];
      logListEl.innerHTML = '';
      if (!logs.length) {
        logListEl.innerHTML = `<p class="drawer__sub">Aún no ha estallado ninguna batalla. ¡Recluta tu ejército en Armería y ataca el primer territorio!</p>`;
        return;
      }
      logs.slice(0, 20).forEach((b) => {
        const item = document.createElement('div');
        item.className = `battle-log-item ${b.attackerWon ? 'is-win' : 'is-def'}`;
        item.innerHTML = `
          <div class="battle-log-item__title">
            ${b.attackerWon ? '🏆' : '🛡️'} <strong>${b.attackerName}</strong> ⚔️ <strong>${b.defenderName}</strong>
            <span>(-${b.hpDamage}% HP)</span>
          </div>
          <div class="battle-log-item__sub">
            💀 Bajas atacante: ${summarizeCasualties(b.attackerLost)}<br/>
            💥 Destruido defensor: ${summarizeCasualties(b.defenderLost)}
          </div>
        `;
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
      durationMs: 3600,
    };
    startMapLoop();
    if (dialog.open) renderBattleReport();
  }

  // Live 1-second timer for Poop Garden countdown & ready badge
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
    open(defaultTab = 'map') {
      if (typeof openDialogSmoothly === 'function') {
        openDialogSmoothly(dialog);
      } else if (!dialog.open) {
        dialog.showModal();
      }
      setActiveTab(defaultTab);
      requestAnimationFrame(() => {
        resizeMapCanvas();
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
