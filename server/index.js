import http from 'node:http';
import crypto from 'node:crypto';
import tls from 'node:tls';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { attachArenaWebSocket } from './wsArena.js';
import {
  applySecurityHeaders,
  checkRateLimit,
  handleHeroAssetRoutes,
  handleStrictCors,
  isBlockedSourceMapPath,
} from './security.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');

function computeAppBuildVersion() {
  try {
    const indexPath = path.join(DIST_DIR, 'index.html');
    if (fs.existsSync(indexPath)) {
      const content = fs.readFileSync(indexPath);
      return `v-${crypto.createHash('sha256').update(content).digest('hex').slice(0, 12)}`;
    }
  } catch {
    // fallback below
  }
  return `v-${Date.now().toString(36)}`;
}

const APP_BUILD_VERSION = (process.env.APP_BUILD_VERSION || '').trim() || computeAppBuildVersion();

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const MAX_BODY_BYTES = 16 * 1024 * 1024;
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB exact per uploaded media file
const DRIVE_WEBHOOK_URL = (process.env.DRIVE_WEBHOOK_URL || '').trim();

// Official Christmas Gift Opening: December 24, 2026 at 1:00 PM Venezuela Time (UTC-4)
// NO ONE can open gifts (not even their own) before this exact date/time!
const PUBLIC_REVEAL_ISO = (process.env.PUBLIC_REVEAL_ISO || '').trim() || '2026-12-24T13:00:00-04:00';
const PUBLIC_REVEAL_MS = Date.parse(PUBLIC_REVEAL_ISO);

const WELCOME_HEARTS = 50;
const GLOBAL_BONUSES = [
  {
    id: 'bonus_100_dec2026_v1',
    amount: 100,
    label: '🎁✨ Bonus especial navideño para todos (+100 ❤️)',
  },
  {
    id: 'bonus_100_lords_battle_v2',
    amount: 100,
    label: '⚔️👑 Bonus Lords Christmas Battle para todos (+100 ❤️)',
  },
  {
    id: 'bonus_200_dia_del_popo_v3',
    amount: 200,
    label: '💩🎁 ¡Feliz Día del Popó! Regalo especial para todos (+200 ❤️)',
  },
  {
    id: 'bonus_500_lastetasdetikttok_v4',
    amount: 500,
    label: '🎁❤️ Bono de 500 corazones por lastetasdetikttok (+500 ❤️)',
  },
  {
    id: 'bonus_3000_nochebuena_v5',
    amount: 3000,
    label: '🎄❤️ ¡Regalo de Nochebuena para todos! (+3,000 ❤️)',
  },
];
const CHRISTMAS_SPRINT_CONFIG = {
  id: 'christmas_sprint_2026_12_21',
  dayVet: '2026-12-21', // Hoy (Hora de Venezuela, UTC-4)
  giftTarget: 20,
  giftReward: 2000,
  giftMaxWinners: 10,
  conquestTarget: 10,
  conquestReward: 1000,
  conquestMaxWinners: 3,
};

const LATEST_BONUS_NOTICE = {
  id: 'notice_open_gifts_navidad_2026_v7',
  title: '🎄🎁 ¡FELIZ NAVIDAD! YA PUEDES ABRIR TUS REGALOS (+3,000 ❤️)',
  message:
    '✨ ¡Llegó el momento más esperado! Ya puedes abrir TODOS los regalos bajo tu árbol 🎁. Además, recibiste +3,000 ❤️ Corazones de regalo por Nochebuena y tienes un regalo sorpresa especial esperando al pie de tu árbol. ¡Toca tus cajas ahora!',
  pushTitle: '🎄🎁 ¡Ya puedes abrir tus regalos!',
  pushBody:
    '¡Feliz Navidad! Ya están abiertos los regalos bajo tu árbol, recibiste +3,000 ❤️ de regalo por Nochebuena y tienes una sorpresa especial esperándote. ¡Entra ahora!',
  actionTab: 'gifts',
};

function getVetDateString(dateInput = Date.now()) {
  const ms = typeof dateInput === 'number' ? dateInput : Date.parse(String(dateInput || ''));
  const validMs = Number.isFinite(ms) ? ms : Date.now();
  // Venezuela Time is UTC-4 (no DST)
  const vet = new Date(validMs - 4 * 60 * 60 * 1000);
  const y = vet.getUTCFullYear();
  const m = String(vet.getUTCMonth() + 1).padStart(2, '0');
  const d = String(vet.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function ensureChristmasSprintState() {
  if (!dbState.christmasSprint2026 || typeof dbState.christmasSprint2026 !== 'object') {
    dbState.christmasSprint2026 = {
      id: CHRISTMAS_SPRINT_CONFIG.id,
      dayVet: CHRISTMAS_SPRINT_CONFIG.dayVet,
      giftCounts: {},
      giftWinners: [],
      conquestCounts: {},
      conquestWinners: [],
      seededTodayGifts: false,
    };
  }
  const s = dbState.christmasSprint2026;
  if (!s.giftCounts || typeof s.giftCounts !== 'object') s.giftCounts = {};
  if (!Array.isArray(s.giftWinners)) s.giftWinners = [];
  if (!s.conquestCounts || typeof s.conquestCounts !== 'object') s.conquestCounts = {};
  if (!Array.isArray(s.conquestWinners)) s.conquestWinners = [];
  return s;
}

function recordChristmasSprintGift(senderUser, targetUser, nowIso) {
  if (!senderUser || !targetUser || senderUser.id === targetUser.id) return null;
  if (getVetDateString(nowIso) !== CHRISTMAS_SPRINT_CONFIG.dayVet) return null;

  const sprint = ensureChristmasSprintState();
  const count = (Number(sprint.giftCounts[senderUser.id]) || 0) + 1;
  sprint.giftCounts[senderUser.id] = count;

  const alreadyWon = sprint.giftWinners.some((w) => w.userId === senderUser.id);
  if (!alreadyWon && count >= CHRISTMAS_SPRINT_CONFIG.giftTarget && sprint.giftWinners.length < CHRISTMAS_SPRINT_CONFIG.giftMaxWinners) {
    const rank = sprint.giftWinners.length + 1;
    const reward = CHRISTMAS_SPRINT_CONFIG.giftReward;
    senderUser.hearts = (Number(senderUser.hearts) || 0) + reward;
    senderUser.heartsHistory = Array.isArray(senderUser.heartsHistory) ? senderUser.heartsHistory : [];
    senderUser.heartsHistory.unshift({
      id: `h-sprint-gift-${Date.now()}`,
      delta: reward,
      label: `🎁🔥 ¡RETO DE 20 REGALOS COMPLETADO! (Puesto #${rank}/${CHRISTMAS_SPRINT_CONFIG.giftMaxWinners} · +${reward} ❤️)`,
      createdAt: nowIso,
    });
    sprint.giftWinners.push({ userId: senderUser.id, name: senderUser.name, rank, at: nowIso });
    const left = Math.max(0, CHRISTMAS_SPRINT_CONFIG.giftMaxWinners - sprint.giftWinners.length);
    dbState.chat.unshift({
      id: `chat-sprint-gift-${Date.now()}`,
      type: 'system_notice',
      authorId: 'system',
      authorName: 'Mi Árbol de Navidad',
      authorRole: 'system',
      text: `🎉🎁🔥 ¡@${senderUser.name} completó el RETO DE 20 REGALOS HOY (Puesto #${rank} de ${CHRISTMAS_SPRINT_CONFIG.giftMaxWinners}) y ganó +${reward} ❤️ Corazones! ${left > 0 ? `Quedan ${left} cupos disponibles hoy.` : '¡Se agotaron los 10 cupos de este bono!'} 🎄✨`,
      mentions: [senderUser.name],
      createdAt: nowIso,
    });
    if (dbState.chat.length > 180) dbState.chat.length = 180;
    return { awarded: true, rank, reward, count };
  }
  return { awarded: false, count };
}

function recordChristmasSprintConquest(attackerUser, destroyedCount, nowIso) {
  const delta = Math.max(0, Math.floor(Number(destroyedCount) || 0));
  if (!attackerUser || delta <= 0) return null;

  const sprint = ensureChristmasSprintState();
  const count = (Number(sprint.conquestCounts[attackerUser.id]) || 0) + delta;
  sprint.conquestCounts[attackerUser.id] = count;

  const alreadyWon = sprint.conquestWinners.some((w) => w.userId === attackerUser.id);
  if (!alreadyWon && count >= CHRISTMAS_SPRINT_CONFIG.conquestTarget && sprint.conquestWinners.length < CHRISTMAS_SPRINT_CONFIG.conquestMaxWinners) {
    const rank = sprint.conquestWinners.length + 1;
    const reward = CHRISTMAS_SPRINT_CONFIG.conquestReward;
    attackerUser.hearts = (Number(attackerUser.hearts) || 0) + reward;
    attackerUser.heartsHistory = Array.isArray(attackerUser.heartsHistory) ? attackerUser.heartsHistory : [];
    attackerUser.heartsHistory.unshift({
      id: `h-sprint-conq-${Date.now()}`,
      delta: reward,
      label: `⚔️👑 ¡RETO DE 10 REINOS DESTRUIDOS! (Puesto #${rank}/${CHRISTMAS_SPRINT_CONFIG.conquestMaxWinners} · +${reward} ❤️)`,
      createdAt: nowIso,
    });
    sprint.conquestWinners.push({ userId: attackerUser.id, name: attackerUser.name, rank, at: nowIso });
    const left = Math.max(0, CHRISTMAS_SPRINT_CONFIG.conquestMaxWinners - sprint.conquestWinners.length);
    dbState.chat.unshift({
      id: `chat-sprint-conq-${Date.now()}`,
      type: 'system_notice',
      authorId: 'system',
      authorName: 'Mi Árbol de Navidad',
      authorRole: 'system',
      text: `⚔️🔥👑 ¡@${attackerUser.name} destruyó 10 reinos en Battle (Puesto #${rank} de ${CHRISTMAS_SPRINT_CONFIG.conquestMaxWinners}) y ganó +${reward} ❤️ Corazones! ${left > 0 ? `Quedan ${left} cupos disponibles.` : '¡Se completaron los 3 puestos de conquistadores!'} 🏰💥`,
      mentions: [attackerUser.name],
      createdAt: nowIso,
    });
    if (dbState.chat.length > 180) dbState.chat.length = 180;
    return { awarded: true, rank, reward, count };
  }
  return { awarded: false, count };
}

function buildDynamicBonusNotice(viewer) {
  const myGiftCount = viewer && Array.isArray(viewer.gifts) ? viewer.gifts.length : 0;
  const giftSummary = viewer
    ? myGiftCount > 0
      ? `🎁 Tienes ${myGiftCount} regalo${myGiftCount === 1 ? '' : 's'} listo${myGiftCount === 1 ? '' : 's'} para abrir bajo tu árbol.`
      : '🎁 ¡Entra a tu árbol y revisa tus regalos de Navidad!'
    : '🎁 ¡Inicia sesión o toca tu árbol para abrir TODOS tus regalos de Navidad!';
  return {
    ...LATEST_BONUS_NOTICE,
    giftCount: myGiftCount,
    message: `✨ ¡Feliz Navidad! Ya puedes abrir TODOS tus regalos 🎄. ${giftSummary} Además, recibiste +3,000 ❤️ Corazones de regalo por Nochebuena y un regalo sorpresa muy especial bajo tu árbol. ¡Toca tus cajas ahora! ⚡🎅`,
  };
}

const MAX_GIFTS_PER_HOUR = 20;
const GIFT_QUOTA_WINDOW_MS = 30 * 60 * 1000; // 30-minute rolling window (max 20 gifts, no repeat recipient)
const KRAMPUS_PRICE = 500;
const SUPER_KRAMPUS_PRICE = 1000;
const JEFE_SUPREMO_PRICE = 2000;

function getHourlyGiftQuota(participant, now = Date.now()) {
  const cutoff = now - GIFT_QUOTA_WINDOW_MS;
  const recent = (Array.isArray(participant?.giftSentTimestamps) ? participant.giftSentTimestamps : [])
    .map((ts) => Number(ts))
    .filter((ts) => Number.isFinite(ts) && ts > cutoff)
    .sort((a, b) => a - b);
  const recentEvents = (Array.isArray(participant?.giftSentEvents) ? participant.giftSentEvents : [])
    .filter((ev) => ev && Number.isFinite(Number(ev.ts)) && Number(ev.ts) > cutoff && ev.targetId)
    .map((ev) => ({ ts: Number(ev.ts), targetId: String(ev.targetId) }))
    .sort((a, b) => a.ts - b.ts);
  const recentTargetMap = {};
  for (const ev of recentEvents) {
    recentTargetMap[ev.targetId] = ev.ts;
  }
  const sentInWindow = Math.max(recent.length, recentEvents.length);
  const remaining = Math.max(0, MAX_GIFTS_PER_HOUR - sentInWindow);
  const oldestTs = recent.length > 0 ? recent[0] : recentEvents.length > 0 ? recentEvents[0].ts : null;
  const nextSlotAt = remaining === 0 && oldestTs ? oldestTs + GIFT_QUOTA_WINDOW_MS : null;
  return {
    maxPerHour: MAX_GIFTS_PER_HOUR,
    sentInWindow,
    remaining,
    nextSlotAt,
    recentTimestamps: recent,
    recentEvents,
    recentTargetMap,
  };
}

// Stealth Admin configuration: ONLY exclusive owner account (never exposed to other users)
const ADMIN_EMAILS = new Set(
  (
    process.env.ADMIN_EMAILS ||
    'genrenciamercadeo.vipphone@gmail.com,gerenciamercadeo.vipphone@gmail.com'
  )
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
);
const ADMIN_NAMES = new Set(['marlitosea']);

const BARE_TREE_CONFIG = {
  glaze: 'snow_white',
  branchColor: '#244d3b',
  rugStyle: 'none',
  rugColor: '#9a272b',
  topper: 'none',
  lights: 'none',
  baubles: 'none',
  atmosphere: 'sunset_snow',
  snowEnabled: true,
  trainEnabled: false,
  extraTrainWagons: 0,
  companions: [],
  houses: [],
};

// Christmas Battle & Daily Poop Garden economy (authoritative server rules: +100 ❤️ every 1 hour!)
const GARDEN_COOLDOWN_MS = Math.max(
  1000,
  Number(process.env.BATTLE_GARDEN_COOLDOWN_MS) || 1 * 60 * 60 * 1000
);
const GARDEN_REWARD_HEARTS = 100;
const TERRITORY_REPAIR_COST = 10;

const BATTLE_UNITS_SERVER = {
  siege_troops: {
    key: 'siege_troops',
    role: 'attack',
    domain: 'ground',
    icon: '⚔️',
    name: '10 Tropas de Asedio',
    shortName: 'Tropas de Asedio',
    packSize: 10,
    price: 15,
    atk: 4,
    hp: 3,
  },
  poop_elves: {
    key: 'poop_elves',
    role: 'attack',
    domain: 'ground',
    icon: '💩',
    name: '8 Duendes Lanzapopó',
    shortName: 'Duendes Lanzapopó',
    packSize: 8,
    price: 10,
    atk: 5,
    hp: 2,
  },
  medieval_planes: {
    key: 'medieval_planes',
    role: 'attack',
    domain: 'air',
    icon: '✈️',
    name: '2 Aviones Medievales Lanzacohetes',
    shortName: 'Aviones Medievales',
    packSize: 2,
    price: 20,
    atk: 16,
    hp: 10,
  },
  fire_dragons: {
    key: 'fire_dragons',
    role: 'attack',
    domain: 'air',
    icon: '🐉',
    name: '1 Dragón Lanzallamas',
    shortName: 'Dragón Lanzallamas',
    packSize: 1,
    price: 15,
    atk: 26,
    hp: 18,
  },
  zombie_santas: {
    key: 'zombie_santas',
    role: 'attack',
    domain: 'ground',
    icon: '🎅',
    name: '5 Horda de Santas Zombis con Bazucas',
    shortName: 'Santas Zombis Bazuca',
    packSize: 5,
    price: 25,
    atk: 14,
    hp: 9,
  },
  carnivore_unicorns: {
    key: 'carnivore_unicorns',
    role: 'attack',
    domain: 'ground',
    icon: '🦄',
    name: '4 Unicornios Carnívoros Come-Humanos',
    shortName: 'Unicornios Carnívoros',
    packSize: 4,
    price: 28,
    atk: 18,
    hp: 11,
  },
  anti_air: {
    key: 'anti_air',
    role: 'defense',
    domain: 'air',
    icon: '🎯',
    name: '2 Defensas Antiaéreas',
    shortName: 'Defensas AA',
    packSize: 2,
    price: 15,
    def: 18,
    hp: 14,
  },
  ground_defense: {
    key: 'ground_defense',
    role: 'defense',
    domain: 'ground',
    icon: '🏰',
    name: '2 Defensas Terrestres',
    shortName: 'Defensas Tierra',
    packSize: 2,
    price: 15,
    def: 20,
    hp: 16,
  },
};

const VALID_SHOP_COMPANIONS = new Set(['cyborg_elf', 'battle_fairy', 'zombie_reindeer']);
const VALID_SHOP_HOUSES = new Set(['cabin_nordic', 'gingerbread_mansion', 'victorian_manor', 'alpine_palace']);
const DISALLOWED_BUNDLE_EFFECTS = new Set(['krampus_heist', 'super_krampus_heist', 'jefe_supremo']);

function sanitizeBundledShopItem(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const effect = raw.effect && typeof raw.effect === 'object' ? raw.effect : null;
  if (!effect || !effect.type || DISALLOWED_BUNDLE_EFFECTS.has(String(effect.type))) return null;
  const allowedTypes = new Set([
    'baubles',
    'lights',
    'topper',
    'glaze',
    'atmosphere',
    'companion',
    'house',
    'train_wagon',
    'battle_unit',
    'magic_show',
  ]);
  const type = String(effect.type);
  if (!allowedTypes.has(type)) return null;
  if (type === 'companion' && !VALID_SHOP_COMPANIONS.has(String(effect.value || ''))) return null;
  if (type === 'house' && !VALID_SHOP_HOUSES.has(String(effect.value || ''))) return null;
  if (type === 'battle_unit' && !BATTLE_UNITS_SERVER[String(effect.value || '')]) return null;
  const price = Math.max(1, Math.min(500, Math.floor(Number(raw.price) || 0)));
  return {
    id: String(raw.id || `shop-${type}`).slice(0, 60),
    icon: String(raw.icon || '✨').slice(0, 8),
    name: String(raw.name || 'Artículo de la Tienda').trim().slice(0, 72),
    price,
    effect: {
      type,
      value: effect.value,
      ...(effect.packSize ? { packSize: Number(effect.packSize) } : {}),
    },
  };
}

function applyBoutiqueEffectToRecipient(target, item) {
  const effect = item?.effect || {};
  target.treeConfig = { ...BARE_TREE_CONFIG, ...(target.treeConfig || {}) };
  if (effect.type === 'baubles') target.treeConfig.baubles = String(effect.value || 'glass');
  else if (effect.type === 'lights') target.treeConfig.lights = String(effect.value || 'warm');
  else if (effect.type === 'topper') {
    const val = String(effect.value || 'star');
    target.treeConfig.topper = val;
    target.ownedToppers = Array.isArray(target.ownedToppers) ? target.ownedToppers : [];
    if (val && val !== 'none' && !target.ownedToppers.includes(val)) {
      target.ownedToppers.push(val);
    }
  } else if (effect.type === 'glaze') {
    target.treeConfig.glaze = String(effect.value || 'snow_white');
  } else if (effect.type === 'atmosphere') {
    target.treeConfig.atmosphere = String(effect.value || 'sunset_snow');
  } else if (effect.type === 'companion') {
    const val = String(effect.value || '');
    if (VALID_SHOP_COMPANIONS.has(val)) {
      const currentComps = Array.isArray(target.treeConfig.companions) ? [...target.treeConfig.companions] : [];
      if (!currentComps.includes(val)) currentComps.push(val);
      target.treeConfig.companions = currentComps;
    }
  } else if (effect.type === 'house') {
    const houseVal = String(effect.value || '');
    if (VALID_SHOP_HOUSES.has(houseVal)) {
      const currentHouses = Array.isArray(target.treeConfig.houses) ? [...target.treeConfig.houses] : [];
      if (!currentHouses.includes(houseVal)) currentHouses.push(houseVal);
      target.treeConfig.houses = currentHouses;
      target.ownedHouses = Array.isArray(target.ownedHouses) ? target.ownedHouses : [];
      if (!target.ownedHouses.includes(houseVal)) target.ownedHouses.push(houseVal);
    }
  } else if (effect.type === 'train_wagon') {
    const currentExtra = Math.max(0, Math.floor(Number(target.treeConfig.extraTrainWagons) || 0));
    target.treeConfig.extraTrainWagons = Math.min(5, currentExtra + 1);
    target.treeConfig.trainEnabled = true;
  } else if (effect.type === 'battle_unit') {
    const unit = BATTLE_UNITS_SERVER[String(effect.value || '')];
    if (!unit) return { ok: false, error: 'Unidad de batalla no reconocida.' };
    const b = ensureBattleState(target);
    if (unit.role === 'defense') {
      b.defenses[unit.key] = (b.defenses[unit.key] || 0) + unit.packSize;
    } else {
      b.army[unit.key] = (b.army[unit.key] || 0) + unit.packSize;
    }
  }
  return { ok: true };
}

function ensureBattleState(participant) {
  if (!participant.battle || typeof participant.battle !== 'object') {
    participant.battle = {};
  }
  const b = participant.battle;
  if (typeof b.territoryHp !== 'number' || Number.isNaN(b.territoryHp)) b.territoryHp = 100;
  b.territoryHp = Math.max(0, Math.min(100, Math.round(b.territoryHp)));
  if (!b.army || typeof b.army !== 'object') b.army = {};
  b.army = {
    siege_troops: Math.max(0, Math.floor(Number(b.army.siege_troops) || 0)),
    poop_elves: Math.max(0, Math.floor(Number(b.army.poop_elves) || 0)),
    zombie_santas: Math.max(0, Math.floor(Number(b.army.zombie_santas) || 0)),
    carnivore_unicorns: Math.max(0, Math.floor(Number(b.army.carnivore_unicorns) || 0)),
    medieval_planes: Math.max(0, Math.floor(Number(b.army.medieval_planes) || 0)),
    fire_dragons: Math.max(0, Math.floor(Number(b.army.fire_dragons) || 0)),
  };
  if (!b.defenses || typeof b.defenses !== 'object') b.defenses = {};
  b.defenses = {
    anti_air: Math.max(0, Math.floor(Number(b.defenses.anti_air) || 0)),
    ground_defense: Math.max(0, Math.floor(Number(b.defenses.ground_defense) || 0)),
  };
  if (!b.garden || typeof b.garden !== 'object') b.garden = {};
  b.garden = {
    plantedAt: b.garden.plantedAt ? Number(b.garden.plantedAt) : null,
    harvestCount: Math.max(0, Math.floor(Number(b.garden.harvestCount) || 0)),
  };
  if (!b.stats || typeof b.stats !== 'object') b.stats = {};
  b.stats = {
    wins: Math.max(0, Math.floor(Number(b.stats.wins) || 0)),
    defensesWon: Math.max(0, Math.floor(Number(b.stats.defensesWon) || 0)),
    losses: Math.max(0, Math.floor(Number(b.stats.losses) || 0)),
    enemiesDestroyed: Math.max(0, Math.floor(Number(b.stats.enemiesDestroyed) || 0)),
  };
  if (!b.conqueredBy || typeof b.conqueredBy !== 'object') b.conqueredBy = null;
  return b;
}

const DATA_DIR = process.env.DATA_DIR || (fs.existsSync('/data') ? '/data' : path.join(ROOT_DIR, 'server', 'data'));
const DB_PATH = path.join(DATA_DIR, 'arbolito-db-prod-v3.json');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.gif': 'image/gif',
  '.heic': 'image/heic',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.ogg': 'audio/ogg',
  '.aac': 'audio/aac',
  '.flac': 'audio/flac',
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.txt': 'text/plain; charset=utf-8',
};

const UPLOAD_MIME_TO_EXT = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/avif': '.avif',
  'image/gif': '.gif',
  'image/heic': '.heic',
  'video/mp4': '.mp4',
  'video/webm': '.webm',
  'video/quicktime': '.mov',
  'audio/mpeg': '.mp3',
  'audio/mp3': '.mp3',
  'audio/wav': '.wav',
  'audio/x-wav': '.wav',
  'audio/mp4': '.m4a',
  'audio/x-m4a': '.m4a',
  'audio/aac': '.aac',
  'audio/ogg': '.ogg',
  'audio/flac': '.flac',
};
const UPLOAD_ALLOWED_EXTS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.avif',
  '.gif',
  '.heic',
  '.mp4',
  '.m4v',
  '.webm',
  '.mov',
  '.mp3',
  '.wav',
  '.m4a',
  '.ogg',
  '.aac',
  '.flac',
]);

