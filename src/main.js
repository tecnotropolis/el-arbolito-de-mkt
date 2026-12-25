import './styles/main.css';
import './lords-battle/styles/darkPremiumMoba.css';
import {
  BAUBLE_STYLES,
  BRANCH_PANTONE_PALETTE,
  DEFAULT_TREE_CONFIG,
  GIFT_CATEGORIES,
  GIFT_COLORS,
  GIFT_MATERIALS,
  GIFT_SHAPES,
  GLAZES,
  I18N,
  LIGHT_MODES,
  PUBLIC_REVEAL_ISO,
  RIBBON_COLORS,
  RUG_PANTONE_PALETTE,
  RUG_STYLES,
  TOPPERS,
} from './data/catalog.js';
import { TreeStore } from './services/storage.js';
import { CommunityStore } from './services/communityStore.js';
import {
  AuthStore,
  HeartsStore,
  INACTIVITY_TIMEOUT_MS,
  INACTIVITY_WARNING_MS,
  getGiftHeartValue,
} from './services/authStore.js';
import { SHOP_CATEGORIES, SHOP_ITEMS } from './data/shopCatalog.js';
import {
  GIF_PRESETS,
  MAX_UPLOAD_BYTES,
  MUSIC_PRESETS,
  deleteMediaFile,
  getMediaObjectUrl,
  parseMusicUrl,
  parseVideoUrl,
  sanitizeExternalUrl,
  uploadMediaFile,
} from './services/mediaStore.js';
import { Soundscape } from './audio/soundscape.js';
import { TreeScene } from './scene/TreeScene.js';
import { closeDialogSmoothly, enhanceDialog, initAccessibleValidation, openDialogSmoothly } from './ui/dialogs.js';
import { createChristmasBattleController } from './ui/christmasBattle.js';
import { createGiftMarketController } from './ui/giftMarket.js';

const SHAPE_SVGS = {
  cube: `<svg viewBox="0 0 28 28" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="5" y="9" width="18" height="14" rx="2"/><rect x="4" y="6" width="20" height="4" rx="1"/><line x1="14" y1="6" x2="14" y2="23"/></svg>`,
  tall: `<svg viewBox="0 0 28 28" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="7" y="7" width="14" height="17" rx="2"/><rect x="6" y="4" width="16" height="4" rx="1"/><line x1="14" y1="4" x2="14" y2="24"/></svg>`,
  flat: `<svg viewBox="0 0 28 28" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="13" width="22" height="10" rx="2"/><rect x="2" y="10" width="24" height="4" rx="1"/><line x1="14" y1="10" x2="14" y2="23"/></svg>`,
  hatbox: `<svg viewBox="0 0 28 28" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6"><ellipse cx="14" cy="9" rx="9" ry="3.2"/><path d="M5 9v10c0 1.8 4 3.2 9 3.2s9-1.4 9-3.2V9"/><line x1="14" y1="12" x2="14" y2="22"/></svg>`,
};

const REACTION_EMOJIS = ['❤️', '✨', '🥂', '🎄', '🏆'];

// Application state (starts 100% clean: bare snow tree, 0 gifts, 0 fake participants)
const state = TreeStore.load();
let community = CommunityStore.load();
let currentUser = AuthStore.getSession();
let heartsWallet = HeartsStore.load();
let visitingParticipantId = null; // null = own tree, participant id = visiting another participant's tree
let activeDrawer = null; // 'gift' | 'tree' | 'community' | 'shop' | null
let activeCommunityTab = 'live'; // 'live' (Participantes) | 'requests' (Chat Grupal)
let activeShopCategory = 'all';
let activeAuthTab = 'register';
let activeUnwrappedGiftId = null;
let activeMediaTab = 'photo';
let participantSearchQuery = '';
let toastTimer = null;

// Draft gift while inside the 2-step gift drawer
const giftDraft = {
  size: 'small', // 'small' (10 ❤️) | 'large' (20 ❤️)
  shape: 'cube',
  material: 'matte',
  color: 'ivory',
  ribbon: 'charcoal',
  category: 'gratitude',
  attachments: [],
};

const sound = new Soundscape();

// DOM references
const el = {
  canvas: document.getElementById('tree-canvas'),
  wordmarkText: document.querySelector('#brand-link .wordmark__text'),
  dragHint: document.getElementById('drag-hint'),
  dragHintText: document.getElementById('drag-hint-text'),
  treePanel: document.getElementById('tree-panel'),
  treeTitle: document.getElementById('tree-title'),
  treeSubtitle: document.getElementById('tree-subtitle'),
  giftCount: document.getElementById('gift-count'),
  liveClock: document.getElementById('live-clock'),
  unlockCountdown: document.getElementById('unlock-countdown'),
  giftPills: document.getElementById('gift-pills'),
  btnMagicSparkle: document.getElementById('btn-magic-sparkle'),
  moodCaption: document.getElementById('mood-caption'),
  moodDots: document.querySelectorAll('.mood-dot'),
  toast: document.getElementById('toast'),

  btnHeartsShop: document.getElementById('btn-hearts-shop'),
  heartsBalanceLabel: document.getElementById('hearts-balance-label'),
  btnAccount: document.getElementById('btn-account'),
  accountPillLabel: document.getElementById('account-pill-label'),

  btnLiveCommunity: document.getElementById('btn-live-community'),
  liveCommunityLabel: document.getElementById('live-community-label'),
  liveReqBadge: document.getElementById('live-req-badge'),
  visitingBanner: document.getElementById('visiting-banner'),
  visitingBannerText: document.getElementById('visiting-banner-text'),
  btnVisitingRequest: document.getElementById('btn-visiting-request'),
  btnReturnMyTree: document.getElementById('btn-return-my-tree'),

  communityDrawer: document.getElementById('community-drawer'),
  communityTabs: document.querySelectorAll('[data-community-tab]'),
  tabLiveLabel: document.getElementById('tab-live-label'),
  tabRequestsLabel: document.getElementById('tab-requests-label'),
  communityPanelLive: document.getElementById('community-panel-live'),
  communityPanelRequests: document.getElementById('community-panel-requests'),
  participantSearch: document.getElementById('participant-search'),
  participantsList: document.getElementById('participants-list'),
  swapRequestForm: document.getElementById('swap-request-form'),
  chatAttachGift: document.getElementById('chat-attach-gift'),
  chatGiftPicker: document.getElementById('chat-gift-picker'),
  swapParticipantSelect: document.getElementById('swap-participant-select'),
  swapGiftSelect: document.getElementById('swap-gift-select'),
  swapMessageInput: document.getElementById('swap-message-input'),
  requestsList: document.getElementById('requests-list'),

  shopDrawer: document.getElementById('shop-drawer'),
  shopBalanceValue: document.getElementById('shop-balance-value'),
  shopTargetSelect: document.getElementById('shop-target-select'),
  shopCategories: document.getElementById('shop-categories'),
  shopItemsGrid: document.getElementById('shop-items-grid'),
  shopHistoryList: document.getElementById('shop-history-list'),

  authDialog: document.getElementById('auth-dialog'),
  authTabs: document.querySelectorAll('[data-auth-tab]'),
  authNameField: document.getElementById('auth-name-field'),
  authNameInput: document.getElementById('auth-name'),
  authEmailInput: document.getElementById('auth-email'),
  authPasswordInput: document.getElementById('auth-password'),
  authError: document.getElementById('auth-error'),
  authForm: document.getElementById('auth-form'),
  btnAuthSubmit: document.getElementById('btn-auth-submit'),
  btnAuthLogout: document.getElementById('btn-auth-logout'),

  sizeButtons: document.querySelectorAll('[data-gift-size]'),

  btnAtmosphere: document.getElementById('btn-atmosphere'),
  iconMoon: document.getElementById('icon-moon'),
  iconSun: document.getElementById('icon-sun'),
  btnSnow: document.getElementById('btn-snow'),
  btnSound: document.getElementById('btn-sound'),
  iconSoundOff: document.getElementById('icon-sound-off'),
  iconSoundOn: document.getElementById('icon-sound-on'),
  langSelect: document.getElementById('lang-select'),
  btnHelp: document.getElementById('btn-help'),

  btnLeaveGift: document.getElementById('btn-leave-gift'),
  labelLeaveGift: document.getElementById('label-leave-gift'),
  btnCustomizeTree: document.getElementById('btn-customize-tree'),
  labelCustomizeTree: document.getElementById('label-customize-tree'),
  btnShareTree: document.getElementById('btn-share-tree'),
  labelShareTree: document.getElementById('label-share-tree'),

  // Gift drawer
  giftDrawer: document.getElementById('gift-drawer'),
  giftDrawerEyebrow: document.getElementById('gift-drawer-eyebrow'),
  giftDrawerTitle: document.getElementById('gift-drawer-title'),
  giftDrawerSub: document.getElementById('gift-drawer-sub'),
  giftStep1: document.getElementById('gift-step-1'),
  giftStep2: document.getElementById('gift-step-2'),
  giftFooter1: document.getElementById('gift-footer-step1'),
  giftFooter2: document.getElementById('gift-footer-step2'),
  shapeGrid: document.getElementById('shape-grid'),
  materialGrid: document.getElementById('material-grid'),
  colorSwatches: document.getElementById('color-swatches'),
  ribbonSwatches: document.getElementById('ribbon-swatches'),
  categoryGrid: document.getElementById('category-grid'),
  giftSenderInput: document.getElementById('gift-sender'),
  giftMessageInput: document.getElementById('gift-message'),
  charCounter: document.getElementById('char-counter'),
  btnGiftNext: document.getElementById('btn-gift-next'),
  btnGiftBack: document.getElementById('btn-gift-back'),
  btnGiftSubmit: document.getElementById('btn-gift-submit'),
  mediaTabs: document.querySelectorAll('[data-media-tab]'),
  mediaFileInput: document.getElementById('media-file-input'),
  mediaUploadText: document.getElementById('media-upload-text'),
  mediaUrlInput: document.getElementById('media-url-input'),
  btnAddMediaUrl: document.getElementById('btn-add-media-url'),
  mediaPresets: document.getElementById('media-presets'),
  draftMediaList: document.getElementById('draft-media-list'),

  // Tree drawer
  treeDrawer: document.getElementById('tree-drawer'),
  inputTreeName: document.getElementById('input-tree-name'),
  atmosphereGrid: document.getElementById('atmosphere-grid'),
  branchPantoneGrid: document.getElementById('branch-pantone-grid'),
  branchPantonePreview: document.getElementById('branch-pantone-preview'),
  branchPantoneCode: document.getElementById('branch-pantone-code'),
  branchPantoneName: document.getElementById('branch-pantone-name'),
  inputBranchColor: document.getElementById('input-branch-color'),
  glazeSwatches: document.getElementById('glaze-swatches'),
  rugStyleGrid: document.getElementById('rug-style-grid'),
  rugPantoneStudio: document.getElementById('rug-pantone-studio'),
  rugPantoneGrid: document.getElementById('rug-pantone-grid'),
  rugPantonePreview: document.getElementById('rug-pantone-preview'),
  rugPantoneCode: document.getElementById('rug-pantone-code'),
  rugPantoneName: document.getElementById('rug-pantone-name'),
  inputRugColor: document.getElementById('input-rug-color'),
  trainGrid: document.getElementById('train-grid'),
  trainWagonStatus: document.getElementById('train-wagon-status'),
  housesGrid: document.getElementById('houses-grid'),
  topperGrid: document.getElementById('topper-grid'),
  lightsGrid: document.getElementById('lights-grid'),
  baublesGrid: document.getElementById('baubles-grid'),
  btnTreeSave: document.getElementById('btn-tree-save'),

  btnDayNight: document.getElementById('btn-daynight'),
  daynightIcon: document.getElementById('daynight-icon'),
  daynightLabel: document.getElementById('daynight-label'),
  btnGiftMarket: document.getElementById('btn-gift-market'),
  giftMarketDialog: document.getElementById('gift-market-dialog'),
  megaUpdateBanner: document.getElementById('mega-update-banner'),
  megaUpdateBannerText: document.getElementById('mega-update-banner-text'),
  btnCloseMegaBanner: document.getElementById('btn-close-mega-banner'),
  btnMegaOpenHouses: document.getElementById('btn-mega-open-houses'),
  btnMegaEnablePush: document.getElementById('btn-mega-enable-push'),
  btnMegaOpenMarket: document.getElementById('btn-mega-open-market'),
  btnMegaOpenBattle: document.getElementById('btn-mega-open-battle'),

  // Modals
  unwrapDialog: document.getElementById('unwrap-dialog'),
  unwrapCategory: document.getElementById('unwrap-category'),
  unwrapFromLabel: document.getElementById('unwrap-from-label'),
  unwrapSender: document.getElementById('unwrap-sender'),
  unwrapMessage: document.getElementById('unwrap-message'),
  unwrapMedia: document.getElementById('unwrap-media'),
  unwrapMeta: document.getElementById('unwrap-meta'),
  unwrapReactLabel: document.getElementById('unwrap-react-label'),
  reactionBar: document.getElementById('reaction-bar'),

  shareDialog: document.getElementById('share-dialog'),
  shareUrlDisplay: document.getElementById('share-url-display'),
  btnCopyLink: document.getElementById('btn-copy-link'),

  btnTerms: document.getElementById('btn-terms'),
  termsDialog: document.getElementById('terms-dialog'),
  btnOpenTermsFromAuth: document.getElementById('btn-open-terms-from-auth'),
  authTermsWrap: document.getElementById('auth-terms-wrap'),
  authAcceptTerms: document.getElementById('auth-accept-terms'),
  authAdminCode: document.getElementById('auth-admin-code'),
  chatMentionChips: document.getElementById('chat-mention-chips'),

  btnAdminPanel: document.getElementById('btn-admin-panel'),
  adminDialog: document.getElementById('admin-dialog'),
  adminParticipantsCount: document.getElementById('admin-participants-count'),
  adminParticipantsList: document.getElementById('admin-participants-list'),
  adminGiftsInspector: document.getElementById('admin-gifts-inspector'),
  adminGiftsTitle: document.getElementById('admin-gifts-title'),
  adminGiftsList: document.getElementById('admin-gifts-list'),
  adminChatList: document.getElementById('admin-chat-list'),

  helpDialog: document.getElementById('help-dialog'),
};

function t() {
  return I18N[state.lang] || I18N.es;
}

function isCurrentUserAdmin() {
  return Boolean(currentUser?.role === 'admin' || community.viewerRole === 'admin');
}

function isCurrentUserPending() {
  if (!currentUser || isCurrentUserAdmin()) return false;
  if (community.viewerApprovalStatus === 'pending') return true;
  return currentUser.approvalStatus === 'pending' && community.viewerApprovalStatus !== 'approved';
}

function isCurrentUserApproved() {
  return Boolean(currentUser && !isCurrentUserPending());
}

const PENDING_LOCK_MSG =
  '⏳ Tu cuenta está pendiente de aprobación. Mientras tanto puedes ver los árboles y cajas; en cuanto te aprueben se activará todo automáticamente ✨';

function getRevealTimestamp() {
  return Date.parse(community.revealAt || PUBLIC_REVEAL_ISO);
}

function isPublicRevealOpen() {
  return Boolean(community.isPublicRevealOpen) || Date.now() >= getRevealTimestamp();
}

function getDaysUntilUnlock() {
  const diffMs = getRevealTimestamp() - Date.now();
  return Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
}

function getOwnParticipantRecord() {
  if (!currentUser?.id) return null;
  return community.participants.find((p) => p.id === currentUser.id) || null;
}

function getOtherParticipants() {
  const active = community.participants.filter((p) => !p.banned && p.approvalStatus !== 'pending');
  if (!currentUser?.id) return active;
  return active.filter((p) => p.id !== currentUser.id);
}

function syncOwnStateFromCommunity() {
  if (el.btnAdminPanel) {
    el.btnAdminPanel.hidden = !isCurrentUserAdmin();
  }
  const adminPendingBadge = document.getElementById('admin-pending-badge');
  if (adminPendingBadge) {
    const pCount = isCurrentUserAdmin()
      ? (Number(community.pendingCount) || 0) + (Number(community.pendingResetCount) || 0)
      : 0;
    adminPendingBadge.textContent = String(pCount);
    adminPendingBadge.hidden = pCount === 0;
  }

  if (community.viewerBanned && currentUser) {
    AuthStore.logout();
    currentUser = null;
    visitingParticipantId = null;
    showToast('🛡️ Tu cuenta fue suspendida por el administrador por incumplir las normas de convivencia.', 6500);
    return;
  }

  // Handle real-time approval or rejection transition for pending accounts!
  if (currentUser && !isCurrentUserAdmin()) {
    const wasPending = currentUser.approvalStatus === 'pending';
    if (community.viewerApprovalStatus === 'approved' && wasPending) {
      currentUser.approvalStatus = 'approved';
      AuthStore.saveSession(currentUser);
      sound.playElfDelivery();
      treeScene.triggerMagicWave();
      showToast(
        '🎉 ¡Tu cuenta fue aprobada! Recibiste ❤️ +50 Corazones de bienvenida. Ya puedes decorar tu árbol, usar el Chat Grupal y enviar hasta 20 regalos cada 30 min (sin repetir persona) ✨',
        7500
      );
    } else if (community.viewerApprovalStatus === 'pending') {
      currentUser.approvalStatus = 'pending';
      AuthStore.saveSession(currentUser);
    } else if (wasPending && community.viewerApprovalStatus === 'guest') {
      // Account was rejected & removed by admin
      AuthStore.logout();
      currentUser = null;
      visitingParticipantId = null;
      showToast('Tu solicitud de registro no fue aprobada.', 6000);
      return;
    } else if (
      !wasPending &&
      community.viewerApprovalStatus === 'guest' &&
      community.participants.length > 0 &&
      !getOwnParticipantRecord()
    ) {
      // Recover cleanly from stale local session so user is never trapped in zombie logged-in state
      AuthStore.logout();
      currentUser = null;
      visitingParticipantId = null;
      showToast('🔑 Tu sesión anterior expiró. Toca «Ingresar» con tu correo y clave para continuar.', 5600);
      return;
    }
  }

  const pendingBanner = document.getElementById('pending-approval-banner');
  if (pendingBanner) {
    pendingBanner.hidden = !isCurrentUserPending();
  }

  const me = getOwnParticipantRecord();
  if (!me) return;
  if (me.role && currentUser && currentUser.role !== me.role) {
    currentUser.role = me.role;
    AuthStore.saveSession(currentUser);
  }
  state.tree = {
    ...DEFAULT_TREE_CONFIG,
    ...(me.treeConfig || {}),
    name: me.treeName || `El Arbolito de Navidad de ${me.name}`,
  };
  state.gifts = Array.isArray(me.gifts) ? me.gifts : [];
  TreeStore.save(state);

  if (typeof me.hearts === 'number') {
    const timestamps = Array.isArray(me.giftSentTimestamps)
      ? me.giftSentTimestamps.map((ts) => Number(ts)).filter((ts) => Number.isFinite(ts))
      : [];
    const recentTargets = Array.isArray(me.giftSentRecentTargets) ? me.giftSentRecentTargets : [];
    heartsWallet = {
      balance: me.hearts,
      usedKrampus: Boolean(me.usedKrampus),
      usedSuperKrampus: Boolean(me.usedSuperKrampus),
      giftsSentCount: Number(me.giftsSentCount) || 0,
      giftsSentInHour: Number(me.giftsSentInHour) || timestamps.length,
      giftsRemaining:
        typeof me.giftsRemaining === 'number'
          ? me.giftsRemaining
          : Math.max(0, 20 - timestamps.length),
      giftSentTimestamps: timestamps,
      giftSentRecentTargets: recentTargets,
      nextGiftSlotAt: Number(me.nextGiftSlotAt) || null,
      history: Array.isArray(me.heartsHistory) ? me.heartsHistory : heartsWallet.history,
    };
    HeartsStore.save(heartsWallet);
  }
  updateGiftQuotaBanner();
}

const GIFT_HOURLY_LIMIT = 20;
const GIFT_HOURLY_WINDOW_MS = 30 * 60 * 1000;

function getClientHourlyGiftQuota() {
  const now = Date.now();
  const cutoff = now - GIFT_HOURLY_WINDOW_MS;
  const recent = (Array.isArray(heartsWallet.giftSentTimestamps) ? heartsWallet.giftSentTimestamps : [])
    .map((ts) => Number(ts))
    .filter((ts) => Number.isFinite(ts) && ts > cutoff)
    .sort((a, b) => a - b);
  const remaining = Math.max(0, GIFT_HOURLY_LIMIT - recent.length);
  const nextSlotAt = remaining === 0 && recent.length > 0 ? recent[0] + GIFT_HOURLY_WINDOW_MS : null;
  const waitMs = nextSlotAt ? Math.max(0, nextSlotAt - now) : 0;
  return { remaining, sentInHour: recent.length, nextSlotAt, waitMs };
}

