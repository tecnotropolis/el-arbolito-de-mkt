import {
  BATTLE_UNITS,
  EMPTY_BATTLE_STATE,
  GARDEN_COOLDOWN_MS,
  GARDEN_REWARD_HEARTS,
  TERRITORY_REPAIR_COST,
} from '../data/battleCatalog.js';
import { CommunityStore } from '../services/communityStore.js';
import { BattleMap3D } from './BattleMap3D.js';
import { HeroShowcase3D } from './HeroShowcase3D.js';
import { MobaArena3D } from './MobaArena3D.js';
import { MLBB_HEROES, MLBB_HERO_MAP, isHeroOwnedByParticipant } from '../data/heroCatalog.js';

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
    bonus: '+18% poder Tierra, Santas Zombis y Unicornios',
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
    (Number(b?.army?.zombie_santas) || 0) * 140 +
    (Number(b?.army?.carnivore_unicorns) || 0) * 180 +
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
  if (lostMap.zombie_santas) parts.push(`${lostMap.zombie_santas} 🎅🚀 Santas Zombis`);
  if (lostMap.carnivore_unicorns) parts.push(`${lostMap.carnivore_unicorns} 🦄🩸 Unicornios`);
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
  onToggleOpen,
  onOpenJefeSupremo,
}) {
  if (!dialog) {
    return {
      open: () => {},
      sync: () => {},
      playLiveBattle: () => {},
      playSupremeBoss: () => {},
      updateGardenBadge: () => {},
    };
  }

  const tabs = Array.from(dialog.querySelectorAll('[data-battle-tab]'));
  const panels = {
    map: dialog.querySelector('#battle-panel-map'),
    arena: dialog.querySelector('#battle-panel-arena'),
    heroes: dialog.querySelector('#battle-panel-heroes'),
    garden: dialog.querySelector('#battle-panel-garden'),
    armory: dialog.querySelector('#battle-panel-armory'),
    warlog: dialog.querySelector('#battle-panel-warlog'),
  };

  const canvas = dialog.querySelector('#battle-map-canvas');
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
  let deployment = {
    siege_troops: 0,
    poop_elves: 0,
    zombie_santas: 0,
    carnivore_unicorns: 0,
    medieval_planes: 0,
    fire_dragons: 0,
  };
  let rafId = null;
  let lastBattleReport = null;
  let isBusy = false;
  let map3d = null;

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

  function ensureMap3D() {
    if (map3d || !canvas) return map3d;
    map3d = new BattleMap3D(canvas, {
      onSelectTerritory: (id) => {
        sound?.playSoftClick?.();
        selectedTerritoryId = id;
        renderSelectedTerritory();
        renderTerritoryChips();
        syncMap3DState();
      },
      onCoordsChange: (tx, ty) => {
        if (coordsEl) coordsEl.textContent = `3D · X:${tx} Y:${ty}`;
      },
    });
    return map3d;
  }

  function syncMap3DState() {
    if (!map3d) return;
    const participants = getActiveParticipants();
    const me = getMe();
    map3d.syncState({
      participants,
      meId: me?.id || null,
      selectedId: selectedTerritoryId,
      getBattle: getParticipantBattle,
      getCastleLevel: computeCastleLevel,
    });
  }

  function startMapLoop() {
    if (rafId || !dialog.open || activeTab !== 'map') return;
    ensureMap3D();
    syncMap3DState();
    const tick = (nowMs) => {
      if (!dialog.open || activeTab !== 'map') {
        rafId = null;
        return;
      }
      map3d?.renderFrame(nowMs);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
  }

  dialog.querySelector('#btn-map-zoom-in')?.addEventListener('click', () => {
    sound?.playSoftClick?.();
    ensureMap3D()?.zoomBy(0.8);
  });
  dialog.querySelector('#btn-map-zoom-out')?.addEventListener('click', () => {
    sound?.playSoftClick?.();
    ensureMap3D()?.zoomBy(1.25);
  });
  dialog.querySelector('#btn-map-center-me')?.addEventListener('click', () => {
    sound?.playSoftClick?.();
    const me = getMe();
    if (me) {
      selectedTerritoryId = me.id;
      syncMap3DState();
      ensureMap3D()?.focusTerritory(me.id);
      renderSelectedTerritory();
      renderTerritoryChips();
    } else {
      ensureMap3D()?.resetView();
    }
  });
  dialog.querySelector('#btn-map-reset')?.addEventListener('click', () => {
    sound?.playSoftClick?.();
    const m = ensureMap3D();
    if (!m) return;
    const spinning = m.toggleAutoOrbit();
    m.resetView();
    showToast(spinning ? '🌍 Órbita 3D automática activada · arrastra para girar o inclinar' : '🗺️ Vista 3D restaurada', 2600);
  });

  dialog.querySelectorAll('[data-dock-action]').forEach((btn) => {
    btn.addEventListener('click', () => {
      sound?.playSoftClick?.();
      const act = btn.dataset.dockAction;
      if (act === 'warlog' || act === 'garden' || act === 'armory' || act === 'arena' || act === 'heroes') {
        setActiveTab(act);
      } else if (act === 'center-me') {
        const me = getMe();
        if (me) {
          selectedTerritoryId = me.id;
          syncMap3DState();
          ensureMap3D()?.focusTerritory(me.id);
          renderSelectedTerritory();
          renderTerritoryChips();
        } else {
          ensureMap3D()?.resetView();
        }
      } else if (act === 'back-tree') {
        dialog.close();
      }
    });
  });

  const stopAllLoops = () => {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (showcaseRafId) {
      cancelAnimationFrame(showcaseRafId);
      showcaseRafId = null;
    }
    if (arenaRafId) {
      cancelAnimationFrame(arenaRafId);
      arenaRafId = null;
    }
  };

  const setActiveTab = (tabId) => {
    activeTab = tabId;
    stopAllLoops();
    tabs.forEach((btn) => {
      const sel = btn.dataset.battleTab === tabId;
      btn.setAttribute('aria-selected', String(sel));
      btn.classList.toggle('is-active', sel);
    });
    Object.entries(panels).forEach(([id, node]) => {
      if (node) node.hidden = id !== tabId;
    });
    renderAll();
    if (tabId === 'map') {
      try {
        ensureMap3D()?.resize();
        startMapLoop();
      } catch (err) {
        console.warn('[BattleMap3D] init warning:', err);
      }
    } else if (tabId === 'heroes') {
      try {
        renderHeroShowcase();
        ensureHeroShowcase()?.resize();
        startShowcaseLoop();
      } catch (err) {
        console.warn('[HeroShowcase3D] init warning:', err);
      }
    } else if (tabId === 'arena') {
      try {
        populateArenaSelects();
        ensureMobaArena()?.resize();
        connectArenaWs();
        startArenaLoop();
      } catch (err) {
        console.warn('[MobaArena3D] init warning:', err);
      }
    }
  };

  tabs.forEach((btn) => {
    btn.addEventListener('click', () => {
      sound?.playSoftClick?.();
      setActiveTab(btn.dataset.battleTab || 'map');
    });
  });

  function renderMyArmyStrip() {
    if (!armyStripEl) return;
    const me = getMe();
    const bal = getHeartsBalance();
    if (hudHeartsEl) hudHeartsEl.textContent = bal.toLocaleString('es-VE');
    if (!me) {
      if (mightEl) mightEl.textContent = '0';
      if (hudArmyEl) hudArmyEl.textContent = '0';
      if (hudDefsEl) hudDefsEl.textContent = '0';
      armyStripEl.innerHTML = `<span class="battle-pill">Inicia sesión para reclutar tu ejército y defender tu castillo 3D</span>`;
      return;
    }
    const b = getParticipantBattle(me);
    if (mightEl) mightEl.textContent = computeMight(b).toLocaleString('es-VE');
    if (hudArmyEl) hudArmyEl.textContent = String(sumValues(b.army));
    if (hudDefsEl) hudDefsEl.textContent = String(sumValues(b.defenses));
    armyStripEl.innerHTML = `
      <span class="battle-pill">🎅🚀 ${b.army.zombie_santas} Santas Zombis</span>
      <span class="battle-pill">🦄🩸 ${b.army.carnivore_unicorns} Unicornios</span>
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
        syncMap3DState();
        ensureMap3D()?.focusTerritory(p.id);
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
      selectedCardEl.innerHTML = `<p class="drawer__sub">Aún no hay castillos desplegados en el Reino 3D.</p>`;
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

    const totalSelected = sumValues(deployment);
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
            ${tb.territoryHp === 0 ? '💥 ¡Muralla destruida! Este árbol está en llamas y perdió sus personalizaciones (sus regalos siguen intactos 🎁).' : '⚠️ Si la Muralla llega a 0% HP, el árbol pierde todas sus personalizaciones pero conserva sus regalos 🎁.'}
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
      note.textContent = 'Inicia sesión para formar tu ejército, cosechar +100 ❤️ cada 1h en el Jardín de Popó y asediar castillos enemigos.';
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
        tip.textContent = '🛡️ Tu castillo está al 100%. Recluta Santas Zombis con Bazucas 🎅🚀, Unicornios Carnívoros 🦄🩸 o Defensas en la Armería, o toca un castillo enemigo en el mapa 3D para invadir.';
        ownWrap.appendChild(tip);
      }
      selectedCardEl.appendChild(ownWrap);
      return;
    }

    const atkUnits = BATTLE_UNITS.filter((u) => u.role === 'attack');
    const planner = document.createElement('div');
    planner.className = 'battle-attack-planner';

    const totalOwnedAtk = sumValues(myB.army);
    if (totalOwnedAtk <= 0) {
      planner.innerHTML = `
        <p class="drawer__sub" style="margin:6px 0 8px">
          Aún no tienes tropas de invasión. Recluta en <strong>🛒 Armería</strong> (¡incluye Santas Zombis con Bazucas y Unicornios Carnívoros!) o cosecha <strong>+100 ❤️</strong> en el <strong>💩 Jardín de Popó</strong>.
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

    const formWrap = document.createElement('div');
    formWrap.className = 'lords-formations';
    formWrap.innerHTML = `<span class="lords-formations__label">📜 Formación Táctica de Invasión 3D</span>`;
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
        ? `⚔️ ¡INVADIR A ${target.name.toUpperCase()} EN 3D! (${totalSelected})`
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
          showToast(res?.error || 'No se pudo lanzar la invasión.', 4200);
          return;
        }
        deployment = {
          siege_troops: 0,
          poop_elves: 0,
          zombie_santas: 0,
          carnivore_unicorns: 0,
          medieval_planes: 0,
          fire_dragons: 0,
        };
        if (res.snapshot) applyLiveSnapshot(res.snapshot);
        if (res.battle) {
          lastBattleReport = res.battle;
          playLiveBattle(res.battle);
          renderBattleReport();
        }
        sound?.playElfDelivery?.();
      } catch {
        showToast('Error de red al lanzar la invasión.', 4000);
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
        <strong>${b.treeStripped ? '💥 ¡MURALLA DESTRUIDA · 0% HP!' : b.attackerWon ? '🏆 ¡INVASIÓN EXITOSA!' : '🛡️ ¡MURALLA RESISTIÓ!'}</strong>
        <span>${b.attackerName} vs ${b.defenderName} · ${getFormationLabel(b.formation)}</span>
      </div>
      <div class="battle-report__stats">
        <div><span>Daño Muralla</span><strong>${hpFrom}% → ${b.defenderHpAfter}% (−${b.hpDamage}%)</strong></div>
        <div><span>Atacantes vivos</span><strong>${atkSurv} / ${atkSent}</strong></div>
        <div><span>Bajas defensor</span><strong>${defLost}</strong></div>
      </div>
      <div class="battle-report__losses">
        <div><strong>Bajas atacante:</strong> ${summarizeCasualties(b.attackerLost)}</div>
        <div><strong>Bajas defensor:</strong> ${summarizeCasualties(b.defenderLost)}</div>
      </div>
      <button type="button" class="btn btn--ghost btn--sm" id="btn-replay-battle-3d" style="margin-top:8px">
        🎬 Repetir Invasión 3D en el Mapa
      </button>
    `;
    reportBoxEl.querySelector('#btn-replay-battle-3d')?.addEventListener('click', () => {
      playLiveBattle(b);
    });
  }

  function renderGarden() {
    if (!gardenBoxEl) return;
    const me = getMe();
    if (!me) {
      gardenBoxEl.innerHTML = `<p class="drawer__sub">Inicia sesión para sembrar en tu Jardín de Popó y cosechar <strong>+${GARDEN_REWARD_HEARTS} ❤️</strong> cada 1 hora.</p>`;
      return;
    }
    const b = getParticipantBattle(me);
    const plantedAt = b.garden?.plantedAt ? Number(b.garden.plantedAt) : null;
    const cooldownMs = getGardenCooldown();
    const now = Date.now();
    const remaining = plantedAt ? Math.max(0, plantedAt + cooldownMs - now) : 0;
    const isReady = Boolean(plantedAt && remaining === 0);

    gardenBoxEl.innerHTML = `
      <div class="garden-hero">
        <div class="garden-hero__emoji">${!plantedAt ? '🌱' : isReady ? '💩✨' : '🌿💩'}</div>
        <h3>${!plantedAt ? 'Jardín listo para sembrar' : isReady ? '¡Cosecha de Popó lista!' : 'Creciendo popó dorado...'}</h3>
        <p class="drawer__sub">
          ${!plantedAt
            ? `Siembra popó mágico ahora y vuelve en 1 hora para cosechar <strong>+${GARDEN_REWARD_HEARTS} ❤️ Corazones</strong> gratis.`
            : isReady
              ? `¡Tu cultivo mágico floreció! Reclama ahora <strong>+${GARDEN_REWARD_HEARTS} ❤️ Corazones</strong> para tu ejército o casas 3D.`
              : `Tiempo restante para cosechar +${GARDEN_REWARD_HEARTS} ❤️: <strong>${formatCountdown(remaining)}</strong>`}
        </p>
        <div class="garden-meta">🌾 Cosechas totales: <strong>${b.garden?.harvestCount || 0}</strong></div>
        <button type="button" class="btn btn--primary btn--full" id="btn-garden-action" ${plantedAt && !isReady ? 'disabled' : ''}>
          ${!plantedAt ? '💩 Sembrar Popó Mágico' : isReady ? `❤️ Cosechar +${GARDEN_REWARD_HEARTS} Corazones` : `⏳ Creciendo (${formatCountdown(remaining)})`}
        </button>
      </div>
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

    // 👑🔥 EL JEFE SUPREMO (2000 ❤️) Hero Card at the top of Armory!
    const bossCanAfford = Boolean(me) && bal >= 2000;
    const bossCard = document.createElement('div');
    bossCard.className = 'battle-armory-card jefe-supremo-hero';
    bossCard.innerHTML = `
      <div class="battle-armory-card__top">
        <img class="battle-armory-card__thumb jefe-supremo-hero__img" src="./battle/jefe_supremo_thumb.jpg" alt="El Jefe Supremo" />
        <div class="battle-armory-card__head">
          <span class="battle-armory-card__badge jefe-supremo-hero__badge">👑🔥 PODER SUPREMO · JEFE FINAL</span>
          <strong>El Jefe Supremo (Destructor de Reinos)</strong>
        </div>
        <button type="button" class="shop-item__buy jefe-supremo-hero__btn ${bossCanAfford ? '' : 'is-locked-price'}">❤️ 2000</button>
      </div>
      <p class="battle-armory-card__desc">
        ¡Poder legendario! Destruye <strong>5 reinos de una vez</strong> (0% HP en llamas), roba <strong>TODOS los regalos de 2 reinos</strong> y roba <strong>TODOS los Corazones de 1 reino</strong>.
      </p>
    `;
    bossCard.querySelector('.shop-item__buy').addEventListener('click', () => {
      if (!me) {
        dialog.close();
        openAuthModal?.('Inicia sesión para invocar al Jefe Supremo.');
        return;
      }
      sound?.playSoftClick?.();
      onOpenJefeSupremo?.();
    });
    armoryGridEl.appendChild(bossCard);

    BATTLE_UNITS.forEach((u) => {
      const owned = u.role === 'defense' ? myB.defenses[u.key] || 0 : myB.army[u.key] || 0;
      const canAfford = Boolean(me) && bal >= u.price;
      const card = document.createElement('div');
      card.className = `battle-armory-card ${u.role === 'defense' ? 'battle-armory-card--def' : ''}${u.thumb ? ' battle-armory-card--featured' : ''}`;
      const mediaHtml = u.thumb
        ? `<img class="battle-armory-card__thumb" src="${u.thumb}" alt="${u.shortName}" loading="lazy" />`
        : `<span class="battle-armory-card__icon">${u.icon}</span>`;
      card.innerHTML = `
        <div class="battle-armory-card__top">
          ${mediaHtml}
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
        return (
          bb.stats.wins * 500 + bb.stats.defensesWon * 300 + computeMight(bb) -
          (ba.stats.wins * 500 + ba.stats.defensesWon * 300 + computeMight(ba))
        );
      });
      rankingListEl.innerHTML = '';
      list.slice(0, 12).forEach((p, idx) => {
        const b = getParticipantBattle(p);
        const row = document.createElement('div');
        row.className = 'battle-rank-row';
        row.innerHTML = `
          <span class="battle-rank-pos">${idx === 0 ? '👑' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `#${idx + 1}`}</span>
          <div class="battle-rank-info">
            <strong>${p.name}</strong>
            <small>HP ${b.territoryHp}% · ⚡ ${computeMight(b).toLocaleString('es-VE')} Poder · 🏆 ${b.stats.wins}V / 🛡️ ${b.stats.defensesWon}D</small>
          </div>
          <button type="button" class="pill-toggle btn-xs">🗺️ Ver</button>
        `;
        row.querySelector('button').addEventListener('click', () => {
          selectedTerritoryId = p.id;
          setActiveTab('map');
          ensureMap3D()?.focusTerritory(p.id);
        });
        rankingListEl.appendChild(row);
      });
    }

    if (logListEl) {
      const logs = Array.isArray(getCommunity()?.battleLog) ? getCommunity().battleLog : [];
      logListEl.innerHTML = '';
      if (!logs.length) {
        logListEl.innerHTML = `<p class="drawer__sub">Aún no se han librado batallas. ¡Lanza la primera invasión 3D!</p>`;
      } else {
        logs.slice(0, 20).forEach((b) => {
          const isBoss = b.type === 'jefe_supremo';
          const item = document.createElement('div');
          item.className = `battle-log-row ${b.attackerWon ? 'is-win' : 'is-def'}`;
          item.innerHTML = isBoss
            ? `
            <div>
              <strong>👑🔥 JEFE SUPREMO · ${b.attackerName} arrasó ${b.defenderName}</strong>
              <small>💥 Destruyó ${(b.bossEvent?.destroyedNames || []).length} reinos · 🎁 Robó ${b.bossEvent?.totalStolenGifts || 0} regalos · ❤️ Robó ${b.bossEvent?.stolenHearts || 0} Corazones</small>
            </div>
            <button type="button" class="pill-toggle btn-xs">🎬 3D</button>
          `
            : `
            <div>
              <strong>${b.treeStripped ? '💥' : b.attackerWon ? '🏆' : '🛡️'} ${b.attackerName} ⚔️ ${b.defenderName}</strong>
              <small>Muralla −${b.hpDamage}% (quedó ${b.defenderHpAfter}%) · Bajas: ${summarizeCasualties(b.attackerLost)}</small>
            </div>
            <button type="button" class="pill-toggle btn-xs">🎬 3D</button>
          `;
          item.querySelector('button').addEventListener('click', () => {
            if (isBoss && b.bossEvent) {
              playSupremeBoss(b.bossEvent);
            } else {
              lastBattleReport = b;
              setActiveTab('map');
              playLiveBattle(b);
            }
          });
          logListEl.appendChild(item);
        });
      }
    }
  }

  function updateGardenBadge() {
    const me = getMe();
    let ready = false;
    if (me) {
      const b = getParticipantBattle(me);
      const plantedAt = b.garden?.plantedAt ? Number(b.garden.plantedAt) : null;
      ready = !plantedAt || Date.now() >= plantedAt + getGardenCooldown();
    }
    if (gardenTabBadge) gardenTabBadge.hidden = !ready;
    if (dockGardenDot) dockGardenDot.hidden = !ready;
    const logs = Array.isArray(getCommunity()?.battleLog) ? getCommunity().battleLog : [];
    if (dockWarBadge) {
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
    syncMap3DState();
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
    if (dialog.open && activeTab === 'map') {
      ensureMap3D();
      syncMap3DState();
      map3d?.playBattle(battleRecord);
      startMapLoop();
      renderBattleReport();
    }
  }

  function playSupremeBoss(bossEvent) {
    if (!bossEvent) return;
    onToggleOpen?.(true);
    if (!dialog.open) {
      typeof openDialogSmoothly === 'function' ? openDialogSmoothly(dialog) : dialog.showModal();
    }
    setActiveTab('map');
    requestAnimationFrame(() => {
      try {
        const m = ensureMap3D();
        m?.resize();
        syncMap3DState();
        m?.playSupremeBoss(bossEvent);
        startMapLoop();
      } catch (err) {
        console.warn('[BattleMap3D] boss animation warning:', err);
      }
    });
  }

  setInterval(() => {
    updateGardenBadge();
    if (dialog.open && activeTab === 'garden') {
      renderGarden();
    }
  }, 1000);

  // =========================================================================
  // MOBILE LEGENDS HERO SHOWCASE 3D + PLAYABLE MOBA ARENA (AI + 1v1 LIVE WS)
  // =========================================================================
  const showcaseCanvas = dialog.querySelector('#hero-showcase-canvas');
  const showcaseInfoEl = dialog.querySelector('#hero-showcase-info');
  const showcaseStripEl = dialog.querySelector('#hero-showcase-strip');

  const arenaCanvas = dialog.querySelector('#moba-arena-canvas');
  const minimapCanvas = dialog.querySelector('#moba-minimap-canvas');
  const floatLayerEl = dialog.querySelector('#moba-float-layer');
  const arenaBannerEl = dialog.querySelector('#moba-arena-banner');
  const heroSelectEl = dialog.querySelector('#moba-hero-select');
  const rivalSelectEl = dialog.querySelector('#moba-rival-select');
  const btnPlayAi = dialog.querySelector('#btn-moba-play-ai');
  const btnFindPvp = dialog.querySelector('#btn-moba-find-pvp');
  const wsStatusEl = dialog.querySelector('#moba-ws-status');
  const killsValEl = dialog.querySelector('#moba-kills-val');
  const deathsValEl = dialog.querySelector('#moba-deaths-val');
  const timerValEl = dialog.querySelector('#moba-timer-val');
  const resultOverlayEl = dialog.querySelector('#moba-result-overlay');
  const resultEyebrowEl = dialog.querySelector('#moba-result-eyebrow');
  const resultTitleEl = dialog.querySelector('#moba-result-title');
  const resultDescEl = dialog.querySelector('#moba-result-desc');
  const btnOverlayStart = dialog.querySelector('#btn-moba-overlay-start');
  const btnOverlayHeroes = dialog.querySelector('#btn-moba-overlay-heroes');
  const joystickEl = dialog.querySelector('#moba-joystick');
  const joystickKnobEl = dialog.querySelector('#moba-joystick-knob');

  let selectedHeroId = MLBB_HEROES[0].id;
  let selectedSkillPreview = 'ult';
  let showcase3d = null;
  let showcaseRafId = null;
  let mobaArena = null;
  let arenaRafId = null;
  let arenaWs = null;
  let pvpQueued = false;

  function ensureHeroShowcase() {
    if (showcase3d || !showcaseCanvas) return showcase3d;
    showcase3d = new HeroShowcase3D(showcaseCanvas);
    showcase3d.setHero(selectedHeroId);
    return showcase3d;
  }

  function startShowcaseLoop() {
    if (showcaseRafId || !dialog.open || activeTab !== 'heroes') return;
    ensureHeroShowcase();
    const tick = (nowMs) => {
      if (!dialog.open || activeTab !== 'heroes') {
        showcaseRafId = null;
        return;
      }
      showcase3d?.renderFrame(nowMs);
      showcaseRafId = requestAnimationFrame(tick);
    };
    showcaseRafId = requestAnimationFrame(tick);
  }

  function renderHeroShowcase() {
    const hero = MLBB_HERO_MAP[selectedHeroId] || MLBB_HEROES[0];
    const me = getMe();
    const owned = isHeroOwnedByParticipant(hero, me);
    if (showcase3d) showcase3d.setHero(hero.id);

    if (showcaseInfoEl) {
      const sk = hero.skills[selectedSkillPreview] || hero.skills.ult;
      const skillEntries = [
        { key: 'passive', tag: 'PAS', data: hero.skills.passive },
        { key: 's1', tag: 'HAB 1', data: hero.skills.s1 },
        { key: 's2', tag: 'HAB 2', data: hero.skills.s2 },
        { key: 'ult', tag: 'ULT', data: hero.skills.ult },
      ];
      showcaseInfoEl.innerHTML = `
        <div class="mlbb-hero-header">
          <div>
            <div class="mlbb-role-row">
              <span class="mlbb-role-pill" style="border-color:${hero.accentHex};color:${hero.accentHex}">${hero.role}</span>
              <span class="mlbb-spec-pill">${hero.specialty}</span>
              <span class="mlbb-own-pill ${owned ? 'is-owned' : ''}">${owned ? '👑 EN TU REINO (+15% PODER)' : '🆓 ROTACIÓN GRATIS'}</span>
            </div>
            <h3 class="mlbb-hero-name">${hero.name}</h3>
            <p class="mlbb-hero-sub">${hero.title}</p>
          </div>
        </div>

        <div class="mlbb-stat-bars">
          <div class="mlbb-stat-row">
            <span>🛡️ Resistencia</span>
            <div class="mlbb-stat-track"><div class="mlbb-stat-fill" style="width:${hero.stats.durability}%;background:linear-gradient(90deg,#22c55e,#86efac)"></div></div>
            <strong>${hero.stats.durability}</strong>
          </div>
          <div class="mlbb-stat-row">
            <span>⚔️ Ataque</span>
            <div class="mlbb-stat-track"><div class="mlbb-stat-fill" style="width:${hero.stats.offense}%;background:linear-gradient(90deg,#f97316,#fde047)"></div></div>
            <strong>${hero.stats.offense}</strong>
          </div>
          <div class="mlbb-stat-row">
            <span>✨ Efectos</span>
            <div class="mlbb-stat-track"><div class="mlbb-stat-fill" style="width:${hero.stats.effects}%;background:linear-gradient(90deg,#38bdf8,#c084fc)"></div></div>
            <strong>${hero.stats.effects}</strong>
          </div>
          <div class="mlbb-stat-row">
            <span>🎯 Dificultad</span>
            <div class="mlbb-stat-track"><div class="mlbb-stat-fill" style="width:${hero.stats.difficulty}%;background:linear-gradient(90deg,#ec4899,#fb7185)"></div></div>
            <strong>${hero.stats.difficulty}</strong>
          </div>
        </div>

        <div class="mlbb-skill-tabs">
          ${skillEntries
            .map(
              (s) => `
            <button type="button" class="mlbb-skill-tab${selectedSkillPreview === s.key ? ' is-active' : ''}" data-preview-skill="${s.key}">
              <span class="mlbb-skill-tab__ico">${s.data.icon}</span>
              <small>${s.tag}</small>
            </button>
          `
            )
            .join('')}
        </div>

        <div class="mlbb-skill-detail">
          <div class="mlbb-skill-detail__head">
            <strong>${sk.icon} ${sk.name}</strong>
            ${sk.cd ? `<span class="mlbb-cd-chip">⏱️ ${sk.cd}s · 💥 ${sk.dmg} daño</span>` : `<span class="mlbb-cd-chip">✨ Pasiva Activa</span>`}
          </div>
          <p>${sk.desc}</p>
        </div>

        <button type="button" id="btn-showcase-play-arena" class="btn-primary mlbb-play-cta">
          ⚔️ Jugar en Arena MOBA con ${hero.name}
        </button>
      `;

      showcaseInfoEl.querySelectorAll('[data-preview-skill]').forEach((btn) => {
        btn.addEventListener('click', () => {
          sound?.playSoftClick?.();
          selectedSkillPreview = btn.dataset.previewSkill;
          renderHeroShowcase();
          const demoKind = selectedSkillPreview === 'ult' ? 'ult' : selectedSkillPreview === 'passive' ? 'attack' : 'skill';
          showcase3d?.triggerDemo(demoKind, hero.rimHex);
        });
      });

      showcaseInfoEl.querySelector('#btn-showcase-play-arena')?.addEventListener('click', () => {
        sound?.playGiftChime?.();
        if (heroSelectEl) heroSelectEl.value = hero.id;
        setActiveTab('arena');
        startAiArenaMatch();
      });
    }

    if (showcaseStripEl) {
      showcaseStripEl.innerHTML = MLBB_HEROES.map((h) => {
        const isSel = h.id === hero.id;
        const isOwned = isHeroOwnedByParticipant(h, me);
        return `
          <button type="button" class="mlbb-portrait-card${isSel ? ' is-selected' : ''}" data-select-hero="${h.id}" style="--hero-accent:${h.accentHex}">
            <img src="${h.portraitUrl}" alt="${h.name}" loading="lazy" />
            <span class="mlbb-portrait-name">${h.name}</span>
            ${isOwned ? '<span class="mlbb-portrait-crown" title="+15% Poder en Arena">👑</span>' : ''}
          </button>
        `;
      }).join('');

      showcaseStripEl.querySelectorAll('[data-select-hero]').forEach((btn) => {
        btn.addEventListener('click', () => {
          sound?.playSoftClick?.();
          selectedHeroId = btn.dataset.selectHero;
          if (heroSelectEl) heroSelectEl.value = selectedHeroId;
          renderHeroShowcase();
          ensureHeroShowcase()?.setHero(selectedHeroId);
        });
      });
    }
  }

  dialog.querySelectorAll('[data-hero-demo]').forEach((btn) => {
    btn.addEventListener('click', () => {
      sound?.playSparkle?.();
      const hero = MLBB_HERO_MAP[selectedHeroId] || MLBB_HEROES[0];
      ensureHeroShowcase()?.triggerDemo(btn.dataset.heroDemo || 'attack', hero.rimHex);
    });
  });

  function updateArenaSkillLabels(heroId) {
    const hero = MLBB_HERO_MAP[heroId] || MLBB_HEROES[0];
    const s1Ico = dialog.querySelector('#moba-s1-ico');
    const s1Lbl = dialog.querySelector('#moba-s1-lbl');
    const s2Ico = dialog.querySelector('#moba-s2-ico');
    const s2Lbl = dialog.querySelector('#moba-s2-lbl');
    const ultIco = dialog.querySelector('#moba-ult-ico');
    const ultLbl = dialog.querySelector('#moba-ult-lbl');
    if (s1Ico) s1Ico.textContent = hero.skills.s1.icon;
    if (s1Lbl) s1Lbl.textContent = hero.skills.s1.name.split(' ')[0];
    if (s2Ico) s2Ico.textContent = hero.skills.s2.icon;
    if (s2Lbl) s2Lbl.textContent = hero.skills.s2.name.split(' ')[0];
    if (ultIco) ultIco.textContent = hero.skills.ult.icon;
    if (ultLbl) ultLbl.textContent = 'ULT';
  }

  function populateArenaSelects() {
    const me = getMe();
    if (heroSelectEl) {
      const prev = heroSelectEl.value || selectedHeroId;
      heroSelectEl.innerHTML = MLBB_HEROES.map((h) => {
        const owned = isHeroOwnedByParticipant(h, me);
        return `<option value="${h.id}">${h.name} (${h.role})${owned ? ' 👑+15%' : ''}</option>`;
      }).join('');
      heroSelectEl.value = MLBB_HERO_MAP[prev] ? prev : selectedHeroId;
      selectedHeroId = heroSelectEl.value;
      updateArenaSkillLabels(selectedHeroId);
    }
    if (rivalSelectEl) {
      const prev = rivalSelectEl.value;
      const rivals = getActiveParticipants().filter((p) => !me || p.id !== me.id);
      const opts = [
        `<option value="">🤖 Bot Campeón Aleatorio</option>`,
        ...rivals.map((p) => `<option value="${p.id}">🏰 Reino de ${p.name} (${getParticipantBattle(p).territoryHp}% HP)</option>`),
      ];
      rivalSelectEl.innerHTML = opts.join('');
      if (prev && rivals.some((r) => r.id === prev)) rivalSelectEl.value = prev;
    }
  }

  heroSelectEl?.addEventListener('change', () => {
    selectedHeroId = heroSelectEl.value;
    updateArenaSkillLabels(selectedHeroId);
  });

  function updateArenaHud(hud) {
    if (killsValEl) killsValEl.textContent = String(hud.kills);
    if (deathsValEl) deathsValEl.textContent = String(hud.deaths);
    if (timerValEl) {
      const m = Math.floor(hud.elapsed / 60);
      const s = Math.floor(hud.elapsed % 60);
      timerValEl.textContent = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    }
    const cdMap = {
      s1: hud.s1Cd,
      s2: hud.s2Cd,
      ult: hud.ultCd,
      regen: hud.regenCd,
    };
    dialog.querySelectorAll('[data-moba-skill]').forEach((btn) => {
      const key = btn.dataset.mobaSkill;
      const cdEl = btn.querySelector('.moba-skill-cd');
      if (!cdEl) return;
      const val = cdMap[key] || 0;
      if (val > 0.1) {
        cdEl.hidden = false;
        cdEl.textContent = `${Math.ceil(val)}`;
        btn.classList.add('is-cooldown');
      } else {
        cdEl.hidden = true;
        btn.classList.remove('is-cooldown');
      }
    });
  }

  async function handleArenaMatchEnd(summary) {
    pvpQueued = false;
    if (btnFindPvp) btnFindPvp.textContent = '⚡ Duelo 1v1 en Vivo';
    const me = getMe();
    let rewardMsg = summary.won ? '+25 ❤️' : '+10 ❤️';

    if (me) {
      try {
        const res = await CommunityStore.finishArenaMatch({
          userId: me.id,
          won: summary.won,
          heroId: summary.heroId,
          kills: summary.kills,
          deaths: summary.deaths,
          towersDestroyed: summary.towersDestroyed,
          mode: summary.mode,
          targetParticipantId: summary.targetParticipantId,
          enemyName: summary.enemyName,
        });
        if (res?.ok) {
          if (res.snapshot) applyLiveSnapshot(res.snapshot);
          if (res.cooldownSkipped) {
            rewardMsg = 'Partida completada (próximo botín de ❤️ en 75s)';
          } else {
            rewardMsg = `+${res.rewardHearts} ❤️ añadidos a tu cuenta${res.damagedTargetName ? ` · −15% HP al reino de ${res.damagedTargetName}` : ''}`;
          }
          showToast(summary.won ? `🏆 ¡Victoria en Arena MOBA! ${rewardMsg}` : `⚔️ ¡Buen combate! ${rewardMsg}`, 4200);
        }
      } catch {}
    }

    if (resultOverlayEl) {
      resultOverlayEl.hidden = false;
      if (resultEyebrowEl) resultEyebrowEl.textContent = summary.won ? '🏆 VICTORIA ÉPICA EN ARENA MOBA' : '⚔️ PARTIDA FINALIZADA';
      if (resultTitleEl) resultTitleEl.textContent = summary.won ? '¡DESTRUISTE EL NEXO RIVAL!' : '¡CASI LO LOGRAS! INTENTA DE NUEVO';
      if (resultDescEl) {
        resultDescEl.textContent = `K.O.: ${summary.kills} · Bajas: ${summary.deaths} · Torres: ${summary.towersDestroyed} · ${rewardMsg}`;
      }
      if (btnOverlayStart) btnOverlayStart.textContent = '🔄 Jugar Revancha';
    }
  }

  function ensureMobaArena() {
    if (mobaArena || !arenaCanvas) return mobaArena;
    mobaArena = new MobaArena3D({
      canvas: arenaCanvas,
      minimapCanvas,
      floatLayer: floatLayerEl,
      bannerEl: arenaBannerEl,
      onHudUpdate: updateArenaHud,
      onMatchEnd: handleArenaMatchEnd,
      sound,
    });
    return mobaArena;
  }

  function startArenaLoop() {
    if (arenaRafId || !dialog.open || activeTab !== 'arena') return;
    ensureMobaArena();
    const tick = (nowMs) => {
      if (!dialog.open || activeTab !== 'arena') {
        arenaRafId = null;
        return;
      }
      mobaArena?.renderFrame(nowMs);
      arenaRafId = requestAnimationFrame(tick);
    };
    arenaRafId = requestAnimationFrame(tick);
  }

  function startAiArenaMatch() {
    const me = getMe();
    const myHeroId = heroSelectEl?.value || selectedHeroId || 'jefe_supremo';
    const myHero = MLBB_HERO_MAP[myHeroId] || MLBB_HEROES[0];
    const rivalId = rivalSelectEl?.value || '';
    const rivalP = rivalId ? getActiveParticipants().find((p) => p.id === rivalId) : null;
    const pool = MLBB_HEROES.filter((h) => h.id !== myHeroId);
    const enemyHero = pool[Math.floor(Math.random() * pool.length)] || MLBB_HEROES[1];

    updateArenaSkillLabels(myHeroId);
    if (resultOverlayEl) resultOverlayEl.hidden = true;
    const arena = ensureMobaArena();
    arena?.startMatch({
      myHeroId,
      myName: me?.name || 'Tú',
      myOwnedBonus: isHeroOwnedByParticipant(myHero, me),
      enemyHeroId: enemyHero.id,
      enemyName: rivalP ? rivalP.name : `${enemyHero.name} IA`,
      mode: 'ai',
      side: 'blue',
      targetParticipantId: rivalP?.id || null,
    });
    startArenaLoop();
  }

  function connectArenaWs() {
    if (arenaWs && (arenaWs.readyState === WebSocket.OPEN || arenaWs.readyState === WebSocket.CONNECTING)) return;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}/ws/arena`;
    try {
      arenaWs = new WebSocket(wsUrl);
      arenaWs.addEventListener('open', () => {
        const me = getMe();
        arenaWs.send(
          JSON.stringify({
            type: 'hello',
            userId: me?.id || null,
            name: me?.name || 'Invitado',
            heroId: selectedHeroId,
          })
        );
      });
      arenaWs.addEventListener('message', (ev) => {
        let msg;
        try {
          msg = JSON.parse(ev.data);
        } catch {
          return;
        }
        if (msg.type === 'lobby' || msg.type === 'connected') {
          const online = msg.online || 1;
          const qCount = (msg.queued || []).length;
          if (wsStatusEl) {
            wsStatusEl.textContent = qCount > 0 ? `⚡ ${online} en Arena · ${qCount} buscando duelo` : `🟢 ${online} en Arena`;
          }
        } else if (msg.type === 'queued') {
          pvpQueued = true;
          if (btnFindPvp) btnFindPvp.textContent = '⏳ Buscando rival... (Cancelar)';
          showToast('⚡ Buscando a otro compañero en vivo para duelo 1v1... (si nadie entra, puedes pulsar «Jugar Ahora vs IA»)', 3400);
        } else if (msg.type === 'match_start') {
          pvpQueued = false;
          if (btnFindPvp) btnFindPvp.textContent = '⚡ Duelo 1v1 en Vivo';
          if (resultOverlayEl) resultOverlayEl.hidden = true;
          const me = getMe();
          const myHeroId = heroSelectEl?.value || selectedHeroId;
          const myHero = MLBB_HERO_MAP[myHeroId] || MLBB_HEROES[0];
          updateArenaSkillLabels(myHeroId);
          ensureMobaArena()?.startMatch({
            myHeroId,
            myName: me?.name || 'Tú',
            myOwnedBonus: isHeroOwnedByParticipant(myHero, me),
            enemyHeroId: msg.opponent?.heroId || 'cyborg_elf',
            enemyName: msg.opponent?.name || 'Rival en Vivo',
            mode: 'pvp',
            side: msg.side || 'blue',
            ws: arenaWs,
            targetParticipantId: msg.opponent?.userId || null,
          });
          startArenaLoop();
        } else if (msg.type === 'peer_left') {
          showToast('🔌 Tu rival salió de la partida · ¡Victoria técnica!', 3200);
          mobaArena?.finishMatch(true);
        } else {
          mobaArena?.handleRemoteMessage(msg);
        }
      });
      arenaWs.addEventListener('close', () => {
        arenaWs = null;
        pvpQueued = false;
        if (wsStatusEl) wsStatusEl.textContent = '🟢 Modo IA Listo';
      });
    } catch {
      arenaWs = null;
    }
  }

  btnPlayAi?.addEventListener('click', () => {
    sound?.playGiftChime?.();
    if (pvpQueued && arenaWs?.readyState === WebSocket.OPEN) {
      arenaWs.send(JSON.stringify({ type: 'cancel_match' }));
      pvpQueued = false;
      if (btnFindPvp) btnFindPvp.textContent = '⚡ Duelo 1v1 en Vivo';
    }
    startAiArenaMatch();
  });

  btnOverlayStart?.addEventListener('click', () => {
    sound?.playGiftChime?.();
    startAiArenaMatch();
  });

  btnOverlayHeroes?.addEventListener('click', () => {
    sound?.playSoftClick?.();
    setActiveTab('heroes');
  });

  btnFindPvp?.addEventListener('click', () => {
    sound?.playSoftClick?.();
    const me = getMe();
    if (!me) {
      showToast('Inicia sesión para entrar a duelos 1v1 en vivo y ganar +35 ❤️.', 2800);
      openAuthModal?.('login');
      return;
    }
    connectArenaWs();
    if (!arenaWs || arenaWs.readyState !== WebSocket.OPEN) {
      showToast('⚡ Conectando al servidor de duelos... vuelve a tocar en 1 segundo o juega vs IA.', 2600);
      return;
    }
    if (pvpQueued) {
      arenaWs.send(JSON.stringify({ type: 'cancel_match' }));
      pvpQueued = false;
      btnFindPvp.textContent = '⚡ Duelo 1v1 en Vivo';
      showToast('Búsqueda de duelo 1v1 cancelada.', 1800);
    } else {
      arenaWs.send(
        JSON.stringify({
          type: 'find_match',
          userId: me.id,
          name: me.name,
          heroId: heroSelectEl?.value || selectedHeroId,
        })
      );
    }
  });

  // Multi-touch Virtual Analog Joystick (Pointer Events — works simultaneously with right-hand skill buttons!)
  if (joystickEl && joystickKnobEl) {
    let joyPointerId = null;
    const maxR = 38;
    const updateStick = (clientX, clientY) => {
      const rect = joystickEl.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      let dx = clientX - cx;
      let dy = clientY - cy;
      const d = Math.hypot(dx, dy);
      if (d > maxR) {
        dx = (dx / d) * maxR;
        dy = (dy / d) * maxR;
      }
      joystickKnobEl.style.transform = `translate(${dx}px, ${dy}px)`;
      mobaArena?.setJoystick(dx / maxR, dy / maxR);
    };
    const resetStick = () => {
      joyPointerId = null;
      joystickKnobEl.style.transform = 'translate(0px, 0px)';
      mobaArena?.setJoystick(0, 0);
    };
    joystickEl.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      joyPointerId = e.pointerId;
      joystickEl.setPointerCapture?.(e.pointerId);
      updateStick(e.clientX, e.clientY);
    });
    joystickEl.addEventListener('pointermove', (e) => {
      if (e.pointerId !== joyPointerId) return;
      e.preventDefault();
      updateStick(e.clientX, e.clientY);
    });
    joystickEl.addEventListener('pointerup', (e) => {
      if (e.pointerId === joyPointerId) resetStick();
    });
    joystickEl.addEventListener('pointercancel', resetStick);
  }

  // Right-hand Mobile Legends Curved Skill Arc buttons (pointerdown for zero-latency mobile response!)
  dialog.querySelectorAll('[data-moba-skill]').forEach((btn) => {
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      const slot = btn.dataset.mobaSkill;
      btn.classList.add('is-pressed');
      setTimeout(() => btn.classList.remove('is-pressed'), 140);
      mobaArena?.triggerSkill(slot);
    });
  });

  dialog.addEventListener('close', () => {
    stopAllLoops();
    if (pvpQueued && arenaWs?.readyState === WebSocket.OPEN) {
      arenaWs.send(JSON.stringify({ type: 'cancel_match' }));
      pvpQueued = false;
    }
    if (mobaArena) mobaArena.running = false;
    onToggleOpen?.(false);
  });

  return {
    open(defaultTab = 'map', focusTerritoryId = null) {
      if (focusTerritoryId) selectedTerritoryId = focusTerritoryId;
      onToggleOpen?.(true);
      if (typeof openDialogSmoothly === 'function') {
        openDialogSmoothly(dialog);
      } else if (!dialog.open) {
        dialog.showModal();
      }
      setActiveTab(defaultTab);
      requestAnimationFrame(() => {
        try {
          const m = ensureMap3D();
          m?.resize();
          syncMap3DState();
          if (focusTerritoryId) m?.focusTerritory(focusTerritoryId);
          else m?.resetView();
          startMapLoop();
        } catch (err) {
          console.warn('[BattleMap3D] open warning:', err);
        }
      });
    },
    sync() {
      renderAll();
    },
    playLiveBattle,
    playSupremeBoss,
    updateGardenBadge,
  };
}