process.on('uncaughtException', (err) => {
  console.error('[server] uncaughtException (recovered):', err?.message || err);
});
process.on('unhandledRejection', (reason) => {
  console.error('[server] unhandledRejection (recovered):', reason);
});

const startedAt = Date.now();
const sseClients = new Set();

/**
 * Clean production database — starts strictly at ZERO participants, ZERO gifts, ZERO chat!
 */
let dbState = {
  schemaVersion: 3,
  version: 1,
  updatedAt: new Date().toISOString(),
  participants: [],
  chat: [],
  krampusLog: [],
  battleLog: [],
  giftMarket: [],
  announcementsSent: {},
};

let persistQueue = Promise.resolve();

async function ensureDataDir() {
  try {
    await fsp.mkdir(DATA_DIR, { recursive: true });
    await fsp.mkdir(UPLOADS_DIR, { recursive: true });
  } catch (err) {
    console.warn('[server] Could not create data dir:', err?.message);
  }
}

async function loadInitialDb() {
  await ensureDataDir();
  try {
    const raw = await fsp.readFile(DB_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && parsed.schemaVersion === 3 && Array.isArray(parsed.participants)) {
      dbState = {
        schemaVersion: 3,
        version: Number(parsed.version) || 1,
        updatedAt: parsed.updatedAt || new Date().toISOString(),
        participants: parsed.participants.map((p) => {
          const curTop = p.treeConfig?.topper;
          const ownedSet = new Set(Array.isArray(p.ownedToppers) ? p.ownedToppers : []);
          if (curTop && curTop !== 'none') ownedSet.add(String(curTop));
          const ownedHousesSet = new Set(Array.isArray(p.ownedHouses) ? p.ownedHouses : []);
          if (Array.isArray(p.treeConfig?.houses)) {
            p.treeConfig.houses.forEach((h) => ownedHousesSet.add(String(h)));
          }
          return {
            ...p,
            role: isEmailAdmin(p.email) ? 'admin' : 'member',
            giftsSentCount: Number(p.giftsSentCount) || 0,
            giftSentTimestamps: Array.isArray(p.giftSentTimestamps) ? p.giftSentTimestamps : [],
            usedSuperKrampus: Boolean(p.usedSuperKrampus),
            appliedBonuses: { ...(p.appliedBonuses || {}) },
            ownedToppers: Array.from(ownedSet),
            ownedHouses: Array.from(ownedHousesSet),
            inventoryGifts: Array.isArray(p.inventoryGifts) ? p.inventoryGifts : [],
          };
        }),
        chat: Array.isArray(parsed.chat) ? parsed.chat : [],
        krampusLog: Array.isArray(parsed.krampusLog) ? parsed.krampusLog : [],
        battleLog: Array.isArray(parsed.battleLog) ? parsed.battleLog : [],
        giftMarket: Array.isArray(parsed.giftMarket) ? parsed.giftMarket : [],
        announcementsSent: { ...(parsed.announcementsSent || {}) },
      };

      // Idempotent one-time global heart bonuses for ALL existing participants
      const nowIso = new Date().toISOString();
      let totalBonusGrants = 0;
      const newlyAppliedBonusIds = new Set();
      for (const bonus of GLOBAL_BONUSES) {
        let grantedThisBonus = 0;
        for (const p of dbState.participants) {
          if (!p.appliedBonuses[bonus.id]) {
            p.hearts = (Number(p.hearts) || 0) + bonus.amount;
            p.appliedBonuses[bonus.id] = nowIso;
            p.heartsHistory = Array.isArray(p.heartsHistory) ? p.heartsHistory : [];
            p.heartsHistory.unshift({
              id: `h-${bonus.id}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
              delta: bonus.amount,
              label: bonus.label,
              createdAt: nowIso,
            });
            grantedThisBonus += 1;
            totalBonusGrants += 1;
          }
        }
        if (grantedThisBonus > 0) {
          newlyAppliedBonusIds.add(bonus.id);
          console.log(`[server] Applied +${bonus.amount} hearts bonus (${bonus.id}) to ${grantedThisBonus} participants`);
        }
      }
      if (totalBonusGrants > 0) {
        dbState.version += 1;
        dbState.updatedAt = nowIso;
        const msgText = newlyAppliedBonusIds.has('bonus_3000_nochebuena_v5')
          ? '🎄🎁❤️ ¡FELIZ NAVIDAD Y FELIZ NOCHEBUENA! ¡YA PUEDEN ABRIR TODOS SUS REGALOS bajo el árbol! Además, TODOS los participantes acaban de recibir +3,000 Corazones ❤️ de regalo por Nochebuena y un regalo sorpresa especial esperando al pie de su árbol. ¡Toca tus cajas de regalo ahora! ✨🎅⚡'
          : newlyAppliedBonusIds.has('bonus_500_lastetasdetikttok_v4')
            ? '🎁❤️✨ ¡BONO DE 500 CORAZONES POR LASTETASDETIKTTOK! Todos los participantes acaban de recibir un bono especial de +500 Corazones ❤️. ¡Úsalos en Casas 3D, en "Vender Regalos" o en el nuevo Mapa de Batalla 3D! 🎄⚔️'
            : newlyAppliedBonusIds.has('bonus_200_dia_del_popo_v3')
              ? '💩🎁✨ ¡FELIZ DÍA DEL POPÓ! Todos los participantes recibieron un regalo especial de +200 Corazones ❤️. ¡Además, el Jardín de Popó ahora genera +100 ❤️ cada 1 HORA y ya están a la venta las nuevas Estrellas 3D en la Tienda y en Decorar! ⭐🎄'
              : newlyAppliedBonusIds.has('bonus_100_lords_battle_v2')
                ? '⚔️👑 ¡NUEVO BONUS LORDS BATTLE (+100 ❤️)! Cada participante recibió +100 Corazones extra y se estrenó el nuevo Mapa de Reinos y Asedios estilo Lords Mobile. ¡A conquistar territorios! 🔥🏰'
                : '🎉❤️ ¡BONUS NAVIDEÑO PARA TODOS! Cada participante recibió +100 Corazones de regalo. ¡A decorar y batallar! 🎄⚔️';
        dbState.chat.unshift({
          id: `chat-bonus-${Date.now()}`,
          type: 'system_notice',
          authorId: 'system',
          authorName: 'Mi Árbol de Navidad',
          authorRole: 'system',
          text: msgText,
          mentions: [],
          createdAt: nowIso,
        });
        if (dbState.chat.length > 180) dbState.chat.length = 180;
        await persistDbAtomic();
      }

      // One-time system announcement for the new 3D Houses, Day/Night, 3D Battle Map, New Units & Vender Regalos!
      if (!dbState.announcementsSent.mega_update_v4) {
        dbState.announcementsSent.mega_update_v4 = nowIso;
        dbState.version += 1;
        dbState.updatedAt = nowIso;
        dbState.chat.unshift({
          id: `chat-update-v4-${Date.now()}`,
          type: 'system_notice',
          authorId: 'system',
          authorName: 'Mi Árbol de Navidad',
          authorRole: 'system',
          text: '🏡✨ ¡SÚPER ACTUALIZACIÓN NAVIDEÑA! Ya puedes comprar Casas 3D realistas en la Tienda de Corazones para el fondo de tu árbol, disfrutar del ciclo Día/Noche cada 15 min ☀️🌙, Tren Navideño mejorado 🚂, personajes articulados 🎅, Mapa de Batalla 3D con Santas Zombis con Bazucas y Unicornios Carnívoros ⚔️🦄, y la nueva sección "Vender Regalos" 🏷️🎁',
          mentions: [],
          createdAt: nowIso,
        });
        if (dbState.chat.length > 180) dbState.chat.length = 180;
        await persistDbAtomic();
      }

      // One-time system announcement for Christmas Countdown & Live Challenges (20 Gifts +2000 ❤️ / 10 Kingdoms +1000 ❤️)
      const sprint = ensureChristmasSprintState();
      if (!sprint.seededTodayGifts) {
        for (const p of dbState.participants) {
          for (const g of Array.isArray(p.gifts) ? p.gifts : []) {
            if (g.senderId && g.senderId !== p.id && getVetDateString(g.createdAt) === CHRISTMAS_SPRINT_CONFIG.dayVet) {
              sprint.giftCounts[g.senderId] = (Number(sprint.giftCounts[g.senderId]) || 0) + 1;
            }
          }
        }
        sprint.seededTodayGifts = true;
        await persistDbAtomic();
      }
      if (!dbState.announcementsSent.christmas_sprint_2026_12_21) {
        dbState.announcementsSent.christmas_sprint_2026_12_21 = nowIso;
        dbState.version += 1;
        dbState.updatedAt = nowIso;
        dbState.chat.unshift({
          id: `chat-sprint-announce-${Date.now()}`,
          type: 'system_notice',
          authorId: 'system',
          authorName: 'Mi Árbol de Navidad',
          authorRole: 'system',
          text: '🎄✨ ¡QUEDAN POCOS DÍAS PARA NAVIDAD! (Apertura de regalos: 24 dic · 1:00 PM VET) 🔥 RETOS ESPECIALES ACTIVOS AHORA MISMO: 🎁 Quien envíe HOY 20 regalos a otros participantes recibe +2,000 ❤️ Corazones (solo los primeros 10 en lograrlo). ⚔️ Quien ataque y destruya 10 reinos en Battle recibe +1,000 ❤️ Corazones (solo los primeros 3 en lograrlo). ¡El bono se acredita automáticamente al completar cada reto! 🚀🎅',
          mentions: [],
          createdAt: nowIso,
        });
        if (dbState.chat.length > 180) dbState.chat.length = 180;
        await persistDbAtomic();
      }

      // Idempotent one-time Christmas Eve special Pikachu gift from Marlitosea to ALL participants (preserves stealth admin)
      if (!dbState.announcementsSent.admin_pikachu_gift_2026_12_25) {
        const adminSender =
          dbState.participants.find((p) => isUserAdmin(p)) || {
            id: 'usr-1797447058275-b3ax',
            name: 'Marlitosea',
          };
        let deliveredCount = 0;
        for (const p of dbState.participants) {
          if (p.banned) continue;
          p.gifts = Array.isArray(p.gifts) ? p.gifts : [];
          const alreadyHasGift = p.gifts.some((g) => String(g?.id || '').startsWith('gift-admin-pikachu-2026-'));
          if (alreadyHasGift) continue;
          p.gifts.push({
            id: `gift-admin-pikachu-2026-${p.id}`,
            senderId: adminSender.id,
            sender: adminSender.name || 'Marlitosea',
            category: 'gratitude',
            message: 'te quiero mucho marico el que lo lea a colmillo regalado ni que le corten el pelo',
            shape: 'hatbox',
            material: 'glossy',
            color: 'mustard',
            ribbon: 'sealing_red',
            size: 'large',
            attachments: [
              {
                id: `att-pikachu-2026-${p.id}`,
                kind: 'photo',
                sourceType: 'url',
                name: 'Pikachu Navideño ⚡🎄',
                url: './assets/pikachu_navidad.jpg',
                presetId: '',
              },
            ],
            reactions: {},
            createdAt: nowIso,
          });
          deliveredCount += 1;
        }
        dbState.announcementsSent.admin_pikachu_gift_2026_12_25 = nowIso;
        if (deliveredCount > 0) {
          dbState.version += 1;
          dbState.updatedAt = nowIso;
          console.log(`[server] Delivered special Christmas Pikachu gift from ${adminSender.name} to ${deliveredCount} participants`);
        }
        await persistDbAtomic();
      }

      // Silent, idempotent private heart adjustments ONLY for exclusive owner account (never announced publicly!)
      let adminAdjusted = false;
      for (const p of dbState.participants) {
        if (isUserAdmin(p)) {
          if (!p.appliedBonuses.admin_private_500_v1) {
            p.hearts = (Number(p.hearts) || 0) + 500;
            p.appliedBonuses.admin_private_500_v1 = nowIso;
            p.heartsHistory = Array.isArray(p.heartsHistory) ? p.heartsHistory : [];
            p.heartsHistory.unshift({
              id: `h-adj-${Date.now()}`,
              delta: 500,
              label: '✨ Recarga especial de Corazones (+500 ❤️)',
              createdAt: nowIso,
            });
            adminAdjusted = true;
          }
          if (!p.appliedBonuses.admin_private_2000_v2) {
            p.hearts = (Number(p.hearts) || 0) + 2000;
            p.appliedBonuses.admin_private_2000_v2 = nowIso;
            p.heartsHistory = Array.isArray(p.heartsHistory) ? p.heartsHistory : [];
            p.heartsHistory.unshift({
              id: `h-adj2k-${Date.now()}`,
              delta: 2000,
              label: '✨ Recarga especial de Corazones (+2000 ❤️)',
              createdAt: nowIso,
            });
            adminAdjusted = true;
          }
          if (!p.appliedBonuses.admin_private_700_v3) {
            p.hearts = (Number(p.hearts) || 0) + 700;
            p.appliedBonuses.admin_private_700_v3 = nowIso;
            p.heartsHistory = Array.isArray(p.heartsHistory) ? p.heartsHistory : [];
            p.heartsHistory.unshift({
              id: `h-adj700-${Date.now()}`,
              delta: 700,
              label: '✨ Recarga especial de Corazones (+700 ❤️)',
              createdAt: nowIso,
            });
            adminAdjusted = true;
          }
          if (!p.appliedBonuses.admin_private_1000_v4) {
            p.hearts = (Number(p.hearts) || 0) + 1000;
            p.appliedBonuses.admin_private_1000_v4 = nowIso;
            p.heartsHistory = Array.isArray(p.heartsHistory) ? p.heartsHistory : [];
            p.heartsHistory.unshift({
              id: `h-adj1000-${Date.now()}`,
              delta: 1000,
              label: '✨ Recarga especial de Corazones (+1000 ❤️)',
              createdAt: nowIso,
            });
            adminAdjusted = true;
          }
          if (!p.appliedBonuses.admin_private_1000_v5) {
            p.hearts = (Number(p.hearts) || 0) + 1000;
            p.appliedBonuses.admin_private_1000_v5 = nowIso;
            p.heartsHistory = Array.isArray(p.heartsHistory) ? p.heartsHistory : [];
            p.heartsHistory.unshift({
              id: `h-adj1000v5-${Date.now()}`,
              delta: 1000,
              label: '✨ Recarga especial de Corazones (+1000 ❤️)',
              createdAt: nowIso,
            });
            adminAdjusted = true;
          }
        }
        if (
          (p.id === 'usr-1797655915130-7dnh' || String(p.name || '').trim().toLowerCase() === 'catalina') &&
          !p.appliedBonuses.catalina_bonus_1000_v1
        ) {
          p.hearts = (Number(p.hearts) || 0) + 1000;
          p.appliedBonuses.catalina_bonus_1000_v1 = nowIso;
          p.heartsHistory = Array.isArray(p.heartsHistory) ? p.heartsHistory : [];
          p.heartsHistory.unshift({
            id: `h-cat1000-${Date.now()}`,
            delta: 1000,
            label: '🎁✨ Bono especial de Corazones (+1000 ❤️)',
            createdAt: nowIso,
          });
          adminAdjusted = true;
        }
      }
      if (adminAdjusted) {
        dbState.version += 1;
        dbState.updatedAt = nowIso;
        await persistDbAtomic();
      }

      console.log(`[server] Loaded clean production DB v3 (${dbState.participants.length} participants)`);
      return;
    }
  } catch {
    // Fresh clean DB
  }
  await persistDbAtomic();
  console.log(`[server] Initialized brand-new empty production DB v3 at ${DB_PATH}`);
}

function persistDbAtomic() {
  const snapshot = JSON.stringify(dbState, null, 2);
  persistQueue = persistQueue
    .then(async () => {
      await ensureDataDir();
      const tmpPath = `${DB_PATH}.${process.pid}.${Date.now()}.tmp`;
      await fsp.writeFile(tmpPath, snapshot, 'utf8');
      await fsp.rename(tmpPath, DB_PATH);
    })
    .catch((err) => {
      console.error('[server] Atomic persist failed:', err?.message);
    });
  return persistQueue;
}

function mirrorToGoogleDriveAsync() {
  if (!DRIVE_WEBHOOK_URL) return;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  fetch(DRIVE_WEBHOOK_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      action: 'sync',
      source: 'realtime-server',
      updatedAt: dbState.updatedAt,
      version: dbState.version,
      participantsCount: dbState.participants.length,
      users: dbState.participants.map((p) => ({
        id: p.id,
        name: p.name,
        email: p.email,
        role: p.role || 'member',
        banned: Boolean(p.banned),
        treeName: p.treeName,
        hearts: p.hearts,
        giftsCount: p.gifts.length,
        createdAt: p.createdAt,
      })),
    }),
    signal: controller.signal,
  })
    .catch((err) => {
      console.warn('[server] Drive webhook mirror warning:', err?.message);
    })
    .finally(() => clearTimeout(timeout));
}

function broadcastEvent(eventName, data) {
  const frame = `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(frame);
    } catch {
      sseClients.delete(res);
    }
  }
}

const heartbeatTimer = setInterval(() => {
  const frame = `event: ping\ndata: ${JSON.stringify({ online: sseClients.size, ts: Date.now() })}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(frame);
    } catch {
      sseClients.delete(res);
    }
  }
}, 20000);
heartbeatTimer.unref?.();

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store, no-cache, must-revalidate',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(Object.assign(new Error('Payload demasiado grande'), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(Object.assign(new Error('JSON inválido'), { statusCode: 400 }));
      }
    });
    req.on('error', (err) => reject(err));
  });
}

function getGiftHeartValue(gift) {
  if (gift?.size === 'large') return 20;
  if (gift?.size === 'small') return 10;
  return gift?.shape === 'tall' || gift?.shape === 'hatbox' ? 20 : 10;
}

function isEmailAdmin(email) {
  return ADMIN_EMAILS.has(String(email || '').trim().toLowerCase());
}

function isUserAdmin(participant) {
  return Boolean(participant && !participant.banned && isEmailAdmin(participant.email));
}

const DISPOSABLE_EMAIL_DOMAINS = new Set([
  'yopmail.com', 'yopmail.fr', 'yopmail.net', 'mailinator.com', 'guerrillamail.com',
  'guerrillamail.org', 'guerrillamail.net', 'sharklasers.com', '10minutemail.com',
  '10minutemail.net', 'tempmail.com', 'temp-mail.org', 'temp-mail.io', 'trashmail.com',
  'getnada.com', 'dispostable.com', 'maildrop.cc', 'mohmal.com', 'throwawaymail.com',
  'fakeinbox.com', 'emailondeck.com', 'mintemail.com', 'burnermail.io', 'mailnesia.com',
  'tempr.email', 'inboxbear.com', 'guerrillamailblock.com', 'spam4.me', 'mailcatch.com',
]);

function canonicalizeEmail(rawEmail) {
  const clean = String(rawEmail || '').trim().toLowerCase();
  const atIdx = clean.indexOf('@');
  if (atIdx < 1) return clean;
  let local = clean.slice(0, atIdx);
  let domain = clean.slice(atIdx + 1);
  // Strip +alias tags on any provider (e.g. juan+2@gmail.com -> juan@gmail.com)
  const plusIdx = local.indexOf('+');
  if (plusIdx > 0) local = local.slice(0, plusIdx);
  // Gmail ignores dots in local part and treats googlemail.com as gmail.com
  if (domain === 'gmail.com' || domain === 'googlemail.com') {
    local = local.replace(/\./g, '');
    domain = 'gmail.com';
  }
  return `${local}@${domain}`;
}

function isDisposableEmail(rawEmail) {
  const clean = String(rawEmail || '').trim().toLowerCase();
  const atIdx = clean.indexOf('@');
  if (atIdx < 1) return false;
  const domain = clean.slice(atIdx + 1);
  return DISPOSABLE_EMAIL_DOMAINS.has(domain);
}

function isParticipantApproved(participant) {
  if (!participant || participant.banned) return false;
  if (isEmailAdmin(participant.email)) return true;
  return participant.approvalStatus !== 'pending';
}

function hasSharedFingerprintWithAnother(participant) {
  if (!participant?.deviceFingerprint || participant.deviceFingerprint.length < 8) return false;
  return dbState.participants.some(
    (other) =>
      other.id !== participant.id &&
      !other.banned &&
      other.deviceFingerprint &&
      other.deviceFingerprint === participant.deviceFingerprint
  );
}

function hashPasswordServer(email, password) {
  const payload = `arbolito-2026::${String(email || '').trim().toLowerCase()}::${String(password || '')}`;
  return crypto.createHash('sha256').update(payload).digest('hex');
}

async function sendSmtpOverTls({ host, port, user, pass, from, to, subject, text }) {
  return new Promise((resolve, reject) => {
    const socket = tls.connect({ host, port, servername: host, timeout: 12000 }, () => {});
    let buffer = '';
    const waitReply = () =>
      new Promise((res, rej) => {
        const onData = (chunk) => {
          buffer += chunk.toString('utf8');
          const lines = buffer.split(/\r?\n/).filter(Boolean);
          const last = lines[lines.length - 1] || '';
          if (/^\d{3} /.test(last)) {
            socket.off('data', onData);
            socket.off('error', onErr);
            buffer = '';
            res(last);
          }
        };
        const onErr = (err) => {
          socket.off('data', onData);
          rej(err);
        };
        socket.on('data', onData);
        socket.once('error', onErr);
      });
    const sendCmd = async (cmd) => {
      socket.write(`${cmd}\r\n`);
      return waitReply();
    };
    (async () => {
      try {
        await waitReply();
        await sendCmd('EHLO mi-arbol-de-navidad.local');
        const authResp = await sendCmd('AUTH LOGIN');
        if (!authResp.startsWith('334')) throw new Error(`SMTP AUTH rejected: ${authResp}`);
        await sendCmd(Buffer.from(user).toString('base64'));
        const passResp = await sendCmd(Buffer.from(pass).toString('base64'));
        if (!passResp.startsWith('235')) throw new Error(`SMTP login failed: ${passResp}`);
        await sendCmd(`MAIL FROM:<${from}>`);
        await sendCmd(`RCPT TO:<${to}>`);
        await sendCmd('DATA');
        const msg = [
          `From: "Mi Arbol de Navidad" <${from}>`,
          `To: <${to}>`,
          `Subject: ${subject}`,
          'MIME-Version: 1.0',
          'Content-Type: text/plain; charset=utf-8',
          '',
          text,
          '.',
        ].join('\r\n');
        const doneResp = await sendCmd(msg);
        await sendCmd('QUIT').catch(() => {});
        socket.end();
        if (!doneResp.startsWith('250')) throw new Error(`SMTP DATA failed: ${doneResp}`);
        resolve(true);
      } catch (err) {
        try { socket.destroy(); } catch {}
        reject(err);
      }
    })();
  });
}

async function sendRecoveryEmail({ to, name, code }) {
  const subject = 'Recupera tu clave · Mi Arbol de Navidad';
  const text = `Hola ${name},\n\nRecibimos tu solicitud para restablecer tu clave en Mi Arbol de Navidad.\n\nTu codigo de verificacion es: ${code}\n(Valido por 20 minutos)\n\nIngresa este codigo en la pantalla "Olvide mi clave" para elegir tu nueva contraseña.\n\nFeliz Navidad,\nEquipo de Mercadeo`;
  const html = `<div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:24px;background:#161026;color:#fbf4e9;border-radius:16px"><h2 style="color:#f5d08a;margin-top:0">🎄 Mi Árbol de Navidad</h2><p>Hola <strong>${name}</strong>,</p><p>Recibimos tu solicitud para recuperar tu clave. Usa este código en los próximos 20 minutos:</p><div style="font-size:32px;letter-spacing:6px;font-weight:700;text-align:center;padding:14px;margin:18px 0;background:#261c42;border:1px solid #f5d08a;border-radius:12px;color:#f5d08a">${code}</div><p style="font-size:13px;color:#cfc4dc">Si no solicitaste este cambio, puedes ignorar este correo.</p></div>`;

  // 1. Resend HTTPS API (recommended for cloud containers)
  const resendKey = (process.env.RESEND_API_KEY || '').trim();
  if (resendKey) {
    try {
      const from = (process.env.MAIL_FROM || 'Mi Arbol de Navidad <onboarding@resend.dev>').trim();
      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from, to: [to], subject, html, text }),
      });
      if (resp.ok) return { sent: true, method: 'resend' };
    } catch (err) {
      console.error('[mail] Resend error:', err?.message);
    }
  }

  // 2. Direct SMTP over TLS (e.g., Gmail App Password)
  const smtpUser = (process.env.SMTP_USER || '').trim();
  const smtpPass = (process.env.SMTP_PASS || '').trim();
  if (smtpUser && smtpPass) {
    try {
      await sendSmtpOverTls({
        host: (process.env.SMTP_HOST || 'smtp.gmail.com').trim(),
        port: Number(process.env.SMTP_PORT || 465),
        user: smtpUser,
        pass: smtpPass,
        from: (process.env.MAIL_FROM || smtpUser).trim(),
        to,
        subject,
        text,
      });
      return { sent: true, method: 'smtp' };
    } catch (err) {
      console.error('[mail] SMTP error:', err?.message);
    }
  }

  // 3. Optional Webhook (e.g., Google Apps Script mailer)
  const mailWebhook = (process.env.MAIL_WEBHOOK_URL || '').trim();
  if (mailWebhook) {
    try {
      const resp = await fetch(mailWebhook, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to, name, code, subject, text }),
      });
      if (resp.ok) return { sent: true, method: 'webhook' };
    } catch (err) {
      console.error('[mail] Webhook error:', err?.message);
    }
  }

  return { sent: false, method: 'admin_assisted' };
}