function formatGiftCooldown(waitMs) {
  const totalSec = Math.max(1, Math.ceil(waitMs / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  if (min <= 0) return `${sec}s`;
  return `${min}m ${String(sec).padStart(2, '0')}s`;
}

function updateGiftQuotaBanner() {
  const banner = document.getElementById('gift-quota-banner');
  if (!banner) return;
  if (!currentUser) {
    banner.className = 'gift-quota-banner';
    banner.innerHTML =
      '🎁 Regístrate o ingresa para enviar hasta <strong>20 regalos cada 30 min</strong> (sin repetir persona · Pequeño +10 ❤️ · Grande +20 ❤️)';
    return;
  }
  const { remaining, waitMs } = getClientHourlyGiftQuota();
  const visitor = typeof getActiveParticipant === 'function' ? getActiveParticipant() : null;
  const recentTargets = Array.isArray(heartsWallet.giftSentRecentTargets) ? heartsWallet.giftSentRecentTargets : [];
  if (visitor && visitor.id !== currentUser.id && recentTargets.includes(visitor.id)) {
    banner.className = 'gift-quota-banner gift-quota-banner--empty';
    banner.innerHTML = `⚠️ Ya le enviaste un regalo a <strong>${visitor.name}</strong> en esta media hora. No se puede repetir persona: ¡elige otro árbol! (Te quedan <strong>${remaining}/20</strong>)`;
    return;
  }
  if (remaining <= 0) {
    banner.className = 'gift-quota-banner gift-quota-banner--empty';
    banner.innerHTML = `⏳ Ya enviaste tus <strong>20 de 20</strong> regalos de esta media hora. Próximo regalo disponible en <strong>${formatGiftCooldown(waitMs)}</strong> 🎁`;
  } else {
    banner.className = 'gift-quota-banner';
    banner.innerHTML = `🎁 Te quedan <strong>${remaining} de 20</strong> regalos en esta media hora (sin repetir persona · Pequeño +10 ❤️ · Grande +20 ❤️)`;
  }
}

function showToast(message, duration = 4200) {
  clearTimeout(toastTimer);
  el.toast.textContent = message;
  el.toast.hidden = false;
  toastTimer = setTimeout(() => {
    el.toast.hidden = true;
  }, duration);
}

// Initialize Hybrid Cinematic & 3D Interactive Scene
const worldBackdropEl = document.getElementById('world-backdrop');
const worldSceneImgs = document.querySelectorAll('.world-scene');

function syncWorldBackdrop(atmosphere) {
  const activeId = ['sunset_snow', 'velada', 'nordic', 'aurora'].includes(atmosphere)
    ? atmosphere
    : 'sunset_snow';
  worldSceneImgs.forEach((img) => {
    img.classList.toggle('is-active', img.dataset.world === activeId);
  });
}

const treeScene = new TreeScene(el.canvas, {
  backdropEl: worldBackdropEl,
  onFirstDrag: () => {
    el.dragHint.classList.add('is-hidden');
  },
  onTreeInteract: (part, normY) => {
    if (part === 'topper') {
      sound.playPlaceGift();
      showToast('✨ ¡La estrella iluminó todo el bosque nevado!', 3200);
    } else {
      sound.playTreeNote(normY);
    }
  },
  onElfClick: (spec, quote) => {
    if (!currentUser) {
      showToast('👀 Inicia sesión o regístrate para interactuar. Sin sesión solo puedes ver los árboles y las cajas de regalo.', 4200);
      return;
    }
    sound.playElfDelivery();
    showToast(quote, 4600);
  },
  onGiftClick: (giftId) => {
    if (!currentUser) {
      sound.playRattle();
      treeScene.wiggleGift(giftId);
      openAuthModal('Inicia sesión o regístrate para interactuar. Sin iniciar sesión solo puedes ver los árboles y las cajas de regalo.');
      return;
    }
    if (isCurrentUserPending()) {
      sound.playRattle();
      treeScene.wiggleGift(giftId);
      showToast(PENDING_LOCK_MSG, 5200);
      return;
    }
    const visitor = getActiveParticipant();
    const gifts = visitor ? visitor.gifts : state.gifts;
    const gift = gifts.find((g) => g.id === giftId);
    if (!gift) return;

    // NOBODY (not even the tree owner!) can open gifts on the 3D tree before Dec 24 at 1:00 PM VET!
    if (!isPublicRevealOpen() || gift.isLocked) {
      sound.playRattle();
      treeScene.wiggleGift(gift.id);
      showToast(
        visitor
          ? `🔒 Regalo anónimo de ${visitor.name}. Todos los regalos se abren el 24 de diciembre a la 1:00 PM (Hora de Venezuela), sin revelar remitente. Puedes pedirlo en el Chat Grupal.`
          : '🔒 ¡Aún no se pueden abrir! Ningún participante puede abrir sus regalos hasta el 24 de diciembre a la 1:00 PM (Hora de Venezuela) 🎄',
        5600
      );
      return;
    }

    if (visitor) {
      openGiftCard(gift, { forceAnonymousSender: !isCurrentUserAdmin() });
      return;
    }

    openGiftCard(gift, { forceAnonymousSender: false });
  },
});

async function renderUnwrapMedia(gift) {
  if (!el.unwrapMedia) return;
  sound.stopSong();
  el.unwrapMedia.innerHTML = '';
  const items = Array.isArray(gift.attachments) ? gift.attachments : [];
  if (items.length === 0) {
    el.unwrapMedia.hidden = true;
    return;
  }

  el.unwrapMedia.hidden = false;
  for (const att of items) {
    const card = document.createElement('div');
    card.className = 'unwrap-media__item';

    if (att.kind === 'photo' || att.kind === 'gif') {
      let src = att.url || '';
      if (att.sourceType === 'preset') {
        src = GIF_PRESETS.find((p) => p.id === att.presetId)?.url || '';
      } else if (att.sourceType === 'file' && att.mediaKey) {
        src = (await getMediaObjectUrl(att.mediaKey)) || '';
      }
      if (!src) continue;
      const img = document.createElement('img');
      img.className = 'unwrap-media__img';
      img.src = src;
      img.alt = att.name || 'Recuerdo adjunto';
      img.loading = 'lazy';
      card.appendChild(img);
    } else if (att.kind === 'video') {
      if (att.sourceType === 'file' && att.mediaKey) {
        const src = await getMediaObjectUrl(att.mediaKey);
        if (!src) continue;
        const vid = document.createElement('video');
        vid.className = 'unwrap-media__video';
        vid.src = src;
        vid.controls = true;
        vid.playsInline = true;
        vid.preload = 'metadata';
        card.appendChild(vid);
      } else {
        const parsed = parseVideoUrl(att.url);
        if (!parsed) continue;
        if (parsed.provider === 'youtube' || parsed.provider === 'vimeo') {
          const iframe = document.createElement('iframe');
          iframe.className = 'unwrap-media__embed';
          iframe.src = parsed.embedUrl;
          iframe.title = att.name || 'Video';
          iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture';
          iframe.allowFullscreen = true;
          card.appendChild(iframe);
        } else {
          const vid = document.createElement('video');
          vid.className = 'unwrap-media__video';
          vid.src = parsed.src;
          vid.controls = true;
          vid.playsInline = true;
          card.appendChild(vid);
        }
      }
    } else if (att.kind === 'music') {
      if (att.sourceType === 'preset') {
        const preset = MUSIC_PRESETS.find((p) => p.id === att.presetId) || MUSIC_PRESETS[0];
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'music-box-btn';
        const setPlayingUI = (playing) => {
          btn.innerHTML = `<span>${playing ? '⏸' : '▶'} 🎵 ${preset.label}</span><span class="music-box-btn__sub">${playing ? 'Sonando...' : preset.subtitle}</span>`;
        };
        setPlayingUI(false);
        btn.addEventListener('click', () => {
          if (sound.activeSongId === preset.id) {
            sound.stopSong();
            setPlayingUI(false);
          } else {
            setPlayingUI(true);
            sound.playSong(preset.id, () => setPlayingUI(false));
          }
        });
        card.appendChild(btn);
      } else if (att.sourceType === 'file' && att.mediaKey) {
        const src = await getMediaObjectUrl(att.mediaKey);
        if (!src) continue;
        const wrap = document.createElement('div');
        wrap.className = 'unwrap-media__audio-wrap';
        const title = document.createElement('div');
        title.className = 'unwrap-media__audio-title';
        title.textContent = `🎵 ${att.name || 'Audio adjunto'}`;
        const audio = document.createElement('audio');
        audio.className = 'unwrap-media__audio';
        audio.src = src;
        audio.controls = true;
        wrap.append(title, audio);
        card.appendChild(wrap);
      } else {
        const parsed = parseMusicUrl(att.url);
        if (!parsed) continue;
        if (parsed.provider === 'spotify') {
          const iframe = document.createElement('iframe');
          iframe.className = 'unwrap-media__spotify';
          iframe.src = parsed.embedUrl;
          iframe.allow = 'autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture';
          iframe.loading = 'lazy';
          card.appendChild(iframe);
        } else if (parsed.provider === 'youtube') {
          const iframe = document.createElement('iframe');
          iframe.className = 'unwrap-media__embed';
          iframe.src = parsed.embedUrl;
          iframe.title = att.name || 'Música';
          iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture';
          card.appendChild(iframe);
        } else {
          const wrap = document.createElement('div');
          wrap.className = 'unwrap-media__audio-wrap';
          const title = document.createElement('div');
          title.className = 'unwrap-media__audio-title';
          title.textContent = `🎵 ${att.name || 'Música adjunta'}`;
          const audio = document.createElement('audio');
          audio.className = 'unwrap-media__audio';
          audio.src = parsed.src;
          audio.controls = true;
          wrap.append(title, audio);
          card.appendChild(wrap);
        }
      }
    }

    if (card.childElementCount > 0) {
      el.unwrapMedia.appendChild(card);
    }
  }

  if (el.unwrapMedia.childElementCount === 0) {
    el.unwrapMedia.hidden = true;
  }
}

function openGiftCard(gift, { forceAnonymousSender = false } = {}) {
  activeUnwrappedGiftId = gift.id;
  sound.playUnwrap();
  treeScene.unwrapGift(gift.id);

  const hideSender = forceAnonymousSender || Boolean(gift.senderHidden);
  const cat = GIFT_CATEGORIES.find((c) => c.id === gift.category) || GIFT_CATEGORIES[0];
  if (gift.stolenByKrampus) {
    const kindLabel = gift.stolenBySuperKrampus ? '👑🔥 Súper Krampus' : '😈 Duende Krampus';
    const who = gift.krampusSenderName ? ` enviado por ${gift.krampusSenderName}` : '';
    const fromWho = gift.stolenFromName ? ` (a ${gift.stolenFromName})` : '';
    el.unwrapCategory.textContent = `${kindLabel}${who}${fromWho} · ${cat.icon} ${cat.name[state.lang]}`;
  } else {
    el.unwrapCategory.textContent = `${cat.icon} ${cat.name[state.lang]}`;
  }
  el.unwrapFromLabel.textContent = hideSender ? 'Remitente protegido' : t().openGiftFrom;
  el.unwrapSender.textContent = hideSender ? '🔒 Regalo anónimo' : gift.sender || 'Amigo Secreto';
  el.unwrapMessage.textContent = `“${gift.message || ''}”`;
  el.unwrapReactLabel.textContent = t().reactPrompt;

  const boxColor = GIFT_COLORS.find((c) => c.id === gift.color)?.name[state.lang] || '';
  const boxMat = GIFT_MATERIALS.find((m) => m.id === gift.material)?.name[state.lang] || '';
  const boxShape = GIFT_SHAPES.find((s) => s.id === gift.shape)?.name[state.lang] || '';
  const boxRibbon = RIBBON_COLORS.find((r) => r.id === gift.ribbon)?.name[state.lang] || '';
  el.unwrapMeta.textContent = t().giftSummary(boxColor, boxMat, boxShape, boxRibbon);

  renderUnwrapMedia(gift);
  renderReactionBar(gift);
  setTimeout(() => {
    if (activeUnwrappedGiftId === gift.id && !el.unwrapDialog.open) {
      el.unwrapDialog.showModal();
    }
  }, 220);
}

function renderReactionBar(gift) {
  el.reactionBar.innerHTML = '';
  const reactions = gift.reactions || {};
  REACTION_EMOJIS.forEach((emoji) => {
    const count = reactions[emoji] || 0;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'reaction-btn';
    btn.innerHTML = `<span>${emoji}</span><span class="num">${count}</span>`;
    btn.addEventListener('click', () => {
      if (!currentUser) {
        openAuthModal('Inicia sesión para interactuar con los regalos.');
        return;
      }
      gift.reactions = gift.reactions || {};
      gift.reactions[emoji] = (gift.reactions[emoji] || 0) + 1;
      TreeStore.save(state);
      sound.playSparkle();
      renderReactionBar(gift);
      const targetId = visitingParticipantId || currentUser?.id;
      if (targetId) {
        CommunityStore.reactGift(targetId, gift.id, emoji, currentUser.id).catch(() => {});
      }
    });
    el.reactionBar.appendChild(btn);
  });
}

// Drawer Management
function openDrawer(type) {
  closeDrawers(false);
  activeDrawer = type;
  el.treePanel.classList.add('is-dimmed');

  if (type === 'gift') {
    setGiftStep(1);
    el.giftDrawer.classList.add('is-open');
    el.giftDrawer.setAttribute('aria-hidden', 'false');
    treeScene.updatePreviewGift(giftDraft);
    treeScene.setDrawerState(true, true);
  } else if (type === 'tree') {
    el.treeDrawer.classList.add('is-open');
    el.treeDrawer.setAttribute('aria-hidden', 'false');
    treeScene.setDrawerState(true, false);
  } else if (type === 'community') {
    participantSearchQuery = '';
    if (el.participantSearch) {
      el.participantSearch.value = '';
      el.participantSearch.setAttribute('readonly', '');
    }
    const clearSearchBtn = document.getElementById('btn-clear-participant-search');
    if (clearSearchBtn) clearSearchBtn.hidden = true;
    renderCommunityUI();
    el.communityDrawer.classList.add('is-open');
    el.communityDrawer.setAttribute('aria-hidden', 'false');
    el.btnLiveCommunity?.setAttribute('aria-expanded', 'true');
    treeScene.setDrawerState(true, false);
  } else if (type === 'shop') {
    renderShopUI();
    el.shopDrawer.classList.add('is-open');
    el.shopDrawer.setAttribute('aria-hidden', 'false');
    el.btnHeartsShop?.setAttribute('aria-expanded', 'true');
    treeScene.setDrawerState(true, false);
  }
}

function closeDrawers(restoreStage = true) {
  activeDrawer = null;
  el.giftDrawer.classList.remove('is-open');
  el.giftDrawer.setAttribute('aria-hidden', 'true');
  el.treeDrawer.classList.remove('is-open');
  el.treeDrawer.setAttribute('aria-hidden', 'true');
  el.communityDrawer?.classList.remove('is-open');
  el.communityDrawer?.setAttribute('aria-hidden', 'true');
  el.btnLiveCommunity?.setAttribute('aria-expanded', 'false');
  el.shopDrawer?.classList.remove('is-open');
  el.shopDrawer?.setAttribute('aria-hidden', 'true');
  el.btnHeartsShop?.setAttribute('aria-expanded', 'false');

  if (restoreStage) {
    el.treePanel.classList.remove('is-dimmed');
    treeScene.setDrawerState(false, false);
  }
}

function setGiftStep(step) {
  const dict = t();
  if (step === 1) {
    el.giftStep1.hidden = false;
    el.giftStep2.hidden = true;
    el.giftFooter1.hidden = false;
    el.giftFooter2.hidden = true;
    el.giftDrawerEyebrow.textContent = state.lang === 'en' ? 'Step 1 of 2' : state.lang === 'pt' ? 'Passo 1 de 2' : 'Paso 1 de 2';
    el.giftDrawerTitle.textContent = dict.step1Title;
    el.giftDrawerSub.textContent =
      state.lang === 'en'
        ? 'Pick how your 3D gift box will look under the tree.'
        : state.lang === 'pt'
          ? 'Escolha o visual da sua caixa 3D sob a árvore.'
          : 'Elige cómo lucirá tu caja 3D bajo el árbol.';
  } else {
    el.giftStep1.hidden = true;
    el.giftStep2.hidden = false;
    el.giftFooter1.hidden = true;
    el.giftFooter2.hidden = false;
    el.giftDrawerEyebrow.textContent = state.lang === 'en' ? 'Step 2 of 2' : state.lang === 'pt' ? 'Passo 2 de 2' : 'Paso 2 de 2';
    el.giftDrawerTitle.textContent = dict.step2Title;
    const c = GIFT_COLORS.find((x) => x.id === giftDraft.color)?.name[state.lang] || '';
    const m = GIFT_MATERIALS.find((x) => x.id === giftDraft.material)?.name[state.lang] || '';
    const s = GIFT_SHAPES.find((x) => x.id === giftDraft.shape)?.name[state.lang] || '';
    const r = RIBBON_COLORS.find((x) => x.id === giftDraft.ribbon)?.name[state.lang] || '';
    el.giftDrawerSub.textContent = dict.giftSummary(c, m, s, r);
    el.giftSenderInput.focus();
  }
}

// Render interactive pickers
function renderGiftPickers() {
  const lang = state.lang;

  // Shapes
  el.shapeGrid.innerHTML = '';
  GIFT_SHAPES.forEach((s) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'option-card';
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-checked', String(giftDraft.shape === s.id));
    btn.innerHTML = `<span class="option-card__icon">${SHAPE_SVGS[s.id]}</span><span class="option-card__title">${s.name[lang]}</span>`;
    btn.addEventListener('click', () => {
      giftDraft.shape = s.id;
      sound.playSoftClick();
      renderGiftPickers();
      treeScene.updatePreviewGift(giftDraft);
    });
    el.shapeGrid.appendChild(btn);
  });

  // Materials
  el.materialGrid.innerHTML = '';
  GIFT_MATERIALS.forEach((m) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'option-card';
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-checked', String(giftDraft.material === m.id));
    btn.innerHTML = `<span class="option-card__title">${m.name[lang]}</span><span class="option-card__desc">${m.desc[lang]}</span>`;
    btn.addEventListener('click', () => {
      giftDraft.material = m.id;
      sound.playSoftClick();
      renderGiftPickers();
      treeScene.updatePreviewGift(giftDraft);
    });
    el.materialGrid.appendChild(btn);
  });

  // Box Colors
  el.colorSwatches.innerHTML = '';
  GIFT_COLORS.forEach((c) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'swatch';
    btn.style.backgroundColor = c.hex;
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-label', c.name[lang]);
    btn.title = c.name[lang];
    btn.setAttribute('aria-checked', String(giftDraft.color === c.id));
    btn.addEventListener('click', () => {
      giftDraft.color = c.id;
      sound.playSoftClick();
      renderGiftPickers();
      treeScene.updatePreviewGift(giftDraft);
    });
    el.colorSwatches.appendChild(btn);
  });

  // Ribbon Colors
  el.ribbonSwatches.innerHTML = '';
  RIBBON_COLORS.forEach((r) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'swatch';
    btn.style.backgroundColor = r.hex;
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-label', r.name[lang]);
    btn.title = r.name[lang];
    btn.setAttribute('aria-checked', String(giftDraft.ribbon === r.id));
    btn.addEventListener('click', () => {
      giftDraft.ribbon = r.id;
      sound.playSoftClick();
      renderGiftPickers();
      treeScene.updatePreviewGift(giftDraft);
    });
    el.ribbonSwatches.appendChild(btn);
  });

  // Categories
  el.categoryGrid.innerHTML = '';
  GIFT_CATEGORIES.forEach((cat) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'chip';
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-checked', String(giftDraft.category === cat.id));
    btn.innerHTML = `<span>${cat.icon}</span><span>${cat.name[lang]}</span>`;
    btn.addEventListener('click', () => {
      giftDraft.category = cat.id;
      sound.playSoftClick();
      renderGiftPickers();
    });
    el.categoryGrid.appendChild(btn);
  });
}

function renderTreePickers() {
  const lang = state.lang;
  const dict = t();

  // 4 Distinct 3D Winter Worlds
  el.atmosphereGrid.innerHTML = '';
  el.atmosphereGrid.className = 'card-grid card-grid--2';
  const worldOptions =
    lang === 'en'
      ? [
          { id: 'sunset_snow', icon: '🌸', label: 'Snowy Sunset' },
          { id: 'velada', icon: '🕯️', label: 'Golden Hearth' },
          { id: 'nordic', icon: '☀️', label: 'Nordic Forest' },
          { id: 'aurora', icon: '🌌', label: 'Northern Lights' },
        ]
      : lang === 'pt'
        ? [
            { id: 'sunset_snow', icon: '🌸', label: 'Pôr do Sol Nevado' },
            { id: 'velada', icon: '🕯️', label: 'Noite Dourada' },
            { id: 'nordic', icon: '☀️', label: 'Bosque Nórdico' },
            { id: 'aurora', icon: '🌌', label: 'Aurora Boreal' },
          ]
        : [
            { id: 'sunset_snow', icon: '🌸', label: 'Atardecer nevado' },
            { id: 'velada', icon: '🕯️', label: 'Velada dorada' },
            { id: 'nordic', icon: '☀️', label: 'Bosque nórdico' },
            { id: 'aurora', icon: '🌌', label: 'Aurora boreal' },
          ];

  worldOptions.forEach((atm) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'option-card';
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-checked', String(state.tree.atmosphere === atm.id));
    btn.innerHTML = `<span class="option-card__icon">${atm.icon}</span><span class="option-card__title">${atm.label}</span>`;
    btn.addEventListener('click', () => {
      state.tree.atmosphere = atm.id;
      applyThemeAndTree();
    });
    el.atmosphereGrid.appendChild(btn);
  });

  // Pantone Branch Color Studio
  const currentBranchHex = String(state.tree.branchColor || '#244d3b').toLowerCase();
  const matchedBranch = BRANCH_PANTONE_PALETTE.find((p) => p.hex.toLowerCase() === currentBranchHex);
  if (el.branchPantonePreview) el.branchPantonePreview.style.backgroundColor = currentBranchHex;
  if (el.branchPantoneCode) el.branchPantoneCode.textContent = matchedBranch ? matchedBranch.code : 'PANTONE CUSTOM';
  if (el.branchPantoneName) {
    el.branchPantoneName.textContent = `${matchedBranch ? matchedBranch.name : 'Color Personalizado'} · ${currentBranchHex.toUpperCase()}`;
  }
  if (el.inputBranchColor) {
    el.inputBranchColor.value = /^#[0-9a-f]{6}$/i.test(currentBranchHex) ? currentBranchHex : '#244d3b';
    el.inputBranchColor.oninput = (ev) => {
      state.tree.branchColor = String(ev.target.value || '#244d3b').toLowerCase();
      applyThemeAndTree();
    };
  }
  if (el.branchPantoneGrid) {
    el.branchPantoneGrid.innerHTML = '';
    BRANCH_PANTONE_PALETTE.forEach((swatch) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pantone-chip';
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-checked', String(currentBranchHex === swatch.hex.toLowerCase()));
      btn.setAttribute('aria-label', `${swatch.name} ${swatch.code}`);
      btn.innerHTML = `
        <span class="pantone-chip__color" style="background-color:${swatch.hex}"></span>
        <span class="pantone-chip__label">
          <span class="pantone-chip__code">${swatch.code}</span>
          <span class="pantone-chip__name">${swatch.name}</span>
        </span>
      `;
      btn.addEventListener('click', () => {
        state.tree.branchColor = swatch.hex.toLowerCase();
        applyThemeAndTree();
      });
      el.branchPantoneGrid.appendChild(btn);
    });
  }

  // Glazes
  el.glazeSwatches.innerHTML = '';
  GLAZES.forEach((g) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'swatch';
    btn.style.backgroundColor = g.hex;
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-label', g.name[lang]);
    btn.title = g.name[lang];
    btn.setAttribute('aria-checked', String(state.tree.glaze === g.id));
    btn.addEventListener('click', () => {
      state.tree.glaze = g.id;
      applyThemeAndTree();
    });
    el.glazeSwatches.appendChild(btn);
  });

  // 4 Rug Models + Pantone Rug Color Studio
  const activeRugStyle = state.tree.rugStyle || 'none';
  if (el.rugStyleGrid) {
    el.rugStyleGrid.innerHTML = '';
    RUG_STYLES.forEach((rug) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'option-card';
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-checked', String(activeRugStyle === rug.id));
      btn.innerHTML = `<span class="option-card__icon">${rug.icon}</span><span class="option-card__title">${rug.name[lang] || rug.name.es}</span><span class="option-card__desc">${rug.desc[lang] || rug.desc.es}</span>`;
      btn.addEventListener('click', () => {
        state.tree.rugStyle = rug.id;
        applyThemeAndTree();
      });
      el.rugStyleGrid.appendChild(btn);
    });
  }
  if (el.rugPantoneStudio) {
    el.rugPantoneStudio.hidden = activeRugStyle === 'none';
  }
  const currentRugHex = String(state.tree.rugColor || '#9a272b').toLowerCase();
  const matchedRug = RUG_PANTONE_PALETTE.find((p) => p.hex.toLowerCase() === currentRugHex);
  if (el.rugPantonePreview) el.rugPantonePreview.style.backgroundColor = currentRugHex;
  if (el.rugPantoneCode) el.rugPantoneCode.textContent = matchedRug ? matchedRug.code : 'PANTONE CUSTOM';
  if (el.rugPantoneName) {
    el.rugPantoneName.textContent = `${matchedRug ? matchedRug.name : 'Color Personalizado'} · ${currentRugHex.toUpperCase()}`;
  }
  if (el.inputRugColor) {
    el.inputRugColor.value = /^#[0-9a-f]{6}$/i.test(currentRugHex) ? currentRugHex : '#9a272b';
    el.inputRugColor.oninput = (ev) => {
      state.tree.rugColor = String(ev.target.value || '#9a272b').toLowerCase();
      applyThemeAndTree();
    };
  }
  if (el.rugPantoneGrid) {
    el.rugPantoneGrid.innerHTML = '';
    RUG_PANTONE_PALETTE.forEach((swatch) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pantone-chip';
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-checked', String(currentRugHex === swatch.hex.toLowerCase()));
      btn.setAttribute('aria-label', `Alfombra ${swatch.name} ${swatch.code}`);
      btn.innerHTML = `
        <span class="pantone-chip__color" style="background-color:${swatch.hex}"></span>
        <span class="pantone-chip__label">
          <span class="pantone-chip__code">${swatch.code}</span>
          <span class="pantone-chip__name">${swatch.name}</span>
        </span>
      `;
      btn.addEventListener('click', () => {
        state.tree.rugColor = swatch.hex.toLowerCase();
        applyThemeAndTree();
      });
      el.rugPantoneGrid.appendChild(btn);
    });
  }

  // 3D Christmas Train on Circular Rails (Locomotive + 1 starter wagon + up to 5 extra Boutique wagons)
  const trainOn = Boolean(state.tree.trainEnabled);
  const extraWagons = Math.max(0, Math.min(5, Number(state.tree.extraTrainWagons) || 0));
  if (el.trainGrid) {
    el.trainGrid.innerHTML = '';
    [
      { enabled: false, icon: '✕', title: 'Sin tren', desc: 'Solo nieve y regalos' },
      { enabled: true, icon: '🚂', title: 'Tren sobre rieles', desc: `Locomotora + ${1 + extraWagons} ${1 + extraWagons === 1 ? 'vagón' : 'vagones'}` },
    ].forEach((opt) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'option-card';
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-checked', String(trainOn === opt.enabled));
      btn.innerHTML = `<span class="option-card__icon">${opt.icon}</span><span class="option-card__title">${opt.title}</span><span class="option-card__desc">${opt.desc}</span>`;
      btn.addEventListener('click', () => {
        state.tree.trainEnabled = opt.enabled;
        applyThemeAndTree();
      });
      el.trainGrid.appendChild(btn);
    });
  }
  if (el.trainWagonStatus) {
    el.trainWagonStatus.textContent =
      extraWagons > 0
        ? `🚂 Tienes la locomotora líder + 1 vagón inicial + ${extraWagons}/5 vagones extra comprados en la Boutique ❤️.`
        : '🚂 Incluye locomotora líder + 1 vagón inicial. Compra hasta 5 vagones extra en la Boutique de Corazones ❤️.';
  }

  // 3D Realistic Background Houses (toggle active if owned, or buy directly via Boutique ❤️)
  if (el.housesGrid) {
    el.housesGrid.innerHTML = '';
    const myRecForHouses = getOwnParticipantRecord();
    const ownedHousesSet = new Set(Array.isArray(myRecForHouses?.ownedHouses) ? myRecForHouses.ownedHouses : []);
    const activeHouses = Array.isArray(state.tree.houses) ? state.tree.houses : [];
    activeHouses.forEach((h) => ownedHousesSet.add(h));

    const houseShopItems = SHOP_ITEMS.filter((it) => it.category === 'houses');
    houseShopItems.forEach((item) => {
      const houseId = item.effect?.value;
      const isOwned = ownedHousesSet.has(houseId);
      const isActive = activeHouses.includes(houseId);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `option-card option-card--house${!isOwned ? ' option-card--for-sale' : ''}`;
      btn.setAttribute('aria-pressed', String(isActive));
      const badgeHtml = isActive
        ? `<span class="option-card__tag option-card__tag--active">🏡 Activa</span>`
        : isOwned
          ? `<span class="option-card__tag option-card__tag--owned">✓ Tuya · Poner</span>`
          : `<span class="option-card__tag option-card__tag--price">❤️ ${item.price}</span>`;
      btn.innerHTML = `
        <img class="house-opt-thumb" src="${item.thumb}" alt="" loading="lazy" />
        <span class="option-card__title">${item.name.replace(' 3D', '')}</span>
        ${badgeHtml}
      `;
      btn.addEventListener('click', () => {
        sound.playSoftClick();
        if (isOwned) {
          const cur = Array.isArray(state.tree.houses) ? [...state.tree.houses] : [];
          const idx = cur.indexOf(houseId);
          if (idx >= 0) cur.splice(idx, 1);
          else cur.push(houseId);
          state.tree.houses = cur;
          applyThemeAndTree();
          renderTreePickers();
          return;
        }
        redeemShopItem(item);
      });
      el.housesGrid.appendChild(btn);
    });
  }

  // Toppers (Estrellas 3D — a la venta tanto en la Tienda ❤️ como directamente aquí en Decorar!)
  el.topperGrid.innerHTML = '';
  const myRecForToppers = getOwnParticipantRecord();
  const ownedToppersSet = new Set(Array.isArray(myRecForToppers?.ownedToppers) ? myRecForToppers.ownedToppers : []);
  if (state.tree.topper && state.tree.topper !== 'none') ownedToppersSet.add(state.tree.topper);

  TOPPERS.forEach((top) => {
    const isFree = !top.price || top.price <= 0;
    const isOwned = isFree || ownedToppersSet.has(top.id);
    const isActive = state.tree.topper === top.id;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `option-card option-card--star${!isOwned ? ' option-card--for-sale' : ''}`;
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-checked', String(isActive));
    const badgeHtml = isFree
      ? `<span class="option-card__tag">Gratis</span>`
      : isActive
        ? `<span class="option-card__tag option-card__tag--active">★ Activa</span>`
        : isOwned
          ? `<span class="option-card__tag option-card__tag--owned">✓ Tuya</span>`
          : `<span class="option-card__tag option-card__tag--price">❤️ ${top.price}</span>`;
    btn.innerHTML = `
      <span class="option-card__icon">${top.icon}</span>
      <span class="option-card__title">${top.name[lang]}</span>
      ${badgeHtml}
    `;
    btn.addEventListener('click', () => {
      if (isOwned) {
        sound.playSoftClick();
        state.tree.topper = top.id;
        applyThemeAndTree();
        renderTreePickers();
        return;
      }
      const shopItem = SHOP_ITEMS.find((it) => it.id === top.shopId || (it.effect?.type === 'topper' && it.effect?.value === top.id));
      if (shopItem) {
        sound.playSoftClick();
        redeemShopItem(shopItem);
      }
    });
    el.topperGrid.appendChild(btn);
  });

  // Lights
  el.lightsGrid.innerHTML = '';
  LIGHT_MODES.forEach((l) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'option-card';
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-checked', String(state.tree.lights === l.id));
    btn.innerHTML = `<span class="option-card__title">${l.name[lang]}</span><span class="option-card__desc">${l.desc[lang]}</span>`;
    btn.addEventListener('click', () => {
      state.tree.lights = l.id;
      applyThemeAndTree();
    });
    el.lightsGrid.appendChild(btn);
  });

  // Baubles
  el.baublesGrid.innerHTML = '';
  BAUBLE_STYLES.forEach((b) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'option-card';
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-checked', String(state.tree.baubles === b.id));
    btn.innerHTML = `<span class="option-card__title">${b.name[lang]}</span><span class="option-card__desc">${b.desc[lang]}</span>`;
    btn.addEventListener('click', () => {
      state.tree.baubles = b.id;
      applyThemeAndTree();
    });
    el.baublesGrid.appendChild(btn);
  });

  if (el.inputTreeName) el.inputTreeName.value = state.tree.name;
}

function updateMoodBar() {
  const labelsByLang = {
    es: {
      sunset_snow: 'Atardecer nevado',
      velada: 'Velada dorada',
      nordic: 'Bosque nórdico',
      aurora: 'Aurora boreal',
    },
    en: {
      sunset_snow: 'Snowy Sunset',
      velada: 'Golden Hearth',
      nordic: 'Nordic Forest',
      aurora: 'Northern Lights',
    },
    pt: {
      sunset_snow: 'Pôr do Sol Nevado',
      velada: 'Noite Dourada',
      nordic: 'Bosque Nórdico',
      aurora: 'Aurora Boreal',
    },
  };
  const labels = labelsByLang[state.lang] || labelsByLang.es;
  if (el.moodCaption) {
    el.moodCaption.textContent = labels[state.tree.atmosphere] || labels.sunset_snow;
  }
  el.moodDots.forEach((dot) => {
    const active = dot.dataset.mood === state.tree.atmosphere;
    dot.setAttribute('aria-checked', String(active));
  });
}

function updateLiveClock() {
  if (!el.liveClock) return;
  if (isPublicRevealOpen()) {
    el.liveClock.textContent = '✦ 24 dic · Abierto';
    return;
  }
  const diff = Math.max(0, getRevealTimestamp() - Date.now());
  const d = Math.floor(diff / (1000 * 60 * 60 * 24));
  const h = Math.floor((diff / (1000 * 60 * 60)) % 24);
  const m = Math.floor((diff / (1000 * 60)) % 60);
  el.liveClock.textContent = `${d}d ${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m`;
}

function renderGiftPills() {
  if (!el.giftPills) return;
  el.giftPills.innerHTML = '';
  const visitor = getActiveParticipant();
  const gifts = visitor ? visitor.gifts : state.gifts;
  const unlockedNow = isPublicRevealOpen();

  gifts.forEach((gift, idx) => {
    const colorHex = GIFT_COLORS.find((c) => c.id === gift.color)?.hex || '#e6c786';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'gift-pill';

    const isGiftLocked = !unlockedNow || Boolean(gift.isLocked);
    // STRICT ANONYMITY + DEC 24 1:00 PM LOCK:
    // Nobody sees sender names before Dec 24 1:00 PM; after that ONLY the tree owner sees real senders!
    const isOwnerUnlocked = !visitor && Boolean(currentUser) && !isGiftLocked;
    const labelText = isOwnerUnlocked
      ? (gift.sender || `Regalo #${idx + 1}`).split('·')[0].trim()
      : `Regalo #${gift.anonymousIndex || idx + 1}`;
    const hasMedia = !isGiftLocked && Array.isArray(gift.attachments) && gift.attachments.length > 0;

    btn.title = isGiftLocked
      ? `🔒 Regalo #${idx + 1} (cerrado hasta el 24 dic · 1:00 PM VET)`
      : visitor
        ? `🎁 Regalo #${idx + 1} (ver contenido · remitente anónimo)`
        : hasMedia
          ? `${gift.sender || labelText} · Incluye multimedia`
          : gift.sender || labelText;

    const badge = isGiftLocked
      ? '<span class="gift-pill__media-dot" aria-hidden="true">🔒</span>'
      : visitor
        ? '<span class="gift-pill__media-dot" aria-hidden="true">🎁</span>'
        : hasMedia
          ? '<span class="gift-pill__media-dot" aria-hidden="true">♪</span>'
          : '';

    btn.innerHTML = `<span class="gift-pill__dot" style="background:${colorHex}"></span><span></span>${badge}`;
    btn.querySelectorAll('span')[1].textContent = labelText;

    btn.addEventListener('mouseenter', () => {
      treeScene.highlightGift(gift.id);
      treeScene.focusGift(gift.id);
    });
    btn.addEventListener('mouseleave', () => {
      treeScene.highlightGift(null);
    });
    btn.addEventListener('click', () => {
      treeScene.focusGift(gift.id);
      if (!currentUser) {
        sound.playRattle();
        treeScene.wiggleGift(gift.id);
        showToast('👀 Sin iniciar sesión solo puedes ver los árboles y las cajas de regalo. Inicia sesión para interactuar.', 4800);
        return;
      }
      if (isCurrentUserPending()) {
        sound.playRattle();
        treeScene.wiggleGift(gift.id);
        showToast(PENDING_LOCK_MSG, 5200);
        return;
      }
      if (isGiftLocked) {
        sound.playRattle();
        treeScene.wiggleGift(gift.id);
        showToast(
          visitor
            ? `🔒 Regalo anónimo de ${visitor.name}. Todos los regalos se abren el 24 de diciembre a la 1:00 PM (Hora de Venezuela), sin revelar quién lo envió. Puedes pedirlo en el Chat Grupal.`
            : '🔒 ¡Aún no se pueden abrir! Ningún participante puede abrir sus regalos hasta el 24 de diciembre a la 1:00 PM (Hora de Venezuela) 🎄',
          5600
        );
        return;
      }
      if (visitor) {
        openGiftCard(gift, { forceAnonymousSender: !isCurrentUserAdmin() });
        return;
      }
      openGiftCard(gift, { forceAnonymousSender: false });
    });

    el.giftPills.appendChild(btn);
  });
}

function applyThemeAndTree({ persistRemote = false } = {}) {
  sound.playSoftClick();
  const activeTree = getDisplayedTree();
  document.documentElement.dataset.atmosphere = activeTree.atmosphere;
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    const colors = {
      sunset_snow: '#8b7fa8',
      velada: '#2a140f',
      nordic: '#ece4d8',
      aurora: '#0e1e36',
    };
    metaTheme.setAttribute('content', colors[activeTree.atmosphere] || '#8b7fa8');
  }
  const isLight = activeTree.atmosphere === 'nordic';
  el.iconMoon.toggleAttribute('hidden', isLight);
  el.iconSun.toggleAttribute('hidden', !isLight);
  el.btnSnow.setAttribute('aria-pressed', String(Boolean(activeTree.snowEnabled)));

  syncWorldBackdrop(activeTree.atmosphere);
  treeScene.updateTree(activeTree);
  renderTreePickers();
  updateMoodBar();
  if (!visitingParticipantId) {
    TreeStore.save(state);
    if (persistRemote && currentUser?.id) {
      CommunityStore.saveTree(currentUser.id, state.tree, state.tree.name).catch(() => {});
    }
  }
}

function getOwnerPublicTreeName() {
  if (currentUser?.name) {
    return state.tree.name || `El Arbolito de Navidad de ${currentUser.name}`;
  }
  return 'Mi Árbol de Navidad';
}

function updateCopyAndSummary() {
  const dict = t();
  const visitor = getActiveParticipant();
  const displayedTree = getDisplayedTree();
  const displayedGifts = visitor ? visitor.gifts : state.gifts;
  const ownerPublicName = getOwnerPublicTreeName();

  document.documentElement.lang = state.lang;
  document.title = visitor ? `${visitor.treeName} · 3D` : `${ownerPublicName} · 3D`;

  el.langSelect.value = state.lang;
  el.treeTitle.textContent = visitor ? visitor.treeName : 'Mi Árbol de Navidad';
  el.treeSubtitle.textContent = visitor
    ? `${visitor.name} · Árbol de participante`
    : currentUser?.name
      ? `${ownerPublicName} · Edición 2026`
      : 'Regístrate para decorar tu árbol y recibir 50 ❤️ de bienvenida';

  if (el.wordmarkText) {
    el.wordmarkText.textContent = visitor ? visitor.treeName : 'Mi Árbol de Navidad';
  }
  if (el.accountPillLabel) {
    el.accountPillLabel.textContent = currentUser?.name ? currentUser.name : 'Ingresar';
  }
  const btnTopbarLogout = document.getElementById('btn-topbar-logout');
  if (btnTopbarLogout) {
    btnTopbarLogout.hidden = !currentUser;
  }
  if (el.heartsBalanceLabel) {
    el.heartsBalanceLabel.textContent = String(currentUser ? heartsWallet.balance : 0);
  }

  el.giftCount.textContent = dict.giftsCount(displayedGifts.length);
  updateLiveClock();

  if (visitor) {
    el.unlockCountdown.textContent = !currentUser
      ? `👀 Viendo ${visitor.treeName} (${displayedGifts.length} cajas de regalo) · Inicia sesión para interactuar o usar el Chat Grupal.`
      : isPublicRevealOpen()
        ? `🎁 Apertura navideña activa · Puedes ver el contenido de los regalos de ${visitor.name} (remitente siempre anónimo).`
        : `🔒 Regalos secretos de ${visitor.name} · Todos se abren el 24 dic · 1:00 PM (Hora de Venezuela), sin mostrar remitente.`;
  } else if (!currentUser) {
    el.unlockCountdown.textContent =
      '👀 Modo solo lectura · Sin iniciar sesión solo puedes ver los árboles y las cajas de regalo. Ingresa para participar.';
  } else {
    el.unlockCountdown.textContent = isPublicRevealOpen()
      ? '🎄 ¡Feliz Navidad! Toca cualquiera de tus regalos (solo tú sabes quién los envió).'
      : '🔒 Todos los regalos están sellados hasta el 24 dic · 1:00 PM (Hora de Venezuela).';
  }

  el.dragHintText.textContent = dict.dragHint;
  el.labelLeaveGift.textContent = visitor ? `Dejar regalo a ${visitor.name}` : dict.leaveGift;
  el.labelCustomizeTree.textContent = currentUser ? dict.customizeTree : 'Decorar';
  el.labelShareTree.textContent = dict.shareTree;

  if (el.btnCustomizeTree) {
    el.btnCustomizeTree.hidden = Boolean(visitor);
  }
  if (el.btnVisitingAsk) {
    el.btnVisitingAsk.hidden = !isCurrentUserApproved();
  }
  if (el.visitingBanner) {
    el.visitingBanner.hidden = !visitor;
    if (visitor && el.visitingBannerText) {
      el.visitingBannerText.textContent = isPublicRevealOpen()
        ? `Viendo ${visitor.treeName} · ${displayedGifts.length} regalos (remitentes anónimos)`
        : `Viendo ${visitor.treeName} · ${displayedGifts.length} regalos (cerrados hasta 24 dic · 1:00 PM VET)`;
    }
  }

  const exploreLabel = document.getElementById('label-explore-gifts');
  const magicBtnLabel = document.getElementById('label-magic-btn');
  if (exploreLabel) {
    exploreLabel.textContent =
      state.lang === 'en' ? 'Explore gifts' : state.lang === 'pt' ? 'Explorar presentes' : 'Explorar regalos';
  }
  if (magicBtnLabel) {
    magicBtnLabel.textContent =
      state.lang === 'en' ? 'Magic' : state.lang === 'pt' ? 'Magia' : 'Magia';
  }

  document.getElementById('legend-shape').textContent = dict.shape;
  document.getElementById('legend-material').textContent = dict.material;
  document.getElementById('legend-color').textContent = dict.color;
  document.getElementById('legend-ribbon').textContent = dict.ribbon;
  document.getElementById('label-sender').textContent = dict.yourName;
  document.getElementById('sender-hint').textContent = 'Solo el dueño del árbol podrá saber quién lo envió el 24 dic · 1:00 PM (anónimo para los demás).';
  el.giftSenderInput.placeholder = currentUser?.name || dict.yourNamePlaceholder;
  document.getElementById('legend-category').textContent = dict.category;
  document.getElementById('label-message').textContent = dict.yourMessage;
  document.getElementById('message-hint').textContent = 'Sellado para todos hasta el 24 de diciembre · 1:00 PM (Hora de Venezuela).';
  el.giftMessageInput.placeholder = dict.yourMessagePlaceholder;
  el.btnGiftNext.textContent = `${dict.nextMessage} →`;
  el.btnGiftBack.textContent = `← ${dict.backBox}`;
  el.btnGiftSubmit.textContent = `${dict.submitGift} ✨`;

  document.getElementById('tree-drawer-title').textContent = dict.treeCustomizerTitle;
  document.getElementById('tree-drawer-sub').textContent = dict.treeCustomizerSub;
  document.getElementById('label-tree-name').textContent = dict.treeNameLabel;
  document.getElementById('legend-atmosphere').textContent = dict.treeAtmosphere;
  document.getElementById('legend-glaze').textContent = dict.treeGlaze;
  document.getElementById('legend-topper').textContent = dict.treeTopper;
  document.getElementById('legend-lights').textContent = dict.treeLights;
  document.getElementById('legend-baubles').textContent = dict.treeBaubles;
  el.btnTreeSave.textContent = `${dict.saveTree} ✨`;

  el.btnCopyLink.textContent = dict.copyLink;

  renderGiftPickers();
  renderTreePickers();
  renderGiftPills();
  renderTreeGarrisonPanel();
  updateMoodBar();
}

function computeParticipantMight(b) {
  const army = b?.army || {};
  const def = b?.defenses || {};
  return (
    (Number(army.siege_troops) || 0) * 40 +
    (Number(army.poop_elves) || 0) * 50 +
    (Number(army.medieval_planes) || 0) * 160 +
    (Number(army.fire_dragons) || 0) * 260 +
    (Number(def.anti_air) || 0) * 180 +
    (Number(def.ground_defense) || 0) * 200
  );
}

let defenseBannerTimer = null;

function formatDestroyedTroopsList(lostMap) {
  if (!lostMap) return '';
  const parts = [];
  if (lostMap.siege_troops) parts.push(`${lostMap.siege_troops} ⚔️ Tropas de Asedio`);
  if (lostMap.poop_elves) parts.push(`${lostMap.poop_elves} 💩 Duendes Lanzapopó`);
  if (lostMap.medieval_planes) parts.push(`${lostMap.medieval_planes} ✈️ Aviones Medievales`);
  if (lostMap.fire_dragons) parts.push(`${lostMap.fire_dragons} 🐉 Dragones Lanzallamas`);
  return parts.join(' · ');
}

function showDefenseAlertBanner(battleRecord, { isDrill = false } = {}) {
  const banner = document.getElementById('defense-alert-banner');
  if (!banner) return;
  clearTimeout(defenseBannerTimer);

  const destroyedText = formatDestroyedTroopsList(battleRecord?.attackerLost);
  const attackerName = battleRecord?.attackerName || 'Enemigo';
  const hpAfter = typeof battleRecord?.defenderHpAfter === 'number' ? battleRecord.defenderHpAfter : 100;
  const isStripped = Boolean(battleRecord?.treeStripped);
  const defWon = !battleRecord?.attackerWon;

  banner.className = `defense-alert-banner ${isStripped ? 'is-critical' : defWon || isDrill ? 'is-victory' : 'is-warning'}`;
  const headline = isDrill
    ? '🎯 ¡SIMULACRO DE AUTODEFENSA 3D ACTIVO!'
    : isStripped
      ? `💥 ¡ALERTA DE ASEDIO! ${attackerName} llevó tu muralla a 0% HP`
      : destroyedText
        ? `🛡️ ¡TU MECANISMO DE AUTODEFENSA DESTRUYÓ LAS TROPAS DE ${attackerName.toUpperCase()}!`
        : `🛡️ ¡AUTODEFENSA ACTIVADA ANTE EL ATAQUE DE ${attackerName.toUpperCase()}!`;

  const detail = isDrill
    ? 'Tus torretas Antiaéreas 🎯 y Bastiones Terrestres 🏰 están interceptando objetivos enemigos en 3D en tiempo real.'
    : isStripped
      ? `${destroyedText ? `Tus defensas destruyeron: ${destroyedText}. ` : ''}Tu árbol perdió sus personalizaciones, ¡pero todos tus regalos siguen intactos! 🎁`
      : destroyedText
        ? `Bajas enemigas abatidas: ${destroyedText} · Muralla: ${hpAfter}% HP${defWon ? ' · +10 ❤️ Bono Defensa' : ''}`
        : `Tus sistemas repelieron el ataque de ${attackerName} · Muralla: ${hpAfter}% HP${defWon ? ' · +10 ❤️ Bono Defensa' : ''}`;

  banner.innerHTML = `
    <span class="defense-alert-banner__shield" aria-hidden="true">${isStripped ? '💥' : '🛡️'}</span>
    <div class="defense-alert-banner__copy">
      <strong>${headline}</strong>
      <span>${detail}</span>
    </div>
    <button type="button" class="defense-alert-banner__close" aria-label="Cerrar alerta">✕</button>
  `;
  banner.hidden = false;
  banner.querySelector('.defense-alert-banner__close')?.addEventListener('click', () => {
    banner.hidden = true;
    clearTimeout(defenseBannerTimer);
  });
  defenseBannerTimer = setTimeout(() => {
    banner.hidden = true;
  }, 9000);
}