/**
 * STRICT SERVER-SIDE PRIVACY, ANONYMITY & DEC 24 1:00 PM VET GIFT LOCK:
 * - BEFORE Dec 24 1:00 PM VET (!isPublicRevealOpen):
 *   NO participant (NOT EVEN THE TREE OWNER!) can open gifts or see sender/content!
 * - ON/AFTER Dec 24 1:00 PM VET (isPublicRevealOpen):
 *   * Own tree (isOwnTree): owner unlocks content AND sees who sent it.
 *   * Approved visitors: content unlocked, SENDER PERMANENTLY HIDDEN ('Regalo anónimo').
 * - Exclusive Stealth Admin retains moderation inspection inside Admin Panel ONLY
 *   while NEVER exposing admin status to any other participant!
 */
function sanitizeGiftForViewer(gift, idx, { isOwnTree, isAdmin, isPublicRevealOpen }) {
  const base = {
    id: gift.id,
    shape: gift.shape || 'cube',
    material: gift.material || 'matte',
    color: gift.color || 'ivory',
    ribbon: gift.ribbon || 'charcoal',
    size: gift.size || 'small',
    createdAt: gift.createdAt,
    reactions: gift.reactions || {},
    anonymousIndex: idx + 1,
    stolenByKrampus: Boolean(gift.stolenByKrampus),
    stolenBySuperKrampus: Boolean(gift.stolenBySuperKrampus),
    krampusSenderName: gift.krampusSenderName || null,
    stolenFromName: gift.stolenFromName || null,
  };

  // Exclusive Stealth Admin retains moderation inspection in Admin Panel,
  // while isLocked still reflects Dec 24 1:00 PM VET for normal 3D tree clicks!
  if (isAdmin) {
    return {
      ...base,
      sender: gift.sender || 'Amigo Secreto',
      category: gift.category || 'gratitude',
      message: gift.message || '',
      attachments: Array.isArray(gift.attachments) ? gift.attachments : [],
      isLocked: !isPublicRevealOpen,
      senderHidden: false,
      adminView: true,
    };
  }

  // BEFORE Dec 24 1:00 PM VET: NOBODY (not even the owner!) can open gifts or see sender/message!
  if (!isPublicRevealOpen) {
    return {
      ...base,
      sender: null,
      category: null,
      message: null,
      attachments: [],
      isLocked: true,
      senderHidden: true,
    };
  }

  // ON/AFTER Dec 24 1:00 PM VET: owner sees content + real sender
  if (isOwnTree) {
    return {
      ...base,
      sender: gift.sender || 'Amigo Secreto',
      category: gift.category || 'gratitude',
      message: gift.message || '',
      attachments: Array.isArray(gift.attachments) ? gift.attachments : [],
      isLocked: false,
      senderHidden: false,
    };
  }

  // ON/AFTER Dec 24 1:00 PM VET: approved visitor sees content, sender stays anonymous FOREVER!
  return {
    ...base,
    sender: 'Regalo anónimo',
    category: gift.category || 'gratitude',
    message: gift.message || '',
    attachments: Array.isArray(gift.attachments) ? gift.attachments : [],
    isLocked: false,
    senderHidden: true,
  };
}

function buildSanitizedSnapshot(viewerId) {
  const isPublicRevealOpen = Date.now() >= PUBLIC_REVEAL_MS;
  const viewer = viewerId ? dbState.participants.find((p) => p.id === viewerId) : null;
  const isLoggedIn = Boolean(viewer && !viewer.banned);
  const isAdmin = isUserAdmin(viewer);
  const isApprovedViewer = Boolean(isLoggedIn && (isAdmin || isParticipantApproved(viewer)));
  const isPendingViewer = Boolean(isLoggedIn && !isApprovedViewer);

  // Regular members & guests only see active APPROVED participants; Admin sees everyone (pending, approved, banned)
  const visibleList = isAdmin
    ? dbState.participants
    : dbState.participants.filter((p) => !p.banned && isParticipantApproved(p));

  const nowMs = Date.now();
  const participants = visibleList.map((p) => {
    const isOwnTree = Boolean(isApprovedViewer && p.id === viewer.id);
    const pIsAdmin = isUserAdmin(p);
    const sentCount = Number(p.giftsSentCount) || 0;
    const giftQuota = getHourlyGiftQuota(p, nowMs);
    const approvalStatus = pIsAdmin ? 'approved' : p.approvalStatus || 'approved';
    return {
      id: p.id,
      name: p.name,
      // 100% STEALTH: non-admins ALWAYS see 'member' for everyone so nobody knows who is Admin!
      role: isAdmin ? (pIsAdmin ? 'admin' : 'member') : 'member',
      approvalStatus,
      banned: Boolean(p.banned),
      banReason: isAdmin ? p.banReason || '' : undefined,
      deviceAlert: isAdmin ? hasSharedFingerprintWithAnother(p) : undefined,
      email: isAdmin || isOwnTree ? p.email : undefined,
      treeName: p.treeName,
      treeConfig: { ...BARE_TREE_CONFIG, ...(p.treeConfig || {}) },
      giftsCount: p.gifts.length,
      gifts: p.gifts.map((g, idx) =>
        sanitizeGiftForViewer(g, idx, {
          isOwnTree,
          isAdmin,
          // Guests & pending users can NEVER open gift contents — ONLY admire the 3D tree & wrapped gift boxes!
          isPublicRevealOpen: isApprovedViewer && isPublicRevealOpen,
        })
      ),
      online: !p.banned && approvalStatus === 'approved',
      createdAt: p.createdAt,
      battle: (() => {
        const b = ensureBattleState(p);
        return {
          territoryHp: b.territoryHp,
          conqueredBy: b.conqueredBy,
          army: { ...b.army },
          defenses: { ...b.defenses },
          stats: { ...b.stats },
          ...(isOwnTree || isAdmin ? { garden: { ...b.garden } } : {}),
        };
      })(),
      ...(isOwnTree || isAdmin
        ? {
            hearts: Number(p.hearts) || 0,
            heartsHistory: Array.isArray(p.heartsHistory) ? p.heartsHistory : [],
            ownedToppers: Array.isArray(p.ownedToppers) ? p.ownedToppers : [],
            ownedHouses: Array.isArray(p.ownedHouses) ? p.ownedHouses : [],
            inventoryGifts: (Array.isArray(p.inventoryGifts) ? p.inventoryGifts : []).map((ig) => {
              const atts = Array.isArray(ig.attachments) ? ig.attachments : [];
              return {
                id: ig.id,
                title: ig.title || 'Regalo Sorpresa',
                sellerName: ig.sellerName || 'Participante',
                boughtPrice: Number(ig.boughtPrice) || 0,
                size: ig.size === 'large' ? 'large' : 'small',
                shape: ig.shape || 'cube',
                material: ig.material || 'matte',
                color: ig.color || 'sealing_red',
                ribbon: ig.ribbon || 'brass',
                hasMedia: atts.length > 0,
                attachmentKinds: atts.map((a) => a.kind).filter(Boolean),
                hasBoutiqueItem: Boolean(ig.bundledShopItem),
                purchasedAt: ig.purchasedAt || nowIso,
              };
            }),
            usedKrampus: Boolean(p.usedKrampus),
            usedSuperKrampus: Boolean(p.usedSuperKrampus),
            giftsSentCount: sentCount,
            giftsSentInHour: giftQuota.sentInWindow,
            giftsRemaining: giftQuota.remaining,
            nextGiftSlotAt: giftQuota.nextSlotAt,
            giftSentRecentTargets: Object.keys(giftQuota.recentTargetMap),
            giftSentTimestamps: giftQuota.recentTimestamps,
            mustChangePassword: Boolean(p.mustChangePassword),
          }
        : {}),
    };
  });

  // Guests AND pending-approval users CANNOT read Group Chat or Krampus Log!
  const sanitizedChat = isApprovedViewer
    ? dbState.chat.slice(0, 120).map((m) => ({
        ...m,
        authorRole: 'member',
      }))
    : [];

  const sanitizedGiftMarket = (Array.isArray(dbState.giftMarket) ? dbState.giftMarket : []).map((item) => {
    const atts = Array.isArray(item.attachments) ? item.attachments : [];
    return {
      id: item.id,
      sellerId: item.sellerId,
      sellerName: item.sellerName,
      title: item.title,
      price: Number(item.price) || 10,
      size: item.size === 'large' ? 'large' : 'small',
      shape: item.shape || 'cube',
      material: item.material || 'matte',
      color: item.color || 'sealing_red',
      ribbon: item.ribbon || 'brass',
      hasMedia: atts.length > 0,
      attachmentKinds: atts.map((a) => a.kind).filter(Boolean),
      hasBoutiqueItem: Boolean(item.bundledShopItem),
      createdAt: item.createdAt,
    };
  });

  const passwordResetRequests = isAdmin
    ? dbState.participants
        .filter((p) => !p.banned && p.resetCode && Number(p.resetCodeExpiresAt) > nowMs)
        .map((p) => ({
          participantId: p.id,
          name: p.name,
          email: p.email,
          code: p.resetCode,
          expiresAt: new Date(p.resetCodeExpiresAt).toISOString(),
          requestedAt: p.resetRequestedAt || new Date().toISOString(),
        }))
    : [];

  const pendingCount = isAdmin
    ? dbState.participants.filter((p) => !p.banned && !isEmailAdmin(p.email) && p.approvalStatus === 'pending').length
    : 0;

  const sprint = ensureChristmasSprintState();
  const christmasSprint = {
    id: CHRISTMAS_SPRINT_CONFIG.id,
    dayVet: CHRISTMAS_SPRINT_CONFIG.dayVet,
    giftTarget: CHRISTMAS_SPRINT_CONFIG.giftTarget,
    giftReward: CHRISTMAS_SPRINT_CONFIG.giftReward,
    giftMaxWinners: CHRISTMAS_SPRINT_CONFIG.giftMaxWinners,
    giftWinnersCount: sprint.giftWinners.length,
    giftSlotsLeft: Math.max(0, CHRISTMAS_SPRINT_CONFIG.giftMaxWinners - sprint.giftWinners.length),
    conquestTarget: CHRISTMAS_SPRINT_CONFIG.conquestTarget,
    conquestReward: CHRISTMAS_SPRINT_CONFIG.conquestReward,
    conquestMaxWinners: CHRISTMAS_SPRINT_CONFIG.conquestMaxWinners,
    conquestWinnersCount: sprint.conquestWinners.length,
    conquestSlotsLeft: Math.max(0, CHRISTMAS_SPRINT_CONFIG.conquestMaxWinners - sprint.conquestWinners.length),
    myGiftsToday: viewer ? Number(sprint.giftCounts[viewer.id]) || 0 : 0,
    myConquests: viewer ? Number(sprint.conquestCounts[viewer.id]) || 0 : 0,
  };

  return {
    ok: true,
    version: dbState.version,
    appVersion: APP_BUILD_VERSION,
    updatedAt: dbState.updatedAt,
    serverNow: new Date().toISOString(),
    revealAt: PUBLIC_REVEAL_ISO,
    isPublicRevealOpen: isApprovedViewer && isPublicRevealOpen,
    maxGiftsPerHour: MAX_GIFTS_PER_HOUR,
    maxGiftsPerUser: MAX_GIFTS_PER_HOUR,
    giftQuotaWindowMs: GIFT_QUOTA_WINDOW_MS,
    gardenCooldownMs: GARDEN_COOLDOWN_MS,
    latestBonusNotice: buildDynamicBonusNotice(viewer),
    christmasSprint,
    onlineClients: Math.max(1, sseClients.size),
    viewerBanned: Boolean(viewer?.banned),
    viewerApprovalStatus: isAdmin ? 'approved' : isPendingViewer ? 'pending' : isApprovedViewer ? 'approved' : 'guest',
    viewerRole: isAdmin ? 'admin' : isApprovedViewer ? 'member' : isPendingViewer ? 'pending' : 'guest',
    pendingCount,
    pendingResetCount: passwordResetRequests.length,
    passwordResetRequests,
    participants,
    chat: sanitizedChat,
    giftMarket: sanitizedGiftMarket,
    krampusLog: isApprovedViewer ? (dbState.krampusLog || []).slice(0, 60) : [],
    battleLog: isApprovedViewer ? (dbState.battleLog || []).slice(0, 40) : [],
  };
}

function buildUsersCsv() {
  const header = 'id,nombre,correo,rol,baneado,nombre_arbol,corazones,regalos,uso_krampus,creado_en';
  const rows = dbState.participants.map((u) => {
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    return [
      esc(u.id),
      esc(u.name),
      esc(u.email),
      esc(u.role || 'member'),
      esc(u.banned ? 'si' : 'no'),
      esc(u.treeName),
      esc(u.hearts),
      esc(u.gifts.length),
      esc(u.usedKrampus ? 'si' : 'no'),
      esc(u.createdAt),
    ].join(',');
  });
  return [header, ...rows].join('\n') + '\n';
}

function notifyAllClients(reason, extra = {}) {
  dbState.version += 1;
  dbState.updatedAt = new Date().toISOString();
  persistDbAtomic();
  mirrorToGoogleDriveAsync();
  broadcastEvent('state_changed', {
    reason,
    version: dbState.version,
    appVersion: APP_BUILD_VERSION,
    updatedAt: dbState.updatedAt,
    onlineClients: Math.max(1, sseClients.size),
    ...extra,
  });
}