function renderTreeGarrisonPanel() {
  const panel = document.getElementById('tree-garrison-panel');
  const banner = document.getElementById('defense-alert-banner');
  const visitor = getActiveParticipant();
  const targetParticipant = visitor || getOwnParticipantRecord();

  // Keep battle troops & self-defense turrets exclusively inside Battle Mode!
  treeScene.updateBattleGarrison(null);
  if (panel) {
    panel.hidden = true;
    panel.innerHTML = '';
  }

  // If the viewed kingdom was destroyed (0% HP), set the 3D tree ABLAZE and make all 3D elves cry!
  const hp = typeof targetParticipant?.battle?.territoryHp === 'number' ? targetParticipant.battle.territoryHp : 100;
  const isDestroyed = Boolean(targetParticipant && hp <= 0);
  treeScene.setTreeDestroyed(isDestroyed);

  if (!banner) return;
  if (!isDestroyed) {
    banner.hidden = true;
    banner.innerHTML = '';
    return;
  }

  const isOwn = !visitor && Boolean(currentUser?.id && targetParticipant?.id === currentUser.id);
  const attacker = targetParticipant.battle?.conqueredBy?.name;
  banner.className = `defense-alert-banner is-critical${visitor ? ' is-below-visiting' : ''}`;
  banner.innerHTML = `
    <span class="defense-alert-banner__shield" aria-hidden="true">🔥</span>
    <div class="defense-alert-banner__copy">
      <strong>🔥😭 ${isOwn ? '¡TU ÁRBOL ESTÁ EN LLAMAS!' : `¡EL ÁRBOL DE ${targetParticipant.name.toUpperCase()} ESTÁ EN LLAMAS!`}</strong>
      <span>${attacker ? `Destruido en batalla por ${attacker} (0% HP) · ` : 'Territorio destruido (0% HP) · '}Los duendes están llorando por los adornos (sus regalos siguen intactos 🎁).</span>
    </div>
    ${
      isOwn
        ? `<button type="button" class="garrison-btn garrison-btn--repair" id="btn-extinguish-tree" style="flex:0 0 auto;white-space:nowrap">🧯 Apagar (10 ❤️)</button>`
        : `<button type="button" class="defense-alert-banner__close" id="btn-dismiss-fire-banner" aria-label="Ocultar aviso">✕</button>`
    }
  `;
  banner.hidden = false;

  banner.querySelector('#btn-dismiss-fire-banner')?.addEventListener('click', () => {
    banner.hidden = true;
  });

  banner.querySelector('#btn-extinguish-tree')?.addEventListener('click', async () => {
    if (!currentUser?.id) return;
    sound.playSoftClick();
    try {
      const res = await CommunityStore.repairTerritory(currentUser.id);
      if (!res?.ok) {
        showToast(res?.error || 'Necesitas 10 ❤️ para apagar el fuego y reconstruir tu muralla.', 4000);
        return;
      }
      if (res.snapshot) applyLiveSnapshot(res.snapshot);
      sound.playSparkle();
      treeScene.triggerMagicWave();
      showToast('🧯✨ ¡Fuego apagado y muralla reconstruida al 100%! Tus duendes volvieron a sonreír 🎄', 4800);
    } catch {
      showToast('Error de red al apagar el fuego.', 3800);
    }
  });
}

// Keep live countdown fresh every 30s & gift hourly quota banner live every 5s when open
setInterval(updateLiveClock, 30000);
setInterval(() => {
  if (currentUser && activeDrawer === 'gift') {
    updateGiftQuotaBanner();
  }
}, 5000);

// Event Listeners (strict read-only guest & pending-approval mode: only view trees & gift boxes!)
const GUEST_LOCK_MSG =
  'Inicia sesión o regístrate para participar. Sin iniciar sesión solo puedes ver los árboles de Navidad y las cajas de regalo.';

function ensureApprovedOrNotify(guestMsg = GUEST_LOCK_MSG) {
  if (!currentUser) {
    openAuthModal(guestMsg);
    return false;
  }
  if (isCurrentUserPending()) {
    showToast(PENDING_LOCK_MSG, 5200);
    return false;
  }
  return true;
}

el.btnMagicSparkle?.addEventListener('click', () => {
  if (!ensureApprovedOrNotify(GUEST_LOCK_MSG)) return;
  treeScene.triggerMagicWave();
  sound.playPlaceGift();
});

document.getElementById('btn-summon-elf')?.addEventListener('click', () => {
  if (!ensureApprovedOrNotify(GUEST_LOCK_MSG)) return;
  treeScene.summonElfVisit();
  sound.playElfDelivery();
  showToast('🎅 ¡Un duende salió a saludar entre la nieve! ✨', 3400);
});

el.moodDots.forEach((dot) => {
  dot.addEventListener('click', () => {
    const mood = dot.dataset.mood;
    if (!mood) return;
    if (!ensureApprovedOrNotify(GUEST_LOCK_MSG)) return;
    state.tree.atmosphere = mood;
    applyThemeAndTree({ persistRemote: true });
  });
});

el.btnLeaveGift.addEventListener('click', () => {
  sound.playSoftClick();
  if (
    !ensureApprovedOrNotify(
      'Inicia sesión o regístrate para enviar hasta 20 regalos cada 30 min (sin repetir persona). Sin sesión solo puedes ver los árboles y cajas de regalo.'
    )
  ) {
    return;
  }
  updateGiftQuotaBanner();
  const activeTarget = getActiveParticipant();
  if (!activeTarget || activeTarget.id === currentUser.id) {
    const others = getOtherParticipants();
    if (others.length === 0) {
      showToast('🎁 Aún no hay otros compañeros aprobados para enviarles un regalo. ¡Pronto se unirán más!', 4600);
      return;
    }
    showToast('🎁 Elige primero el árbol de un compañero en "Participantes" para dejarle tu regalo.', 4800);
    openDrawer('community');
    return;
  }
  if (currentUser?.name && !el.giftSenderInput.value) {
    el.giftSenderInput.value = currentUser.name;
  }
  openDrawer('gift');
});

el.btnCustomizeTree.addEventListener('click', () => {
  sound.playSoftClick();
  if (!ensureApprovedOrNotify('Inicia sesión o regístrate para decorar tu árbol y recibir 50 ❤️ de bienvenida.')) {
    return;
  }
  openDrawer('tree');
});

el.btnShareTree.addEventListener('click', () => {
  sound.playSoftClick();
  if (!ensureApprovedOrNotify(GUEST_LOCK_MSG)) return;
  const shareUrl = `${window.location.origin}/?tree=${encodeURIComponent(currentUser.id)}`;
  el.shareUrlDisplay.textContent = shareUrl;
  el.shareDialog.showModal();
});

el.btnHelp.addEventListener('click', () => {
  sound.playSoftClick();
  el.helpDialog.showModal();
});

document.querySelectorAll('[data-close-drawer]').forEach((btn) => {
  btn.addEventListener('click', () => {
    sound.playSoftClick();
    closeDrawers(true);
  });
});

document.querySelectorAll('[data-close-dialog]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const dialog = btn.closest('dialog');
    closeDialogSmoothly(dialog);
  });
});

// Close drawer with Escape
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && activeDrawer && !document.querySelector('dialog[open]')) {
    closeDrawers(true);
  }
});

// Top bar toggles
el.btnAtmosphere.addEventListener('click', () => {
  if (
    !ensureApprovedOrNotify(
      'Sin iniciar sesión solo puedes ver los árboles y las cajas de regalo. Regístrate o ingresa para personalizar y participar.'
    )
  ) {
    return;
  }
  const order = ['sunset_snow', 'velada', 'nordic', 'aurora'];
  const idx = order.indexOf(state.tree.atmosphere);
  state.tree.atmosphere = order[(idx + 1) % order.length];
  applyThemeAndTree({ persistRemote: true });
});

el.btnSnow.addEventListener('click', () => {
  state.tree.snowEnabled = !state.tree.snowEnabled;
  treeScene.setAtmosphere(state.tree.atmosphere, state.tree.snowEnabled);
  el.btnSnow.setAttribute('aria-pressed', String(state.tree.snowEnabled));
  sound.playSoftClick();
  TreeStore.save(state);
});

el.btnSound.addEventListener('click', () => {
  const on = sound.toggle();
  el.btnSound.setAttribute('aria-pressed', String(on));
  el.iconSoundOff.toggleAttribute('hidden', on);
  el.iconSoundOn.toggleAttribute('hidden', !on);
});

el.langSelect.addEventListener('change', (e) => {
  state.lang = e.target.value;
  TreeStore.save(state);
  updateCopyAndSummary();
});

// Multimedia composer (Foto, GIF, Video, Música)
const MEDIA_TAB_META = {
  photo: {
    icon: '📷',
    accept: 'image/jpeg,image/png,image/webp,image/avif,image/heic,image/*',
    uploadLabel: 'Subir foto desde tu dispositivo (hasta 15 MB)',
    placeholder: 'O pega un enlace de imagen (https://...)',
  },
  gif: {
    icon: '✨',
    accept: 'image/gif,image/webp',
    uploadLabel: 'Subir GIF animado (hasta 15 MB)',
    placeholder: 'O pega un enlace de GIF (https://...)',
  },
  video: {
    icon: '🎬',
    accept: 'video/mp4,video/webm,video/quicktime,video/*',
    uploadLabel: 'Subir video .mp4/.mov/.webm (hasta 15 MB)',
    placeholder: 'O pega un enlace de YouTube, Vimeo o MP4...',
  },
  music: {
    icon: '🎵',
    accept: 'audio/mpeg,audio/wav,audio/ogg,audio/mp4,audio/aac,audio/x-m4a,audio/*',
    uploadLabel: 'Subir canción o audio (hasta 15 MB)',
    placeholder: 'O pega un enlace de Spotify, YouTube o MP3...',
  },
};

function renderDraftAttachments() {
  if (!el.draftMediaList) return;
  el.draftMediaList.innerHTML = '';
  if (giftDraft.attachments.length === 0) {
    el.draftMediaList.hidden = true;
    return;
  }
  el.draftMediaList.hidden = false;
  giftDraft.attachments.forEach((att) => {
    const icon = MEDIA_TAB_META[att.kind]?.icon || '📎';
    const chip = document.createElement('span');
    chip.className = 'draft-media-chip';
    chip.innerHTML = `<span>${icon}</span><span class="draft-media-chip__name"></span><button type="button" class="draft-media-chip__remove" aria-label="Quitar adjunto">✕</button>`;
    chip.querySelector('.draft-media-chip__name').textContent = att.name || 'Adjunto';
    chip.querySelector('.draft-media-chip__remove').addEventListener('click', () => {
      giftDraft.attachments = giftDraft.attachments.filter((x) => x.id !== att.id);
      if (att.mediaKey) deleteMediaFile(att.mediaKey);
      sound.playSoftClick();
      renderDraftAttachments();
    });
    el.draftMediaList.appendChild(chip);
  });
}

function renderMediaComposer() {
  const cfg = MEDIA_TAB_META[activeMediaTab] || MEDIA_TAB_META.photo;
  el.mediaTabs.forEach((tab) => {
    tab.setAttribute('aria-selected', String(tab.dataset.mediaTab === activeMediaTab));
  });
  if (el.mediaFileInput) el.mediaFileInput.accept = cfg.accept;
  if (el.mediaUploadText) el.mediaUploadText.textContent = cfg.uploadLabel;
  if (el.mediaUrlInput) el.mediaUrlInput.placeholder = cfg.placeholder;

  if (!el.mediaPresets) return;
  el.mediaPresets.innerHTML = '';

  if (activeMediaTab === 'gif') {
    el.mediaPresets.hidden = false;
    GIF_PRESETS.forEach((preset) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'media-preset-btn';
      btn.textContent = preset.label;
      btn.addEventListener('click', () => {
        if (giftDraft.attachments.length >= 6) {
          showToast('Máximo 6 archivos adjuntos por regalo.', 3200);
          return;
        }
        giftDraft.attachments.push({
          id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          kind: 'gif',
          sourceType: 'preset',
          presetId: preset.id,
          name: preset.label,
        });
        sound.playSoftClick();
        renderDraftAttachments();
      });
      el.mediaPresets.appendChild(btn);
    });
  } else if (activeMediaTab === 'music') {
    el.mediaPresets.hidden = false;
    MUSIC_PRESETS.forEach((preset) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'media-preset-btn';
      btn.textContent = `🎵 ${preset.label}`;
      btn.addEventListener('click', () => {
        if (giftDraft.attachments.length >= 6) {
          showToast('Máximo 6 archivos adjuntos por regalo.', 3200);
          return;
        }
        giftDraft.attachments.push({
          id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          kind: 'music',
          sourceType: 'preset',
          presetId: preset.id,
          name: preset.label,
        });
        sound.playSoftClick();
        renderDraftAttachments();
      });
      el.mediaPresets.appendChild(btn);
    });
  } else {
    el.mediaPresets.hidden = true;
  }
}

el.mediaTabs.forEach((tab) => {
  tab.addEventListener('click', () => {
    activeMediaTab = tab.dataset.mediaTab || 'photo';
    sound.playSoftClick();
    renderMediaComposer();
  });
});

el.mediaFileInput?.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  if (giftDraft.attachments.length >= 6) {
    showToast('Máximo 6 archivos adjuntos por regalo.', 3200);
    return;
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    const mb = (file.size / (1024 * 1024)).toFixed(1);
    showToast(`El archivo pesa ${mb} MB y supera el límite de 15 MB. Elige uno de hasta 15 MB.`, 4400);
    return;
  }
  const prevLabel = el.mediaUploadText?.textContent || '';
  if (el.mediaUploadText) el.mediaUploadText.textContent = '⏳ Subiendo archivo...';
  try {
    const uploaded = await uploadMediaFile(file);
    const detectedKind =
      uploaded.kind ||
      (activeMediaTab === 'gif' || file.type === 'image/gif'
        ? 'gif'
        : file.type.startsWith('video/')
          ? 'video'
          : file.type.startsWith('audio/')
            ? 'music'
            : 'photo');

    giftDraft.attachments.push({
      id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      kind: detectedKind,
      sourceType: 'url',
      url: uploaded.url,
      mimeType: uploaded.mimeType || file.type || '',
      name: (uploaded.name || file.name || 'archivo').slice(0, 60),
    });
    sound.playSparkle();
    renderDraftAttachments();
    showToast(`✅ Archivo "${(uploaded.name || file.name).slice(0, 32)}" subido listo para el regalo ✨`, 3400);
  } catch (err) {
    showToast(err?.message || 'No se pudo subir el archivo (máximo 15 MB).', 4400);
  } finally {
    if (el.mediaUploadText) el.mediaUploadText.textContent = prevLabel || (MEDIA_TAB_META[activeMediaTab]?.uploadLabel ?? '');
  }
});

function addMediaFromUrl() {
  if (!el.mediaUrlInput) return;
  const raw = el.mediaUrlInput.value.trim();
  if (!raw) return;
  if (giftDraft.attachments.length >= 6) {
    showToast('Máximo 6 archivos adjuntos por regalo.', 3200);
    return;
  }
  const cleanUrl = sanitizeExternalUrl(raw);
  if (!cleanUrl) {
    showToast('Ingresa un enlace válido que empiece con https://', 3500);
    return;
  }
  let label = cleanUrl;
  try {
    const u = new URL(cleanUrl);
    label = `${u.hostname.replace(/^www\./, '')}${u.pathname.slice(0, 18)}`;
  } catch {
    // keep raw
  }

  giftDraft.attachments.push({
    id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    kind: activeMediaTab,
    sourceType: 'url',
    url: cleanUrl,
    name: label,
  });
  el.mediaUrlInput.value = '';
  sound.playSparkle();
  renderDraftAttachments();
}

el.btnAddMediaUrl?.addEventListener('click', addMediaFromUrl);
el.mediaUrlInput?.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    addMediaFromUrl();
  }
});

// Gift 2-step flow
el.btnGiftNext.addEventListener('click', () => {
  sound.playSoftClick();
  setGiftStep(2);
  renderMediaComposer();
  renderDraftAttachments();
});

el.btnGiftBack.addEventListener('click', () => {
  sound.playSoftClick();
  setGiftStep(1);
});

el.giftMessageInput.addEventListener('input', () => {
  el.charCounter.textContent = `${el.giftMessageInput.value.length}/400`;
});

el.sizeButtons?.forEach((btn) => {
  btn.addEventListener('click', () => {
    const sz = btn.dataset.giftSize === 'large' ? 'large' : 'small';
    giftDraft.size = sz;
    el.sizeButtons.forEach((b) => b.setAttribute('aria-checked', String(b.dataset.giftSize === sz)));
    sound.playSoftClick();
    treeScene.updatePreviewGift(giftDraft);
  });
});

el.btnGiftSubmit.addEventListener('click', async () => {
  if (!el.giftStep2.reportValidity()) return;

  if (!currentUser?.id) {
    openAuthModal('Regístrate o ingresa primero para enviar hasta 20 regalos cada 30 min (sin repetir persona).');
    return;
  }

  const quota = getClientHourlyGiftQuota();
  if (quota.remaining <= 0) {
    showToast(
      `⏳ Ya enviaste tus 20 regalos de esta media hora (20/20). Podrás enviar otro en ${formatGiftCooldown(quota.waitMs)} 🎁`,
      5200
    );
    updateGiftQuotaBanner();
    return;
  }

  const visitor = getActiveParticipant();
  const targetId = visitor ? visitor.id : currentUser.id;
  const recentTargets = Array.isArray(heartsWallet.giftSentRecentTargets) ? heartsWallet.giftSentRecentTargets : [];
  if (visitor && visitor.id !== currentUser.id && recentTargets.includes(visitor.id)) {
    showToast(
      `🎁 Ya le enviaste un regalo a ${visitor.name} en esta media hora. No puedes repetir a la misma persona: ¡elige a otro participante!`,
      5200
    );
    updateGiftQuotaBanner();
    return;
  }

  const newGift = {
    id: `gift-${Date.now()}`,
    sender: el.giftSenderInput.value.trim() || currentUser.name,
    size: giftDraft.size || 'small',
    category: giftDraft.category,
    message: el.giftMessageInput.value.trim(),
    shape: giftDraft.shape,
    material: giftDraft.material,
    color: giftDraft.color,
    ribbon: giftDraft.ribbon,
    attachments: [...giftDraft.attachments],
  };

  el.btnGiftSubmit.disabled = true;
  try {
    const res = await CommunityStore.sendGift(targetId, newGift, currentUser.id, currentUser.id);
    if (!res?.ok) {
      showToast(res?.error || 'No se pudo dejar el regalo. Intenta de nuevo.', 4600);
      return;
    }

    if (res.snapshot) {
      applyLiveSnapshot(res.snapshot, { animateNewGiftId: res.giftId || newGift.id });
    }

    giftDraft.attachments = [];
    renderDraftAttachments();
    el.giftStep2.reset();
    el.charCounter.textContent = '0/400';
    closeDrawers(true);

    sound.playElfDelivery();
    const earned = res.earnedHearts || getGiftHeartValue(newGift);
    const left = typeof res.giftsRemaining === 'number' ? res.giftsRemaining : Math.max(0, quota.remaining - 1);
    if (res.sprintGiftRes?.awarded) {
      showToast(
        `🎉🎁🔥 ¡RETO COMPLETADO! Enviaste 20 regalos hoy (Puesto #${res.sprintGiftRes.rank}/10) y ganaste +${res.sprintGiftRes.reward} ❤️ Corazones ✨`,
        7600
      );
    } else {
      showToast(
        visitor
          ? `🎅 ¡Un duende dejó tu regalo en ${visitor.treeName}! ${visitor.name} ganó +${earned} ❤️ · Te quedan ${left}/20 regalos esta media hora ✨`
          : `🎅 ¡Un duende colocó tu regalo (+${earned} ❤️)! Te quedan ${left}/20 regalos esta media hora ✨`,
        5400
      );
    }
  } catch {
    showToast('Error de conexión al enviar tu regalo. Intenta nuevamente.', 4000);
  } finally {
    el.btnGiftSubmit.disabled = false;
  }
});

// ============================================================================
// Participantes (Buscador en vivo), Visita de Árboles y Chat Grupal Solo Texto
// ============================================================================
function getInitials(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '🎄';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

function getAvatarGradient(name = '') {
  const palettes = [
    'linear-gradient(135deg,#f6d6c8,#c97f86)',
    'linear-gradient(135deg,#cde0f5,#6282a8)',
    'linear-gradient(135deg,#d6ecd9,#4e8468)',
    'linear-gradient(135deg,#f3e2bc,#c89c54)',
    'linear-gradient(135deg,#dfd3f5,#7f69a8)',
  ];
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) % palettes.length;
  return palettes[Math.abs(hash) % palettes.length];
}

function getActiveParticipant() {
  if (!visitingParticipantId) return null;
  return community.participants.find((p) => p.id === visitingParticipantId && !p.banned) || null;
}

function getDisplayedTree() {
  const visitor = getActiveParticipant();
  if (visitor) {
    return {
      ...DEFAULT_TREE_CONFIG,
      ...(visitor.treeConfig || {}),
      name: visitor.treeName || `El Arbolito de Navidad de ${visitor.name}`,
    };
  }
  return state.tree;
}

function switchToTreeView(participantId) {
  visitingParticipantId = participantId && participantId !== currentUser?.id ? participantId : null;
  const visitor = getActiveParticipant();
  const activeTree = getDisplayedTree();
  const activeGifts = visitor ? visitor.gifts : state.gifts;

  closeDrawers(true);
  sound.playSparkle();

  document.documentElement.dataset.atmosphere = activeTree.atmosphere;
  const isLight = activeTree.atmosphere === 'nordic';
  el.iconMoon.toggleAttribute('hidden', isLight);
  el.iconSun.toggleAttribute('hidden', !isLight);
  el.btnSnow.setAttribute('aria-pressed', String(Boolean(activeTree.snowEnabled)));

  syncWorldBackdrop(activeTree.atmosphere);
  treeScene.updateTree(activeTree);
  treeScene.updateGifts(activeGifts);
  updateCopyAndSummary();
  renderCommunityUI();

  if (visitor) {
    showToast(
      isCurrentUserAdmin()
        ? `🛡️ Viendo ${visitor.treeName} en modo Administrador (${activeGifts.length} regalos visibles).`
        : isPublicRevealOpen()
          ? `🎄 Visitando ${visitor.treeName} (${activeGifts.length} regalos · contenidos abiertos, remitentes anónimos).`
          : `🎄 Visitando ${visitor.treeName} (${activeGifts.length} regalos cerrados hasta el 24 dic · 1:00 PM VET).`,
      4800
    );
  } else {
    showToast('✨ Volviste a Mi Árbol de Navidad.', 3000);
  }
}

function setCommunityTab(tabId) {
  activeCommunityTab = tabId === 'requests' ? 'requests' : 'live';
  el.communityTabs.forEach((btn) => {
    btn.setAttribute('aria-selected', String(btn.dataset.communityTab === activeCommunityTab));
  });
  if (el.communityPanelLive) el.communityPanelLive.hidden = activeCommunityTab !== 'live';
  if (el.communityPanelRequests) el.communityPanelRequests.hidden = activeCommunityTab !== 'requests';
}

function populateSwapGiftOptions(participantId, preselectGiftId = null) {
  if (!el.swapGiftSelect) return;
  const others = getOtherParticipants();
  const part = others.find((p) => p.id === participantId) || others[0];
  el.swapGiftSelect.innerHTML = '';
  if (!part || !part.gifts || part.gifts.length === 0) {
    const emptyOpt = document.createElement('option');
    emptyOpt.value = '';
    emptyOpt.textContent = 'Este árbol aún no tiene regalos';
    el.swapGiftSelect.appendChild(emptyOpt);
    return;
  }

  // STRICT ANONYMITY: NEVER show gift.sender in the Group Chat gift selector!
  part.gifts.forEach((g, idx) => {
    const opt = document.createElement('option');
    opt.value = g.id;
    const sizeLabel = g.size === 'large' ? 'Grande' : 'Pequeño';
    opt.textContent = `🎁 Regalo #${g.anonymousIndex || idx + 1} (${sizeLabel} · 🔒 Anónimo)`;
    el.swapGiftSelect.appendChild(opt);
  });

  if (preselectGiftId && part.gifts.some((g) => g.id === preselectGiftId)) {
    el.swapGiftSelect.value = preselectGiftId;
  }
}

function populateSwapSelectors(preselectParticipantId = null, preselectGiftId = null) {
  if (!el.swapParticipantSelect) return;
  const others = getOtherParticipants();
  const prevVal = preselectParticipantId || el.swapParticipantSelect.value;
  el.swapParticipantSelect.innerHTML = '';
  if (others.length === 0) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = 'Aún no hay otros participantes';
    el.swapParticipantSelect.appendChild(opt);
    populateSwapGiftOptions('');
    return;
  }
  others.forEach((p) => {
    const opt = document.createElement('option');
    opt.value = p.id;
    opt.textContent = `${p.name} (${p.gifts.length} regalos)`;
    el.swapParticipantSelect.appendChild(opt);
  });
  if (prevVal && others.some((p) => p.id === prevVal)) {
    el.swapParticipantSelect.value = prevVal;
  }
  populateSwapGiftOptions(el.swapParticipantSelect.value, preselectGiftId);
}