async function handleApi(req, res, url) {
  const pathname = url.pathname;

  // 1. Always-on healthcheck
  if (pathname === '/api/health' && (req.method === 'GET' || req.method === 'HEAD')) {
    const payload = {
      status: 'ok',
      service: 'mi-arbol-de-navidad',
      appVersion: APP_BUILD_VERSION,
      uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
      onlineClients: sseClients.size,
      participantsCount: dbState.participants.filter((p) => !p.banned).length,
      chatCount: dbState.chat.length,
      revealAt: PUBLIC_REVEAL_ISO,
      isPublicRevealOpen: Date.now() >= PUBLIC_REVEAL_MS,
      version: dbState.version,
      storage: DATA_DIR === '/data' ? 'persistent-volume' : 'local-disk',
      ts: new Date().toISOString(),
    };
    if (req.method === 'HEAD') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end();
      return;
    }
    sendJson(res, 200, payload);
    return;
  }

  // 1B. Lightweight build version check for instant Web + Mobile auto-updates
  if (pathname === '/api/version' && req.method === 'GET') {
    sendJson(res, 200, {
      ok: true,
      appVersion: APP_BUILD_VERSION,
      onlineClients: sseClients.size,
      ts: new Date().toISOString(),
    });
    return;
  }

  // 1C. Admin-only real-time broadcast refresh to sync all connected users at once
  if (pathname === '/api/admin/broadcast-refresh' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const admin = dbState.participants.find((p) => p.id === body.adminId);
      if (!isUserAdmin(admin)) {
        return sendJson(res, 403, { ok: false, error: 'Solo el administrador puede enviar actualizaciones globales.' });
      }
      const message = String(
        body.message || '✨ ¡Nueva integración lista! Actualizando la app para todo el equipo...'
      ).slice(0, 200);
      broadcastEvent('app_refresh', {
        appVersion: APP_BUILD_VERSION,
        message,
        ts: new Date().toISOString(),
      });
      sendJson(res, 200, {
        ok: true,
        notifiedClients: sseClients.size,
        appVersion: APP_BUILD_VERSION,
      });
    } catch (err) {
      sendJson(res, err?.statusCode || 500, { ok: false, error: err?.message || 'Error al enviar actualización' });
    }
    return;
  }

  // 2. Real-time Server-Sent Events stream (HTTP/2 compliant — no forbidden Connection header!)
  if (pathname === '/api/events' && req.method === 'GET') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'X-Accel-Buffering': 'no',
    });
    res.flushHeaders?.();
    sseClients.add(res);

    res.write(
      `event: connected\ndata: ${JSON.stringify({
        onlineClients: sseClients.size,
        version: dbState.version,
        appVersion: APP_BUILD_VERSION,
        revealAt: PUBLIC_REVEAL_ISO,
        isPublicRevealOpen: Date.now() >= PUBLIC_REVEAL_MS,
      })}\n\n`
    );
    broadcastEvent('presence', { onlineClients: sseClients.size });

    req.on('close', () => {
      sseClients.delete(res);
      broadcastEvent('presence', { onlineClients: sseClients.size });
    });
    return;
  }

  // 3. Get sanitized state for current viewer (strict anonymity + admin privileges!)
  if (pathname === '/api/state' && req.method === 'GET') {
    const viewerId = (url.searchParams.get('viewerId') || '').trim();
    sendJson(res, 200, buildSanitizedSnapshot(viewerId));
    return;
  }

  // 4. Register new participant (1 profile per device, anti-alias & disposable email guard, pending admin approval!)
  if (pathname === '/api/register' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const cleanName = String(body.name || '').trim().slice(0, 48);
      const cleanEmail = String(body.email || '').trim().toLowerCase().slice(0, 120);
      const passHash = String(body.passHash || '').trim();
      const acceptedTerms = Boolean(body.acceptedTerms);
      const deviceId = String(body.deviceId || '').trim().slice(0, 80);
      const deviceFingerprint = String(body.deviceFingerprint || '').trim().slice(0, 140);

      if (cleanName.length < 2) return sendJson(res, 400, { ok: false, error: 'Escribe tu nombre (mínimo 2 letras).' });
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        return sendJson(res, 400, { ok: false, error: 'Ingresa un correo electrónico válido.' });
      }
      if (isDisposableEmail(cleanEmail)) {
        return sendJson(res, 400, {
          ok: false,
          error: 'No se permiten correos temporales o desechables. Usa tu correo real.',
        });
      }
      if (passHash.length < 6) return sendJson(res, 400, { ok: false, error: 'Clave inválida.' });
      if (!acceptedTerms) {
        return sendJson(res, 400, {
          ok: false,
          error: 'Debes aceptar las Condiciones de Participación y Convivencia para unirte.',
        });
      }

      const canonEmail = canonicalizeEmail(cleanEmail);
      const existingEmail = dbState.participants.find(
        (p) => p.email === cleanEmail || canonicalizeEmail(p.email) === canonEmail
      );
      if (existingEmail) {
        return sendJson(res, 409, {
          ok: false,
          code: 'EMAIL_EXISTS',
          error: 'Ese correo (o un alias del mismo correo) ya tiene un perfil registrado. Prueba en "Ya tengo cuenta".',
        });
      }

      const isAdmin = isEmailAdmin(cleanEmail);
      if (!isAdmin && deviceId.length >= 8) {
        const existingDevice = dbState.participants.find(
          (p) => p.deviceId && p.deviceId === deviceId
        );
        if (existingDevice) {
          return sendJson(res, 409, {
            ok: false,
            code: 'DEVICE_EXISTS',
            error: '🔒 Este teléfono o navegador ya tiene un perfil registrado. Inicia sesión en "Ya tengo cuenta".',
          });
        }
      }

      const nowIso = new Date().toISOString();
      const approvalStatus = isAdmin ? 'approved' : 'pending';
      const participant = {
        id: `usr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: cleanName,
        email: cleanEmail,
        canonicalEmail: canonEmail,
        passHash,
        deviceId,
        deviceFingerprint,
        role: isAdmin ? 'admin' : 'member',
        approvalStatus,
        welcomeBonusAwarded: isAdmin,
        banned: false,
        banReason: '',
        acceptedTermsAt: nowIso,
        treeName: `El Arbolito de Navidad de ${cleanName}`,
        treeConfig: { ...BARE_TREE_CONFIG },
        gifts: [],
        hearts: isAdmin ? WELCOME_HEARTS + GLOBAL_BONUSES.reduce((s, b) => s + b.amount, 0) : 0,
        appliedBonuses: isAdmin
          ? Object.fromEntries(GLOBAL_BONUSES.map((b) => [b.id, nowIso]))
          : {},
        heartsHistory: isAdmin
          ? [
              ...GLOBAL_BONUSES.slice()
                .reverse()
                .map((b) => ({
                  id: `h-${b.id}-${Date.now()}`,
                  delta: b.amount,
                  label: b.label,
                  createdAt: nowIso,
                })),
              {
                id: `h-welcome-${Date.now()}`,
                delta: WELCOME_HEARTS,
                label: 'Bono de bienvenida por registrarte 🎄',
                createdAt: nowIso,
              },
            ]
          : [],
        usedKrampus: false,
        usedSuperKrampus: false,
        giftsSentCount: 0,
        giftSentTimestamps: [],
        createdAt: nowIso,
      };

      dbState.participants.push(participant);
      notifyAllClients(isAdmin ? 'participant_joined' : 'participant_pending', {
        participantId: participant.id,
        name: participant.name,
      });

      sendJson(res, 200, {
        ok: true,
        pendingApproval: approvalStatus === 'pending',
        user: {
          id: participant.id,
          name: participant.name,
          email: participant.email,
          role: participant.role,
          approvalStatus,
          treeName: participant.treeName,
          hearts: participant.hearts,
          usedKrampus: false,
          usedSuperKrampus: false,
          createdAt: participant.createdAt,
        },
        snapshot: buildSanitizedSnapshot(participant.id),
      });
    } catch (err) {
      sendJson(res, err?.statusCode || 500, { ok: false, error: err?.message || 'Error al registrar' });
    }
    return;
  }

  // 5. Login existing participant across any device (blocks banned participants!)
  if (pathname === '/api/login' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const cleanEmail = String(body.email || '').trim().toLowerCase();
      const canonEmail = canonicalizeEmail(cleanEmail);
      const passHash = String(body.passHash || '').trim();
      const candidateHashes = new Set();
      if (passHash) candidateHashes.add(passHash);
      if (Array.isArray(body.passHashes)) {
        for (const h of body.passHashes.slice(0, 8)) {
          const cleanH = String(h || '').trim();
          if (cleanH) candidateHashes.add(cleanH);
        }
      }

      const participant = dbState.participants.find(
        (p) => p.email === cleanEmail || canonicalizeEmail(p.email) === canonEmail
      );
      if (!participant) {
        return sendJson(res, 404, {
          ok: false,
          error: 'No encontramos ese correo. Crea tu árbol en "Crear mi árbol" y recibe 50 ❤️.',
        });
      }
      if (!candidateHashes.has(participant.passHash)) {
        // Gmail dot / alias variation (e.g. isaacvm888@gmail.com vs isaac.vm888@gmail.com):
        // Ask client to transparently re-hash using the exact stored registration email.
        if (participant.email && participant.email !== cleanEmail && !body._retriedCanonical) {
          return sendJson(res, 409, {
            ok: false,
            code: 'CANONICAL_EMAIL_RETRY',
            retryEmail: participant.email,
          });
        }
        return sendJson(res, 401, { ok: false, error: 'Clave incorrecta. Intenta de nuevo.' });
      }
      if (participant.banned) {
        return sendJson(res, 403, {
          ok: false,
          error: `Tu cuenta fue suspendida por incumplir las normas de convivencia.${participant.banReason ? ` Motivo: ${participant.banReason}` : ''}`,
        });
      }

      const expectedRole = isEmailAdmin(participant.email) ? 'admin' : 'member';
      const approvalStatus = expectedRole === 'admin' ? 'approved' : participant.approvalStatus || 'approved';
      if (participant.role !== expectedRole) {
        participant.role = expectedRole;
        persistDbAtomic();
      }

      sendJson(res, 200, {
        ok: true,
        pendingApproval: approvalStatus === 'pending',
        mustChangePassword: Boolean(participant.mustChangePassword),
        user: {
          id: participant.id,
          name: participant.name,
          email: participant.email,
          role: expectedRole,
          approvalStatus,
          mustChangePassword: Boolean(participant.mustChangePassword),
          treeName: participant.treeName,
          hearts: participant.hearts,
          usedKrampus: Boolean(participant.usedKrampus),
          usedSuperKrampus: Boolean(participant.usedSuperKrampus),
          createdAt: participant.createdAt,
        },
        snapshot: buildSanitizedSnapshot(participant.id),
      });
    } catch (err) {
      sendJson(res, err?.statusCode || 500, { ok: false, error: err?.message || 'Error al ingresar' });
    }
    return;
  }

  // 5B. Request password recovery code via email (+ instant visibility in Admin panel)
  if (pathname === '/api/password/request-reset' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const cleanEmail = String(body.email || '').trim().toLowerCase();
      const canonEmail = canonicalizeEmail(cleanEmail);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        return sendJson(res, 400, { ok: false, error: 'Ingresa un correo electrónico válido.' });
      }
      const participant = dbState.participants.find(
        (p) => p.email === cleanEmail || canonicalizeEmail(p.email) === canonEmail
      );
      if (!participant) {
        return sendJson(res, 404, {
          ok: false,
          error: 'No encontramos una cuenta registrada con ese correo electrónico.',
        });
      }
      if (participant.banned) {
        return sendJson(res, 403, { ok: false, error: 'Tu cuenta está suspendida.' });
      }

      const code = String(crypto.randomInt(100000, 999999));
      participant.resetCode = code;
      participant.resetCodeExpiresAt = Date.now() + 20 * 60 * 1000; // 20 min
      participant.resetRequestedAt = new Date().toISOString();

      const mailResult = await sendRecoveryEmail({
        to: participant.email,
        name: participant.name,
        code,
      });

      notifyAllClients('password_reset_requested', {
        participantId: participant.id,
        name: participant.name,
      });

      sendJson(res, 200, {
        ok: true,
        emailSent: mailResult.sent,
        method: mailResult.method,
        message: mailResult.sent
          ? `📧 Enviamos un código de 6 dígitos a ${participant.email} (válido por 20 minutos). Revisa también tu carpeta de Spam.`
          : `🔑 Solicitud registrada para ${participant.email}. Pídele a tu organizador el código de 6 dígitos o el reseteo directo de tu clave.`,
      });
    } catch (err) {
      sendJson(res, err?.statusCode || 500, { ok: false, error: err?.message || 'Error al solicitar recuperación' });
    }
    return;
  }

  // 5C. Confirm password recovery with 6-digit code + new password hash
  if (pathname === '/api/password/confirm-reset' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const cleanEmail = String(body.email || '').trim().toLowerCase();
      const canonEmail = canonicalizeEmail(cleanEmail);
      const code = String(body.code || '').replace(/\s+/g, '').trim();
      const newPassHash = String(body.newPassHash || '').trim();

      if (!code || code.length !== 6) {
        return sendJson(res, 400, { ok: false, error: 'Ingresa el código de 6 dígitos.' });
      }
      if (newPassHash.length < 6) {
        return sendJson(res, 400, { ok: false, error: 'La nueva clave no es válida.' });
      }

      const participant = dbState.participants.find(
        (p) => p.email === cleanEmail || canonicalizeEmail(p.email) === canonEmail
      );
      if (!participant || !participant.resetCode) {
        return sendJson(res, 400, { ok: false, error: 'No hay un código activo para ese correo. Solicita uno nuevo.' });
      }
      if (Date.now() > Number(participant.resetCodeExpiresAt || 0)) {
        delete participant.resetCode;
        delete participant.resetCodeExpiresAt;
        persistDbAtomic();
        return sendJson(res, 400, { ok: false, error: 'El código venció. Solicita un nuevo código de recuperación.' });
      }
      if (participant.resetCode !== code) {
        return sendJson(res, 400, { ok: false, error: 'Código incorrecto. Verifica los 6 dígitos e intenta de nuevo.' });
      }
      if (participant.email && participant.email !== cleanEmail && !body._retriedCanonical) {
        return sendJson(res, 409, {
          ok: false,
          code: 'CANONICAL_EMAIL_RETRY',
          retryEmail: participant.email,
        });
      }

      participant.passHash = newPassHash;
      participant.mustChangePassword = false;
      delete participant.resetCode;
      delete participant.resetCodeExpiresAt;
      delete participant.resetRequestedAt;
      notifyAllClients('password_changed', { participantId: participant.id });

      sendJson(res, 200, {
        ok: true,
        message: '✅ ¡Tu clave se actualizó correctamente! Ya puedes iniciar sesión con tu nueva contraseña.',
      });
    } catch (err) {
      sendJson(res, err?.statusCode || 500, { ok: false, error: err?.message || 'Error al cambiar clave' });
    }
    return;
  }

  // 5D. Authenticated user changes their own password (e.g. after Admin temp reset)
  if (pathname === '/api/password/change' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const participant = dbState.participants.find((p) => p.id === body.userId);
      if (!participant) return sendJson(res, 401, { ok: false, error: 'Sesión no válida.' });
      const currentPassHash = String(body.currentPassHash || '').trim();
      const newPassHash = String(body.newPassHash || '').trim();
      const currentCandidates = new Set();
      if (currentPassHash) currentCandidates.add(currentPassHash);
      if (Array.isArray(body.currentPassHashes)) {
        for (const h of body.currentPassHashes.slice(0, 8)) {
          const cleanH = String(h || '').trim();
          if (cleanH) currentCandidates.add(cleanH);
        }
      }
      if (!currentCandidates.has(participant.passHash)) {
        return sendJson(res, 401, { ok: false, error: 'La clave actual no coincide.' });
      }
      if (newPassHash.length < 6) {
        return sendJson(res, 400, { ok: false, error: 'La nueva clave no es válida.' });
      }
      participant.passHash = newPassHash;
      participant.mustChangePassword = false;
      persistDbAtomic();
      sendJson(res, 200, { ok: true, message: '✅ Tu nueva clave quedó guardada correctamente.' });
    } catch (err) {
      sendJson(res, err?.statusCode || 500, { ok: false, error: err?.message || 'Error al actualizar clave' });
    }
    return;
  }

  // 6. Public code unlock disabled — Admin role is exclusively bound to owner email
  if (pathname === '/api/admin/unlock' && req.method === 'POST') {
    sendJson(res, 403, { ok: false, error: 'Acceso no autorizado.' });
    return;
  }

  // 6B. Admin: Approve or Reject a pending participant in 1 click (Option 2 anti-duplicate control!)
  if (pathname === '/api/admin/approve' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const admin = dbState.participants.find((p) => p.id === body.adminId);
      if (!isUserAdmin(admin)) {
        return sendJson(res, 403, { ok: false, error: 'Requiere rol de Administrador.' });
      }
      const targetIdx = dbState.participants.findIndex((p) => p.id === body.targetId);
      if (targetIdx < 0) return sendJson(res, 404, { ok: false, error: 'Solicitud no encontrada.' });
      const target = dbState.participants[targetIdx];
      const decision = body.decision === 'rejected' ? 'rejected' : 'approved';
      const nowIso = new Date().toISOString();

      if (decision === 'approved') {
        target.approvalStatus = 'approved';
        target.approvedAt = nowIso;
        target.appliedBonuses = { ...(target.appliedBonuses || {}) };
        target.heartsHistory = target.heartsHistory || [];
        if (!target.welcomeBonusAwarded) {
          target.hearts = (Number(target.hearts) || 0) + WELCOME_HEARTS;
          target.welcomeBonusAwarded = true;
          target.heartsHistory.unshift({
            id: `h-welcome-${Date.now()}`,
            delta: WELCOME_HEARTS,
            label: 'Bono de bienvenida al ser aprobado 🎄',
            createdAt: nowIso,
          });
        }
        for (const bonus of GLOBAL_BONUSES) {
          if (!target.appliedBonuses[bonus.id]) {
            target.hearts = (Number(target.hearts) || 0) + bonus.amount;
            target.appliedBonuses[bonus.id] = nowIso;
            target.heartsHistory.unshift({
              id: `h-${bonus.id}-${Date.now()}`,
              delta: bonus.amount,
              label: bonus.label,
              createdAt: nowIso,
            });
          }
        }
        notifyAllClients('participant_approved', { targetId: target.id, targetName: target.name });
        return sendJson(res, 200, { ok: true, decision: 'approved', snapshot: buildSanitizedSnapshot(admin.id) });
      }

      // Rejected: remove pending duplicate/unauthorized profile cleanly
      dbState.participants.splice(targetIdx, 1);
      notifyAllClients('participant_rejected', { targetId: target.id, targetName: target.name });
      return sendJson(res, 200, { ok: true, decision: 'rejected', snapshot: buildSanitizedSnapshot(admin.id) });
    } catch (err) {
      sendJson(res, err?.statusCode || 500, { ok: false, error: err?.message || 'Error al procesar solicitud' });
    }
    return;
  }

  // 6C. Admin: Direct 1-click Password Reset for any participant (generates temporary password)
  if (pathname === '/api/admin/reset-password' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const admin = dbState.participants.find((p) => p.id === body.adminId);
      if (!isUserAdmin(admin)) {
        return sendJson(res, 403, { ok: false, error: 'Requiere rol de Administrador.' });
      }
      const target = dbState.participants.find((p) => p.id === body.targetId);
      if (!target) return sendJson(res, 404, { ok: false, error: 'Participante no encontrado.' });

      const customPass = String(body.customTempPassword || '').trim();
      const tempPassword =
        customPass.length >= 4 && customPass.length <= 40
          ? customPass
          : `MKT-${crypto.randomInt(1000, 9999)}`;

      target.passHash = hashPasswordServer(target.email, tempPassword);
      target.mustChangePassword = true;
      delete target.resetCode;
      delete target.resetCodeExpiresAt;
      delete target.resetRequestedAt;

      notifyAllClients('password_reset_by_admin', { targetId: target.id, targetName: target.name });
      sendJson(res, 200, {
        ok: true,
        tempPassword,
        targetName: target.name,
        targetEmail: target.email,
        snapshot: buildSanitizedSnapshot(admin.id),
      });
    } catch (err) {
      sendJson(res, err?.statusCode || 500, { ok: false, error: err?.message || 'Error al resetear clave' });
    }
    return;
  }

  // 7. Admin: Ban or Unban a participant
  if (pathname === '/api/admin/ban' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const admin = dbState.participants.find((p) => p.id === body.adminId);
      if (!isUserAdmin(admin)) {
        return sendJson(res, 403, { ok: false, error: 'Requiere rol de Administrador.' });
      }
      const target = dbState.participants.find((p) => p.id === body.targetId);
      if (!target) return sendJson(res, 404, { ok: false, error: 'Participante no encontrado.' });
      if (target.id === admin.id) {
        return sendJson(res, 400, { ok: false, error: 'No puedes banearte a ti mismo.' });
      }

      target.banned = Boolean(body.banned);
      target.banReason = target.banned
        ? String(body.reason || 'Incumplimiento de las normas de amabilidad y convivencia.').slice(0, 180)
        : '';

      if (target.banned) {
        dbState.chat.unshift({
          id: `chat-mod-${Date.now()}`,
          type: 'moderation',
          authorId: admin.id,
          authorName: 'Administración',
          text: `🛡️ El participante ${target.name} fue suspendido por el administrador para cuidar el ambiente amable del equipo.`,
          createdAt: new Date().toISOString(),
        });
      }

      notifyAllClients('participant_moderation', { targetId: target.id, banned: target.banned });
      sendJson(res, 200, { ok: true, snapshot: buildSanitizedSnapshot(admin.id) });
    } catch (err) {
      sendJson(res, err?.statusCode || 500, { ok: false, error: err?.message || 'Error al moderar' });
    }
    return;
  }

  // 8. Admin: Delete an inappropriate gift from any tree
  if (pathname === '/api/admin/delete-gift' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const admin = dbState.participants.find((p) => p.id === body.adminId);
      if (!isUserAdmin(admin)) return sendJson(res, 403, { ok: false, error: 'Requiere rol de Administrador.' });
      const target = dbState.participants.find((p) => p.id === body.targetId);
      if (!target) return sendJson(res, 404, { ok: false, error: 'Árbol no encontrado.' });
      const before = target.gifts.length;
      target.gifts = target.gifts.filter((g) => g.id !== body.giftId);
      if (target.gifts.length === before) return sendJson(res, 404, { ok: false, error: 'Regalo no encontrado.' });
      notifyAllClients('admin_gift_deleted', { targetId: target.id, giftId: body.giftId });
      sendJson(res, 200, { ok: true, snapshot: buildSanitizedSnapshot(admin.id) });
    } catch (err) {
      sendJson(res, err?.statusCode || 500, { ok: false, error: err?.message || 'Error al eliminar regalo' });
    }
    return;
  }

  // 9. Admin: Delete an inappropriate chat message
  if (pathname === '/api/admin/delete-chat' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const admin = dbState.participants.find((p) => p.id === body.adminId);
      if (!isUserAdmin(admin)) return sendJson(res, 403, { ok: false, error: 'Requiere rol de Administrador.' });
      dbState.chat = dbState.chat.filter((m) => m.id !== body.chatId);
      notifyAllClients('admin_chat_deleted', { chatId: body.chatId });
      sendJson(res, 200, { ok: true, snapshot: buildSanitizedSnapshot(admin.id) });
    } catch (err) {
      sendJson(res, err?.statusCode || 500, { ok: false, error: err?.message || 'Error al eliminar mensaje' });
    }
    return;
  }

  // 10. Update own tree decorations (requires approved active owner)
  if (pathname === '/api/tree' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const owner = dbState.participants.find((p) => p.id === body.ownerId);
      if (!owner) return sendJson(res, 401, { ok: false, error: 'Debes registrarte para decorar tu árbol.' });
      if (owner.banned) return sendJson(res, 403, { ok: false, error: 'Cuenta suspendida por el administrador.' });
      if (!isParticipantApproved(owner)) {
        return sendJson(res, 403, { ok: false, error: '⏳ Tu cuenta está pendiente de aprobación. En cuanto te aprueben podrás decorar tu árbol.' });
      }

      const cfg = body.treeConfig || {};
      const validHex = (v) => /^#[0-9a-f]{6}$/i.test(String(v || '').trim());
      const validRugs = new Set(['none', 'velvet_classic', 'nordic_star', 'royal_scallop', 'snowflake_knit']);
      const ownedHousesSet = new Set(Array.isArray(owner.ownedHouses) ? owner.ownedHouses : []);
      if (Array.isArray(owner.treeConfig?.houses)) {
        owner.treeConfig.houses.forEach((h) => ownedHousesSet.add(String(h)));
      }
      const nextHouses = Array.isArray(cfg.houses)
        ? Array.from(new Set(cfg.houses.map((h) => String(h)).filter((h) => ownedHousesSet.has(h))))
        : null;
      owner.treeConfig = {
        ...BARE_TREE_CONFIG,
        ...owner.treeConfig,
        ...(cfg.glaze ? { glaze: String(cfg.glaze) } : {}),
        ...(validHex(cfg.branchColor) ? { branchColor: String(cfg.branchColor).trim().toLowerCase() } : {}),
        ...(validRugs.has(String(cfg.rugStyle || '')) ? { rugStyle: String(cfg.rugStyle) } : {}),
        ...(validHex(cfg.rugColor) ? { rugColor: String(cfg.rugColor).trim().toLowerCase() } : {}),
        ...(cfg.topper ? { topper: String(cfg.topper) } : {}),
        ...(cfg.lights ? { lights: String(cfg.lights) } : {}),
        ...(cfg.baubles ? { baubles: String(cfg.baubles) } : {}),
        ...(cfg.atmosphere ? { atmosphere: String(cfg.atmosphere) } : {}),
        ...(typeof cfg.snowEnabled === 'boolean' ? { snowEnabled: cfg.snowEnabled } : {}),
        ...(typeof cfg.trainEnabled === 'boolean' ? { trainEnabled: cfg.trainEnabled } : {}),
        ...(nextHouses !== null ? { houses: nextHouses } : {}),
      };
      if (body.treeName && String(body.treeName).trim().length >= 2) {
        owner.treeName = String(body.treeName).trim().slice(0, 80);
      }

      notifyAllClients('tree_updated', { participantId: owner.id });
      sendJson(res, 200, { ok: true, snapshot: buildSanitizedSnapshot(owner.id) });
    } catch (err) {
      sendJson(res, err?.statusCode || 500, { ok: false, error: err?.message || 'Error al guardar árbol' });
    }
    return;
  }

  // 11. Leave a gift on a participant's tree (max 5 gift boxes per rolling hour across small +10 ❤️ & large +20 ❤️)
  if (pathname === '/api/gift' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const senderId = String(body.senderId || body.viewerId || '').trim();
      const senderUser = senderId ? dbState.participants.find((p) => p.id === senderId) : null;
      if (!senderUser) {
        return sendJson(res, 401, {
          ok: false,
          error: 'Regístrate o ingresa primero para enviar hasta 20 cajas de regalo cada 30 min (sin repetir persona).',
        });
      }
      if (senderUser.banned) {
        return sendJson(res, 403, { ok: false, error: 'Cuenta suspendida por incumplir las normas de convivencia.' });
      }
      if (!isParticipantApproved(senderUser)) {
        return sendJson(res, 403, {
          ok: false,
          error: '⏳ Tu cuenta está pendiente de aprobación. En cuanto te aprueben podrás enviar hasta 20 cajas de regalo cada 30 min.',
        });
      }

      const nowMs = Date.now();
      const quota = getHourlyGiftQuota(senderUser, nowMs);
      if (quota.remaining <= 0) {
        const waitMin = Math.max(1, Math.ceil(((quota.nextSlotAt || nowMs + GIFT_QUOTA_WINDOW_MS) - nowMs) / 60000));
        return sendJson(res, 400, {
          ok: false,
          code: 'HOURLY_GIFT_LIMIT',
          nextGiftSlotAt: quota.nextSlotAt,
          error: `⏳ Ya enviaste tus ${MAX_GIFTS_PER_HOUR} regalos de esta media hora (${quota.sentInWindow}/${MAX_GIFTS_PER_HOUR}). Podrás enviar otro en ${waitMin} min 🎁`,
        });
      }

      const target = dbState.participants.find((p) => p.id === body.targetId && !p.banned && isParticipantApproved(p));
      if (!target) {
        return sendJson(res, 404, { ok: false, error: 'Participante destino no encontrado.' });
      }
      if (target.id === senderUser.id) {
        return sendJson(res, 400, {
          ok: false,
          error: '🎁 No puedes enviarte regalos a tu propio árbol. ¡Elige el árbol de otro compañero del equipo!',
        });
      }
      if (quota.recentTargetMap[target.id]) {
        const prevTs = quota.recentTargetMap[target.id];
        const waitMin = Math.max(1, Math.ceil((prevTs + GIFT_QUOTA_WINDOW_MS - nowMs) / 60000));
        return sendJson(res, 400, {
          ok: false,
          code: 'DUPLICATE_RECIPIENT_IN_WINDOW',
          error: `🎁 Ya le enviaste un regalo a ${target.name} en esta media hora. No puedes repetir a la misma persona: ¡elige a otro participante! (Disponible de nuevo en ${waitMin} min)`,
        });
      }

      const raw = body.gift || {};
      const gift = {
        id: String(raw.id || `gift-${nowMs}-${Math.random().toString(36).slice(2, 6)}`),
        senderId: senderUser.id,
        sender: String(raw.sender || senderUser.name || 'Amigo Secreto').trim().slice(0, 60),
        category: String(raw.category || 'gratitude').slice(0, 30),
        message: String(raw.message || '').trim().slice(0, 600),
        shape: String(raw.shape || 'cube'),
        material: String(raw.material || 'matte'),
        color: String(raw.color || 'ivory'),
        ribbon: String(raw.ribbon || 'charcoal'),
        size: raw.size === 'large' ? 'large' : 'small',
        attachments: Array.isArray(raw.attachments) ? raw.attachments.slice(0, 6) : [],
        reactions: {},
        createdAt: new Date(nowMs).toISOString(),
      };

      senderUser.giftsSentCount = (Number(senderUser.giftsSentCount) || 0) + 1;
      senderUser.giftSentTimestamps = [...quota.recentTimestamps, nowMs];
      senderUser.giftSentEvents = [...quota.recentEvents, { ts: nowMs, targetId: target.id }];
      const afterQuota = getHourlyGiftQuota(senderUser, nowMs);
      target.gifts.push(gift);
      const earned = getGiftHeartValue(gift);
      target.hearts = (Number(target.hearts) || 0) + earned;
      target.heartsHistory = target.heartsHistory || [];
      target.heartsHistory.unshift({
        id: `h-gift-${nowMs}`,
        delta: earned,
        label: `Regalo ${gift.size === 'large' ? 'grande' : 'pequeño'} recibido (+${earned} ❤️)`,
        createdAt: gift.createdAt,
      });

      const sprintGiftRes = recordChristmasSprintGift(senderUser, target, gift.createdAt);

      notifyAllClients('gift_added', { targetId: target.id, giftId: gift.id });
      sendJson(res, 200, {
        ok: true,
        earnedHearts: earned,
        giftId: gift.id,
        sprintGiftRes,
        giftsSentCount: senderUser.giftsSentCount,
        giftsSentInHour: afterQuota.sentInWindow,
        giftsRemaining: afterQuota.remaining,
        nextGiftSlotAt: afterQuota.nextSlotAt,
        maxGiftsPerHour: MAX_GIFTS_PER_HOUR,
        snapshot: buildSanitizedSnapshot(senderUser.id),
      });
    } catch (err) {
      sendJson(res, err?.statusCode || 500, { ok: false, error: err?.message || 'Error al dejar regalo' });
    }
    return;
  }

  // 12. React to a gift (requires approved authenticated participant)
  if (pathname === '/api/gift/react' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const actorId = String(body.actorId || body.viewerId || '').trim();
      const actor = actorId ? dbState.participants.find((p) => p.id === actorId) : null;
      if (!actor) {
        return sendJson(res, 401, { ok: false, error: 'Inicia sesión para reaccionar a los regalos.' });
      }
      if (actor.banned) {
        return sendJson(res, 403, { ok: false, error: 'Cuenta suspendida por incumplir las normas de convivencia.' });
      }
      if (!isParticipantApproved(actor)) {
        return sendJson(res, 403, { ok: false, error: '⏳ Tu cuenta está pendiente de aprobación.' });
      }
      const target = dbState.participants.find((p) => p.id === body.targetId);
      const gift = target?.gifts.find((g) => g.id === body.giftId);
      const emoji = String(body.emoji || '').slice(0, 8);
      if (!gift || !emoji) return sendJson(res, 404, { ok: false, error: 'Regalo no encontrado.' });
      gift.reactions = gift.reactions || {};
      gift.reactions[emoji] = (gift.reactions[emoji] || 0) + 1;
      notifyAllClients('gift_reacted', { targetId: target.id, giftId: gift.id });
      sendJson(res, 200, { ok: true, reactions: gift.reactions });
    } catch (err) {
      sendJson(res, err?.statusCode || 500, { ok: false, error: err?.message || 'Error en reacción' });
    }
    return;
  }

  // 13. Boutique de Corazones: decorations, Duende Krampus (200 ❤️) OR Súper Krampus (500 ❤️ · steals ALL gifts!)
  if (pathname === '/api/shop/redeem' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const buyer = dbState.participants.find((p) => p.id === body.buyerId);
      if (!buyer) return sendJson(res, 401, { ok: false, error: 'Regístrate para canjear Corazones.' });
      if (buyer.banned) return sendJson(res, 403, { ok: false, error: 'Cuenta suspendida.' });
      if (!isParticipantApproved(buyer)) {
        return sendJson(res, 403, { ok: false, error: '⏳ Tu cuenta está pendiente de aprobación para usar la Boutique.' });
      }

      const target = dbState.participants.find((p) => p.id === body.targetId && !p.banned && isParticipantApproved(p));
      if (!target) return sendJson(res, 404, { ok: false, error: 'Elige un árbol destino válido.' });

      const item = body.item || {};
      const price = Math.max(0, Number(item.price) || 0);
      const effect = item.effect || {};

      // Free re-equip of already-owned toppers or 3D houses (e.g. after territory hit 0% HP!)
      if (buyer.id === target.id && effect.type === 'topper') {
        target.ownedToppers = Array.isArray(target.ownedToppers) ? target.ownedToppers : [];
        const starVal = String(effect.value || '');
        if (target.ownedToppers.includes(starVal)) {
          target.treeConfig.topper = starVal;
          notifyAllClients('tree_updated', { participantId: target.id });
          return sendJson(res, 200, {
            ok: true,
            alreadyOwned: true,
            snapshot: buildSanitizedSnapshot(buyer.id),
          });
        }
      }
      if (buyer.id === target.id && effect.type === 'house') {
        target.ownedHouses = Array.isArray(target.ownedHouses) ? target.ownedHouses : [];
        const houseVal = String(effect.value || '');
        const activeHouses = Array.isArray(target.treeConfig.houses) ? [...target.treeConfig.houses] : [];
        if (target.ownedHouses.includes(houseVal) && !activeHouses.includes(houseVal)) {
          activeHouses.push(houseVal);
          target.treeConfig.houses = activeHouses;
          notifyAllClients('tree_updated', { participantId: target.id });
          return sendJson(res, 200, {
            ok: true,
            alreadyOwned: true,
            snapshot: buildSanitizedSnapshot(buyer.id),
          });
        }
      }

      if (buyer.hearts < price) {
        return sendJson(res, 400, {
          ok: false,
          error: `Te faltan ${price - buyer.hearts} ❤️ para canjear ${item.name || 'este artículo'}.`,
        });
      }

      if (effect.type === 'krampus_heist') {
        if (buyer.usedKrampus) {
          return sendJson(res, 400, {
            ok: false,
            error: 'Solo puedes comprar al Duende Krampus una sola vez por participante.',
          });
        }
        if (buyer.id === target.id) {
          return sendJson(res, 400, {
            ok: false,
            error: 'Elige el árbol de otro participante para que Krampus le robe un regalo.',
          });
        }
        if (target.gifts.length === 0) {
          return sendJson(res, 400, {
            ok: false,
            error: `${target.name} aún no tiene regalos bajo su árbol para robar.`,
          });
        }
        if (buyer.hearts < KRAMPUS_PRICE) {
          return sendJson(res, 400, {
            ok: false,
            error: `Necesitas ${KRAMPUS_PRICE} ❤️ para invocar al Duende Krampus.`,
          });
        }

        const stealIdx = Math.floor(Math.random() * target.gifts.length);
        const [stolenGift] = target.gifts.splice(stealIdx, 1);
        stolenGift.stolenByKrampus = true;
        stolenGift.stolenBySuperKrampus = false;
        stolenGift.krampusSenderName = buyer.name;
        stolenGift.stolenFromName = target.name;
        buyer.gifts.push(stolenGift);

        buyer.hearts -= KRAMPUS_PRICE;
        buyer.usedKrampus = true;
        const nowIso = new Date().toISOString();
        buyer.heartsHistory = buyer.heartsHistory || [];
        buyer.heartsHistory.unshift({
          id: `h-krampus-${Date.now()}`,
          delta: -KRAMPUS_PRICE,
          label: `😈 Le mandaste al Duende Krampus a ${target.name} (1 regalo robado)`,
          createdAt: nowIso,
        });

        dbState.krampusLog = dbState.krampusLog || [];
        dbState.krampusLog.unshift({
          id: `klog-${Date.now()}`,
          type: 'krampus',
          attackerId: buyer.id,
          attackerName: buyer.name,
          victimId: target.id,
          victimName: target.name,
          stolenCount: 1,
          createdAt: nowIso,
        });
        if (dbState.krampusLog.length > 100) dbState.krampusLog.length = 100;

        dbState.chat.unshift({
          id: `chat-krampus-${Date.now()}`,
          type: 'krampus_alert',
          authorId: buyer.id,
          authorName: buyer.name,
          authorRole: 'member',
          text: `😈 ¡KRAMPUS EN ACCIÓN! @${buyer.name} le mandó al Duende Krampus (${KRAMPUS_PRICE} ❤️) a @${target.name} y le robó 1 regalo misterioso para su árbol 🎁🔥`,
          mentions: [buyer.name, target.name],
          createdAt: nowIso,
        });

        notifyAllClients('krampus_heist', {
          buyerId: buyer.id,
          buyerName: buyer.name,
          targetId: target.id,
          targetName: target.name,
          stolenGiftId: stolenGift.id,
        });

        return sendJson(res, 200, {
          ok: true,
          krampusHeist: true,
          stolenCount: 1,
          stolenGiftId: stolenGift.id,
          attackerName: buyer.name,
          victimName: target.name,
          snapshot: buildSanitizedSnapshot(buyer.id),
        });
      }

      if (effect.type === 'super_krampus_heist') {
        if (buyer.usedSuperKrampus) {
          return sendJson(res, 400, {
            ok: false,
            error: 'Solo puedes comprar al Súper Krampus una sola vez por participante.',
          });
        }
        if (buyer.id === target.id) {
          return sendJson(res, 400, {
            ok: false,
            error: 'Elige el árbol de otro participante para enviarle al Súper Krampus.',
          });
        }
        if (target.gifts.length === 0) {
          return sendJson(res, 400, {
            ok: false,
            error: `${target.name} no tiene regalos bajo su árbol en este momento.`,
          });
        }
        if (buyer.hearts < SUPER_KRAMPUS_PRICE) {
          return sendJson(res, 400, {
            ok: false,
            error: `Necesitas ${SUPER_KRAMPUS_PRICE} ❤️ para invocar al Súper Krampus.`,
          });
        }

        const stolenGifts = target.gifts.splice(0, target.gifts.length);
        const nowIso = new Date().toISOString();
        stolenGifts.forEach((g) => {
          g.stolenByKrampus = true;
          g.stolenBySuperKrampus = true;
          g.krampusSenderName = buyer.name;
          g.stolenFromName = target.name;
          buyer.gifts.push(g);
        });

        buyer.hearts -= SUPER_KRAMPUS_PRICE;
        buyer.usedSuperKrampus = true;
        buyer.heartsHistory = buyer.heartsHistory || [];
        buyer.heartsHistory.unshift({
          id: `h-super-krampus-${Date.now()}`,
          delta: -SUPER_KRAMPUS_PRICE,
          label: `👑🔥 Le mandaste al SÚPER KRAMPUS a ${target.name} (${stolenGifts.length} regalos robados)`,
          createdAt: nowIso,
        });

        dbState.krampusLog = dbState.krampusLog || [];
        dbState.krampusLog.unshift({
          id: `sklog-${Date.now()}`,
          type: 'super_krampus',
          attackerId: buyer.id,
          attackerName: buyer.name,
          victimId: target.id,
          victimName: target.name,
          stolenCount: stolenGifts.length,
          createdAt: nowIso,
        });
        if (dbState.krampusLog.length > 100) dbState.krampusLog.length = 100;

        dbState.chat.unshift({
          id: `chat-super-krampus-${Date.now()}`,
          type: 'krampus_alert',
          authorId: buyer.id,
          authorName: buyer.name,
          authorRole: 'member',
          text: `🔥👑😈 ¡ALERTA SÚPER KRAMPUS! @${buyer.name} le mandó al SÚPER KRAMPUS (${SUPER_KRAMPUS_PRICE} ❤️) a @${target.name} y se robó TODOS sus regalos (${stolenGifts.length} 🎁) para su árbol 💥🎄`,
          mentions: [buyer.name, target.name],
          createdAt: nowIso,
        });

        notifyAllClients('super_krampus_heist', {
          buyerId: buyer.id,
          buyerName: buyer.name,
          targetId: target.id,
          targetName: target.name,
          stolenCount: stolenGifts.length,
          stolenGiftId: stolenGifts[stolenGifts.length - 1]?.id,
        });

        return sendJson(res, 200, {
          ok: true,
          krampusHeist: true,
          superKrampusHeist: true,
          stolenCount: stolenGifts.length,
          stolenGiftId: stolenGifts[stolenGifts.length - 1]?.id,
          attackerName: buyer.name,
          victimName: target.name,
          snapshot: buildSanitizedSnapshot(buyer.id),
        });
      }

      // Validate 3D Boutique companions, 3D Background Houses (no duplicates), and extra train wagons (max 5 extra)
      if (effect.type === 'companion') {
        const compType = String(effect.value || '');
        if (!VALID_SHOP_COMPANIONS.has(compType)) {
          return sendJson(res, 400, { ok: false, error: 'Compañero 3D no reconocido.' });
        }
        const existingComps = Array.isArray(target.treeConfig.companions) ? target.treeConfig.companions : [];
        if (existingComps.includes(compType)) {
          return sendJson(res, 400, {
            ok: false,
            error: `✨ El árbol de ${target.name} ya tiene a ${item.name || 'este compañero 3D'} patrullando en la nieve.`,
          });
        }
      }
      if (effect.type === 'house') {
        const houseType = String(effect.value || '');
        if (!VALID_SHOP_HOUSES.has(houseType)) {
          return sendJson(res, 400, { ok: false, error: 'Casa 3D no reconocida.' });
        }
        const existingHouses = Array.isArray(target.treeConfig.houses) ? target.treeConfig.houses : [];
        if (existingHouses.includes(houseType)) {
          return sendJson(res, 400, {
            ok: false,
            error: `🏡 El fondo del árbol de ${target.name} ya tiene ${item.name || 'esta casa 3D'} decorando la nieve.`,
          });
        }
      }
      if (effect.type === 'train_wagon') {
        const currentExtra = Math.max(0, Math.floor(Number(target.treeConfig.extraTrainWagons) || 0));
        if (currentExtra >= 5) {
          return sendJson(res, 400, {
            ok: false,
            error: `🚂 El tren de ${target.name} ya alcanzó el máximo de 5 vagones extra (locomotora + 1 inicial + 5 extra).`,
          });
        }
      }

      buyer.hearts -= price;
      const applied = applyBoutiqueEffectToRecipient(target, item);
      if (!applied.ok) {
        buyer.hearts += price;
        return sendJson(res, 400, { ok: false, error: applied.error || 'Artículo no reconocido.' });
      }

      const nowIso = new Date().toISOString();
      const isGiftToOther = buyer.id !== target.id;
      const itemIcon = item.icon || '✨';
      const itemName = item.name || 'Decoración navideña';

      buyer.heartsHistory = buyer.heartsHistory || [];
      buyer.heartsHistory.unshift({
        id: `h-shop-${Date.now()}`,
        delta: -price,
        label: `${itemIcon} ${itemName} → ${isGiftToOther ? `Regalo para ${target.name}` : 'Tu árbol'}`,
        createdAt: nowIso,
      });

      if (isGiftToOther) {
        // Record in recipient's history + pending notifications so they get notified even if offline
        target.heartsHistory = target.heartsHistory || [];
        target.heartsHistory.unshift({
          id: `h-shop-rx-${Date.now()}`,
          delta: 0,
          label: `🎁 ${buyer.name} te regaló ${itemIcon} ${itemName} desde la Boutique`,
          createdAt: nowIso,
        });

        // Public announcement in Group Chat!
        dbState.chat.unshift({
          id: `chat-shop-${Date.now()}`,
          type: 'shop_gift',
          authorId: buyer.id,
          authorName: buyer.name,
          authorRole: 'member',
          text: `🎁✨ ¡REGALO DE LA BOUTIQUE! @${buyer.name} le envió ${itemIcon} ${itemName} al árbol de @${target.name} usando sus Corazones ❤️🎄`,
          mentions: [buyer.name, target.name],
          createdAt: nowIso,
        });
        if (dbState.chat.length > 180) dbState.chat.length = 180;

        notifyAllClients('shop_gift_received', {
          buyerId: buyer.id,
          buyerName: buyer.name,
          targetId: target.id,
          targetName: target.name,
          itemName,
          itemIcon,
          effect,
        });
      } else {
        notifyAllClients('shop_redeemed', { buyerId: buyer.id, targetId: target.id, effect });
      }

      sendJson(res, 200, {
        ok: true,
        giftedToOther: isGiftToOther,
        targetName: target.name,
        itemName,
        itemIcon,
        snapshot: buildSanitizedSnapshot(buyer.id),
      });
    } catch (err) {
      sendJson(res, err?.statusCode || 500, { ok: false, error: err?.message || 'Error al canjear' });
    }
    return;
  }

  // 14. Internal TEXT-ONLY Real-Time Group Chat with @Participant mentions + optional anonymous gift request
  if (pathname === '/api/chat' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const author = dbState.participants.find((p) => p.id === body.authorId);
      if (!author) return sendJson(res, 401, { ok: false, error: 'Regístrate para escribir en el Chat Grupal.' });
      if (author.banned) return sendJson(res, 403, { ok: false, error: 'Cuenta suspendida por el administrador.' });
      if (!isParticipantApproved(author)) {
        return sendJson(res, 403, {
          ok: false,
          error: '⏳ Tu cuenta está pendiente de aprobación. En cuanto te aprueben podrás escribir en el Chat Grupal.',
        });
      }

      // Strictly TEXT-ONLY: reject any media attachments or audio payloads
      const rawText = String(body.text || '').replace(/\s+/g, ' ').trim().slice(0, 320);
      if (rawText.length < 2) return sendJson(res, 400, { ok: false, error: 'Escribe un mensaje de texto para el grupo.' });

      // Extract valid @mentions matching registered active approved participants
      const mentions = [];
      for (const p of dbState.participants) {
        if (!p.banned && isParticipantApproved(p) && rawText.toLowerCase().includes(`@${p.name.toLowerCase()}`)) {
          mentions.push(p.name);
        }
      }

      let giftRequest = null;
      if (body.giftRequest && body.giftRequest.targetOwnerId && body.giftRequest.giftId) {
        const owner = dbState.participants.find((p) => p.id === body.giftRequest.targetOwnerId && !p.banned && isParticipantApproved(p));
        const giftIdx = owner ? owner.gifts.findIndex((g) => g.id === body.giftRequest.giftId) : -1;
        if (owner && giftIdx >= 0 && owner.id !== author.id) {
          const g = owner.gifts[giftIdx];
          const sizeLabel = g.size === 'large' ? 'Grande' : 'Pequeño';
          giftRequest = {
            targetOwnerId: owner.id,
            targetOwnerName: owner.name,
            giftId: g.id,
            giftAnonymousLabel: `Regalo #${giftIdx + 1} (${sizeLabel} · 🔒 Anónimo)`,
            status: 'pending',
          };
        }
      }

      const msg = {
        id: `chat-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        type: giftRequest ? 'gift_request' : 'message',
        authorId: author.id,
        authorName: author.name,
        authorRole: author.role || 'member',
        text: rawText,
        mentions,
        giftRequest,
        createdAt: new Date().toISOString(),
      };

      dbState.chat.unshift(msg);
      if (dbState.chat.length > 180) dbState.chat.length = 180;

      notifyAllClients('chat_message', { chatId: msg.id });
      sendJson(res, 200, { ok: true, message: msg, snapshot: buildSanitizedSnapshot(author.id) });
    } catch (err) {
      sendJson(res, err?.statusCode || 500, { ok: false, error: err?.message || 'Error en chat grupal' });
    }
    return;
  }

  // 15. Respond to a Group Chat Gift Request (ONLY approved tree owner or Admin)
  if (pathname === '/api/chat/respond' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const chatMsg = dbState.chat.find((m) => m.id === body.chatId);
      if (!chatMsg?.giftRequest || chatMsg.giftRequest.status !== 'pending') {
        return sendJson(res, 404, { ok: false, error: 'Solicitud no encontrada o ya respondida.' });
      }
      const actor = dbState.participants.find((p) => p.id === body.actorId);
      if (!actor || !isParticipantApproved(actor)) {
        return sendJson(res, 403, { ok: false, error: '⏳ Tu cuenta debe estar aprobada para responder solicitudes.' });
      }
      if (chatMsg.giftRequest.targetOwnerId !== body.actorId && !isUserAdmin(actor)) {
        return sendJson(res, 403, { ok: false, error: 'Solo el dueño del árbol puede responder esta solicitud.' });
      }

      const decision = body.decision === 'accepted' ? 'accepted' : 'declined';
      chatMsg.giftRequest.status = decision;

      if (decision === 'accepted') {
        const owner = dbState.participants.find((p) => p.id === chatMsg.giftRequest.targetOwnerId);
        const requester = dbState.participants.find((p) => p.id === chatMsg.authorId);
        if (owner && requester) {
          const idx = owner.gifts.findIndex((g) => g.id === chatMsg.giftRequest.giftId);
          if (idx >= 0) {
            const [movedGift] = owner.gifts.splice(idx, 1);
            requester.gifts.push(movedGift);
          }
        }
      }

      notifyAllClients('chat_request_resolved', { chatId: chatMsg.id, decision });
      sendJson(res, 200, { ok: true, snapshot: buildSanitizedSnapshot(body.actorId) });
    } catch (err) {
      sendJson(res, err?.statusCode || 500, { ok: false, error: err?.message || 'Error al responder solicitud' });
    }
    return;
  }

  // 15B. CHRISTMAS BATTLE — Daily Poop Garden: Plant Poop (6h growth -> +100 ❤️)
  if (pathname === '/api/battle/garden/plant' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const user = dbState.participants.find((p) => p.id === body.userId);
      if (!user) return sendJson(res, 401, { ok: false, error: 'Inicia sesión para usar el Jardín de Popó.' });
      if (user.banned) return sendJson(res, 403, { ok: false, error: 'Cuenta suspendida.' });
      if (!isParticipantApproved(user)) {
        return sendJson(res, 403, { ok: false, error: '⏳ Tu cuenta debe estar aprobada para sembrar en el jardín.' });
      }
      const b = ensureBattleState(user);
      const now = Date.now();
      if (b.garden.plantedAt) {
        const elapsed = now - b.garden.plantedAt;
        if (elapsed >= GARDEN_COOLDOWN_MS) {
          return sendJson(res, 400, {
            ok: false,
            error: '💩✨ ¡Tu cosecha de +100 ❤️ ya está lista! Cosecha primero antes de volver a sembrar.',
          });
        }
        return sendJson(res, 400, {
          ok: false,
          error: '🌱 Ya tienes popó sembrado creciendo en tu jardín. Espera a completar 1 hora para cosechar +100 ❤️.',
        });
      }
      b.garden.plantedAt = now;
      notifyAllClients('battle_garden_planted', { userId: user.id });
      sendJson(res, 200, {
        ok: true,
        plantedAt: now,
        readyAt: now + GARDEN_COOLDOWN_MS,
        message: '💩🌱 ¡Popó sembrado en tu jardín navideño! En 1 hora podrás cosechar +100 ❤️.',
        snapshot: buildSanitizedSnapshot(user.id),
      });
    } catch (err) {
      sendJson(res, err?.statusCode || 500, { ok: false, error: err?.message || 'Error al sembrar popó' });
    }
    return;
  }

  // 15C. CHRISTMAS BATTLE — Daily Poop Garden: Harvest (+100 ❤️ every 6 hours)
  if (pathname === '/api/battle/garden/harvest' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const user = dbState.participants.find((p) => p.id === body.userId);
      if (!user) return sendJson(res, 401, { ok: false, error: 'Inicia sesión para cosechar.' });
      if (user.banned) return sendJson(res, 403, { ok: false, error: 'Cuenta suspendida.' });
      if (!isParticipantApproved(user)) {
        return sendJson(res, 403, { ok: false, error: '⏳ Tu cuenta debe estar aprobada.' });
      }
      const b = ensureBattleState(user);
      if (!b.garden.plantedAt) {
        return sendJson(res, 400, { ok: false, error: 'Primero debes sembrar popó en tu jardín.' });
      }
      const remaining = GARDEN_COOLDOWN_MS - (Date.now() - b.garden.plantedAt);
      if (remaining > 0) {
        const mins = Math.ceil(remaining / 60000);
        return sendJson(res, 400, {
          ok: false,
          error: `⏳ Aún faltan ${mins} minuto(s) para que madure tu cosecha de +100 ❤️.`,
        });
      }
      user.hearts = (Number(user.hearts) || 0) + GARDEN_REWARD_HEARTS;
      user.heartsHistory = user.heartsHistory || [];
      user.heartsHistory.unshift({
        id: `h-garden-${Date.now()}`,
        delta: GARDEN_REWARD_HEARTS,
        label: `💩✨ Cosecha del Jardín de Popó (+${GARDEN_REWARD_HEARTS} ❤️)`,
        createdAt: new Date().toISOString(),
      });
      b.garden.plantedAt = null;
      b.garden.harvestCount += 1;
      notifyAllClients('battle_garden_harvested', { userId: user.id, earned: GARDEN_REWARD_HEARTS });
      sendJson(res, 200, {
        ok: true,
        earned: GARDEN_REWARD_HEARTS,
        message: `💩✨ ¡Cosecha mágica completada! Ganaste +${GARDEN_REWARD_HEARTS} ❤️. ¡Ya puedes sembrar de nuevo!`,
        snapshot: buildSanitizedSnapshot(user.id),
      });
    } catch (err) {
      sendJson(res, err?.statusCode || 500, { ok: false, error: err?.message || 'Error al cosechar' });
    }
    return;
  }

  // 15D. CHRISTMAS BATTLE — Fast Armory Purchase (cheap packs of troops, dragons, planes, defenses)
  if (pathname === '/api/battle/buy' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const buyer = dbState.participants.find((p) => p.id === body.buyerId);
      if (!buyer) return sendJson(res, 401, { ok: false, error: 'Inicia sesión para reclutar tropas.' });
      if (buyer.banned) return sendJson(res, 403, { ok: false, error: 'Cuenta suspendida.' });
      if (!isParticipantApproved(buyer)) {
        return sendJson(res, 403, { ok: false, error: '⏳ Tu cuenta debe estar aprobada.' });
      }
      const unit = BATTLE_UNITS_SERVER[String(body.unitKey || '')];
      if (!unit) return sendJson(res, 400, { ok: false, error: 'Unidad o defensa no válida.' });
      const packs = Math.max(1, Math.min(10, Math.floor(Number(body.packs) || 1)));
      const totalCost = unit.price * packs;
      if ((Number(buyer.hearts) || 0) < totalCost) {
        return sendJson(res, 400, {
          ok: false,
          error: `Te faltan ${totalCost - (Number(buyer.hearts) || 0)} ❤️ para comprar ${unit.name}. ¡Usa el Jardín de Popó para ganar +100 ❤️!`,
        });
      }
      const target = body.targetId
        ? dbState.participants.find((p) => p.id === body.targetId && !p.banned && isParticipantApproved(p))
        : buyer;
      if (!target) return sendJson(res, 404, { ok: false, error: 'Territorio destino no encontrado.' });

      buyer.hearts -= totalCost;
      const b = ensureBattleState(target);
      const qtyAdded = unit.packSize * packs;
      if (unit.role === 'defense') {
        b.defenses[unit.key] = (b.defenses[unit.key] || 0) + qtyAdded;
      } else {
        b.army[unit.key] = (b.army[unit.key] || 0) + qtyAdded;
      }
      buyer.heartsHistory = buyer.heartsHistory || [];
      buyer.heartsHistory.unshift({
        id: `h-battle-buy-${Date.now()}`,
        delta: -totalCost,
        label: `${unit.icon} Armería: +${qtyAdded} ${unit.shortName}`,
        createdAt: new Date().toISOString(),
      });
      notifyAllClients('battle_army_updated', { userId: target.id, unitKey: unit.key, qtyAdded });
      sendJson(res, 200, {
        ok: true,
        qtyAdded,
        unitKey: unit.key,
        message: `${unit.icon} ¡Reclutaste +${qtyAdded} ${unit.shortName} por ${totalCost} ❤️!`,
        snapshot: buildSanitizedSnapshot(buyer.id),
      });
    } catch (err) {
      sendJson(res, err?.statusCode || 500, { ok: false, error: err?.message || 'Error en Armería' });
    }
    return;
  }

  // 15E. CHRISTMAS BATTLE — Repair Territory (10 ❤️ -> restores 100% HP & clears conquered banner)
  if (pathname === '/api/battle/repair' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const user = dbState.participants.find((p) => p.id === body.userId);
      if (!user) return sendJson(res, 401, { ok: false, error: 'Inicia sesión.' });
      if (user.banned || !isParticipantApproved(user)) {
        return sendJson(res, 403, { ok: false, error: 'Cuenta no autorizada.' });
      }
      const b = ensureBattleState(user);
      if (b.territoryHp >= 100 && !b.conqueredBy) {
        return sendJson(res, 400, { ok: false, error: 'Tu territorio ya está al 100% de integridad.' });
      }
      if ((Number(user.hearts) || 0) < TERRITORY_REPAIR_COST) {
        return sendJson(res, 400, { ok: false, error: `Necesitas ${TERRITORY_REPAIR_COST} ❤️ para reconstruir tu territorio.` });
      }
      user.hearts -= TERRITORY_REPAIR_COST;
      b.territoryHp = 100;
      b.conqueredBy = null;
      user.heartsHistory = user.heartsHistory || [];
      user.heartsHistory.unshift({
        id: `h-repair-${Date.now()}`,
        delta: -TERRITORY_REPAIR_COST,
        label: '🛠️ Reconstrucción de territorio (100% HP)',
        createdAt: new Date().toISOString(),
      });
      notifyAllClients('battle_territory_repaired', { userId: user.id });
      sendJson(res, 200, {
        ok: true,
        message: '🛠️ ¡Tu territorio navideño fue reconstruido al 100%!',
        snapshot: buildSanitizedSnapshot(user.id),
      });
    } catch (err) {
      sendJson(res, err?.statusCode || 500, { ok: false, error: err?.message || 'Error al reparar territorio' });
    }
    return;
  }

  // 15F. CHRISTMAS BATTLE — Tactical Territory Attack (Air + Ground combat with REAL permanent casualties!)
  if (pathname === '/api/battle/attack' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const attacker = dbState.participants.find((p) => p.id === body.attackerId);
      if (!attacker) return sendJson(res, 401, { ok: false, error: 'Inicia sesión para atacar territorios.' });
      if (attacker.banned) return sendJson(res, 403, { ok: false, error: 'Cuenta suspendida.' });
      if (!isParticipantApproved(attacker)) {
        return sendJson(res, 403, { ok: false, error: '⏳ Tu cuenta debe estar aprobada para combatir.' });
      }
      const defender = dbState.participants.find(
        (p) => p.id === body.targetId && !p.banned && isParticipantApproved(p)
      );
      if (!defender) return sendJson(res, 404, { ok: false, error: 'Territorio enemigo no encontrado.' });
      if (defender.id === attacker.id) {
        return sendJson(res, 400, { ok: false, error: 'No puedes atacar tu propio territorio navideño.' });
      }

      const atkBattle = ensureBattleState(attacker);
      const defBattle = ensureBattleState(defender);
      const dep = body.deployment || {};
      const deployed = {
        siege_troops: Math.max(0, Math.min(atkBattle.army.siege_troops, Math.floor(Number(dep.siege_troops) || 0))),
        poop_elves: Math.max(0, Math.min(atkBattle.army.poop_elves, Math.floor(Number(dep.poop_elves) || 0))),
        zombie_santas: Math.max(0, Math.min(atkBattle.army.zombie_santas, Math.floor(Number(dep.zombie_santas) || 0))),
        carnivore_unicorns: Math.max(
          0,
          Math.min(atkBattle.army.carnivore_unicorns, Math.floor(Number(dep.carnivore_unicorns) || 0))
        ),
        medieval_planes: Math.max(0, Math.min(atkBattle.army.medieval_planes, Math.floor(Number(dep.medieval_planes) || 0))),
        fire_dragons: Math.max(0, Math.min(atkBattle.army.fire_dragons, Math.floor(Number(dep.fire_dragons) || 0))),
      };
      const totalDeployed =
        deployed.siege_troops +
        deployed.poop_elves +
        deployed.zombie_santas +
        deployed.carnivore_unicorns +
        deployed.medieval_planes +
        deployed.fire_dragons;
      if (totalDeployed <= 0) {
        return sendJson(res, 400, {
          ok: false,
          error: 'Selecciona al menos 1 tropa, santa zombi, unicornio, avión o dragón para lanzar el ataque.',
        });
      }

      const formation = ['ground_phalanx', 'air_wedge', 'balanced'].includes(body.formation)
        ? body.formation
        : 'balanced';
      const airBonusMult = formation === 'air_wedge' ? 1.18 : 1.0;
      const groundBonusMult = formation === 'ground_phalanx' ? 1.18 : 1.0;
      const wallDamageMult = formation === 'balanced' ? 1.12 : 1.0;
      const ownCasualtyMult = formation === 'balanced' ? 0.85 : 1.0;

      const hpBefore = defBattle.territoryHp;
      const defenderBefore = {
        anti_air: defBattle.defenses.anti_air,
        ground_defense: defBattle.defenses.ground_defense,
        siege_troops: defBattle.army.siege_troops,
        poop_elves: defBattle.army.poop_elves,
        zombie_santas: defBattle.army.zombie_santas,
        carnivore_unicorns: defBattle.army.carnivore_unicorns,
        medieval_planes: defBattle.army.medieval_planes,
        fire_dragons: defBattle.army.fire_dragons,
      };
      const attackerPowerBefore = Math.round(
        (deployed.medieval_planes * 16 + deployed.fire_dragons * 26) * airBonusMult +
          (deployed.siege_troops * 4 +
            deployed.poop_elves * 5 +
            deployed.zombie_santas * 14 +
            deployed.carnivore_unicorns * 18) *
            groundBonusMult
      );
      const defenderPowerBefore = Math.round(
        defenderBefore.anti_air * 18 +
          defenderBefore.ground_defense * 20 +
          defenderBefore.siege_troops * 3 +
          defenderBefore.poop_elves * 3 +
          defenderBefore.zombie_santas * 8 +
          defenderBefore.carnivore_unicorns * 10 +
          defenderBefore.medieval_planes * 9 +
          defenderBefore.fire_dragons * 14 +
          14
      );

      const randFactor = () => 0.88 + Math.random() * 0.24; // ±12% tactical excitement

      // --- PHASE 1: AIR COMBAT (Anti-Air batteries vs Medieval Planes & Fire Dragons) ---
      const defAA = defBattle.defenses.anti_air;
      const defAirInterceptors = defBattle.army.fire_dragons + defBattle.army.medieval_planes;
      const aaPower = (defAA * 18 + defAirInterceptors * 9) * randFactor();

      const atkPlanesPower = deployed.medieval_planes * 16 * airBonusMult;
      const atkDragonsPower = deployed.fire_dragons * 26 * airBonusMult;
      const totalAtkAirPower = (atkPlanesPower + atkDragonsPower) * randFactor();

      let aaDamagePool = aaPower * ownCasualtyMult;
      const lostPlanes =
        deployed.medieval_planes > 0
          ? Math.min(deployed.medieval_planes, Math.floor((aaDamagePool * 0.6) / 10))
          : 0;
      aaDamagePool = Math.max(0, aaDamagePool - lostPlanes * 10);
      const lostDragons =
        deployed.fire_dragons > 0
          ? Math.min(deployed.fire_dragons, Math.floor(aaDamagePool / 18))
          : 0;

      const survivingPlanes = deployed.medieval_planes - lostPlanes;
      const survivingDragons = deployed.fire_dragons - lostDragons;

      const survivingAirStrike = (survivingPlanes * 16 + survivingDragons * 26) * airBonusMult * randFactor();
      const destroyedAA = Math.min(defAA, Math.floor((survivingAirStrike * 0.55) / 14));
      const airBonusVsGroundDef = Math.floor((survivingAirStrike * 0.45) / 16);

      // --- PHASE 2: GROUND COMBAT (Ground Defenses + Garrison vs Siege, Poop Elves, Zombie Santas & Carnivore Unicorns) ---
      const defGroundDef = defBattle.defenses.ground_defense;
      const defGarrisonSiege = defBattle.army.siege_troops;
      const defGarrisonPoop = defBattle.army.poop_elves;
      const defGarrisonSantas = defBattle.army.zombie_santas;
      const defGarrisonUnicorns = defBattle.army.carnivore_unicorns;

      const groundResistance =
        (defGroundDef * 20 +
          defGarrisonSiege * 3 +
          defGarrisonPoop * 3 +
          defGarrisonSantas * 8 +
          defGarrisonUnicorns * 10) *
        randFactor();
      const atkGroundPower =
        (deployed.siege_troops * 4 +
          deployed.poop_elves * 5 +
          deployed.zombie_santas * 14 +
          deployed.carnivore_unicorns * 18) *
        groundBonusMult *
        randFactor();

      const totalGroundDeployed =
        deployed.siege_troops + deployed.poop_elves + deployed.zombie_santas + deployed.carnivore_unicorns;
      let groundThreatPool = (groundResistance + (totalGroundDeployed > 0 ? 5 : 0)) * ownCasualtyMult;

      const lostPoopElves =
        deployed.poop_elves > 0 ? Math.min(deployed.poop_elves, Math.floor((groundThreatPool * 0.28) / 3)) : 0;
      groundThreatPool = Math.max(0, groundThreatPool - lostPoopElves * 2.5);

      const lostSiegeTroops =
        deployed.siege_troops > 0 ? Math.min(deployed.siege_troops, Math.floor((groundThreatPool * 0.35) / 4)) : 0;
      groundThreatPool = Math.max(0, groundThreatPool - lostSiegeTroops * 3.5);

      const lostZombieSantas =
        deployed.zombie_santas > 0 ? Math.min(deployed.zombie_santas, Math.floor((groundThreatPool * 0.45) / 10)) : 0;
      groundThreatPool = Math.max(0, groundThreatPool - lostZombieSantas * 9);

      const lostUnicorns =
        deployed.carnivore_unicorns > 0
          ? Math.min(deployed.carnivore_unicorns, Math.floor(groundThreatPool / 12))
          : 0;

      const survivingSiege = deployed.siege_troops - lostSiegeTroops;
      const survivingPoop = deployed.poop_elves - lostPoopElves;
      const survivingZombieSantas = deployed.zombie_santas - lostZombieSantas;
      const survivingUnicorns = deployed.carnivore_unicorns - lostUnicorns;

      // Zombie Santas with Bazookas deal heavy explosive siege damage to walls/defenses, Unicorns shred garrison!
      const sabotageDamage =
        (survivingPoop * 6 + survivingSiege * 4 + survivingZombieSantas * 18 + survivingUnicorns * 12) * groundBonusMult;
      const destroyedGroundDef = Math.min(defGroundDef, airBonusVsGroundDef + Math.floor(sabotageDamage / 16));

      const totalStrikeIntoGarrison =
        survivingAirStrike * 0.4 + atkGroundPower * 0.55 + survivingUnicorns * 10 * groundBonusMult;
      const defLostSiege = Math.min(defGarrisonSiege, Math.floor((totalStrikeIntoGarrison * 0.35) / 4));
      const defLostPoop = Math.min(defGarrisonPoop, Math.floor((totalStrikeIntoGarrison * 0.25) / 3));
      const defLostSantas = Math.min(defGarrisonSantas, Math.floor((totalStrikeIntoGarrison * 0.22) / 10));
      const defLostUnicorns = Math.min(defGarrisonUnicorns, Math.floor((totalStrikeIntoGarrison * 0.2) / 12));
      const defLostPlanes = Math.min(
        defBattle.army.medieval_planes,
        Math.floor((totalAtkAirPower * 0.25) / 14)
      );
      const defLostDragons = Math.min(
        defBattle.army.fire_dragons,
        Math.floor((totalAtkAirPower * 0.2) / 22)
      );

      // Apply PERMANENT casualties to both sides!
      atkBattle.army.siege_troops = Math.max(0, atkBattle.army.siege_troops - lostSiegeTroops);
      atkBattle.army.poop_elves = Math.max(0, atkBattle.army.poop_elves - lostPoopElves);
      atkBattle.army.zombie_santas = Math.max(0, atkBattle.army.zombie_santas - lostZombieSantas);
      atkBattle.army.carnivore_unicorns = Math.max(0, atkBattle.army.carnivore_unicorns - lostUnicorns);
      atkBattle.army.medieval_planes = Math.max(0, atkBattle.army.medieval_planes - lostPlanes);
      atkBattle.army.fire_dragons = Math.max(0, atkBattle.army.fire_dragons - lostDragons);

      defBattle.defenses.anti_air = Math.max(0, defBattle.defenses.anti_air - destroyedAA);
      defBattle.defenses.ground_defense = Math.max(0, defBattle.defenses.ground_defense - destroyedGroundDef);
      defBattle.army.siege_troops = Math.max(0, defBattle.army.siege_troops - defLostSiege);
      defBattle.army.poop_elves = Math.max(0, defBattle.army.poop_elves - defLostPoop);
      defBattle.army.zombie_santas = Math.max(0, defBattle.army.zombie_santas - defLostSantas);
      defBattle.army.carnivore_unicorns = Math.max(0, defBattle.army.carnivore_unicorns - defLostUnicorns);
      defBattle.army.medieval_planes = Math.max(0, defBattle.army.medieval_planes - defLostPlanes);
      defBattle.army.fire_dragons = Math.max(0, defBattle.army.fire_dragons - defLostDragons);

      // --- PHASE 3: OUTCOME & TERRITORY CONQUEST ---
      const finalAtkScore =
        survivingAirStrike +
        (survivingSiege * 4 + survivingPoop * 5 + survivingZombieSantas * 15 + survivingUnicorns * 19) * groundBonusMult;
      const finalDefScore =
        defBattle.defenses.anti_air * 14 +
        defBattle.defenses.ground_defense * 16 +
        defBattle.army.siege_troops * 2 +
        defBattle.army.zombie_santas * 7 +
        defBattle.army.carnivore_unicorns * 9 +
        defBattle.army.fire_dragons * 12 +
        14;

      const attackerWon = finalAtkScore > finalDefScore;
      const hpDamage = attackerWon
        ? Math.min(55, Math.max(25, Math.round((25 + (finalAtkScore - finalDefScore) * 0.25) * wallDamageMult)))
        : Math.min(18, Math.max(5, Math.round(finalAtkScore * 0.16 * wallDamageMult)));
      const territoryHpWasAlive = defBattle.territoryHp > 0;
      defBattle.territoryHp = Math.max(0, defBattle.territoryHp - hpDamage);

      // If the territory loses its ENTIRE health bar (0% HP), the tree loses ALL customizations
      // (colors, rug, lights, baubles, topper, atmosphere, train, companions, houses) — while keeping ALL gifts intact!
      let treeStripped = false;
      if (defBattle.territoryHp === 0) {
        defender.treeConfig = { ...BARE_TREE_CONFIG, companions: [], houses: [] };
        treeStripped = true;
      }

      const nowIso = new Date().toISOString();
      if (territoryHpWasAlive && defBattle.territoryHp === 0) {
        recordChristmasSprintConquest(attacker, 1, nowIso);
      }
      let lootHearts = 0;
      const totalEnemiesDestroyed =
        destroyedAA +
        destroyedGroundDef +
        defLostSiege +
        defLostPoop +
        defLostSantas +
        defLostUnicorns +
        defLostPlanes +
        defLostDragons;
      const totalAtkLost =
        lostSiegeTroops + lostPoopElves + lostZombieSantas + lostUnicorns + lostPlanes + lostDragons;

      if (attackerWon) {
        lootHearts = 15;
        attacker.hearts = (Number(attacker.hearts) || 0) + lootHearts;
        attacker.heartsHistory = attacker.heartsHistory || [];
        attacker.heartsHistory.unshift({
          id: `h-win-${Date.now()}`,
          delta: lootHearts,
          label: `🏆 Victoria en Christmas Battle vs ${defender.name} (+${lootHearts} ❤️)`,
          createdAt: nowIso,
        });
        defBattle.conqueredBy = { id: attacker.id, name: attacker.name, at: nowIso };
        atkBattle.stats.wins += 1;
        atkBattle.stats.enemiesDestroyed += totalEnemiesDestroyed;
        defBattle.stats.losses += 1;
        defBattle.stats.enemiesDestroyed += totalAtkLost;
      } else {
        const defReward = 10;
        defender.hearts = (Number(defender.hearts) || 0) + defReward;
        defender.heartsHistory = defender.heartsHistory || [];
        defender.heartsHistory.unshift({
          id: `h-def-${Date.now()}`,
          delta: defReward,
          label: `🛡️ Defensa exitosa ante ${attacker.name} (+${defReward} ❤️)`,
          createdAt: nowIso,
        });
        defBattle.stats.defensesWon += 1;
        defBattle.stats.enemiesDestroyed += totalAtkLost;
        atkBattle.stats.losses += 1;
        atkBattle.stats.enemiesDestroyed += totalEnemiesDestroyed;
      }

      const battleRecord = {
        id: `bat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        attackerId: attacker.id,
        attackerName: attacker.name,
        defenderId: defender.id,
        defenderName: defender.name,
        formation,
        attackerPowerBefore,
        defenderPowerBefore,
        deployed,
        attackerSurvived: {
          siege_troops: survivingSiege,
          poop_elves: survivingPoop,
          zombie_santas: survivingZombieSantas,
          carnivore_unicorns: survivingUnicorns,
          medieval_planes: survivingPlanes,
          fire_dragons: survivingDragons,
        },
        attackerLost: {
          siege_troops: lostSiegeTroops,
          poop_elves: lostPoopElves,
          zombie_santas: lostZombieSantas,
          carnivore_unicorns: lostUnicorns,
          medieval_planes: lostPlanes,
          fire_dragons: lostDragons,
        },
        defenderBefore,
        defenderSurvived: {
          anti_air: defBattle.defenses.anti_air,
          ground_defense: defBattle.defenses.ground_defense,
          siege_troops: defBattle.army.siege_troops,
          poop_elves: defBattle.army.poop_elves,
          zombie_santas: defBattle.army.zombie_santas,
          carnivore_unicorns: defBattle.army.carnivore_unicorns,
          medieval_planes: defBattle.army.medieval_planes,
          fire_dragons: defBattle.army.fire_dragons,
        },
        defenderLost: {
          anti_air: destroyedAA,
          ground_defense: destroyedGroundDef,
          siege_troops: defLostSiege,
          poop_elves: defLostPoop,
          zombie_santas: defLostSantas,
          carnivore_unicorns: defLostUnicorns,
          medieval_planes: defLostPlanes,
          fire_dragons: defLostDragons,
        },
        attackerWon,
        hpBefore,
        hpDamage,
        defenderHpAfter: defBattle.territoryHp,
        treeStripped,
        lootHearts,
        createdAt: nowIso,
      };

      dbState.battleLog = dbState.battleLog || [];
      dbState.battleLog.unshift(battleRecord);
      if (dbState.battleLog.length > 60) dbState.battleLog.length = 60;

      // Public Group Chat War Bulletin!
      const forceSummary = [
        deployed.fire_dragons ? `${deployed.fire_dragons}🐉` : '',
        deployed.medieval_planes ? `${deployed.medieval_planes}✈️` : '',
        deployed.zombie_santas ? `${deployed.zombie_santas}🎅🚀` : '',
        deployed.carnivore_unicorns ? `${deployed.carnivore_unicorns}🦄🩸` : '',
        deployed.siege_troops ? `${deployed.siege_troops}⚔️` : '',
        deployed.poop_elves ? `${deployed.poop_elves}💩` : '',
      ]
        .filter(Boolean)
        .join(' ');
      dbState.chat.unshift({
        id: `chat-battle-${Date.now()}`,
        type: 'battle_alert',
        authorId: attacker.id,
        authorName: attacker.name,
        authorRole: 'member',
        text: treeStripped
          ? `💥🎄 ¡TERRITORIO CAÍDO A 0% HP! @${attacker.name} destruyó la barra de vida de @${defender.name} (${forceSummary}): el árbol de @${defender.name} perdió todas sus personalizaciones, ¡pero sus regalos siguen intactos! 🎁🔥`
          : attackerWon
            ? `⚔️🔥 ¡CHRISTMAS BATTLE! @${attacker.name} atacó el territorio de @${defender.name} (${forceSummary}) y ¡CONQUISTÓ EL TERRITORIO! (-${hpDamage}% HP · queda ${defBattle.territoryHp}% · +${lootHearts} ❤️ botín) 🏆`
            : `🛡️💥 ¡CHRISTMAS BATTLE! @${attacker.name} atacó a @${defender.name} (${forceSummary}), pero las defensas de @${defender.name} ¡RESISTIERON EL ATAQUE! (queda ${defBattle.territoryHp}% HP · +10 ❤️ defensa) 🎯`,
        mentions: [attacker.name, defender.name],
        createdAt: nowIso,
      });
      if (dbState.chat.length > 180) dbState.chat.length = 180;

      notifyAllClients('christmas_battle', { battle: battleRecord });
      sendJson(res, 200, {
        ok: true,
        battle: battleRecord,
        snapshot: buildSanitizedSnapshot(attacker.id),
      });
    } catch (err) {
      sendJson(res, err?.statusCode || 500, { ok: false, error: err?.message || 'Error en batalla' });
    }
    return;
  }

  // 15F2. MOBA ARENA FINISH — Persist victory/participation ❤️ rewards, kills, towers, and rival territory damage
  if (pathname === '/api/battle/arena-finish' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const player = dbState.participants.find((p) => p.id === body.userId);
      if (!player) return sendJson(res, 401, { ok: false, error: 'Inicia sesión para recibir recompensas de la Arena.' });
      if (player.banned) return sendJson(res, 403, { ok: false, error: 'Cuenta suspendida.' });

      const battle = ensureBattleState(player);
      const now = Date.now();
      const won = Boolean(body.won);
      const kills = Math.max(0, Math.min(30, Number(body.kills) || 0));
      const deaths = Math.max(0, Math.min(30, Number(body.deaths) || 0));
      const towersDestroyed = Math.max(0, Math.min(4, Number(body.towersDestroyed) || 0));
      const heroId = String(body.heroId || 'elf_noel').slice(0, 40);
      const mode = body.mode === 'pvp' ? 'pvp' : 'ai';
      const enemyName = String(body.enemyName || 'Campeón IA').slice(0, 40);

      const lastRewardAt = Number(battle.lastArenaRewardAt) || 0;
      const canReward = now - lastRewardAt >= 75000;
      let rewardHearts = 0;
      if (canReward) {
        rewardHearts = won ? (mode === 'pvp' ? 35 : 25) : 10;
        player.hearts = (Number(player.hearts) || 0) + rewardHearts;
        battle.lastArenaRewardAt = now;
      }

      if (won) {
        battle.stats.wins = (Number(battle.stats.wins) || 0) + 1;
      } else {
        battle.stats.losses = (Number(battle.stats.losses) || 0) + 1;
      }
      battle.stats.enemiesDestroyed = (Number(battle.stats.enemiesDestroyed) || 0) + kills;

      let damagedTargetName = null;
      let targetHpLeft = null;
      if (won && body.targetParticipantId && body.targetParticipantId !== player.id) {
        const rival = dbState.participants.find((p) => p.id === body.targetParticipantId && !p.banned);
        if (rival) {
          const rivalBattle = ensureBattleState(rival);
          rivalBattle.territoryHp = Math.max(5, (Number(rivalBattle.territoryHp) || 100) - 15);
          damagedTargetName = rival.name;
          targetHpLeft = rivalBattle.territoryHp;
        }
      }

      const nowIso = new Date(now).toISOString();
      if (won) {
        if (!Array.isArray(dbState.battleLogs)) dbState.battleLogs = [];
        dbState.battleLogs.unshift({
          id: `arena-${now}-${Math.random().toString(36).slice(2, 6)}`,
          attackerId: player.id,
          attackerName: player.name,
          defenderId: body.targetParticipantId || 'arena-ai',
          defenderName: damagedTargetName || enemyName,
          attackerWon: true,
          hpDamage: damagedTargetName ? 15 : 0,
          defenderHpAfter: targetHpLeft ?? 100,
          lootHearts: rewardHearts,
          forceSummary: `⚔️ Arena MOBA (${mode === 'pvp' ? '1v1 Vivo' : 'vs IA'}) · ${kills} K.O. · ${towersDestroyed} Torres`,
          createdAt: nowIso,
        });
        if (dbState.battleLogs.length > 60) dbState.battleLogs.length = 60;

        dbState.chat.unshift({
          id: `chat-${now}-${Math.random().toString(36).slice(2, 6)}`,
          authorId: player.id,
          authorName: player.name,
          authorRole: 'member',
          text: damagedTargetName
            ? `⚔️🏆 ¡VICTORIA EN ARENA MOBA! @${player.name} derrotó en vivo al campeón de @${damagedTargetName} (${kills} K.O. · −15% HP al reino · +${rewardHearts} ❤️)! 🔥`
            : `⚔️🏆 ¡VICTORIA EN ARENA MOBA! @${player.name} ganó una partida ${mode === 'pvp' ? '1v1 en vivo' : 'vs IA'} contra ${enemyName} (${kills} K.O. · +${rewardHearts} ❤️)! 🔥`,
          mentions: damagedTargetName ? [player.name, damagedTargetName] : [player.name],
          createdAt: nowIso,
        });
        if (dbState.chat.length > 180) dbState.chat.length = 180;
      }

      notifyAllClients('arena_finish', { playerId: player.id, won, rewardHearts });
      sendJson(res, 200, {
        ok: true,
        won,
        rewardHearts,
        cooldownSkipped: !canReward,
        damagedTargetName,
        targetHpLeft,
        snapshot: buildSanitizedSnapshot(player.id),
      });
    } catch (err) {
      sendJson(res, err?.statusCode || 500, { ok: false, error: err?.message || 'Error guardando partida de Arena' });
    }
    return;
  }

  // 15G. EL JEFE SUPREMO (2000 ❤️) — Destroys 5 kingdoms at once (0% HP), steals ALL gifts from 2 kingdoms, steals ALL hearts from 1 kingdom!
  if (pathname === '/api/battle/jefe-supremo' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const attacker = dbState.participants.find((p) => p.id === body.attackerId);
      if (!attacker) return sendJson(res, 401, { ok: false, error: 'Inicia sesión para invocar al Jefe Supremo.' });
      if (attacker.banned) return sendJson(res, 403, { ok: false, error: 'Cuenta suspendida.' });
      if (!isParticipantApproved(attacker)) {
        return sendJson(res, 403, { ok: false, error: '⏳ Tu cuenta debe estar aprobada para invocar al Jefe Supremo.' });
      }
      if ((Number(attacker.hearts) || 0) < JEFE_SUPREMO_PRICE) {
        return sendJson(res, 400, {
          ok: false,
          error: `Te faltan ${JEFE_SUPREMO_PRICE - (Number(attacker.hearts) || 0)} ❤️ para comprar al Jefe Supremo (${JEFE_SUPREMO_PRICE} ❤️).`,
        });
      }

      const activeOthers = dbState.participants.filter(
        (p) => p.id !== attacker.id && !p.banned && isParticipantApproved(p)
      );
      if (activeOthers.length === 0) {
        return sendJson(res, 400, { ok: false, error: 'Aún no hay otros reinos disponibles para desatar al Jefe Supremo.' });
      }
      const byId = new Map(activeOthers.map((p) => [p.id, p]));

      const destroyIds = Array.from(
        new Set((Array.isArray(body.destroyIds) ? body.destroyIds : []).map((x) => String(x || '').trim()))
      )
        .filter((id) => byId.has(id))
        .slice(0, 5);
      const stealGiftsIds = Array.from(
        new Set((Array.isArray(body.stealGiftsIds) ? body.stealGiftsIds : []).map((x) => String(x || '').trim()))
      )
        .filter((id) => byId.has(id))
        .slice(0, 2);
      const stealHeartsId = byId.has(String(body.stealHeartsId || '').trim())
        ? String(body.stealHeartsId).trim()
        : '';

      if (destroyIds.length === 0 && stealGiftsIds.length === 0 && !stealHeartsId) {
        return sendJson(res, 400, {
          ok: false,
          error: 'Elige los reinos objetivo para destruir (hasta 5), robar regalos (hasta 2) y robar corazones (1).',
        });
      }

      const nowIso = new Date().toISOString();
      attacker.hearts = (Number(attacker.hearts) || 0) - JEFE_SUPREMO_PRICE;
      attacker.heartsHistory = attacker.heartsHistory || [];
      attacker.gifts = Array.isArray(attacker.gifts) ? attacker.gifts : [];
      const atkBattle = ensureBattleState(attacker);

      // 1. DESTROY up to 5 kingdoms at once (0% HP, walls shattered, trees stripped & set ablaze!)
      const destroyedNames = [];
      for (const id of destroyIds) {
        const victim = byId.get(id);
        const vb = ensureBattleState(victim);
        vb.territoryHp = 0;
        vb.conqueredBy = { id: attacker.id, name: attacker.name, at: nowIso };
        vb.defenses = { anti_air: 0, ground_defense: 0 };
        vb.stats.losses = (Number(vb.stats.losses) || 0) + 1;
        victim.treeConfig = { ...BARE_TREE_CONFIG, companions: [], houses: [] };
        destroyedNames.push(victim.name);
        atkBattle.stats.wins = (Number(atkBattle.stats.wins) || 0) + 1;
      }

      // 2. STEAL ALL gifts from up to 2 kingdoms!
      const giftVictimNames = [];
      let totalStolenGifts = 0;
      for (const id of stealGiftsIds) {
        const victim = byId.get(id);
        victim.gifts = Array.isArray(victim.gifts) ? victim.gifts : [];
        const stolen = victim.gifts.splice(0, victim.gifts.length);
        stolen.forEach((g) => {
          g.stolenByKrampus = true;
          g.stolenBySuperKrampus = true;
          g.stolenByJefeSupremo = true;
          g.krampusSenderName = attacker.name;
          g.stolenFromName = victim.name;
          attacker.gifts.push(g);
        });
        totalStolenGifts += stolen.length;
        giftVictimNames.push(`${victim.name} (${stolen.length} 🎁)`);
      }

      // 3. STEAL ALL ❤️ Corazones from 1 kingdom!
      let stolenHearts = 0;
      let heartsVictimName = '';
      if (stealHeartsId) {
        const hv = byId.get(stealHeartsId);
        heartsVictimName = hv.name;
        stolenHearts = Math.max(0, Math.floor(Number(hv.hearts) || 0));
        if (stolenHearts > 0) {
          hv.hearts = 0;
          hv.heartsHistory = hv.heartsHistory || [];
          hv.heartsHistory.unshift({
            id: `h-boss-robbed-${Date.now()}`,
            delta: -stolenHearts,
            label: `👑🔥 El Jefe Supremo de ${attacker.name} te robó todos tus Corazones (-${stolenHearts} ❤️)`,
            createdAt: nowIso,
          });
          attacker.hearts += stolenHearts;
        }
      }

      attacker.heartsHistory.unshift({
        id: `h-jefe-supremo-${Date.now()}`,
        delta: -JEFE_SUPREMO_PRICE,
        label: `👑🔥 Invocaste al JEFE SUPREMO (destruiste ${destroyedNames.length} reinos, robaste ${totalStolenGifts} 🎁)`,
        createdAt: nowIso,
      });
      if (destroyedNames.length > 0) {
        recordChristmasSprintConquest(attacker, destroyedNames.length, nowIso);
      }
      if (stolenHearts > 0) {
        attacker.heartsHistory.unshift({
          id: `h-jefe-supremo-loot-${Date.now()}`,
          delta: stolenHearts,
          label: `💰👑 El Jefe Supremo robó TODOS los corazones de ${heartsVictimName} (+${stolenHearts} ❤️)`,
          createdAt: nowIso,
        });
      }

      const bossEvent = {
        id: `boss-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        type: 'jefe_supremo',
        attackerId: attacker.id,
        attackerName: attacker.name,
        destroyIds,
        destroyedNames,
        stealGiftsIds,
        giftVictimNames,
        totalStolenGifts,
        stealHeartsId,
        heartsVictimName,
        stolenHearts,
        createdAt: nowIso,
      };

      dbState.krampusLog = dbState.krampusLog || [];
      dbState.krampusLog.unshift({
        id: `klog-boss-${Date.now()}`,
        type: 'jefe_supremo',
        attackerId: attacker.id,
        attackerName: attacker.name,
        victimName: destroyedNames.join(', ') || heartsVictimName || 'Varios reinos',
        destroyedNames,
        giftVictimNames,
        heartsVictimName,
        stolenCount: totalStolenGifts,
        stolenHearts,
        createdAt: nowIso,
      });
      if (dbState.krampusLog.length > 100) dbState.krampusLog.length = 100;

      dbState.battleLog = dbState.battleLog || [];
      dbState.battleLog.unshift({
        id: bossEvent.id,
        type: 'jefe_supremo',
        attackerId: attacker.id,
        attackerName: attacker.name,
        defenderId: destroyIds[0] || stealGiftsIds[0] || stealHeartsId || '',
        defenderName: destroyedNames.length > 0 ? `${destroyedNames.length} reinos (${destroyedNames.slice(0, 3).join(', ')}${destroyedNames.length > 3 ? '…' : ''})` : heartsVictimName,
        formation: 'balanced',
        attackerWon: true,
        hpBefore: 100,
        hpDamage: 100,
        defenderHpAfter: 0,
        treeStripped: true,
        lootHearts: stolenHearts,
        bossEvent,
        createdAt: nowIso,
      });
      if (dbState.battleLog.length > 60) dbState.battleLog.length = 60;

      const summaryParts = [];
      if (destroyedNames.length > 0) summaryParts.push(`💥 destruyó ${destroyedNames.length} reinos (${destroyedNames.join(', ')})`);
      if (giftVictimNames.length > 0) summaryParts.push(`🎁 robó ${totalStolenGifts} regalos de ${giftVictimNames.join(' y ')}`);
      if (heartsVictimName) summaryParts.push(`❤️ robó ${stolenHearts} Corazones a ${heartsVictimName}`);

      dbState.chat.unshift({
        id: `chat-boss-${Date.now()}`,
        type: 'krampus_alert',
        authorId: attacker.id,
        authorName: attacker.name,
        authorRole: 'member',
        text: `👑🔥🔥 ¡EL JEFE SUPREMO HA LLEGADO! @${attacker.name} desató al JEFE SUPREMO (${JEFE_SUPREMO_PRICE} ❤️) y ${summaryParts.join(' · ')} 💥🎄`,
        mentions: Array.from(new Set([attacker.name, ...destroyedNames, heartsVictimName].filter(Boolean))),
        createdAt: nowIso,
      });
      if (dbState.chat.length > 180) dbState.chat.length = 180;

      notifyAllClients('jefe_supremo', { bossEvent });
      sendJson(res, 200, {
        ok: true,
        bossEvent,
        message: `👑🔥 ¡EL JEFE SUPREMO ARRASÓ! Destruiste ${destroyedNames.length} reinos, robaste ${totalStolenGifts} 🎁 y ${stolenHearts} ❤️.`,
        snapshot: buildSanitizedSnapshot(attacker.id),
      });
    } catch (err) {
      sendJson(res, err?.statusCode || 500, { ok: false, error: err?.message || 'Error al invocar al Jefe Supremo' });
    }
    return;
  }

  // 16A. VENDER REGALOS — Publish a custom surprise gift for sale at any price in ❤️ Corazones (optionally bundling a Boutique item!)
  if (pathname === '/api/market/list' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const seller = dbState.participants.find((p) => p.id === body.sellerId);
      if (!seller) return sendJson(res, 401, { ok: false, error: 'Inicia sesión para publicar un regalo en venta.' });
      if (seller.banned) return sendJson(res, 403, { ok: false, error: 'Cuenta suspendida.' });
      if (!isParticipantApproved(seller)) {
        return sendJson(res, 403, { ok: false, error: '⏳ Tu cuenta debe estar aprobada para vender regalos.' });
      }
      const title = String(body.title || '').trim().slice(0, 70);
      if (title.length < 2) {
        return sendJson(res, 400, { ok: false, error: 'Escribe un título o pista llamativa para tu regalo sorpresa.' });
      }
      const price = Math.floor(Number(body.price) || 0);
      if (!Number.isFinite(price) || price < 1 || price > 10000) {
        return sendJson(res, 400, { ok: false, error: 'El precio debe ser entre 1 y 10,000 ❤️ Corazones.' });
      }
      const message = String(body.message || '').trim().slice(0, 600);
      const rawAtts = Array.isArray(body.attachments) ? body.attachments.slice(0, 4) : [];
      const attachments = rawAtts
        .filter((a) => a && typeof a === 'object' && ['photo', 'gif', 'video', 'music'].includes(a.kind))
        .map((a) => {
          const urlStr = typeof a.url === 'string' ? a.url.trim() : '';
          const safeUrl =
            urlStr.startsWith('https://') ||
            urlStr.startsWith('http://') ||
            urlStr.startsWith('./uploads/') ||
            urlStr.startsWith('/uploads/') ||
            (urlStr.startsWith('data:image/') && urlStr.length <= 1500000) ||
            (urlStr.startsWith('data:audio/') && urlStr.length <= 2000000)
              ? urlStr
              : '';
          return {
            id: String(a.id || `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`),
            kind: a.kind,
            sourceType: a.sourceType === 'preset' ? 'preset' : 'url',
            name: String(a.name || 'Adjunto').slice(0, 60),
            url: safeUrl,
            presetId: a.presetId ? String(a.presetId).slice(0, 40) : '',
          };
        })
        .filter((a) => a.url || a.presetId);

      const bundledShopItem = body.bundledShopItem ? sanitizeBundledShopItem(body.bundledShopItem) : null;
      if (body.bundledShopItem && !bundledShopItem) {
        return sendJson(res, 400, {
          ok: false,
          error: 'Ese artículo de la Tienda no se puede empaquetar dentro de un regalo sorpresa.',
        });
      }

      if (!message && attachments.length === 0 && !bundledShopItem) {
        return sendJson(res, 400, {
          ok: false,
          error: 'Agrega un mensaje secreto, foto, video, GIF, música o un artículo de la Tienda dentro del regalo.',
        });
      }

      const nowIso = new Date().toISOString();
      if (bundledShopItem) {
        if ((Number(seller.hearts) || 0) < bundledShopItem.price) {
          return sendJson(res, 400, {
            ok: false,
            error: `Te faltan ${bundledShopItem.price - (Number(seller.hearts) || 0)} ❤️ para meter "${bundledShopItem.name}" dentro de este regalo.`,
          });
        }
        seller.hearts = (Number(seller.hearts) || 0) - bundledShopItem.price;
        seller.heartsHistory = seller.heartsHistory || [];
        seller.heartsHistory.unshift({
          id: `h-mkt-bundle-${Date.now()}`,
          delta: -bundledShopItem.price,
          label: `🛍️ Metiste ${bundledShopItem.icon} ${bundledShopItem.name} dentro de "${title}"`,
          createdAt: nowIso,
        });
      }

      const size = body.size === 'large' ? 'large' : 'small';
      const listing = {
        id: `mkt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        sellerId: seller.id,
        sellerName: seller.name,
        title,
        price,
        size,
        shape: String(body.shape || 'cube').slice(0, 20),
        material: String(body.material || 'glossy').slice(0, 20),
        color: String(body.color || 'sealing_red').slice(0, 24),
        ribbon: String(body.ribbon || 'brass').slice(0, 24),
        message: message || (bundledShopItem ? `¡Incluye ${bundledShopItem.icon} ${bundledShopItem.name} de la Tienda de Corazones! 🎁✨` : '¡Regalo sorpresa especial! 🎁✨'),
        attachments,
        bundledShopItem,
        createdAt: nowIso,
      };
      dbState.giftMarket = Array.isArray(dbState.giftMarket) ? dbState.giftMarket : [];
      dbState.giftMarket.unshift(listing);
      if (dbState.giftMarket.length > 80) dbState.giftMarket.length = 80;

      dbState.chat.unshift({
        id: `chat-mkt-${Date.now()}`,
        type: 'system_notice',
        authorId: seller.id,
        authorName: seller.name,
        authorRole: 'member',
        text: `🏷️🎁 @${seller.name} publicó un regalo sorpresa en "Vender Regalos": "${title}" por ${price} ❤️${bundledShopItem ? ' (🛍️ ¡incluye artículo sorpresa de la Tienda!)' : ''}. ¡Cómpralo para regalarlo o guardarlo en tu inventario! ✨`,
        mentions: [seller.name],
        createdAt: nowIso,
      });
      if (dbState.chat.length > 180) dbState.chat.length = 180;

      notifyAllClients('market_updated', { listingId: listing.id });
      sendJson(res, 200, { ok: true, listingId: listing.id, snapshot: buildSanitizedSnapshot(seller.id) });
    } catch (err) {
      sendJson(res, err?.statusCode || 500, { ok: false, error: err?.message || 'Error al publicar regalo' });
    }
    return;
  }

  // 16B. VENDER REGALOS — Cancel own unsold listing (refunds bundled Boutique item ❤️ if any!)
  if (pathname === '/api/market/cancel' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const seller = dbState.participants.find((p) => p.id === body.sellerId);
      if (!seller) return sendJson(res, 401, { ok: false, error: 'Inicia sesión para retirar tu regalo.' });
      dbState.giftMarket = Array.isArray(dbState.giftMarket) ? dbState.giftMarket : [];
      const idx = dbState.giftMarket.findIndex(
        (m) => m.id === body.listingId && (m.sellerId === seller.id || isUserAdmin(seller))
      );
      if (idx < 0) return sendJson(res, 404, { ok: false, error: 'Ese regalo ya no está disponible.' });
      const [removed] = dbState.giftMarket.splice(idx, 1);
      if (removed?.bundledShopItem?.price > 0) {
        const listingOwner = dbState.participants.find((p) => p.id === removed.sellerId) || seller;
        const refund = Math.floor(Number(removed.bundledShopItem.price) || 0);
        if (refund > 0) {
          listingOwner.hearts = (Number(listingOwner.hearts) || 0) + refund;
          listingOwner.heartsHistory = listingOwner.heartsHistory || [];
          listingOwner.heartsHistory.unshift({
            id: `h-mkt-refund-${Date.now()}`,
            delta: refund,
            label: `↩️ Reembolso por retirar "${removed.title}" (${removed.bundledShopItem.icon || '🛍️'} ${removed.bundledShopItem.name})`,
            createdAt: new Date().toISOString(),
          });
        }
      }
      notifyAllClients('market_updated', { listingId: body.listingId });
      sendJson(res, 200, { ok: true, snapshot: buildSanitizedSnapshot(seller.id) });
    } catch (err) {
      sendJson(res, err?.statusCode || 500, { ok: false, error: err?.message || 'Error al retirar regalo' });
    }
    return;
  }

  // 16C. VENDER REGALOS — Buy a surprise gift: send directly to a participant OR save to personal inventory!
  if (pathname === '/api/market/buy' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const buyer = dbState.participants.find((p) => p.id === body.buyerId);
      if (!buyer) return sendJson(res, 401, { ok: false, error: 'Inicia sesión para comprar regalos sorpresa.' });
      if (buyer.banned) return sendJson(res, 403, { ok: false, error: 'Cuenta suspendida.' });
      if (!isParticipantApproved(buyer)) {
        return sendJson(res, 403, { ok: false, error: '⏳ Tu cuenta debe estar aprobada para comprar regalos.' });
      }
      dbState.giftMarket = Array.isArray(dbState.giftMarket) ? dbState.giftMarket : [];
      const idx = dbState.giftMarket.findIndex((m) => m.id === body.listingId);
      if (idx < 0) return sendJson(res, 404, { ok: false, error: 'Este regalo sorpresa ya fue comprado.' });
      const listing = dbState.giftMarket[idx];
      if (listing.sellerId === buyer.id) {
        return sendJson(res, 400, { ok: false, error: 'No puedes comprar tu propio regalo sorpresa.' });
      }
      const price = Math.max(1, Math.floor(Number(listing.price) || 1));
      if ((Number(buyer.hearts) || 0) < price) {
        return sendJson(res, 400, { ok: false, error: `Te faltan ${price - (Number(buyer.hearts) || 0)} ❤️ para comprar este regalo.` });
      }

      const mode = body.mode === 'send' ? 'send' : 'store';
      let recipient = null;
      if (mode === 'send') {
        recipient = dbState.participants.find(
          (p) => p.id === body.targetParticipantId && !p.banned && isParticipantApproved(p)
        );
        if (!recipient) {
          return sendJson(res, 404, { ok: false, error: 'Selecciona un participante válido para enviar el regalo.' });
        }
      }

      // Remove listing & transfer ❤️ Corazones from buyer -> seller!
      dbState.giftMarket.splice(idx, 1);
      const nowIso = new Date().toISOString();
      buyer.hearts = (Number(buyer.hearts) || 0) - price;
      buyer.heartsHistory = buyer.heartsHistory || [];
      buyer.heartsHistory.unshift({
        id: `h-mkt-buy-${Date.now()}`,
        delta: -price,
        label: `🏷️ Compraste "${listing.title}" a ${listing.sellerName}`,
        createdAt: nowIso,
      });

      const seller = dbState.participants.find((p) => p.id === listing.sellerId);
      if (seller) {
        seller.hearts = (Number(seller.hearts) || 0) + price;
        seller.heartsHistory = seller.heartsHistory || [];
        seller.heartsHistory.unshift({
          id: `h-mkt-sell-${Date.now()}`,
          delta: price,
          label: `💰 Vendiste "${listing.title}" a ${buyer.name} (+${price} ❤️)`,
          createdAt: nowIso,
        });
      }

      let deliveredGift = null;
      if (mode === 'send' && recipient) {
        const earned = listing.size === 'large' ? 20 : 10;
        const bundleLine = listing.bundledShopItem
          ? `\n🛍️ Incluye artículo de la Tienda aplicado a tu árbol: ${listing.bundledShopItem.icon || '✨'} ${listing.bundledShopItem.name}`
          : '';
        deliveredGift = {
          id: `gift-mkt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          senderId: buyer.id,
          sender: buyer.name,
          category: 'memory',
          message: `🎁 [Regalo Sorpresa: ${listing.title}]\n${listing.message}${bundleLine}`,
          shape: listing.shape || 'cube',
          material: listing.material || 'glossy',
          color: listing.color || 'sealing_red',
          ribbon: listing.ribbon || 'brass',
          size: listing.size === 'large' ? 'large' : 'small',
          attachments: Array.isArray(listing.attachments) ? listing.attachments : [],
          reactions: {},
          createdAt: nowIso,
        };
        recipient.gifts = recipient.gifts || [];
        recipient.gifts.push(deliveredGift);
        recipient.hearts = (Number(recipient.hearts) || 0) + earned;
        recipient.heartsHistory = recipient.heartsHistory || [];
        recipient.heartsHistory.unshift({
          id: `h-gift-mkt-${Date.now()}`,
          delta: earned,
          label: `🎁 Regalo sorpresa recibido (${listing.size === 'large' ? 'grande' : 'pequeño'} · +${earned} ❤️)`,
          createdAt: nowIso,
        });
        if (listing.bundledShopItem) {
          applyBoutiqueEffectToRecipient(recipient, listing.bundledShopItem);
          recipient.heartsHistory.unshift({
            id: `h-gift-mkt-shop-${Date.now()}`,
            delta: 0,
            label: `🛍️ ¡El regalo sorpresa trajo ${listing.bundledShopItem.icon || '✨'} ${listing.bundledShopItem.name} directo a tu árbol!`,
            createdAt: nowIso,
          });
        }
        recordChristmasSprintGift(buyer, recipient, nowIso);
        notifyAllClients('gift_added', { recipientId: recipient.id, giftId: deliveredGift.id });
      } else {
        buyer.inventoryGifts = Array.isArray(buyer.inventoryGifts) ? buyer.inventoryGifts : [];
        buyer.inventoryGifts.unshift({
          id: `inv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          title: listing.title,
          sellerName: listing.sellerName,
          boughtPrice: price,
          size: listing.size === 'large' ? 'large' : 'small',
          shape: listing.shape || 'cube',
          material: listing.material || 'glossy',
          color: listing.color || 'sealing_red',
          ribbon: listing.ribbon || 'brass',
          message: listing.message,
          attachments: Array.isArray(listing.attachments) ? listing.attachments : [],
          bundledShopItem: listing.bundledShopItem || null,
          purchasedAt: nowIso,
        });
        notifyAllClients('market_updated', { listingId: listing.id });
      }

      sendJson(res, 200, {
        ok: true,
        mode,
        deliveredGiftId: deliveredGift?.id || null,
        recipientId: recipient?.id || null,
        recipientName: recipient?.name || null,
        message:
          mode === 'send' && recipient
            ? `🎁 ¡Compraste "${listing.title}" y los duendes ya lo llevaron al árbol de ${recipient.name}${listing.bundledShopItem ? ' junto con su artículo sorpresa de la Tienda 🛍️' : ''}!`
            : `🎒 ¡Compraste "${listing.title}" y quedó guardado en tu Inventario para regalarlo cuando quieras!`,
        snapshot: buildSanitizedSnapshot(buyer.id),
      });
    } catch (err) {
      sendJson(res, err?.statusCode || 500, { ok: false, error: err?.message || 'Error al comprar regalo' });
    }
    return;
  }

  // 16D. VENDER REGALOS — Send a stored surprise gift from personal inventory to any participant!
  if (pathname === '/api/market/inventory/send' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const owner = dbState.participants.find((p) => p.id === body.ownerId);
      if (!owner) return sendJson(res, 401, { ok: false, error: 'Inicia sesión para usar tu inventario.' });
      if (owner.banned) return sendJson(res, 403, { ok: false, error: 'Cuenta suspendida.' });
      owner.inventoryGifts = Array.isArray(owner.inventoryGifts) ? owner.inventoryGifts : [];
      const idx = owner.inventoryGifts.findIndex((g) => g.id === body.inventoryGiftId);
      if (idx < 0) return sendJson(res, 404, { ok: false, error: 'Ese regalo ya no está en tu inventario.' });

      const recipient = dbState.participants.find(
        (p) => p.id === body.targetParticipantId && !p.banned && isParticipantApproved(p)
      );
      if (!recipient) return sendJson(res, 404, { ok: false, error: 'Participante destino no encontrado.' });

      const stored = owner.inventoryGifts.splice(idx, 1)[0];
      const nowIso = new Date().toISOString();
      const earned = stored.size === 'large' ? 20 : 10;
      const bundleLine = stored.bundledShopItem
        ? `\n🛍️ Incluye artículo de la Tienda aplicado a tu árbol: ${stored.bundledShopItem.icon || '✨'} ${stored.bundledShopItem.name}`
        : '';
      const deliveredGift = {
        id: `gift-inv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        senderId: owner.id,
        sender: owner.name,
        category: 'memory',
        message: `🎁 [Regalo Sorpresa: ${stored.title}]\n${stored.message}${bundleLine}`,
        shape: stored.shape || 'cube',
        material: stored.material || 'glossy',
        color: stored.color || 'sealing_red',
        ribbon: stored.ribbon || 'brass',
        size: stored.size === 'large' ? 'large' : 'small',
        attachments: Array.isArray(stored.attachments) ? stored.attachments : [],
        reactions: {},
        createdAt: nowIso,
      };
      recipient.gifts = recipient.gifts || [];
      recipient.gifts.push(deliveredGift);
      recipient.hearts = (Number(recipient.hearts) || 0) + earned;
      recipient.heartsHistory = recipient.heartsHistory || [];
      recipient.heartsHistory.unshift({
        id: `h-gift-inv-${Date.now()}`,
        delta: earned,
        label: `🎁 Regalo sorpresa recibido (${stored.size === 'large' ? 'grande' : 'pequeño'} · +${earned} ❤️)`,
        createdAt: nowIso,
      });
      if (stored.bundledShopItem) {
        applyBoutiqueEffectToRecipient(recipient, stored.bundledShopItem);
        recipient.heartsHistory.unshift({
          id: `h-gift-inv-shop-${Date.now()}`,
          delta: 0,
          label: `🛍️ ¡El regalo sorpresa trajo ${stored.bundledShopItem.icon || '✨'} ${stored.bundledShopItem.name} directo a tu árbol!`,
          createdAt: nowIso,
        });
      }

      recordChristmasSprintGift(owner, recipient, nowIso);
      notifyAllClients('gift_added', { recipientId: recipient.id, giftId: deliveredGift.id });
      sendJson(res, 200, {
        ok: true,
        deliveredGiftId: deliveredGift.id,
        recipientId: recipient.id,
        recipientName: recipient.name,
        message: `🎁✨ ¡Enviaste "${stored.title}" desde tu inventario al árbol de ${recipient.name}${stored.bundledShopItem ? ' junto con su artículo de la Tienda 🛍️' : ''}!`,
        snapshot: buildSanitizedSnapshot(owner.id),
      });
    } catch (err) {
      sendJson(res, err?.statusCode || 500, { ok: false, error: err?.message || 'Error al enviar regalo del inventario' });
    }
    return;
  }

  // 16E. Persistent Media Upload (Photos, GIFs, Videos, Music up to 15 MB stored in /data/uploads!)
  if (pathname === '/api/upload' && req.method === 'POST') {
    let tempPath = '';
    let writeStream = null;
    try {
      await fsp.mkdir(UPLOADS_DIR, { recursive: true });
      const rawContentType = String(req.headers['content-type'] || '')
        .split(';')[0]
        .trim()
        .toLowerCase();
      let rawName = 'archivo';
      try {
        rawName = decodeURIComponent(String(req.headers['x-file-name'] || 'archivo')).trim() || 'archivo';
      } catch {
        rawName = String(req.headers['x-file-name'] || 'archivo').trim() || 'archivo';
      }
      const cleanOrigName = path.basename(rawName).slice(0, 80) || 'archivo';
      const origExt = path.extname(cleanOrigName).toLowerCase();
      const mappedExt = UPLOAD_MIME_TO_EXT[rawContentType] || '';
      const finalExt = UPLOAD_ALLOWED_EXTS.has(origExt)
        ? origExt
        : UPLOAD_ALLOWED_EXTS.has(mappedExt)
          ? mappedExt
          : '';
      if (!finalExt) {
        return sendJson(res, 400, {
          ok: false,
          error: 'Formato no permitido. Sube fotos (JPG/PNG/WEBP), GIF, videos (MP4/WEBM/MOV) o audios (MP3/WAV/M4A/OGG).',
        });
      }

      const declaredLen = Number(req.headers['content-length'] || 0);
      if (declaredLen > MAX_UPLOAD_BYTES) {
        return sendJson(res, 413, {
          ok: false,
          error: 'El archivo supera el límite de 15 MB. Elige un archivo de máximo 15 MB.',
        });
      }

      const fileId = `up-${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;
      const finalName = `${fileId}${finalExt}`;
      const finalPath = path.join(UPLOADS_DIR, finalName);
      tempPath = `${finalPath}.tmp`;

      let receivedBytes = 0;
      await new Promise((resolve, reject) => {
        writeStream = fs.createWriteStream(tempPath);
        let settled = false;
        const fail = (err) => {
          if (settled) return;
          settled = true;
          try {
            writeStream.destroy();
          } catch {
            // ignore
          }
          reject(err);
        };
        writeStream.on('error', fail);
        req.on('error', fail);
        req.on('aborted', () => fail(Object.assign(new Error('Carga cancelada.'), { statusCode: 499 })));
        req.on('data', (chunk) => {
          receivedBytes += chunk.length;
          if (receivedBytes > MAX_UPLOAD_BYTES) {
            req.pause();
            fail(
              Object.assign(
                new Error('El archivo supera el límite de 15 MB. Elige un archivo de máximo 15 MB.'),
                { statusCode: 413 }
              )
            );
            return;
          }
          if (!writeStream.write(chunk)) {
            req.pause();
            writeStream.once('drain', () => req.resume());
          }
        });
        req.on('end', () => {
          if (settled) return;
          writeStream.end(() => {
            if (!settled) {
              settled = true;
              resolve();
            }
          });
        });
      });

      if (receivedBytes <= 0) {
        await fsp.unlink(tempPath).catch(() => {});
        return sendJson(res, 400, { ok: false, error: 'El archivo está vacío.' });
      }

      await fsp.rename(tempPath, finalPath);
      tempPath = '';

      const mimeType = MIME_TYPES[finalExt] || rawContentType || 'application/octet-stream';
      const kind =
        finalExt === '.gif' || mimeType === 'image/gif'
          ? 'gif'
          : mimeType.startsWith('video/')
            ? 'video'
            : mimeType.startsWith('audio/')
              ? 'music'
              : 'photo';

      sendJson(res, 200, {
        ok: true,
        url: `./uploads/${finalName}`,
        kind,
        name: cleanOrigName,
        mimeType,
        size: receivedBytes,
        maxBytes: MAX_UPLOAD_BYTES,
      });
    } catch (err) {
      if (tempPath) {
        await fsp.unlink(tempPath).catch(() => {});
      }
      sendJson(res, err?.statusCode || 500, {
        ok: false,
        error: err?.message || 'Error al subir archivo (máximo 15 MB).',
      });
    }
    return;
  }

  // 16. Export CSV for Google Drive backup
  if (pathname === '/api/export/usuarios.csv' && req.method === 'GET') {
    res.writeHead(200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="usuarios-registrados.csv"',
      'Cache-Control': 'no-store',
    });
    res.end(buildUsersCsv());
    return;
  }

  sendJson(res, 404, { ok: false, error: 'Endpoint not found' });
}

async function serveUpload(req, res, url) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Method Not Allowed');
    return;
  }

  const fileName = path.basename(decodeURIComponent(url.pathname.slice('/uploads/'.length)));
  if (!fileName || !/^[a-zA-Z0-9._-]+$/.test(fileName)) {
    res.writeHead(400);
    res.end('Invalid upload filename');
    return;
  }
  const filePath = path.join(UPLOADS_DIR, fileName);
  if (!filePath.startsWith(UPLOADS_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  let stat;
  try {
    stat = await fsp.stat(filePath);
    if (!stat.isFile()) throw new Error('Not a file');
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('File Not Found');
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const total = stat.size;
  const rangeHeader = req.headers.range;

  if (rangeHeader && rangeHeader.startsWith('bytes=')) {
    const parts = rangeHeader.replace(/^bytes=/, '').split('-');
    const start = Math.max(0, parseInt(parts[0], 10) || 0);
    const end = parts[1] ? Math.min(total - 1, parseInt(parts[1], 10)) : total - 1;
    if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= total) {
      res.writeHead(416, { 'Content-Range': `bytes */${total}` });
      res.end();
      return;
    }
    const chunkSize = end - start + 1;
    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${total}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': chunkSize,
      'Content-Type': contentType,
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
    });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    const stream = fs.createReadStream(filePath, { start, end });
    stream.on('error', () => {
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
    stream.pipe(res);
    return;
  }

  res.writeHead(200, {
    'Content-Type': contentType,
    'Content-Length': total,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'public, max-age=31536000, immutable',
    'X-Content-Type-Options': 'nosniff',
  });
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  const stream = fs.createReadStream(filePath);
  stream.on('error', () => {
    if (!res.headersSent) res.writeHead(500);
    res.end();
  });
  stream.pipe(res);
}

async function serveStatic(req, res, url) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Method Not Allowed');
    return;
  }

  let decodedPath;
  try {
    decodedPath = decodeURIComponent(url.pathname);
  } catch {
    res.writeHead(400);
    res.end('Bad Request');
    return;
  }

  if (decodedPath === '/' || decodedPath === '') decodedPath = '/index.html';

  const normalized = path.normalize(decodedPath).replace(/^(\.\.[/\\])+/, '');
  let filePath = path.join(DIST_DIR, normalized);
  if (!filePath.startsWith(DIST_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  let stat;
  try {
    stat = await fsp.stat(filePath);
    if (stat.isDirectory()) {
      filePath = path.join(filePath, 'index.html');
      stat = await fsp.stat(filePath);
    }
  } catch {
    filePath = path.join(DIST_DIR, 'index.html');
    try {
      stat = await fsp.stat(filePath);
    } catch {
      res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Build not ready — dist/index.html missing');
      return;
    }
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';

  let cacheControl = 'public, max-age=3600';
  if (filePath.includes(`${path.sep}assets${path.sep}`)) {
    cacheControl = 'public, max-age=31536000, immutable';
  } else if (ext === '.html' || path.basename(filePath) === 'sw.js' || ext === '.webmanifest') {
    cacheControl = 'no-cache, no-store, must-revalidate';
  }

  res.writeHead(200, {
    'Content-Type': contentType,
    'Content-Length': stat.size,
    'Cache-Control': cacheControl,
    'X-Content-Type-Options': 'nosniff',
  });

  if (req.method === 'HEAD') {
    res.end();
    return;
  }

  const stream = fs.createReadStream(filePath);
  stream.on('error', (err) => {
    console.error('[server] Stream error:', err?.message);
    if (!res.headersSent) res.writeHead(500);
    res.end();
  });
  stream.pipe(res);
}

const server = http.createServer(async (req, res) => {
  try {
    applySecurityHeaders(req, res);

    const host = req.headers.host || `localhost:${PORT}`;
    const url = new URL(req.url || '/', `http://${host}`);

    // Block all source map (.map) requests strictly with 404
    if (isBlockedSourceMapPath(url.pathname)) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }

    // Strict CORS allowlist (only mi-arbol-de-navidad.up.railway.app + localhost/127.0.0.1)
    const corsResult = handleStrictCors(req, res, url.pathname);
    if (corsResult.handled) return;

    // Rate limiting on auth, chat, gifts, battle, and protected asset routes
    const rl = checkRateLimit(req, url.pathname);
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSec));
      sendJson(res, 429, {
        ok: false,
        error: `Demasiadas solicitudes. Intenta de nuevo en ${rl.retryAfterSec}s.`,
      });
      return;
    }

    // Protected HMAC-signed 3D Hero/Weapon/Clip & Intro Endpoints (`/api/assets/*`)
    if (url.pathname.startsWith('/api/assets/')) {
      const handled = await handleHeroAssetRoutes(req, res, url, sendJson);
      if (handled) return;
    }

    if (url.pathname.startsWith('/api/')) {
      await handleApi(req, res, url);
      return;
    }
    if (url.pathname.startsWith('/uploads/')) {
      await serveUpload(req, res, url);
      return;
    }
    await serveStatic(req, res, url);
  } catch (err) {
    console.error('[server] Request error:', err?.message || err);
    if (!res.headersSent) {
      sendJson(res, 500, { ok: false, error: 'Internal server error' });
    }
  }
});

server.keepAliveTimeout = 65000;
server.headersTimeout = 66000;

attachArenaWebSocket(server);

await loadInitialDb();

server.listen(PORT, HOST, () => {
  console.log(`[server] Mi Árbol de Navidad realtime server (+ WS Arena) listening on http://${HOST}:${PORT}`);
});

function gracefulShutdown(signal) {
  console.log(`[server] Received ${signal}, draining connections gracefully...`);
  clearInterval(heartbeatTimer);
  for (const res of sseClients) {
    try {
      res.end();
    } catch {
      // ignore
    }
  }
  sseClients.clear();
  server.close(() => {
    persistQueue.finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(0), 8000).unref?.();
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