function openRequestFor(participantId, giftId = null) {
  openDrawer('community');
  setCommunityTab('requests');
  if (el.chatAttachGift) {
    el.chatAttachGift.checked = true;
    if (el.chatGiftPicker) el.chatGiftPicker.hidden = false;
  }
  populateSwapSelectors(participantId, giftId);
  const part = community.participants.find((p) => p.id === participantId);
  if (part && el.swapMessageInput && !el.swapMessageInput.value.trim()) {
    el.swapMessageInput.value = `¡Hola @${part.name}! ¿Me regalarías este obsequio misterioso de tu árbol? 🎁✨ `;
  }
  el.swapMessageInput?.focus();
}

function renderMentionChips() {
  if (!el.chatMentionChips) return;
  el.chatMentionChips.innerHTML = '';
  const active = community.participants.filter((p) => !p.banned);
  if (active.length === 0) return;

  active.slice(0, 18).forEach((p) => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'chat-mention-chip';
    chip.textContent = `@${p.name}`;
    chip.title = `Etiquetar a ${p.name} en el mensaje`;
    chip.addEventListener('click', () => {
      if (!el.swapMessageInput) return;
      const cur = el.swapMessageInput.value;
      const sep = cur.length > 0 && !/\s$/.test(cur) ? ' ' : '';
      el.swapMessageInput.value = `${cur}${sep}@${p.name} `;
      el.swapMessageInput.focus();
      sound.playSoftClick();
    });
    el.chatMentionChips.appendChild(chip);
  });
}

function appendTextWithMentions(container, text) {
  container.textContent = '';
  const regex = /(@[A-Za-zÀ-ÿ0-9_.-]+(?:\s+[A-Za-zÀ-ÿ0-9_.-]+)?)/g;
  const activeNames = community.participants.filter((p) => !p.banned).map((p) => p.name.toLowerCase());
  const parts = String(text || '').split(/(@[^\s,.;:!?]+)/g);
  parts.forEach((segment) => {
    if (segment.startsWith('@') && segment.length > 1) {
      const candidate = segment.slice(1).toLowerCase();
      const matched = activeNames.some((n) => n === candidate || n.startsWith(candidate));
      if (matched) {
        const span = document.createElement('span');
        span.className = 'chat-mention';
        span.textContent = segment;
        container.appendChild(span);
        return;
      }
    }
    container.appendChild(document.createTextNode(segment));
  });
}

async function respondToChatGiftRequest(chatId, decision) {
  if (!currentUser?.id) return;
  try {
    const res = await CommunityStore.respondChatRequest(chatId, currentUser.id, decision);
    if (!res?.ok) {
      showToast(res?.error || 'No se pudo procesar la respuesta.', 3800);
      return;
    }
    if (res.snapshot) applyLiveSnapshot(res.snapshot);
    sound.playElfDelivery();
    showToast(
      decision === 'accepted'
        ? '🎁 ¡Aceptaste! Un duende trasladó ese regalo al árbol del participante ✨'
        : 'Solicitud declinada.',
      4200
    );
  } catch {
    showToast('Error de conexión al responder.', 3600);
  }
}

function renderCommunityUI() {
  const activeParticipants = community.participants.filter((p) => !p.banned && p.approvalStatus !== 'pending');
  const totalCount = activeParticipants.length;
  const chatList = Array.isArray(community.chat) ? community.chat : [];
  const canUseChat = isCurrentUserApproved();
  const pendingForMe = canUseChat && currentUser?.id
    ? chatList.filter(
        (m) => m.giftRequest && m.giftRequest.status === 'pending' && m.giftRequest.targetOwnerId === currentUser.id
      ).length
    : 0;

  if (el.liveCommunityLabel) el.liveCommunityLabel.textContent = `Participantes (${totalCount})`;
  if (el.liveReqBadge) {
    el.liveReqBadge.textContent = String(pendingForMe);
    el.liveReqBadge.hidden = pendingForMe === 0;
  }
  if (el.tabLiveLabel) el.tabLiveLabel.textContent = `Participantes (${totalCount})`;
  if (el.tabRequestsLabel) {
    el.tabRequestsLabel.textContent = canUseChat ? `Chat Grupal (${chatList.length})` : '🔒 Chat Grupal';
  }

  // Strictly lock Group Chat panel when user has NOT logged in OR is pending approval!
  const chatGuestLock = document.getElementById('chat-guest-lock');
  const chatFeedSection = el.requestsList?.closest('.requests-section');
  if (chatGuestLock) {
    chatGuestLock.hidden = canUseChat;
    const titleEl = chatGuestLock.querySelector('h3');
    const descEl = chatGuestLock.querySelector('p');
    const loginBtn = document.getElementById('btn-chat-guest-login');
    if (isCurrentUserPending()) {
      if (titleEl) titleEl.textContent = '⏳ Cuenta pendiente de aprobación';
      if (descEl) {
        descEl.textContent =
          'Tu registro fue recibido. Mientras te aprueban puedes ver los árboles y cajas de regalo; en cuanto seas aprobado el Chat Grupal se abrirá automáticamente.';
      }
      if (loginBtn) loginBtn.hidden = true;
    } else {
      if (titleEl) titleEl.textContent = '🔒 Chat Grupal solo para participantes';
      if (descEl) {
        descEl.textContent =
          'Sin iniciar sesión solo puedes ver los árboles de Navidad y las cajas de regalo. Ingresa o regístrate para leer y escribir en el chat del equipo.';
      }
      if (loginBtn) loginBtn.hidden = false;
    }
  }
  if (el.swapForm) el.swapForm.hidden = !canUseChat;
  if (chatFeedSection) chatFeedSection.hidden = !canUseChat;

  // Render searchable Participants list (ZERO demo/fake accounts!)
  if (el.participantsList) {
    el.participantsList.innerHTML = '';
    const q = participantSearchQuery.trim().toLowerCase();
    const filtered = q
      ? activeParticipants.filter(
          (p) => p.name.toLowerCase().includes(q) || (p.treeName || '').toLowerCase().includes(q)
        )
      : activeParticipants;

    if (activeParticipants.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state-card';
      empty.innerHTML =
        '<strong>Aún no hay participantes registrados</strong>¡Sé el primero en registrarte para crear tu árbol, empezar a decorarlo y recibir <strong>50 ❤️ de bienvenida</strong>!';
      el.participantsList.appendChild(empty);
    } else if (filtered.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state-card';
      empty.innerHTML = `<strong>Sin resultados para "${participantSearchQuery.replace(/[<>&"]/g, '')}"</strong>Intenta buscar con otro nombre.<div style="margin-top:10px"><button type="button" class="btn btn--ghost" id="btn-reset-empty-search">✕ Ver todos los participantes (${activeParticipants.length})</button></div>`;
      empty.querySelector('#btn-reset-empty-search')?.addEventListener('click', () => {
        participantSearchQuery = '';
        if (el.participantSearch) {
          el.participantSearch.value = '';
          el.participantSearch.setAttribute('readonly', '');
        }
        const clr = document.getElementById('btn-clear-participant-search');
        if (clr) clr.hidden = true;
        renderCommunityUI();
      });
      el.participantsList.appendChild(empty);
    } else {
      filtered.forEach((p) => {
        const isSelf = Boolean(currentUser?.id && p.id === currentUser.id);
        const isViewing = isSelf ? visitingParticipantId === null : visitingParticipantId === p.id;
        const card = document.createElement('div');
        card.className = `participant-card${isViewing ? ' is-viewing' : ''}`;
        const lockIcon = isSelf || isCurrentUserAdmin() || (currentUser && isPublicRevealOpen()) ? '🎁' : '🔒';
        card.innerHTML = `
          <div class="participant-card__top">
            <div class="participant-avatar" style="background:${getAvatarGradient(p.name)}">
              <span>${getInitials(p.name)}</span>
              <span class="participant-avatar__dot" aria-hidden="true"></span>
            </div>
            <div class="participant-info">
              <div class="participant-name-row">
                <span class="participant-name"></span>
                ${isSelf ? '<span class="participant-you-tag">Tú</span>' : ''}
              </div>
              <div class="participant-activity"></div>
            </div>
            <span class="participant-count" title="Cantidad de regalos">${lockIcon} ${p.gifts.length}</span>
          </div>
          <div class="participant-actions">
            <button type="button" class="participant-btn js-visit-tree ${isViewing ? 'participant-btn--primary' : ''}">
              ${isViewing ? '✦ Viendo ahora' : isSelf ? 'Ver mi árbol' : 'Ver árbol 3D'}
            </button>
            ${
              currentUser && !isSelf
                ? '<button type="button" class="participant-btn js-ask-gift">💬 Pedir en Chat</button>'
                : ''
            }
          </div>
        `;
        card.querySelector('.participant-name').textContent = p.name;
        card.querySelector('.participant-activity').textContent = p.treeName || `El Arbolito de Navidad de ${p.name}`;
        card.querySelector('.js-visit-tree').addEventListener('click', () => switchToTreeView(isSelf ? null : p.id));
        card.querySelector('.js-ask-gift')?.addEventListener('click', () => openRequestFor(p.id));
        el.participantsList.appendChild(card);
      });
    }
  }

  renderMentionChips();
  populateSwapSelectors();

  // Render Internal Text-Only Group Chat feed
  if (el.requestsList) {
    el.requestsList.innerHTML = '';
    if (chatList.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state-card';
      empty.innerHTML =
        '<strong>Chat Grupal vacío</strong>¡Saluda al equipo de Mercadeo con <code>@Nombre</code> o solicita un regalo anónimo de otro árbol!';
      el.requestsList.appendChild(empty);
    } else {
      chatList.forEach((msg) => {
        const card = document.createElement('div');
        const isKrampus = msg.type === 'krampus_alert';
        card.className = `request-card${isKrampus ? ' request-card--krampus' : ''}`;

        const req = msg.giftRequest;
        const badgeText = isKrampus
          ? '😈 Krampus'
          : msg.type === 'shop_gift'
            ? '🎁 Boutique'
            : msg.type === 'moderation'
              ? 'Aviso'
              : req
                ? req.status === 'accepted'
                  ? 'Cedido ✨'
                  : req.status === 'declined'
                    ? 'Declinado'
                    : 'Pedido de regalo'
                : 'Chat';
        const statusMod =
          req?.status === 'accepted'
            ? ' request-status--accepted'
            : req?.status === 'declined'
              ? ' request-status--declined'
              : '';

        card.innerHTML = `
          <div class="request-card__head">
            <span class="request-card__who"></span>
            <span class="request-status${statusMod}">${badgeText}</span>
          </div>
          ${req ? '<div class="request-card__gift"></div>' : ''}
          <p class="request-card__msg"></p>
        `;
        card.querySelector('.request-card__who').textContent = msg.authorName;
        if (req) {
          card.querySelector('.request-card__gift').textContent =
            `🎁 Pide a ${req.targetOwnerName}: ${req.giftAnonymousLabel}`;
        }
        appendTextWithMentions(card.querySelector('.request-card__msg'), msg.text);

        // Tree owner (or Admin) can accept & transfer the requested gift right from Group Chat!
        const canRespond =
          req &&
          req.status === 'pending' &&
          currentUser?.id &&
          (req.targetOwnerId === currentUser.id || isCurrentUserAdmin());

        if (canRespond || isCurrentUserAdmin()) {
          const actions = document.createElement('div');
          actions.className = 'request-card__actions';
          if (canRespond) {
            const acceptBtn = document.createElement('button');
            acceptBtn.type = 'button';
            acceptBtn.className = 'participant-btn participant-btn--primary';
            acceptBtn.textContent = 'Aceptar y ceder 🎁';
            acceptBtn.addEventListener('click', () => respondToChatGiftRequest(msg.id, 'accepted'));

            const declineBtn = document.createElement('button');
            declineBtn.type = 'button';
            declineBtn.className = 'participant-btn';
            declineBtn.textContent = 'Declinar';
            declineBtn.addEventListener('click', () => respondToChatGiftRequest(msg.id, 'declined'));
            actions.append(acceptBtn, declineBtn);
          }
          if (isCurrentUserAdmin()) {
            const delBtn = document.createElement('button');
            delBtn.type = 'button';
            delBtn.className = 'participant-btn admin-btn-danger';
            delBtn.textContent = '🗑️ Borrar';
            delBtn.addEventListener('click', () => adminDeleteChatMessage(msg.id));
            actions.appendChild(delBtn);
          }
          card.appendChild(actions);
        }

        el.requestsList.appendChild(card);
      });
    }
  }
}

const btnClearParticipantSearch = document.getElementById('btn-clear-participant-search');
let participantSearchUserUnlocked = false;

const unlockParticipantSearch = () => {
  if (!el.participantSearch) return;
  participantSearchUserUnlocked = true;
  el.participantSearch.removeAttribute('readonly');
};

el.participantSearch?.addEventListener('pointerdown', unlockParticipantSearch);
el.participantSearch?.addEventListener('touchstart', unlockParticipantSearch, { passive: true });
el.participantSearch?.addEventListener('keydown', unlockParticipantSearch);
el.participantSearch?.addEventListener('blur', () => {
  if (el.participantSearch && !el.participantSearch.value.trim()) {
    participantSearchUserUnlocked = false;
    el.participantSearch.setAttribute('readonly', '');
  }
});

el.participantSearch?.addEventListener('input', (e) => {
  // Reject silent browser password-manager autofill (e.g. saved login email)
  const isUserFocused = participantSearchUserUnlocked && document.activeElement === el.participantSearch;
  const val = e.target.value || '';
  if (!isUserFocused) {
    e.target.value = '';
    participantSearchQuery = '';
    if (btnClearParticipantSearch) btnClearParticipantSearch.hidden = true;
    renderCommunityUI();
    return;
  }
  participantSearchQuery = val;
  if (btnClearParticipantSearch) btnClearParticipantSearch.hidden = !val.trim();
  renderCommunityUI();
});

btnClearParticipantSearch?.addEventListener('click', () => {
  participantSearchQuery = '';
  participantSearchUserUnlocked = false;
  if (el.participantSearch) {
    el.participantSearch.value = '';
    el.participantSearch.setAttribute('readonly', '');
  }
  btnClearParticipantSearch.hidden = true;
  renderCommunityUI();
});

// Sweep any silent browser autofill injected shortly after page load
[250, 900, 2200].forEach((delay) => {
  setTimeout(() => {
    if (!participantSearchUserUnlocked && el.participantSearch && el.participantSearch.value) {
      el.participantSearch.value = '';
      participantSearchQuery = '';
      if (btnClearParticipantSearch) btnClearParticipantSearch.hidden = true;
      renderCommunityUI();
    }
  }, delay);
});

el.chatAttachGift?.addEventListener('change', () => {
  if (el.chatGiftPicker) {
    el.chatGiftPicker.hidden = !el.chatAttachGift.checked;
  }
  if (el.chatAttachGift.checked) {
    populateSwapSelectors();
  }
});

el.btnLiveCommunity?.addEventListener('click', () => {
  sound.playSoftClick();
  if (activeDrawer === 'community') {
    closeDrawers(true);
  } else {
    openDrawer('community');
  }
});

el.communityTabs.forEach((tab) => {
  tab.addEventListener('click', () => {
    sound.playSoftClick();
    setCommunityTab(tab.dataset.communityTab);
  });
});

el.btnReturnMyTree?.addEventListener('click', () => {
  switchToTreeView(null);
});

el.btnVisitingRequest?.addEventListener('click', () => {
  if (visitingParticipantId) {
    openRequestFor(visitingParticipantId);
  }
});

el.swapParticipantSelect?.addEventListener('change', (e) => {
  populateSwapGiftOptions(e.target.value);
});

el.swapRequestForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!currentUser?.id) {
    openAuthModal('Regístrate para escribir en el Chat Grupal y etiquetar participantes.');
    return;
  }
  const msg = el.swapMessageInput?.value.trim() || '';
  if (msg.length < 2) {
    showToast('Escribe un mensaje de texto antes de enviar.', 3000);
    el.swapMessageInput?.focus();
    return;
  }

  let giftRequest = null;
  if (el.chatAttachGift?.checked) {
    const partId = el.swapParticipantSelect?.value;
    const giftId = el.swapGiftSelect?.value;
    if (!partId || !giftId) {
      showToast('Elige un participante que tenga regalos disponibles para solicitar.', 3600);
      return;
    }
    giftRequest = { targetOwnerId: partId, giftId };
  }

  try {
    const res = await CommunityStore.sendChat(currentUser.id, msg, giftRequest);
    if (!res?.ok) {
      showToast(res?.error || 'No se pudo enviar tu mensaje.', 3800);
      return;
    }
    if (res.snapshot) applyLiveSnapshot(res.snapshot);
    el.swapMessageInput.value = '';
    if (el.chatAttachGift) {
      el.chatAttachGift.checked = false;
      if (el.chatGiftPicker) el.chatGiftPicker.hidden = true;
    }
    sound.playSparkle();
    showToast('💬 Mensaje enviado al Chat Grupal ✨', 3000);
  } catch {
    showToast('Error de conexión con el Chat Grupal.', 3600);
  }
});

// Tree customizer live inputs (persisted to real-time server!)
el.inputTreeName?.addEventListener('input', (e) => {
  const val = e.target.value.trim();
  state.tree.name = val || getOwnerPublicTreeName();
  TreeStore.save(state);
});

el.btnTreeSave?.addEventListener('click', async () => {
  if (!currentUser?.id) {
    openAuthModal('Regístrate para guardar el estilo de tu árbol.');
    return;
  }
  sound.playSparkle();
  TreeStore.save(state);
  try {
    const res = await CommunityStore.saveTree(currentUser.id, state.tree, state.tree.name);
    if (res?.snapshot) applyLiveSnapshot(res.snapshot);
  } catch {
    // local saved
  }
  closeDrawers(true);
  showToast('✨ Estilo de tu árbol guardado y sincronizado en vivo.', 3400);
});

// Share copy action
el.btnCopyLink?.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(el.shareUrlDisplay.textContent);
  } catch {
    // ignore clipboard fallback
  }
  sound.playSoftClick();
  showToast(t().copiedToast);
});

// Condiciones para Participar modal
el.btnTerms?.addEventListener('click', () => {
  sound.playSoftClick();
  el.termsDialog?.showModal();
});
el.btnOpenTermsFromAuth?.addEventListener('click', (e) => {
  e.preventDefault();
  e.stopPropagation();
  sound.playSoftClick();
  el.termsDialog?.showModal();
});

// ============================================================================
// Boutique de Corazones (Decoraciones + 😈 Duende Krampus 200 ❤️ Uso Único)
// ============================================================================
function renderShopUI() {
  const bal = currentUser ? heartsWallet.balance : 0;
  if (el.heartsBalanceLabel) el.heartsBalanceLabel.textContent = String(bal);
  if (el.shopBalanceValue) el.shopBalanceValue.textContent = String(bal);

  if (el.shopTargetSelect) {
    const prev = el.shopTargetSelect.value || visitingParticipantId || currentUser?.id || '';
    el.shopTargetSelect.innerHTML = '';

    if (currentUser?.id) {
      const ownOpt = document.createElement('option');
      ownOpt.value = currentUser.id;
      ownOpt.textContent = `✦ Mi Árbol de Navidad (${currentUser.name})`;
      el.shopTargetSelect.appendChild(ownOpt);
    }

    getOtherParticipants().forEach((p) => {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = `🎄 ${p.treeName} (${p.gifts.length} regalos)`;
      el.shopTargetSelect.appendChild(opt);
    });

    if (el.shopTargetSelect.options.length === 0) {
      const emptyOpt = document.createElement('option');
      emptyOpt.value = '';
      emptyOpt.textContent = 'Regístrate para decorar tu árbol (+50 ❤️)';
      el.shopTargetSelect.appendChild(emptyOpt);
    } else if (prev && [...el.shopTargetSelect.options].some((o) => o.value === prev)) {
      el.shopTargetSelect.value = prev;
    }
  }

  if (el.shopCategories) {
    el.shopCategories.innerHTML = '';
    SHOP_CATEGORIES.forEach((cat) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'shop-cat-btn';
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', String(activeShopCategory === cat.id));
      btn.textContent = cat.label;
      btn.addEventListener('click', () => {
        activeShopCategory = cat.id;
        sound.playSoftClick();
        renderShopUI();
      });
      el.shopCategories.appendChild(btn);
    });
  }

  if (el.shopItemsGrid) {
    el.shopItemsGrid.innerHTML = '';

    // Direct 1-click launcher to the Christmas Battle Territory Map right inside the Boutique!
    if (activeShopCategory === 'battle' || activeShopCategory === 'all') {
      const battleBanner = document.createElement('div');
      battleBanner.className = 'shop-battle-launcher';
      battleBanner.innerHTML = `
        <div class="shop-battle-launcher__text">
          <strong>⚔️🗺️ Mapa de Batalla de Territorios</strong>
          <span>Despliega tu ejército, ataca otros árboles y cosecha +100 ❤️ cada 1h en el Jardín de Popó.</span>
        </div>
        <div class="shop-battle-launcher__btns">
          <button type="button" class="btn btn--primary" id="btn-shop-open-battle-map">🗺️ Abrir Mapa de Batalla</button>
          <button type="button" class="btn btn--ghost" id="btn-shop-open-poop-garden">💩 Jardín (+100 ❤️)</button>
        </div>
      `;
      battleBanner.querySelector('#btn-shop-open-battle-map')?.addEventListener('click', () => {
        sound.playSoftClick();
        closeDrawers(true);
        battleController?.open?.('map');
      });
      battleBanner.querySelector('#btn-shop-open-poop-garden')?.addEventListener('click', () => {
        sound.playSoftClick();
        closeDrawers(true);
        battleController?.open?.('garden');
      });
      el.shopItemsGrid.appendChild(battleBanner);
    }

    const items =
      activeShopCategory === 'all'
        ? SHOP_ITEMS
        : SHOP_ITEMS.filter((it) => it.category === activeShopCategory);

    items.forEach((item) => {
      const isJefeSupremo = item.effect?.type === 'jefe_supremo';
      const isKrampus = item.effect?.type === 'krampus_heist';
      const isSuperKrampus = item.effect?.type === 'super_krampus_heist';
      const isCompanion = item.effect?.type === 'companion';
      const isHouse = item.effect?.type === 'house';
      const isTrainWagon = item.effect?.type === 'train_wagon';
      const isBattleUnit = item.effect?.type === 'battle_unit';
      const isHeist = isKrampus || isSuperKrampus;
      const alreadyUsed =
        (isKrampus && Boolean(heartsWallet.usedKrampus)) ||
        (isSuperKrampus && Boolean(heartsWallet.usedSuperKrampus));
      const canAfford = Boolean(currentUser) && bal >= item.price && !alreadyUsed;

      const row = document.createElement('div');
      row.className = `shop-item${isJefeSupremo ? ' shop-card--jefe-supremo' : ''}${isHeist ? ' shop-card--krampus' : ''}${isSuperKrampus ? ' shop-card--super-krampus' : ''}${isCompanion ? ' shop-card--companion' : ''}${isHouse ? ' shop-card--house' : ''}`;
      let badgeLabel = '';
      if (isJefeSupremo) badgeLabel = '👑🔥 JEFE SUPREMO · Destruye 5 reinos · Roba 2 regalos · Roba 1 corazones';
      else if (isSuperKrampus) badgeLabel = 'Poder Supremo · Roba TODOS los regalos (1 vez)';
      else if (isKrampus) badgeLabel = 'Edición Única · 1 sola vez por participante';
      else if (isHouse) badgeLabel = '🏡 Casa 3D Realista · Fondo Nevado con Luces de Noche';
      else if (isCompanion) badgeLabel = 'Compañero 3D Animado · Dinámica de Duendes';
      else if (isBattleUnit) badgeLabel = `⚔️ Christmas Battle · ${item.battleUnit?.badge || 'Tropa / Defensa'}`;
      else if (isTrainWagon) {
        const myExtra = Math.max(0, Math.min(5, Number(state.tree.extraTrainWagons) || 0));
        badgeLabel = `Tren Navideño · Tus vagones extra: ${myExtra}/5`;
      }
      const mediaHtml = item.thumb
        ? `<img class="shop-item__thumb" src="${item.thumb}" alt="" loading="lazy" />`
        : `<span class="shop-item__icon" aria-hidden="true">${item.icon}</span>`;
      row.innerHTML = `
        ${mediaHtml}
        <div class="shop-item__info">
          ${badgeLabel ? `<span class="shop-card__badge">${badgeLabel}</span>` : ''}
          <div class="shop-item__name"></div>
          <div class="shop-item__desc"></div>
        </div>
        <button type="button" class="shop-item__buy" ${alreadyUsed ? 'disabled' : ''}>
          ${alreadyUsed ? '✓ Usado (1/1)' : `❤️ ${item.price}`}
        </button>
      `;
      row.querySelector('.shop-item__name').textContent = item.name;
      row.querySelector('.shop-item__desc').textContent = item.desc;
      const buyBtn = row.querySelector('.shop-item__buy');
      if (!canAfford && !alreadyUsed) buyBtn.classList.add('is-locked-price');
      buyBtn.addEventListener('click', () => redeemShopItem(item));
      el.shopItemsGrid.appendChild(row);
    });
  }

  // Public Krampus, Súper Krampus & Jefe Supremo Attack Log (visible to ALL participants!)
  const krampusLogEl = document.getElementById('shop-krampus-log');
  if (krampusLogEl) {
    krampusLogEl.innerHTML = '';
    const attacks = Array.isArray(community.krampusLog) ? community.krampusLog.slice(0, 20) : [];
    if (attacks.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'drawer__sub';
      empty.textContent = 'Aún nadie ha invocado a Krampus, al Súper Krampus ni al Jefe Supremo... ¡todos los reinos están a salvo por ahora!';
      krampusLogEl.appendChild(empty);
    } else {
      attacks.forEach((a) => {
        const isBoss = a.type === 'jefe_supremo';
        const isSuper = a.type === 'super_krampus';
        const row = document.createElement('div');
        row.className = `krampus-log-row${isSuper || isBoss ? ' krampus-log-row--super' : ''}`;
        const strong = document.createElement('strong');
        strong.textContent = isBoss
          ? `👑🔥 JEFE SUPREMO · ${a.attackerName}`
          : isSuper
            ? `👑🔥 SÚPER KRAMPUS · ${a.attackerName} → ${a.victimName}`
            : `😈 DUENDE KRAMPUS · ${a.attackerName} → ${a.victimName}`;
        const sub = document.createElement('span');
        sub.textContent = isBoss
          ? `${a.attackerName} desató al Jefe Supremo: destruyó ${(a.destroyedNames || []).length} reinos (${(a.destroyedNames || []).join(', ') || '—'}), robó ${a.stolenCount || 0} 🎁 y ${a.stolenHearts || 0} ❤️.`
          : isSuper
            ? `${a.attackerName} le mandó al Súper Krampus a ${a.victimName} y le robó TODOS sus regalos (${a.stolenCount} 🎁).`
            : `${a.attackerName} le mandó al Duende Krampus a ${a.victimName} y le robó 1 regalo 🎁.`;
        row.appendChild(strong);
        row.appendChild(sub);
        krampusLogEl.appendChild(row);
      });
    }
  }

  if (el.shopHistoryList) {
    el.shopHistoryList.innerHTML = '';
    const recent = (heartsWallet.history || []).slice(0, 10);
    if (recent.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'drawer__sub';
      empty.textContent = currentUser
        ? 'Recibe regalos (+10 ❤️ pequeño / +20 ❤️ grande) para canjear decoraciones, Krampus (500 ❤️), Súper Krampus (1000 ❤️) o el Jefe Supremo (2000 ❤️).'
        : 'Regístrate para recibir 50 ❤️ de bienvenida.';
      el.shopHistoryList.appendChild(empty);
    } else {
      recent.forEach((entry) => {
        const div = document.createElement('div');
        div.className = 'shop-history__row';
        const isPlus = entry.delta >= 0;
        div.innerHTML = `
          <span class="shop-history__text"></span>
          <span class="shop-history__delta ${isPlus ? 'shop-history__delta--plus' : 'shop-history__delta--minus'}">
            ${isPlus ? '+' : ''}${entry.delta} ❤️
          </span>
        `;
        div.querySelector('.shop-history__text').textContent = entry.label;
        el.shopHistoryList.appendChild(div);
      });
    }
  }
}

let pendingShopItem = null;
let shopConfirmMode = 'self';

const shopConfirmDialog = document.getElementById('shop-confirm-dialog');
const shopConfirmTitle = document.getElementById('shop-confirm-title');
const shopConfirmDesc = document.getElementById('shop-confirm-desc');
const shopConfirmModeWrap = document.getElementById('shop-confirm-mode-wrap');
const shopConfirmOtherWrap = document.getElementById('shop-confirm-other-wrap');
const shopConfirmTarget = document.getElementById('shop-confirm-target');
const shopConfirmNotice = document.getElementById('shop-confirm-notice');
const btnShopModeSelf = document.getElementById('btn-shop-mode-self');
const btnShopModeOther = document.getElementById('btn-shop-mode-other');
const btnShopConfirmPay = document.getElementById('btn-shop-confirm-pay');

const jefeSupremoDialog = document.getElementById('jefe-supremo-dialog');
const jefeSupremoForm = document.getElementById('jefe-supremo-form');
const bossDestroyList = document.getElementById('boss-destroy-list');
const bossDestroyCounter = document.getElementById('boss-destroy-counter');
const bossGiftsTarget1 = document.getElementById('boss-gifts-target-1');
const bossGiftsTarget2 = document.getElementById('boss-gifts-target-2');
const bossHeartsTarget = document.getElementById('boss-hearts-target');
const btnJefeSupremoLaunch = document.getElementById('btn-jefe-supremo-launch');

function openJefeSupremoModal() {
  if (!currentUser?.id) {
    openAuthModal('Inicia sesión para invocar al Jefe Supremo (2000 ❤️).');
    return;
  }
  const others = getOtherParticipants();
  if (others.length === 0) {
    showToast('Aún no hay otros participantes para desatar al Jefe Supremo.', 4000);
    return;
  }
  if (heartsWallet.balance < 2000) {
    showToast(`Necesitas ❤️ 2000 Corazones para comprar al Jefe Supremo (tienes ${heartsWallet.balance} ❤️).`, 4400);
    return;
  }

  if (bossDestroyList) {
    bossDestroyList.innerHTML = '';
    others.forEach((p, idx) => {
      const hp = typeof p.battle?.territoryHp === 'number' ? p.battle.territoryHp : 100;
      const lbl = document.createElement('label');
      lbl.className = 'boss-check-item';
      const checked = idx < Math.min(5, others.length);
      lbl.innerHTML = `
        <input type="checkbox" name="boss_destroy" value="${p.id}" ${checked ? 'checked' : ''} />
        <span>🏰 <strong>${p.name}</strong> <small>(${hp}% HP · ${(p.gifts || []).length} 🎁)</small></span>
      `;
      bossDestroyList.appendChild(lbl);
    });
    const syncCounter = () => {
      const checkedBoxes = bossDestroyList.querySelectorAll('input[type="checkbox"]:checked');
      if (bossDestroyCounter) bossDestroyCounter.textContent = `${checkedBoxes.length} / 5`;
    };
    bossDestroyList.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
      cb.addEventListener('change', () => {
        const checkedBoxes = bossDestroyList.querySelectorAll('input[type="checkbox"]:checked');
        if (checkedBoxes.length > 5) {
          cb.checked = false;
          showToast('El Jefe Supremo destruye hasta 5 reinos a la vez 💥', 2600);
        }
        syncCounter();
      });
    });
    syncCounter();
  }

  const fillSelect = (sel, allowNoneLabel, preselectIdx = 0) => {
    if (!sel) return;
    sel.innerHTML = '';
    if (allowNoneLabel) {
      const noneOpt = document.createElement('option');
      noneOpt.value = '';
      noneOpt.textContent = allowNoneLabel;
      sel.appendChild(noneOpt);
    }
    others.forEach((p) => {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = `🎄 ${p.name} (${(p.gifts || []).length} 🎁)`;
      sel.appendChild(opt);
    });
    if (others[preselectIdx]) {
      sel.value = others[preselectIdx].id;
    }
  };
  fillSelect(bossGiftsTarget1, '— Reino 1 (sin robar) —', 0);
  fillSelect(bossGiftsTarget2, '— Reino 2 (opcional) —', others.length > 1 ? 1 : -1);
  if (others.length <= 1 && bossGiftsTarget2) bossGiftsTarget2.value = '';
  fillSelect(bossHeartsTarget, null, 0);

  if (battleDialogEl?.open) battleDialogEl.close();
  sound.playSoftClick();
  openDialogSmoothly(jefeSupremoDialog);
}

jefeSupremoForm?.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  if (!currentUser?.id) return;
  const destroyIds = Array.from(
    bossDestroyList?.querySelectorAll('input[type="checkbox"]:checked') || []
  ).map((el) => el.value);
  const stealGiftsIds = Array.from(
    new Set([bossGiftsTarget1?.value || '', bossGiftsTarget2?.value || ''].filter(Boolean))
  ).slice(0, 2);
  const stealHeartsId = bossHeartsTarget?.value || '';

  if (destroyIds.length === 0 && stealGiftsIds.length === 0 && !stealHeartsId) {
    showToast('Elige al menos un reino objetivo para el Jefe Supremo.', 3600);
    return;
  }

  if (btnJefeSupremoLaunch) btnJefeSupremoLaunch.disabled = true;
  try {
    const res = await CommunityStore.invokeJefeSupremo(currentUser.id, {
      destroyIds,
      stealGiftsIds,
      stealHeartsId,
    });
    if (!res?.ok) {
      showToast(res?.error || 'No se pudo invocar al Jefe Supremo.', 4400);
      return;
    }
    closeDialogSmoothly(jefeSupremoDialog);
    closeDrawers(true);
    if (res.snapshot) applyLiveSnapshot(res.snapshot);
    sound.playElfDelivery();
    treeScene.triggerMagicWave();
    showToast(res.message || '👑🔥 ¡EL JEFE SUPREMO ARRASÓ LOS REINOS!', 7800);
    if (res.bossEvent) {
      battleController?.playSupremeBoss?.(res.bossEvent);
    }
  } catch {
    showToast('Error de conexión al invocar al Jefe Supremo.', 4000);
  } finally {
    if (btnJefeSupremoLaunch) btnJefeSupremoLaunch.disabled = false;
  }
});

function setShopConfirmMode(mode) {
  shopConfirmMode = mode === 'other' ? 'other' : 'self';
  btnShopModeSelf?.setAttribute('aria-selected', String(shopConfirmMode === 'self'));
  btnShopModeOther?.setAttribute('aria-selected', String(shopConfirmMode === 'other'));
  if (shopConfirmOtherWrap) shopConfirmOtherWrap.hidden = shopConfirmMode !== 'other';
}

btnShopModeSelf?.addEventListener('click', () => {
  sound.playSoftClick();
  setShopConfirmMode('self');
});
btnShopModeOther?.addEventListener('click', () => {
  sound.playSoftClick();
  setShopConfirmMode('other');
});

function redeemShopItem(item) {
  if (!currentUser?.id) {
    openAuthModal('Regístrate para recibir 50 ❤️ de bienvenida y usar la Boutique de Corazones.');
    return;
  }

  if (item.effect?.type === 'jefe_supremo') {
    openJefeSupremoModal();
    return;
  }

  const isKrampus = item.effect?.type === 'krampus_heist';
  const isSuperKrampus = item.effect?.type === 'super_krampus_heist';
  const isHeist = isKrampus || isSuperKrampus;

  if (isKrampus && heartsWallet.usedKrampus) {
    showToast('😈 Ya invocaste al Duende Krampus (solo se puede comprar 1 vez por participante).', 4200);
    return;
  }
  if (isSuperKrampus && heartsWallet.usedSuperKrampus) {
    showToast('👑🔥 Ya invocaste al Súper Krampus (solo se puede comprar 1 vez por participante).', 4200);
    return;
  }
  if (heartsWallet.balance < item.price) {
    showToast(`Necesitas ❤️ ${item.price} Corazones (tienes ${heartsWallet.balance} ❤️).`, 3800);
    return;
  }

  const others = getOtherParticipants();
  if (isHeist && others.length === 0) {
    showToast('Aún no hay otros participantes con regalos para enviarle a Krampus.', 4200);
    return;
  }

  pendingShopItem = item;
  if (shopConfirmTitle) {
    shopConfirmTitle.textContent = isSuperKrampus
      ? `👑🔥 Enviar Súper Krampus (-${item.price} ❤️)`
      : isKrampus
        ? `😈 Enviar Duende Krampus (-${item.price} ❤️)`
        : `${item.icon || '✨'} ${item.name}`;
  }
  if (shopConfirmDesc) {
    shopConfirmDesc.textContent = isHeist
      ? item.desc
      : `Cuesta ❤️ ${item.price} Corazones. Elige si quieres aplicarlo en tu árbol o enviárselo como regalo al árbol de otro participante:`;
  }

  if (shopConfirmTarget) {
    shopConfirmTarget.innerHTML = '';
    if (others.length === 0) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = 'Aún no hay otros participantes registrados';
      shopConfirmTarget.appendChild(opt);
    } else {
      others.forEach((p) => {
        const opt = document.createElement('option');
        opt.value = p.id;
        opt.textContent = `🎄 ${p.name} — ${p.treeName} (${p.gifts.length} regalos)`;
        shopConfirmTarget.appendChild(opt);
      });
      const currentSelected = el.shopTargetSelect?.value;
      if (currentSelected && others.some((p) => p.id === currentSelected)) {
        shopConfirmTarget.value = currentSelected;
      }
    }
  }

  if (shopConfirmModeWrap) shopConfirmModeWrap.hidden = isHeist;
  if (shopConfirmNotice) {
    shopConfirmNotice.textContent = isHeist
      ? '😈 Todos sabrán en el Chat Grupal y en el Registro de Krampus quién se lo mandó a quién.'
      : '✨ Le llegará una notificación en tiempo real al participante y se anunciará en el Chat Grupal.';
  }
  if (btnShopConfirmPay) {
    btnShopConfirmPay.textContent = isSuperKrampus
      ? `👑🔥 Lanzar Súper Krampus (-${item.price} ❤️)`
      : isKrampus
        ? `😈 Lanzar Duende Krampus (-${item.price} ❤️)`
        : `Confirmar canje (-${item.price} ❤️) ✨`;
  }

  if (isHeist) {
    setShopConfirmMode('other');
  } else {
    const preselectedOther = el.shopTargetSelect?.value && el.shopTargetSelect.value !== currentUser.id;
    setShopConfirmMode(preselectedOther && others.length > 0 ? 'other' : 'self');
  }

  sound.playSoftClick();
  shopConfirmDialog?.showModal();
}

btnShopConfirmPay?.addEventListener('click', async () => {
  if (!pendingShopItem || !currentUser?.id) return;
  const item = pendingShopItem;
  const isHeist = item.effect?.type === 'krampus_heist' || item.effect?.type === 'super_krampus_heist';

  let targetId = currentUser.id;
  if (isHeist || shopConfirmMode === 'other') {
    targetId = shopConfirmTarget?.value || '';
    if (!targetId) {
      showToast('Elige un participante destino primero.', 3600);
      return;
    }
  }

  btnShopConfirmPay.disabled = true;
  try {
    const res = await CommunityStore.redeemShop(currentUser.id, targetId, item);
    if (!res?.ok) {
      showToast(res?.error || 'No se pudo completar el canje.', 4400);
      return;
    }

    closeDialogSmoothly(shopConfirmDialog);
    pendingShopItem = null;

    if (res.snapshot) {
      applyLiveSnapshot(res.snapshot);
    }

    if (res.krampusHeist) {
      visitingParticipantId = null;
      syncOwnStateFromCommunity();
      treeScene.updateTree(state.tree);
      treeScene.updateGifts(state.gifts);
      treeScene.triggerKrampusDelivery(res.stolenGiftId);
      if (res.superKrampusHeist) treeScene.triggerMagicWave();
      closeDrawers(true);
      sound.playElfDelivery();
      updateCopyAndSummary();
      renderCommunityUI();
      renderShopUI();
      showToast(
        res.superKrampusHeist
          ? `👑🔥 ¡SÚPER KRAMPUS ARRASÓ! Robaste TODOS los regalos (${res.stolenCount} 🎁) del árbol de ${res.victimName} — ¡anunciado en el Chat Grupal!`
          : `😈 ¡KRAMPUS CUMPLIÓ! Robó 1 regalo del árbol de ${res.victimName} para tu árbol — ¡anunciado en el Chat Grupal! 🔥🎁`,
        6800
      );
      return;
    }

    const isSelf = targetId === currentUser.id;
    if (isSelf && visitingParticipantId !== null) {
      switchToTreeView(null);
    } else if (!isSelf && visitingParticipantId !== targetId) {
      switchToTreeView(targetId);
    } else {
      applyThemeAndTree();
    }

    // Automatically close the shop drawer for visual tree items so the user IMMEDIATELY sees what they bought on the 3D tree!
    if (item.effect?.type !== 'battle_unit') {
      closeDrawers(true);
    }

    treeScene.triggerMagicWave();
    if (item.effect?.type === 'magic_show') {
      treeScene.summonElfVisit();
    }
    sound.playElfDelivery();
    updateCopyAndSummary();
    renderShopUI();
    showToast(
      res.giftedToOther
        ? `🎁✨ ¡Enviaste ${item.icon || '✨'} ${item.name} al árbol de ${res.targetName}! Ya se ve en su árbol y se anunció en el Chat Grupal ❤️`
        : res.alreadyOwned
          ? `✨ ¡Colocaste de nuevo ${item.icon || '✨'} ${item.name} en tu árbol (ya lo tenías gratis)! 🎄`
          : `❤️✨ ¡Ya está puesto ${item.icon || '✨'} ${item.name} en tu árbol 3D (-${item.price} ❤️)!`,
      5600
    );
  } catch {
    showToast('Error de conexión al canjear Corazones.', 3800);
  } finally {
    btnShopConfirmPay.disabled = false;
  }
});

document.getElementById('btn-chat-guest-login')?.addEventListener('click', () => {
  sound.playSoftClick();
  closeDrawers(true);
  openAuthModal('Inicia sesión o regístrate para ver y escribir en el Chat Grupal.');
});

el.btnHeartsShop?.addEventListener('click', () => {
  sound.playSoftClick();
  if (!ensureApprovedOrNotify('Inicia sesión o regístrate para ver tus Corazones y usar la Boutique.')) {
    return;
  }
  if (activeDrawer === 'shop') {
    closeDrawers(true);
  } else {
    openDrawer('shop');
  }
});

// ============================================================================
// 🛡️ Panel de Administrador (Aprobar solicitudes, ver regalos, moderar, banear)
// ============================================================================
let inspectedAdminParticipantId = null;

async function adminReviewPending(participant, decision) {
  if (!isCurrentUserAdmin() || !currentUser?.id) return;
  try {
    const res = await CommunityStore.approveParticipant(currentUser.id, participant.id, decision);
    if (!res?.ok) {
      showToast(res?.error || 'No se pudo procesar la solicitud.', 4000);
      return;
    }
    if (res.snapshot) applyLiveSnapshot(res.snapshot);
    renderAdminPanel();
    sound.playSoftClick();
    showToast(
      decision === 'approved'
        ? `✅ ¡${participant.name} fue aprobado y recibió sus 50 ❤️ de bienvenida!`
        : `🗑️ Solicitud de ${participant.name} rechazada y eliminada.`,
      4200
    );
  } catch {
    showToast('Error de conexión al revisar solicitud.', 3600);
  }
}

async function adminToggleBan(participant) {
  if (!isCurrentUserAdmin() || !currentUser?.id) return;
  const nextBan = !participant.banned;
  const reason = nextBan ? 'Comportamiento no amable o incumplimiento de condiciones.' : '';
  try {
    const res = await CommunityStore.banParticipant(currentUser.id, participant.id, nextBan, reason);
    if (!res?.ok) {
      showToast(res?.error || 'No se pudo actualizar el estado del participante.', 4000);
      return;
    }
    if (res.snapshot) applyLiveSnapshot(res.snapshot);
    renderAdminPanel();
    sound.playSoftClick();
    showToast(
      nextBan
        ? `🛡️ ${participant.name} fue baneado de la comunidad.`
        : `✅ ${participant.name} fue reactivado.`,
      4200
    );
  } catch {
    showToast('Error de conexión en moderación.', 3600);
  }
}

async function adminDeleteGift(targetId, giftId) {
  if (!isCurrentUserAdmin() || !currentUser?.id) return;
  try {
    const res = await CommunityStore.deleteGift(currentUser.id, targetId, giftId);
    if (!res?.ok) return showToast(res?.error || 'Error al eliminar regalo.', 3600);
    if (res.snapshot) applyLiveSnapshot(res.snapshot);
    renderAdminPanel();
    showToast('🗑️ Regalo eliminado por el Administrador.', 3600);
  } catch {
    showToast('Error al eliminar regalo.', 3600);
  }
}

async function adminDeleteChatMessage(chatId) {
  if (!isCurrentUserAdmin() || !currentUser?.id) return;
  try {
    const res = await CommunityStore.deleteChat(currentUser.id, chatId);
    if (!res?.ok) return showToast(res?.error || 'Error al eliminar mensaje.', 3600);
    if (res.snapshot) applyLiveSnapshot(res.snapshot);
    renderAdminPanel();
    showToast('🗑️ Mensaje eliminado del Chat Grupal.', 3200);
  } catch {
    showToast('Error al eliminar mensaje.', 3600);
  }
}

function renderAdminPanel() {
  if (!isCurrentUserAdmin()) return;
  const all = community.participants || [];
  const pendingList = all.filter((p) => !p.banned && p.approvalStatus === 'pending');
  const approvedList = all.filter((p) => p.banned || p.approvalStatus !== 'pending');

  const pendingSection = document.getElementById('admin-pending-section');
  const pendingCountEl = document.getElementById('admin-pending-count');
  const pendingListEl = document.getElementById('admin-pending-list');
  if (pendingSection && pendingListEl) {
    pendingSection.hidden = pendingList.length === 0;
    if (pendingCountEl) pendingCountEl.textContent = String(pendingList.length);
    pendingListEl.innerHTML = '';
    pendingList.forEach((p) => {
      const row = document.createElement('div');
      row.className = 'admin-row';
      row.innerHTML = `
        <div class="admin-row__head">
          <strong></strong>
          <span class="request-status">${p.deviceAlert ? '⚠️ Mismo equipo' : '⏳ Pendiente'}</span>
        </div>
        <div class="admin-row__meta"></div>
        <div class="admin-row__actions"></div>
      `;
      row.querySelector('strong').textContent = p.name;
      row.querySelector('.admin-row__meta').textContent =
        `${p.email || ''}${p.deviceAlert ? ' · ⚠️ Coincide huella con otro perfil' : ' · Esperando aprobación'}`;

      const actions = row.querySelector('.admin-row__actions');
      const approveBtn = document.createElement('button');
      approveBtn.type = 'button';
      approveBtn.className = 'participant-btn participant-btn--primary';
      approveBtn.textContent = '✅ Aprobar (+50 ❤️)';
      approveBtn.addEventListener('click', () => adminReviewPending(p, 'approved'));
      actions.appendChild(approveBtn);

      const rejectBtn = document.createElement('button');
      rejectBtn.type = 'button';
      rejectBtn.className = 'participant-btn admin-btn-danger';
      rejectBtn.textContent = '🗑️ Rechazar';
      rejectBtn.addEventListener('click', () => adminReviewPending(p, 'rejected'));
      actions.appendChild(rejectBtn);

      pendingListEl.appendChild(row);
    });
  }

  // Password reset requests (codes requested via Forgot Password)
  const resetsSection = document.getElementById('admin-resets-section');
  const resetsCountEl = document.getElementById('admin-resets-count');
  const resetsListEl = document.getElementById('admin-resets-list');
  const resetReqs = Array.isArray(community.passwordResetRequests) ? community.passwordResetRequests : [];
  if (resetsSection && resetsListEl) {
    resetsSection.hidden = resetReqs.length === 0;
    if (resetsCountEl) resetsCountEl.textContent = String(resetReqs.length);
    resetsListEl.innerHTML = '';
    resetReqs.forEach((req) => {
      const row = document.createElement('div');
      row.className = 'admin-row';
      row.innerHTML = `
        <div class="admin-row__head">
          <strong></strong>
          <span class="request-status">🔑 Código: <code></code></span>
        </div>
        <div class="admin-row__meta"></div>
        <div class="admin-row__actions"></div>
      `;
      row.querySelector('strong').textContent = req.name;
      row.querySelector('code').textContent = req.code;
      row.querySelector('.admin-row__meta').textContent = `${req.email} · Código válido 20 min`;

      const actions = row.querySelector('.admin-row__actions');
      const copyCodeBtn = document.createElement('button');
      copyCodeBtn.type = 'button';
      copyCodeBtn.className = 'participant-btn';
      copyCodeBtn.textContent = '📋 Copiar código';
      copyCodeBtn.addEventListener('click', () => {
        navigator.clipboard?.writeText(req.code).catch(() => {});
        showToast(`📋 Código ${req.code} copiado para ${req.name}.`, 3500);
      });
      actions.appendChild(copyCodeBtn);

      const directResetBtn = document.createElement('button');
      directResetBtn.type = 'button';
      directResetBtn.className = 'participant-btn participant-btn--primary';
      directResetBtn.textContent = '🔑 Resetear clave ahora';
      directResetBtn.addEventListener('click', () =>
        adminResetPassword({ id: req.participantId, name: req.name, email: req.email })
      );
      actions.appendChild(directResetBtn);

      resetsListEl.appendChild(row);
    });
  }

  if (el.adminParticipantsCount) el.adminParticipantsCount.textContent = String(approvedList.length);

  if (el.adminParticipantsList) {
    el.adminParticipantsList.innerHTML = '';
    if (approvedList.length === 0) {
      el.adminParticipantsList.innerHTML = '<p class="drawer__sub">Aún no hay participantes aprobados.</p>';
    } else {
      approvedList.forEach((p) => {
        const isMe = p.id === currentUser?.id;
        const row = document.createElement('div');
        row.className = `admin-row${p.banned ? ' admin-row--banned' : ''}`;
        row.innerHTML = `
          <div class="admin-row__head">
            <strong></strong>
            <span class="request-status">${p.banned ? '🚫 Baneado' : p.role === 'admin' ? '🛡️ Admin' : p.deviceAlert ? '⚠️ Revisar equipo' : 'Activo'}</span>
          </div>
          <div class="admin-row__meta"></div>
          <div class="admin-row__actions"></div>
        `;
        row.querySelector('strong').textContent = `${p.name} (${p.treeName})`;
        row.querySelector('.admin-row__meta').textContent =
          `${p.email || ''} · 🎁 ${p.gifts.length} regalos · ❤️ ${p.hearts ?? 0}`;

        const actions = row.querySelector('.admin-row__actions');
        const inspectBtn = document.createElement('button');
        inspectBtn.type = 'button';
        inspectBtn.className = 'participant-btn';
        inspectBtn.textContent = `👁 Ver regalos (${p.gifts.length})`;
        inspectBtn.addEventListener('click', () => {
          inspectedAdminParticipantId = p.id;
          renderAdminPanel();
        });
        actions.appendChild(inspectBtn);

        const visitBtn = document.createElement('button');
        visitBtn.type = 'button';
        visitBtn.className = 'participant-btn';
        visitBtn.textContent = '🎄 Ir al árbol 3D';
        visitBtn.addEventListener('click', () => {
          closeDialogSmoothly(el.adminDialog);
          switchToTreeView(isMe ? null : p.id);
        });
        actions.appendChild(visitBtn);

        if (!isMe) {
          const resetBtn = document.createElement('button');
          resetBtn.type = 'button';
          resetBtn.className = 'participant-btn';
          resetBtn.textContent = '🔑 Resetear clave';
          resetBtn.addEventListener('click', () => adminResetPassword(p));
          actions.appendChild(resetBtn);

          const banBtn = document.createElement('button');
          banBtn.type = 'button';
          banBtn.className = `participant-btn${p.banned ? ' participant-btn--primary' : ' admin-btn-danger'}`;
          banBtn.textContent = p.banned ? '✅ Quitar baneo' : '🚫 Banear participante';
          banBtn.addEventListener('click', () => adminToggleBan(p));
          actions.appendChild(banBtn);
        }

        el.adminParticipantsList.appendChild(row);
      });
    }
  }

  // Gifts inspector (shows REAL sender + message for Admin!)
  if (el.adminGiftsInspector && el.adminGiftsList) {
    const target = all.find((p) => p.id === inspectedAdminParticipantId);
    el.adminGiftsInspector.hidden = !target;
    if (target) {
      if (el.adminGiftsTitle) {
        el.adminGiftsTitle.textContent = `👁 Regalos de ${target.name} (${target.gifts.length} · vista total Admin)`;
      }
      el.adminGiftsList.innerHTML = '';
      if (target.gifts.length === 0) {
        el.adminGiftsList.innerHTML = '<p class="drawer__sub">Este árbol aún no tiene regalos.</p>';
      } else {
        target.gifts.forEach((g, idx) => {
          const item = document.createElement('div');
          item.className = 'admin-row';
          item.innerHTML = `
            <div class="admin-row__head">
              <strong></strong>
              <span class="request-status">${g.size === 'large' ? 'Grande' : 'Pequeño'}</span>
            </div>
            <p class="request-card__msg"></p>
            <div class="admin-row__actions"></div>
          `;
          item.querySelector('strong').textContent = `Regalo #${idx + 1} · De: ${g.sender || 'Anónimo'}`;
          item.querySelector('.request-card__msg').textContent = g.message || '(Sin texto)';
          const del = document.createElement('button');
          del.type = 'button';
          del.className = 'participant-btn admin-btn-danger';
          del.textContent = '🗑️ Eliminar regalo';
          del.addEventListener('click', () => adminDeleteGift(target.id, g.id));
          item.querySelector('.admin-row__actions').appendChild(del);
          el.adminGiftsList.appendChild(item);
        });
      }
    }
  }

  // Chat moderation list
  if (el.adminChatList) {
    el.adminChatList.innerHTML = '';
    const msgs = (community.chat || []).slice(0, 20);
    if (msgs.length === 0) {
      el.adminChatList.innerHTML = '<p class="drawer__sub">Sin mensajes en el Chat Grupal.</p>';
    } else {
      msgs.forEach((m) => {
        const row = document.createElement('div');
        row.className = 'admin-row';
        row.innerHTML = `
          <div class="admin-row__head">
            <strong></strong>
            <button type="button" class="participant-btn admin-btn-danger">🗑️ Borrar</button>
          </div>
          <p class="request-card__msg"></p>
        `;
        row.querySelector('strong').textContent = m.authorName;
        row.querySelector('.request-card__msg').textContent = m.text;
        row.querySelector('button').addEventListener('click', () => adminDeleteChatMessage(m.id));
        el.adminChatList.appendChild(row);
      });
    }
  }
}

async function adminResetPassword(participant) {
  if (!isCurrentUserAdmin() || !currentUser?.id) return;
  try {
    const res = await CommunityStore.resetParticipantPassword(currentUser.id, participant.id);
    if (!res?.ok) {
      showToast(res?.error || 'No se pudo resetear la clave.', 4200);
      return;
    }
    if (res.snapshot) applyLiveSnapshot(res.snapshot);
    renderAdminPanel();
    sound.playSoftClick();
    const tempBox = document.getElementById('admin-temp-pass-box');
    if (tempBox) {
      tempBox.hidden = false;
      tempBox.innerHTML = `
        <div>🔑 Clave temporal de <strong></strong>: <code style="font-size:0.95rem;padding:2px 6px;border-radius:6px;background:rgba(0,0,0,0.3)"></code></div>
        <button type="button" class="participant-btn participant-btn--primary" style="margin-top:6px">📋 Copiar clave temporal</button>
      `;
      tempBox.querySelector('strong').textContent = res.targetName;
      tempBox.querySelector('code').textContent = res.tempPassword;
      tempBox.querySelector('button').addEventListener('click', () => {
        navigator.clipboard?.writeText(res.tempPassword).catch(() => {});
        showToast(`📋 Clave temporal ${res.tempPassword} copiada para enviar a ${res.targetName}.`, 4200);
      });
    }
    showToast(`🔑 Clave de ${res.targetName} reseteada a: ${res.tempPassword}`, 6500);
  } catch {
    showToast('Error de conexión al resetear clave.', 3800);
  }
}

el.btnAdminPanel?.addEventListener('click', () => {
  if (!isCurrentUserAdmin()) return;
  sound.playSoftClick();
  renderAdminPanel();
  el.adminDialog?.showModal();
});

// ============================================================================
// Simple Registration, Login, Email Recovery & Password Change
// ============================================================================
const authResetPanel = document.getElementById('auth-reset-panel');
const authChangePassPanel = document.getElementById('auth-change-pass-panel');
const authForgotWrap = document.getElementById('auth-forgot-wrap');
const btnOpenChangePass = document.getElementById('btn-open-change-pass');
const authTabsBar = document.querySelector('.auth-tabs');

function setAuthPanelView(mode) {
  const isForm = mode === 'auth';
  const isReset = mode === 'reset';
  const isChange = mode === 'change_pass';
  if (el.authForm) el.authForm.hidden = !isForm;
  if (authTabsBar) authTabsBar.hidden = !isForm;
  if (authResetPanel) authResetPanel.hidden = !isReset;
  if (authChangePassPanel) authChangePassPanel.hidden = !isChange;
  const resetErr = document.getElementById('reset-error');
  const changeErr = document.getElementById('change-pass-error');
  if (resetErr) resetErr.hidden = true;
  if (changeErr) changeErr.hidden = true;
}

function setAuthTab(tab) {
  activeAuthTab = tab === 'login' ? 'login' : 'register';
  setAuthPanelView('auth');
  el.authTabs.forEach((b) => b.setAttribute('aria-selected', String(b.dataset.authTab === activeAuthTab)));
  if (el.authNameField) el.authNameField.hidden = activeAuthTab === 'login';
  if (el.authNameInput) el.authNameInput.required = activeAuthTab === 'register';
  if (el.authTermsWrap) el.authTermsWrap.hidden = activeAuthTab === 'login';
  if (el.authAcceptTerms) el.authAcceptTerms.required = activeAuthTab === 'register';
  if (authForgotWrap) authForgotWrap.hidden = activeAuthTab !== 'login';
  if (el.btnAuthSubmit) {
    el.btnAuthSubmit.textContent =
      activeAuthTab === 'register'
        ? 'Crear mi árbol y recibir 50 ❤️ ✨'
        : 'Ingresar a Mi Árbol de Navidad ✨';
  }
  if (el.authError) el.authError.hidden = true;
}

const btnAuthGoMyTree = document.getElementById('btn-auth-go-my-tree');

function openAuthModal(customNotice = '') {
  if (el.btnAuthLogout) el.btnAuthLogout.hidden = !currentUser;
  if (btnOpenChangePass) btnOpenChangePass.hidden = !currentUser;
  if (btnAuthGoMyTree) btnAuthGoMyTree.hidden = !(currentUser && visitingParticipantId);
  const preferLogin = Boolean(currentUser || AuthStore.hasPreviousAccount());
  setAuthTab(preferLogin ? 'login' : 'register');
  if (customNotice && el.authError) {
    el.authError.textContent = customNotice;
    el.authError.hidden = false;
  }
  if (currentUser) {
    if (el.authNameInput) el.authNameInput.value = currentUser.name || '';
    if (el.authEmailInput) el.authEmailInput.value = currentUser.email || '';
  }
  el.authDialog?.showModal();
}

btnAuthGoMyTree?.addEventListener('click', () => {
  sound.playSoftClick();
  closeDialogSmoothly(el.authDialog);
  switchToTreeView(null);
});

document.querySelectorAll('[data-toggle-password]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const inputId = btn.getAttribute('data-toggle-password');
    const inp = inputId ? document.getElementById(inputId) : null;
    if (!inp) return;
    const revealing = inp.type === 'password';
    inp.type = revealing ? 'text' : 'password';
    btn.textContent = revealing ? '🙈' : '👁️';
    btn.setAttribute('aria-pressed', String(revealing));
  });
});

el.btnAccount?.addEventListener('click', () => {
  sound.playSoftClick();
  openAuthModal();
});

el.authTabs.forEach((tab) => {
  tab.addEventListener('click', () => {
    sound.playSoftClick();
    setAuthTab(tab.dataset.authTab);
  });
});

document.getElementById('btn-open-forgot-password')?.addEventListener('click', () => {
  sound.playSoftClick();
  setAuthPanelView('reset');
  const resetEmailInput = document.getElementById('reset-email');
  if (resetEmailInput && el.authEmailInput?.value) {
    resetEmailInput.value = el.authEmailInput.value;
  }
  const step2 = document.getElementById('reset-step2-wrap');
  const statusEl = document.getElementById('reset-status-msg');
  if (step2) step2.hidden = true;
  if (statusEl) statusEl.hidden = true;
});

document.getElementById('btn-reset-back-login')?.addEventListener('click', () => {
  sound.playSoftClick();
  setAuthTab('login');
});

document.getElementById('btn-reset-send-code')?.addEventListener('click', async () => {
  const email = document.getElementById('reset-email')?.value.trim() || '';
  const errEl = document.getElementById('reset-error');
  const statusEl = document.getElementById('reset-status-msg');
  const step2 = document.getElementById('reset-step2-wrap');
  const btn = document.getElementById('btn-reset-send-code');
  if (errEl) errEl.hidden = true;
  if (btn) btn.disabled = true;
  try {
    const res = await AuthStore.requestPasswordReset(email);
    if (!res?.ok) {
      if (errEl) {
        errEl.textContent = res?.error || 'No pudimos enviar el código.';
        errEl.hidden = false;
      }
      sound.playRattle();
      return;
    }
    if (statusEl) {
      statusEl.textContent = res.message;
      statusEl.hidden = false;
    }
    if (step2) step2.hidden = false;
    sound.playSparkle();
  } finally {
    if (btn) btn.disabled = false;
  }
});

document.getElementById('btn-reset-confirm')?.addEventListener('click', async () => {
  const email = document.getElementById('reset-email')?.value.trim() || '';
  const code = document.getElementById('reset-code')?.value.trim() || '';
  const newPassword = document.getElementById('reset-new-password')?.value || '';
  const errEl = document.getElementById('reset-error');
  const btn = document.getElementById('btn-reset-confirm');
  if (errEl) errEl.hidden = true;
  if (btn) btn.disabled = true;
  try {
    const res = await AuthStore.confirmPasswordReset({ email, code, newPassword });
    if (!res?.ok) {
      if (errEl) {
        errEl.textContent = res?.error || 'No se pudo cambiar la clave.';
        errEl.hidden = false;
      }
      sound.playRattle();
      return;
    }
    if (el.authEmailInput) el.authEmailInput.value = email;
    if (el.authPasswordInput) el.authPasswordInput.value = '';
    setAuthTab('login');
    sound.playElfDelivery();
    showToast(res.message || '✅ ¡Clave actualizada! Inicia sesión ahora.', 5400);
  } finally {
    if (btn) btn.disabled = false;
  }
});

btnOpenChangePass?.addEventListener('click', () => {
  sound.playSoftClick();
  setAuthPanelView('change_pass');
});

document.getElementById('btn-change-pass-back')?.addEventListener('click', () => {
  sound.playSoftClick();
  setAuthTab('login');
});

document.getElementById('btn-change-pass-submit')?.addEventListener('click', async () => {
  if (!currentUser?.id) return;
  const currentPassword = document.getElementById('change-current-pass')?.value || '';
  const newPassword = document.getElementById('change-new-pass')?.value || '';
  const errEl = document.getElementById('change-pass-error');
  const btn = document.getElementById('btn-change-pass-submit');
  if (errEl) errEl.hidden = true;
  if (btn) btn.disabled = true;
  try {
    const res = await AuthStore.changePassword({
      userId: currentUser.id,
      email: currentUser.email,
      currentPassword,
      newPassword,
    });
    if (!res?.ok) {
      if (errEl) {
        errEl.textContent = res?.error || 'No se pudo actualizar tu clave.';
        errEl.hidden = false;
      }
      sound.playRattle();
      return;
    }
    currentUser.mustChangePassword = false;
    AuthStore.saveSession(currentUser);
    document.getElementById('change-current-pass').value = '';
    document.getElementById('change-new-pass').value = '';
    closeDialogSmoothly(el.authDialog);
    sound.playElfDelivery();
    showToast('✅ ¡Tu nueva clave personal quedó guardada!', 4600);
  } finally {
    if (btn) btn.disabled = false;
  }
});

el.authForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (el.authError) el.authError.hidden = true;

  const name = el.authNameInput?.value.trim() || '';
  const email = el.authEmailInput?.value.trim() || '';
  const password = el.authPasswordInput?.value || '';
  const acceptedTerms = Boolean(el.authAcceptTerms?.checked);
  const adminCode = el.authAdminCode?.value.trim() || '';

  if (el.btnAuthSubmit) el.btnAuthSubmit.disabled = true;
  try {
    const res =
      activeAuthTab === 'register'
        ? await AuthStore.register({ name, email, password, acceptedTerms, adminCode })
        : await AuthStore.login({ email, password, adminCode });

    if (!res.ok) {
      if (
        activeAuthTab === 'register' &&
        (res.code === 'EMAIL_EXISTS' || res.code === 'DEVICE_EXISTS')
      ) {
        AuthStore.markHasAccount();
        setAuthTab('login');
        if (el.authError) {
          el.authError.textContent =
            res.code === 'EMAIL_EXISTS'
              ? '✨ Ese correo ya tiene cuenta. Cambiamos a "Ya tengo cuenta": toca el botón para entrar a tu perfil.'
              : '🔑 Este dispositivo ya tiene una cuenta registrada. Cambiamos a "Ya tengo cuenta" para que inicies sesión.';
          el.authError.hidden = false;
        }
        sound.playSoftClick();
        return;
      }
      if (el.authError) {
        el.authError.textContent = res.error;
        el.authError.hidden = false;
      }
      sound.playRattle();
      return;
    }

    currentUser = res.user;
    visitingParticipantId = null;

    if (res.snapshot) {
      applyLiveSnapshot(res.snapshot);
    }

    el.authForm.reset();
    if (res.mustChangePassword) {
      setAuthPanelView('change_pass');
      const curField = document.getElementById('change-current-pass');
      if (curField) curField.value = password;
      showToast('🔑 Ingresaste con una clave temporal. Elige ahora tu nueva clave personal.', 6200);
    } else {
      closeDialogSmoothly(el.authDialog);
    }
    sound.playElfDelivery();
    treeScene.triggerMagicWave();
    applyThemeAndTree();
    treeScene.updateGifts(state.gifts);
    updateCopyAndSummary();
    renderCommunityUI();
    renderShopUI();
    if (!res.mustChangePassword) {
      showToast(
        res.pendingApproval || currentUser.approvalStatus === 'pending'
          ? `⏳ ¡Solicitud recibida, ${currentUser.name}! Tu cuenta está pendiente de aprobación. Mientras tanto puedes ver los árboles y cajas; al aprobarse se activarán tus 50 ❤️ automáticamente ✨`
          : activeAuthTab === 'register'
            ? `🎄 ¡Bienvenido, ${currentUser.name}! Recibiste ❤️ +50 Corazones de bienvenida. ¡Ya puedes decorar tu árbol!`
            : `🎄 ¡Hola de nuevo, ${currentUser.name}!`,
        6800
      );
    }
  } finally {
    if (el.btnAuthSubmit) el.btnAuthSubmit.disabled = false;
  }
});

let inactivityWarningShown = false;

function performLogout({ reason = 'manual' } = {}) {
  if (!currentUser && reason === 'inactivity') return;
  AuthStore.logout();
  currentUser = null;
  inactivityWarningShown = false;
  heartsWallet = { balance: 0, usedKrampus: false, history: [] };
  visitingParticipantId = null;
  state.tree = { ...DEFAULT_TREE_CONFIG };
  state.gifts = [];
  TreeStore.save(state);
  if (el.btnAdminPanel) el.btnAdminPanel.hidden = true;
  const adminPendingBadge = document.getElementById('admin-pending-badge');
  if (adminPendingBadge) adminPendingBadge.hidden = true;
  const pendingBanner = document.getElementById('pending-approval-banner');
  if (pendingBanner) pendingBanner.hidden = true;
  const btnTopbarLogout = document.getElementById('btn-topbar-logout');
  if (btnTopbarLogout) btnTopbarLogout.hidden = true;
  closeDrawers(true);
  if (el.authDialog?.open) closeDialogSmoothly(el.authDialog);
  if (el.adminDialog?.open) closeDialogSmoothly(el.adminDialog);
  if (el.unwrapDialog?.open) closeDialogSmoothly(el.unwrapDialog);
  sound.playSoftClick();
  applyThemeAndTree();
  treeScene.updateGifts([]);
  updateCopyAndSummary();
  renderCommunityUI();
  renderShopUI();
  // Pull clean guest snapshot so no owner-only gift metadata stays in memory
  CommunityStore.pullState('').then((fresh) => {
    if (fresh) applyLiveSnapshot(fresh);
  });
  showToast(
    reason === 'inactivity'
      ? '⏳ Tu sesión se cerró automáticamente tras 10 minutos sin actividad. Ingresa nuevamente para continuar.'
      : '👋 Cerraste sesión correctamente. Puedes volver a ingresar cuando quieras.',
    5200
  );
}

el.btnAuthLogout?.addEventListener('click', () => performLogout({ reason: 'manual' }));
document.getElementById('btn-topbar-logout')?.addEventListener('click', () => performLogout({ reason: 'manual' }));

// ============================================================================
// Automatic 10-Minute Inactivity Logout Watcher (Desktop + Android + iPhone)
// ============================================================================
let lastActivityWrite = 0;

function recordUserActivity() {
  if (!currentUser) return;
  const now = Date.now();
  // Throttle localStorage writes to once every 10 seconds for zero performance cost
  if (now - lastActivityWrite >= 10000) {
    lastActivityWrite = now;
    AuthStore.touchActivity(now);
    inactivityWarningShown = false;
  }
}

function checkSessionInactivity() {
  if (!currentUser) return;
  const last = AuthStore.getLastActivity();
  if (!last) {
    AuthStore.touchActivity();
    return;
  }
  const idleMs = Date.now() - last;
  if (idleMs >= INACTIVITY_TIMEOUT_MS) {
    performLogout({ reason: 'inactivity' });
  } else if (idleMs >= INACTIVITY_WARNING_MS && !inactivityWarningShown) {
    inactivityWarningShown = true;
    showToast('⏳ Tu sesión se cerrará en 1 minuto por inactividad. Toca la pantalla para continuar.', 5000);
  }
}

['pointerdown', 'keydown', 'touchstart', 'wheel', 'scroll', 'mousemove'].forEach((evt) => {
  window.addEventListener(evt, recordUserActivity, { passive: true });
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) checkSessionInactivity();
});
window.addEventListener('focus', checkSessionInactivity);
setInterval(checkSessionInactivity, 15000);

// ============================================================================
// Live Real-Time Snapshot Application & SSE Sync
// ============================================================================
let handledDeepLink = false;
let battleController = null;
let marketController = null;

function openShopToCategory(catId = 'all') {
  activeShopCategory = catId || 'all';
  openDrawer('shop');
}

function syncMobilePushButton() {
  if (!el.btnMegaEnablePush) return;
  const supported = typeof window !== 'undefined' && 'Notification' in window;
  if (!supported || Notification.permission !== 'default') {
    el.btnMegaEnablePush.hidden = true;
    return;
  }
  el.btnMegaEnablePush.hidden = false;
}

async function fireMobileGiftNotification(notice, { force = false } = {}) {
  if (!notice?.id) return false;
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;

  const sentKey = `mi_arbol_os_notified_${notice.id}`;
  if (!force) {
    try {
      if (localStorage.getItem(sentKey)) return false;
    } catch {
      // ignore
    }
  }

  const title = notice.pushTitle || '🎄🎁 ¡Ya puedes abrir tus regalos!';
  const body =
    notice.pushBody ||
    notice.message ||
    '¡Feliz Navidad! Ya puedes abrir los regalos bajo tu árbol y recibiste +3,000 ❤️ de regalo por Nochebuena.';
  const options = {
    body,
    icon: './icons/icon-192.png',
    badge: './icons/icon-192.png',
    image: './assets/pikachu_navidad.jpg',
    tag: notice.id,
    renotify: true,
    vibrate: [200, 100, 200, 100, 250],
    data: { url: './', action: 'open_gifts' },
  };

  try {
    localStorage.setItem(sentKey, String(Date.now()));
  } catch {
    // ignore
  }

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.ready;
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, options);
        return true;
      }
    }
  } catch {
    // fallback to window Notification
  }

  try {
    const n = new Notification(title, options);
    n.onclick = () => {
      window.focus();
      focusAndOpenMyGifts();
      n.close();
    };
    return true;
  } catch {
    return false;
  }
}

function focusAndOpenMyGifts() {
  closeDrawers(true);
  if (el.megaUpdateBanner) el.megaUpdateBanner.hidden = true;
  if (!currentUser) {
    openAuthModal('🎄 ¡Ya puedes abrir tus regalos! Inicia sesión para abrir las cajas de tu árbol y ver tus +3,000 ❤️ de Nochebuena.');
    return;
  }
  visitingParticipantId = null;
  syncOwnStateFromCommunity();
  treeScene.updateTree(state.tree);
  treeScene.updateGifts(state.gifts);
  treeScene.triggerMagicWave();
  updateCopyAndSummary();

  const myGifts = Array.isArray(state.gifts) ? state.gifts : [];
  if (myGifts.length === 0) {
    showToast('🎄 Aún no tienes cajas bajo tu árbol, pero ya tienes +3,000 ❤️ de Nochebuena en tu saldo.', 5500);
    return;
  }
  const specialGift =
    myGifts.find((g) => String(g?.id || '').startsWith('gift-admin-pikachu-2026-')) ||
    myGifts[myGifts.length - 1];
  if (specialGift && !specialGift.isLocked) {
    openGiftCard(specialGift, { forceAnonymousSender: false });
    showToast(`🎁 ¡Tienes ${myGifts.length} regalo${myGifts.length === 1 ? '' : 's'} abiertos! Toca cada caja bajo tu árbol para descubrirlos todos ✨`, 6000);
  } else {
    showToast('🎁 ¡Toca cualquier caja de regalo al pie de tu árbol para abrirla!', 5200);
  }
}

function showMegaUpdateBannerIfNeeded(notice) {
  if (!notice?.id || !el.megaUpdateBanner || !el.megaUpdateBannerText) return;
  // Trigger native mobile/browser notification automatically if permission is already granted
  fireMobileGiftNotification(notice).catch(() => {});
  syncMobilePushButton();

  const dismissedKey = `mi_arbol_dismissed_notice_${notice.id}`;
  try {
    if (localStorage.getItem(dismissedKey)) return;
  } catch {
    // ignore
  }
  const badgeEl = el.megaUpdateBanner.querySelector('.mega-update-banner__badge');
  if (badgeEl && notice.title) {
    badgeEl.textContent = notice.title;
  }
  el.megaUpdateBannerText.textContent = notice.message || '';
  el.megaUpdateBanner.hidden = false;
}

el.btnCloseMegaBanner?.addEventListener('click', () => {
  sound.playSoftClick();
  if (el.megaUpdateBanner) el.megaUpdateBanner.hidden = true;
  if (community.latestBonusNotice?.id) {
    try {
      localStorage.setItem(`mi_arbol_dismissed_notice_${community.latestBonusNotice.id}`, '1');
    } catch {
      // ignore
    }
  }
});

el.btnMegaOpenHouses?.addEventListener('click', () => {
  sound.playSoftClick();
  focusAndOpenMyGifts();
});

el.btnMegaEnablePush?.addEventListener('click', async () => {
  sound.playSoftClick();
  if (!('Notification' in window)) {
    showToast('🔔 Tu navegador no soporta notificaciones nativas, pero ya puedes abrir tus regalos aquí mismo 🎁', 5000);
    syncMobilePushButton();
    return;
  }
  try {
    const permission = await Notification.requestPermission();
    syncMobilePushButton();
    if (permission === 'granted') {
      const ok = await fireMobileGiftNotification(
        community.latestBonusNotice || {
          id: 'notice_open_gifts_navidad_2026_v7',
          pushTitle: '🎄🎁 ¡Ya puedes abrir tus regalos!',
          pushBody: '¡Feliz Navidad! Ya puedes abrir todos los regalos bajo tu árbol y recibiste +3,000 ❤️ de regalo por Nochebuena.',
        },
        { force: true }
      );
      showToast(
        ok
          ? '🔔 ¡Notificación enviada a tu celular! Ya puedes abrir tus regalos 🎁✨'
          : '✅ ¡Avisos activados! Ya puedes abrir todos tus regalos bajo el árbol 🎁',
        5500
      );
    } else {
      showToast('ℹ️ Puedes activar las notificaciones luego en los ajustes de tu navegador. ¡Ya puedes abrir tus regalos! 🎁', 5200);
    }
  } catch {
    syncMobilePushButton();
  }
});

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('message', (event) => {
    if (event.data && event.data.type === 'OPEN_MY_GIFTS') {
      focusAndOpenMyGifts();
    }
  });
}

el.btnMegaOpenMarket?.addEventListener('click', () => {
  sound.playSoftClick();
  if (el.megaUpdateBanner) el.megaUpdateBanner.hidden = true;
  closeDrawers(true);
  marketController?.open?.('browse');
});

el.btnMegaOpenBattle?.addEventListener('click', () => {
  sound.playSoftClick();
  if (el.megaUpdateBanner) el.megaUpdateBanner.hidden = true;
  closeDrawers(true);
  battleController?.open?.('map');
});

// 15-Minute Day/Night Cycle HUD Pill (Auto 15m -> Día -> Noche)
const DAYNIGHT_MODES = ['auto', 'day', 'night'];
let activeDayNightMode = 'auto';

function updateDayNightHud() {
  if (!el.daynightIcon || !el.daynightLabel) return;
  const info = treeScene.getDayNightState?.() || { mode: activeDayNightMode, isNight: false, clockLabel: '12:00' };
  el.daynightIcon.textContent = info.isNight ? '🌙' : '☀️';
  if (info.mode === 'day') {
    el.daynightLabel.textContent = 'Día ☀️';
  } else if (info.mode === 'night') {
    el.daynightLabel.textContent = 'Noche 🌙';
  } else {
    el.daynightLabel.textContent = `${info.isNight ? 'Noche' : 'Día'} · ${info.clockLabel || '12:00'}`;
  }
  el.btnDayNight?.classList.toggle('is-night', Boolean(info.isNight));
}

el.btnDayNight?.addEventListener('click', () => {
  sound.playSoftClick();
  const nextIdx = (DAYNIGHT_MODES.indexOf(activeDayNightMode) + 1) % DAYNIGHT_MODES.length;
  activeDayNightMode = DAYNIGHT_MODES[nextIdx];
  treeScene.setDayNightMode?.(activeDayNightMode);
  updateDayNightHud();
  const labelMsg =
    activeDayNightMode === 'auto'
      ? '🔄 Ciclo automático Día y Noche activado (cada 15 minutos completa un día entero).'
      : activeDayNightMode === 'day'
        ? '☀️ Modo Día activado · Sol brillando sobre el paisaje nevado.'
        : '🌙 Modo Noche activado · Cielo estrellado, luna y casas navideñas iluminadas.';
  showToast(labelMsg, 3600);
});

updateDayNightHud();
setInterval(updateDayNightHud, 1000);

function applyLiveSnapshot(fresh, { animateNewGiftId = null } = {}) {
  community = {
    participants: Array.isArray(fresh.participants) ? fresh.participants : [],
    chat: Array.isArray(fresh.chat) ? fresh.chat : [],
    krampusLog: Array.isArray(fresh.krampusLog) ? fresh.krampusLog : [],
    giftMarket: Array.isArray(fresh.giftMarket) ? fresh.giftMarket : [],
    revealAt: fresh.revealAt || PUBLIC_REVEAL_ISO,
    isPublicRevealOpen: Boolean(fresh.isPublicRevealOpen),
    onlineClients: Number(fresh.onlineClients) || 1,
    viewerBanned: Boolean(fresh.viewerBanned),
    viewerApprovalStatus: fresh.viewerApprovalStatus || (currentUser?.approvalStatus || 'guest'),
    viewerRole: fresh.viewerRole || (currentUser?.role || 'guest'),
    pendingCount: Number(fresh.pendingCount) || 0,
    pendingResetCount: Number(fresh.pendingResetCount) || 0,
    passwordResetRequests: Array.isArray(fresh.passwordResetRequests) ? fresh.passwordResetRequests : [],
    battleLog: Array.isArray(fresh.battleLog) ? fresh.battleLog : [],
    gardenCooldownMs: Number(fresh.gardenCooldownMs) || 1 * 60 * 60 * 1000,
    latestBonusNotice: fresh.latestBonusNotice || null,
  };
  CommunityStore.save(community);
  syncOwnStateFromCommunity();
  updateGiftQuotaBanner();

  // Show celebratory notification banner to ALL visitors & members (Casas 3D, Día/Noche 15m, Battle 3D, Vender Regalos)
  if (community.latestBonusNotice?.id) {
    showMegaUpdateBannerIfNeeded(community.latestBonusNotice);
    const seenToastKey = `mi_arbol_seen_bonus_${currentUser?.id || 'guest'}_${community.latestBonusNotice.id}`;
    try {
      if (!localStorage.getItem(seenToastKey)) {
        localStorage.setItem(seenToastKey, '1');
        sound.playSparkle();
        treeScene.triggerMagicWave();
      }
    } catch {
      // ignore storage errors
    }
  }

  // Handle ?tree=<participantId> deep links once participants hydrate
  if (!handledDeepLink) {
    handledDeepLink = true;
    const requestedTree = new URLSearchParams(window.location.search).get('tree');
    if (requestedTree && requestedTree !== currentUser?.id) {
      const target = community.participants.find(
        (p) => p.id === requestedTree && !p.banned && p.approvalStatus !== 'pending'
      );
      if (target) visitingParticipantId = target.id;
    }
  }

  const displayedTree = getDisplayedTree();
  const visitor = getActiveParticipant();
  const displayedGifts = visitor ? visitor.gifts : state.gifts;

  document.documentElement.dataset.atmosphere = displayedTree.atmosphere;
  syncWorldBackdrop(displayedTree.atmosphere);
  treeScene.updateTree(displayedTree);
  treeScene.updateGifts(displayedGifts, animateNewGiftId);
  updateCopyAndSummary();
  renderTreePickers();
  renderCommunityUI();
  renderShopUI();
  battleController?.sync?.();
  marketController?.sync?.();
  if (el.adminDialog?.open) renderAdminPanel();
}

// ============================================================================
// CHRISTMAS BATTLE 3D — Interactive 3D Kingdom Arena, Invasions & Poop Garden
// ============================================================================
const battleDialogEl = document.getElementById('battle-dialog');
battleController = createChristmasBattleController({
  dialog: battleDialogEl,
  getCommunity: () => community,
  getCurrentUser: () => currentUser,
  getHeartsBalance: () => Number(heartsWallet.balance) || 0,
  applyLiveSnapshot,
  showToast,
  sound,
  onVisitTree: (participantId) => {
    if (currentUser?.id && participantId === currentUser.id) {
      switchToTreeView(null);
    } else {
      switchToTreeView(participantId);
    }
  },
  onToggleOpen: (isOpen) => {
    if (isOpen) treeScene.pauseRenderLoop();
    else treeScene.resumeRenderLoop();
  },
  pauseMainTree: () => treeScene.pauseRenderLoop(),
  resumeMainTree: () => treeScene.resumeRenderLoop(),
  onOpenJefeSupremo: () => {
    openJefeSupremoModal();
  },
  openAuthModal,
  openDialogSmoothly,
});

document.getElementById('btn-christmas-battle')?.addEventListener('click', () => {
  sound.playSoftClick();
  closeDrawers(true);
  battleController.open('map');
});

// ============================================================================
// VENDER REGALOS — Mercado de Regalos Sorpresa e Inventario Personal
// ============================================================================
marketController = createGiftMarketController({
  dialog: el.giftMarketDialog,
  getCommunity: () => community,
  getCurrentUser: () => currentUser,
  getHeartsBalance: () => Number(heartsWallet.balance) || 0,
  applyLiveSnapshot,
  showToast,
  sound,
  openAuthModal,
  openDialogSmoothly,
  onGiftSentToTree: (recipientId, giftId) => {
    if (recipientId && recipientId === visitingParticipantId && giftId) {
      treeScene.updateGifts(getActiveParticipant()?.gifts || [], giftId);
    }
  },
});

el.btnGiftMarket?.addEventListener('click', () => {
  sound.playSoftClick();
  closeDrawers(true);
  marketController.open('browse');
});

let isRefreshingApp = false;

async function performCleanAppRefresh({ reason = 'manual', message = '', delayMs = 450 } = {}) {
  if (isRefreshingApp) return;
  isRefreshingApp = true;

  const refreshBtn = document.getElementById('btn-refresh-app');
  if (refreshBtn) {
    refreshBtn.classList.add('is-spinning');
    refreshBtn.disabled = true;
  }

  const toastText =
    message ||
    (reason === 'new_deploy'
      ? '✨ ¡Nueva mejora lista! Actualizando automáticamente para todos sin cerrar tu sesión…'
      : reason === 'admin_broadcast'
        ? '✨ ¡Nueva integración disponible! Actualizando la aplicación para todo el equipo…'
        : '🔄 Actualizando Mi Árbol de Navidad con las últimas mejoras… Tu sesión se mantiene activa ✨');

  showToast(toastText, 4000);

  try {
    // Clear stale static caches (never touches localStorage so session remains intact!)
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(
        regs.map(async (reg) => {
          try {
            reg.waiting?.postMessage({ type: 'CLEAR_AND_SKIP_WAITING' });
            await reg.update();
          } catch {
            // ignore
          }
        })
      );
    }
  } catch {
    // ignore cache clear issues
  }

  setTimeout(() => {
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('_r', String(Date.now()));
      window.location.replace(url.toString());
    } catch {
      window.location.reload();
    }
  }, delayMs);
}

// Clean up any _r cache-buster query param from URL bar after refresh
try {
  const cleanUrl = new URL(window.location.href);
  if (cleanUrl.searchParams.has('_r')) {
    cleanUrl.searchParams.delete('_r');
    window.history.replaceState({}, '', cleanUrl.pathname + cleanUrl.search + cleanUrl.hash);
  }
} catch {
  // ignore
}

document.getElementById('btn-refresh-app')?.addEventListener('click', () => {
  sound.playSoftClick();
  performCleanAppRefresh({ reason: 'manual', delayMs: 420 });
});

document.getElementById('btn-admin-broadcast-refresh')?.addEventListener('click', async () => {
  if (!isCurrentUserAdmin() || !currentUser?.id) return;
  sound.playSoftClick();
  const btn = document.getElementById('btn-admin-broadcast-refresh');
  if (btn) btn.disabled = true;
  try {
    const res = await CommunityStore.broadcastRefresh(
      currentUser.id,
      '✨ ¡Nueva actualización del equipo lista! Refrescando la app automáticamente para todos…'
    );
    if (!res?.ok) {
      showToast(res?.error || 'No se pudo enviar la actualización.', 4200);
      return;
    }
    showToast(
      `🚀 Actualización enviada en tiempo real a ${res.notifiedClients || 1} dispositivo(s) conectado(s).`,
      4200
    );
  } catch {
    showToast('Error de red al enviar la actualización.', 4000);
  } finally {
    if (btn) btn.disabled = false;
  }
});

CommunityStore.initLiveSync(
  () => currentUser?.id || '',
  (fresh, meta) => {
    const animateGiftId =
      meta?.reason === 'gift_added' &&
      ((visitingParticipantId && meta.targetId === visitingParticipantId) ||
        (!visitingParticipantId && currentUser?.id && meta.targetId === currentUser.id))
        ? meta.giftId
        : null;
    applyLiveSnapshot(fresh, { animateNewGiftId: animateGiftId });

    // Live Christmas Battle animation exclusively inside Battle Mode (keep main 3D tree peaceful & clean!)
    if (meta?.reason === 'jefe_supremo' && meta.bossEvent) {
      const ev = meta.bossEvent;
      sound.playRattle();
      if (battleDialogEl?.open) {
        battleController?.playSupremeBoss?.(ev);
      }
      if (currentUser?.id && ev.attackerId !== currentUser.id) {
        showToast(
          `👑🔥 ¡EL JEFE SUPREMO! ${ev.attackerName} desató al Jefe Supremo: destruyó ${(ev.destroyedNames || []).length} reinos, robó ${ev.totalStolenGifts || 0} 🎁 y ${ev.stolenHearts || 0} ❤️ 💥`,
          8500
        );
      }
    } else if (meta?.reason === 'christmas_battle' && meta.battle) {
      battleController?.playLiveBattle?.(meta.battle);
      const isMyTreeUnderAttack = Boolean(currentUser?.id && meta.battle.defenderId === currentUser.id);

      if (isMyTreeUnderAttack) {
        sound.playRattle();
        const destroyedText = formatDestroyedTroopsList(meta.battle.attackerLost);
        showToast(
          meta.battle.treeStripped
            ? `💥🎄 ¡TU MURALLA LLEGÓ A 0% HP en Batalla! ${meta.battle.attackerName} derrumbó tus defensas (tus regalos siguen intactos 🎁).`
            : destroyedText
              ? `🛡️🎯 ¡En modo Batalla tu autodefensa destruyó tropas de ${meta.battle.attackerName} (${destroyedText})! Muralla: ${meta.battle.defenderHpAfter}% HP.`
              : `⚔️ ¡${meta.battle.attackerName} atacó tu castillo en modo Batalla! Muralla: ${meta.battle.defenderHpAfter}% HP.`,
          7500
        );
      }
    }

    // Real-time private notification ONLY for Admin when someone awaits approval or password reset
    if (isCurrentUserAdmin() && meta?.reason === 'participant_pending') {
      sound.playSparkle();
      showToast(
        `🛡️ Nueva solicitud pendiente: ${meta.name || 'Participante'}. Ábrela en tu panel Admin para aprobar en 1 clic.`,
        6400
      );
    } else if (isCurrentUserAdmin() && meta?.reason === 'password_reset_requested') {
      sound.playSparkle();
      showToast(
        `🔑 ${meta.name || 'Un participante'} solicitó recuperar su clave. Puedes ver su código o resetearla en tu panel Admin.`,
        6800
      );
    }

    // Real-time recipient notifications!
    if (currentUser?.id && meta?.targetId === currentUser.id && meta?.buyerId !== currentUser.id) {
      if (meta.reason === 'shop_gift_received') {
        sound.playElfDelivery();
        treeScene.triggerMagicWave();
        showToast(
          `🎁✨ ¡${meta.buyerName} te envió ${meta.itemIcon || '✨'} ${meta.itemName} desde la Boutique de Corazones para tu árbol!`,
          7800
        );
      } else if (meta.reason === 'super_krampus_heist') {
        sound.playRattle();
        showToast(
          `👑🔥 ¡ALERTA SÚPER KRAMPUS! ${meta.buyerName} te mandó al Súper Krampus y se llevó TODOS tus regalos (${meta.stolenCount} 🎁)!`,
          8200
        );
      } else if (meta.reason === 'krampus_heist') {
        sound.playRattle();
        showToast(
          `😈 ¡ALERTA KRAMPUS! ${meta.buyerName} te mandó al Duende Krampus y se llevó 1 regalo de tu árbol 🎁🔥`,
          7600
        );
      }
    }
  },
  (updateInfo) => {
    performCleanAppRefresh({
      reason: updateInfo?.reason || 'new_deploy',
      message: updateInfo?.message || '',
      delayMs: 1800,
    });
  }
);

// Enhance native dialogs with modern-web-guidance fallbacks
enhanceDialog(el.authDialog);
enhanceDialog(el.termsDialog);
enhanceDialog(el.adminDialog);
enhanceDialog(shopConfirmDialog);
enhanceDialog(battleDialogEl);
enhanceDialog(el.giftMarketDialog);
enhanceDialog(jefeSupremoDialog);
enhanceDialog(el.unwrapDialog, {
  onClose: () => {
    sound.stopSong();
    if (el.unwrapMedia) {
      el.unwrapMedia.querySelectorAll('video, audio').forEach((m) => m.pause());
      el.unwrapMedia.innerHTML = '';
      el.unwrapMedia.hidden = true;
    }
    if (activeUnwrappedGiftId) {
      treeScene.resetGiftLid(activeUnwrappedGiftId);
      activeUnwrappedGiftId = null;
    }
  },
});
enhanceDialog(el.shareDialog);
enhanceDialog(el.helpDialog);
initAccessibleValidation(document);

// Initial hydration
document.documentElement.dataset.atmosphere = state.tree.atmosphere;
const initLight = state.tree.atmosphere === 'nordic';
el.iconMoon.toggleAttribute('hidden', initLight);
el.iconSun.toggleAttribute('hidden', !initLight);
el.btnSnow.setAttribute('aria-pressed', String(Boolean(state.tree.snowEnabled)));

syncWorldBackdrop(state.tree.atmosphere);
treeScene.updateTree(state.tree);
treeScene.updateGifts(state.gifts);
treeScene.updateCameraFraming(true);
renderMediaComposer();
updateCopyAndSummary();
renderCommunityUI();
renderShopUI();

// ============================================================================
// Unified Web + Android + iPhone PWA Auto-Update & Install Experience
// ============================================================================
let deferredInstallPrompt = null;

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
});

document.getElementById('btn-install-app')?.addEventListener('click', async () => {
  sound.playSoftClick();
  if (deferredInstallPrompt) {
    deferredInstallPrompt.prompt();
    const res = await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    if (res?.outcome === 'accepted') {
      showToast('📲 ¡App instalada en tu dispositivo! Todas las mejoras se actualizarán automáticamente ✨', 5200);
    }
    return;
  }
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
  if (isIOS) {
    showToast(
      '📲 En iPhone (Safari): toca el ícono Compartir ↑ abajo y elige "Agregar a pantalla de inicio" para instalar Mi Árbol 3D.',
      6500
    );
  } else {
    showToast(
      '📲 En Android o PC (Chrome): abre el menú ⋮ y selecciona "Instalar aplicación" o "Agregar a pantalla principal".',
      6000
    );
  }
});

if ('serviceWorker' in navigator && window.location.protocol !== 'file:') {
  let hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController && !isRefreshingApp) {
      performCleanAppRefresh({ reason: 'new_deploy', delayMs: 800 });
    }
    hadController = true;
  });

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('./sw.js', { scope: './' })
      .then((reg) => {
        reg.update().catch(() => {});
        setInterval(() => reg.update().catch(() => {}), 60000);
      })
      .catch(() => {});
  });
}

