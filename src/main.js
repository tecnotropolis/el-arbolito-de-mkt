import './styles/main.css';
import {
  BAUBLE_STYLES,
  GIFT_CATEGORIES,
  GIFT_COLORS,
  GIFT_MATERIALS,
  GIFT_SHAPES,
  GLAZES,
  I18N,
  LIGHT_MODES,
  RIBBON_COLORS,
  TOPPERS,
} from './data/catalog.js';
import { TreeStore } from './services/storage.js';
import { CommunityStore } from './services/communityStore.js';
import { AuthStore, HeartsStore, getGiftHeartValue } from './services/authStore.js';
import { SHOP_CATEGORIES, SHOP_ITEMS } from './data/shopCatalog.js';
import {
  GIF_PRESETS,
  MUSIC_PRESETS,
  deleteMediaFile,
  getMediaObjectUrl,
  parseMusicUrl,
  parseVideoUrl,
  sanitizeExternalUrl,
  saveMediaFile,
} from './services/mediaStore.js';
import { Soundscape } from './audio/soundscape.js';
import { TreeScene } from './scene/TreeScene.js';
import { closeDialogSmoothly, enhanceDialog, initAccessibleValidation } from './ui/dialogs.js';

const SHAPE_SVGS = {
  cube: `<svg viewBox="0 0 28 28" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="5" y="9" width="18" height="14" rx="2"/><rect x="4" y="6" width="20" height="4" rx="1"/><line x1="14" y1="6" x2="14" y2="23"/></svg>`,
  tall: `<svg viewBox="0 0 28 28" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="7" y="7" width="14" height="17" rx="2"/><rect x="6" y="4" width="16" height="4" rx="1"/><line x1="14" y1="4" x2="14" y2="24"/></svg>`,
  flat: `<svg viewBox="0 0 28 28" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="13" width="22" height="10" rx="2"/><rect x="2" y="10" width="24" height="4" rx="1"/><line x1="14" y1="10" x2="14" y2="23"/></svg>`,
  hatbox: `<svg viewBox="0 0 28 28" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6"><ellipse cx="14" cy="9" rx="9" ry="3.2"/><path d="M5 9v10c0 1.8 4 3.2 9 3.2s9-1.4 9-3.2V9"/><line x1="14" y1="12" x2="14" y2="22"/></svg>`,
};

const REACTION_EMOJIS = ['❤️', '✨', '🥂', '🎄', '🏆'];

// Application state
const state = TreeStore.load();
let community = CommunityStore.load();
let currentUser = AuthStore.getSession();
let heartsWallet = HeartsStore.load(state.gifts);
let visitingParticipantId = null; // null = own tree, participant id = visiting read-only tree
let activeDrawer = null; // 'gift' | 'tree' | 'community' | 'shop' | null
let activeCommunityTab = 'live'; // 'live' | 'requests'
let activeShopCategory = 'all';
let activeAuthTab = 'register';
let activeUnwrappedGiftId = null;
let activeMediaTab = 'photo';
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
  participantsList: document.getElementById('participants-list'),
  swapRequestForm: document.getElementById('swap-request-form'),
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

  btnOwnerToggle: document.getElementById('btn-owner-toggle'),
  ownerToggleLabel: document.getElementById('owner-toggle-label'),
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
  glazeSwatches: document.getElementById('glaze-swatches'),
  topperGrid: document.getElementById('topper-grid'),
  lightsGrid: document.getElementById('lights-grid'),
  baublesGrid: document.getElementById('baubles-grid'),
  inputUnlockDate: document.getElementById('input-unlock-date'),
  togglePreviewUnlock: document.getElementById('toggle-preview-unlock'),
  btnTreeSave: document.getElementById('btn-tree-save'),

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
  accessCodeValue: document.getElementById('access-code-value'),
  btnCopyLink: document.getElementById('btn-copy-link'),
  btnCopyCode: document.getElementById('btn-copy-code'),

  helpDialog: document.getElementById('help-dialog'),
};

function t() {
  return I18N[state.lang] || I18N.es;
}

function getDaysUntilUnlock() {
  const unlock = new Date(state.tree.unlockDate || '2026-12-25T00:00:00');
  const now = new Date();
  const diffMs = unlock.getTime() - now.getTime();
  return Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
}

function formatUnlockDate() {
  const unlock = new Date(state.tree.unlockDate || '2026-12-25T00:00:00');
  const locale = state.lang === 'en' ? 'en-US' : state.lang === 'pt' ? 'pt-BR' : 'es-ES';
  return unlock.toLocaleDateString(locale, { day: 'numeric', month: 'long' });
}

function canUnwrapGifts() {
  return state.isOwnerMode || state.previewUnlock || getDaysUntilUnlock() <= 0;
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
      showToast('✨ ¡La estrella de El Arbolito de MKT iluminó todo el bosque!', 3200);
    } else {
      sound.playTreeNote(normY);
    }
  },
  onElfClick: (spec, quote) => {
    sound.playElfDelivery();
    showToast(quote, 4600);
  },
  onGiftClick: (giftId) => {
    const visitor = getActiveParticipant();
    const gifts = visitor ? visitor.gifts : state.gifts;
    const gift = gifts.find((g) => g.id === giftId);
    if (!gift) return;

    if (visitor) {
      sound.playRattle();
      treeScene.wiggleGift(gift.id);
      showToast(
        `🔒 Regalo privado de ${gift.sender} para ${visitor.shortName}. Solo ${visitor.shortName} puede abrirlo — puedes pedírselo desde "Pedir regalo".`,
        5200
      );
      return;
    }

    if (canUnwrapGifts()) {
      openGiftCard(gift);
    } else {
      sound.playRattle();
      treeScene.wiggleGift(gift.id);
      showToast(t().lockedToast(gift.sender, getDaysUntilUnlock()), 4800);
    }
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

function openGiftCard(gift) {
  activeUnwrappedGiftId = gift.id;
  sound.playUnwrap();
  treeScene.unwrapGift(gift.id);

  const cat = GIFT_CATEGORIES.find((c) => c.id === gift.category) || GIFT_CATEGORIES[0];
  el.unwrapCategory.textContent = `${cat.icon} ${cat.name[state.lang]}`;
  el.unwrapFromLabel.textContent = t().openGiftFrom;
  el.unwrapSender.textContent = gift.sender;
  el.unwrapMessage.textContent = `“${gift.message}”`;
  el.unwrapReactLabel.textContent = t().reactPrompt;

  const boxColor = GIFT_COLORS.find((c) => c.id === gift.color)?.name[state.lang] || '';
  const boxMat = GIFT_MATERIALS.find((m) => m.id === gift.material)?.name[state.lang] || '';
  const boxShape = GIFT_SHAPES.find((s) => s.id === gift.shape)?.name[state.lang] || '';
  const boxRibbon = RIBBON_COLORS.find((r) => r.id === gift.ribbon)?.name[state.lang] || '';
  el.unwrapMeta.textContent = t().giftSummary(boxColor, boxMat, boxShape, boxRibbon);

  renderUnwrapMedia(gift);
  renderReactionBar(gift);
  // Brief beat so user enjoys the 3D lid-pop + golden sparkle burst before card opens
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
      gift.reactions = gift.reactions || {};
      gift.reactions[emoji] = (gift.reactions[emoji] || 0) + 1;
      TreeStore.save(state);
      sound.playSparkle();
      renderReactionBar(gift);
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

  // Toppers
  el.topperGrid.innerHTML = '';
  TOPPERS.forEach((top) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'option-card';
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-checked', String(state.tree.topper === top.id));
    btn.innerHTML = `<span class="option-card__icon">${top.icon}</span><span class="option-card__title">${top.name[lang]}</span>`;
    btn.addEventListener('click', () => {
      state.tree.topper = top.id;
      applyThemeAndTree();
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

  el.inputTreeName.value = state.tree.name;
  el.inputUnlockDate.value = (state.tree.unlockDate || '2026-12-25').slice(0, 10);
  el.togglePreviewUnlock.checked = Boolean(state.previewUnlock);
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
  if (canUnwrapGifts()) {
    el.liveClock.textContent =
      state.lang === 'en' ? '✦ Open now' : state.lang === 'pt' ? '✦ Aberto' : '✦ Abiertos';
    return;
  }
  const unlock = new Date(state.tree.unlockDate || '2026-12-25T00:00:00');
  const diff = Math.max(0, unlock.getTime() - Date.now());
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

  gifts.forEach((gift) => {
    const colorHex = GIFT_COLORS.find((c) => c.id === gift.color)?.hex || '#e6c786';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'gift-pill';
    const shortName = gift.sender.split('·')[0].trim();
    const hasMedia = Array.isArray(gift.attachments) && gift.attachments.length > 0;
    btn.title = visitor
      ? `🔒 Regalo de ${gift.sender} para ${visitor.shortName} (solo lectura)`
      : hasMedia
        ? `${gift.sender} · Incluye multimedia`
        : gift.sender;
    const badge = visitor
      ? '<span class="gift-pill__media-dot" aria-hidden="true">🔒</span>'
      : hasMedia
        ? '<span class="gift-pill__media-dot" aria-hidden="true">♪</span>'
        : '';
    btn.innerHTML = `<span class="gift-pill__dot" style="background:${colorHex}"></span><span>${shortName}</span>${badge}`;

    btn.addEventListener('mouseenter', () => {
      treeScene.highlightGift(gift.id);
      treeScene.focusGift(gift.id);
    });
    btn.addEventListener('mouseleave', () => {
      treeScene.highlightGift(null);
    });
    btn.addEventListener('click', () => {
      treeScene.focusGift(gift.id);
      if (visitor) {
        sound.playRattle();
        treeScene.wiggleGift(gift.id);
        showToast(
          `🔒 Solo ${visitor.shortName} puede abrir el regalo de ${gift.sender}. Usa "Pedir regalo" para solicitarlo.`,
          4800
        );
        return;
      }
      if (canUnwrapGifts()) {
        openGiftCard(gift);
      } else {
        sound.playRattle();
        treeScene.wiggleGift(gift.id);
        showToast(t().lockedToast(gift.sender, getDaysUntilUnlock()), 4800);
      }
    });

    el.giftPills.appendChild(btn);
  });
}

function applyThemeAndTree() {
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
  }
}

function getOwnerPublicTreeName() {
  if (currentUser?.name) {
    return `El Arbolito de Navidad de ${currentUser.name}`;
  }
  return state.tree.name || 'El Arbolito de MKT';
}

function updateCopyAndSummary() {
  const dict = t();
  const visitor = getActiveParticipant();
  const displayedTree = visitor ? visitor.tree : state.tree;
  const displayedGifts = visitor ? visitor.gifts : state.gifts;
  const ownerPublicName = getOwnerPublicTreeName();

  document.documentElement.lang = state.lang;
  document.title = visitor ? `${displayedTree.name} · 3D` : `${ownerPublicName} · 3D`;

  el.langSelect.value = state.lang;
  // Owner sees "Mi Árbol de Navidad"; visiting others shows "El Arbolito de Navidad de <Nombre>"!
  el.treeTitle.textContent = visitor ? displayedTree.name : 'Mi Árbol de Navidad';
  el.treeSubtitle.textContent = visitor
    ? visitor.tree.subtitle
    : currentUser?.name
      ? `${ownerPublicName} · Edición 2026`
      : dict.tagline;

  if (el.wordmarkText) {
    el.wordmarkText.textContent = visitor ? displayedTree.name : 'Mi Árbol de Navidad';
  }
  if (el.accountPillLabel) {
    el.accountPillLabel.textContent = currentUser?.name ? currentUser.name : 'Ingresar';
  }
  if (el.heartsBalanceLabel) {
    el.heartsBalanceLabel.textContent = String(heartsWallet.balance);
  }

  el.giftCount.textContent = dict.giftsCount(displayedGifts.length);
  updateLiveClock();

  if (visitor) {
    el.unlockCountdown.textContent = `🔒 Árbol privado de ${visitor.shortName} · Puedes ver sus regalos pero no abrirlos.`;
  } else if (canUnwrapGifts()) {
    el.unlockCountdown.textContent = dict.demoUnlockedHint;
  } else {
    el.unlockCountdown.textContent = dict.opensIn(getDaysUntilUnlock(), formatUnlockDate());
  }

  el.dragHintText.textContent = dict.dragHint;
  el.labelLeaveGift.textContent = visitor ? `Dejar regalo a ${visitor.shortName}` : dict.leaveGift;
  el.labelCustomizeTree.textContent = dict.customizeTree;
  el.labelShareTree.textContent = dict.shareTree;

  if (el.btnCustomizeTree) {
    el.btnCustomizeTree.hidden = Boolean(visitor);
  }
  if (el.visitingBanner) {
    el.visitingBanner.hidden = !visitor;
    if (visitor && el.visitingBannerText) {
      el.visitingBannerText.textContent = `Viendo el árbol de ${visitor.name} · ${displayedGifts.length} regalos (solo lectura)`;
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

  el.btnOwnerToggle.setAttribute('aria-pressed', String(state.isOwnerMode));
  el.ownerToggleLabel.textContent = state.isOwnerMode ? `${dict.ownerMode} ✓` : dict.ownerMode;

  document.getElementById('legend-shape').textContent = dict.shape;
  document.getElementById('legend-material').textContent = dict.material;
  document.getElementById('legend-color').textContent = dict.color;
  document.getElementById('legend-ribbon').textContent = dict.ribbon;
  document.getElementById('label-sender').textContent = dict.yourName;
  document.getElementById('sender-hint').textContent = dict.yourNameHint;
  el.giftSenderInput.placeholder = dict.yourNamePlaceholder;
  document.getElementById('legend-category').textContent = dict.category;
  document.getElementById('label-message').textContent = dict.yourMessage;
  document.getElementById('message-hint').textContent = dict.yourMessageHint;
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
  document.getElementById('label-unlock-date').textContent = dict.unlockDateLabel;
  document.getElementById('label-preview-unlock').textContent = dict.previewUnlockLabel;
  el.btnTreeSave.textContent = `${dict.saveTree} ✨`;

  document.getElementById('share-title').textContent = dict.shareTitle;
  document.getElementById('share-desc').textContent = dict.shareDesc;
  document.getElementById('access-code-label').textContent = dict.accessCodeLabel;
  el.btnCopyLink.textContent = dict.copyLink;
  document.getElementById('help-title').textContent = dict.helpTitle;

  renderGiftPickers();
  renderTreePickers();
  renderGiftPills();
  updateMoodBar();
}

// Keep live countdown fresh every 30s
setInterval(updateLiveClock, 30000);

// Event Listeners
el.btnMagicSparkle?.addEventListener('click', () => {
  treeScene.triggerMagicWave();
  sound.playPlaceGift();
});

document.getElementById('btn-summon-elf')?.addEventListener('click', () => {
  treeScene.summonElfVisit();
  sound.playElfDelivery();
  showToast('🎅 ¡Un duende de MKT salió a saludar entre la nieve! ✨', 3400);
});

el.moodDots.forEach((dot) => {
  dot.addEventListener('click', () => {
    const mood = dot.dataset.mood;
    if (!mood) return;
    state.tree.atmosphere = mood;
    applyThemeAndTree();
  });
});

el.btnLeaveGift.addEventListener('click', () => {
  sound.playSoftClick();
  openDrawer('gift');
});

el.btnCustomizeTree.addEventListener('click', () => {
  sound.playSoftClick();
  openDrawer('tree');
});

el.btnShareTree.addEventListener('click', () => {
  sound.playSoftClick();
  el.shareUrlDisplay.textContent = `${window.location.origin}/?tree=${state.tree.id}`;
  el.accessCodeValue.textContent = state.tree.accessCode;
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
el.btnOwnerToggle.addEventListener('click', () => {
  state.isOwnerMode = !state.isOwnerMode;
  sound.playSparkle();
  TreeStore.save(state);
  updateCopyAndSummary();
  if (state.isOwnerMode) {
    showToast('✨ Modo Anfitrión activo: haz clic sobre cualquier regalo 3D para abrirlo y leer su mensaje.', 4500);
  } else {
    showToast('🎁 Vista Invitado activa: los mensajes vuelven a estar sellados hasta la fecha de apertura.', 3800);
  }
});

el.btnAtmosphere.addEventListener('click', () => {
  const order = ['sunset_snow', 'velada', 'nordic', 'aurora'];
  const idx = order.indexOf(state.tree.atmosphere);
  state.tree.atmosphere = order[(idx + 1) % order.length];
  applyThemeAndTree();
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
    accept: 'image/jpeg,image/png,image/webp,image/avif',
    uploadLabel: 'Subir foto desde tu dispositivo',
    placeholder: 'O pega un enlace de imagen (https://...)',
  },
  gif: {
    icon: '✨',
    accept: 'image/gif,image/webp',
    uploadLabel: 'Subir GIF animado (.gif)',
    placeholder: 'O pega un enlace de GIF (https://...)',
  },
  video: {
    icon: '🎬',
    accept: 'video/mp4,video/webm,video/quicktime',
    uploadLabel: 'Subir video (.mp4, .webm, .mov)',
    placeholder: 'O pega un enlace de YouTube, Vimeo o MP4...',
  },
  music: {
    icon: '🎵',
    accept: 'audio/mpeg,audio/wav,audio/ogg,audio/mp4,audio/aac,audio/x-m4a',
    uploadLabel: 'Subir canción o audio (.mp3, .wav, .m4a)',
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
  if (file.size > 28 * 1024 * 1024) {
    showToast('El archivo supera 28 MB. Elige uno más liviano o pega un enlace.', 4000);
    return;
  }
  const saved = await saveMediaFile(file);
  const detectedKind =
    activeMediaTab === 'gif' || file.type === 'image/gif'
      ? 'gif'
      : file.type.startsWith('video/')
        ? 'video'
        : file.type.startsWith('audio/')
          ? 'music'
          : 'photo';

  giftDraft.attachments.push({
    id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    kind: detectedKind,
    sourceType: 'file',
    mediaKey: saved.mediaKey,
    mimeType: saved.mimeType,
    name: saved.name,
  });
  sound.playSparkle();
  renderDraftAttachments();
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

el.btnGiftSubmit.addEventListener('click', () => {
  if (!el.giftStep2.reportValidity()) return;

  const visitor = getActiveParticipant();
  const newGift = {
    id: `gift-${Date.now()}`,
    sender: el.giftSenderInput.value.trim(),
    size: giftDraft.size || 'small',
    category: giftDraft.category,
    message: el.giftMessageInput.value.trim(),
    shape: giftDraft.shape,
    material: giftDraft.material,
    color: giftDraft.color,
    ribbon: giftDraft.ribbon,
    attachments: [...giftDraft.attachments],
    createdAt: new Date().toISOString(),
    reactions: {},
  };

  const heartsEarned = getGiftHeartValue(newGift);

  if (visitor) {
    visitor.gifts.push(newGift);
    CommunityStore.save(community);
  } else {
    state.gifts.push(newGift);
    TreeStore.save(state);
    // Earn +10 ❤️ (pequeño) or +20 ❤️ (grande) for every gift received under your tree!
    heartsWallet.balance += heartsEarned;
    heartsWallet.history.unshift({
      id: `h-${Date.now()}`,
      delta: heartsEarned,
      label: `Regalo ${newGift.size === 'large' ? 'grande' : 'pequeño'} de ${newGift.sender}`,
      createdAt: new Date().toISOString(),
    });
    HeartsStore.save(heartsWallet);
  }

  giftDraft.attachments = [];
  renderDraftAttachments();
  el.giftStep2.reset();
  el.charCounter.textContent = '0/400';
  closeDrawers(true);

  const displayedGifts = visitor ? visitor.gifts : state.gifts;
  treeScene.updateGifts(displayedGifts, newGift.id);
  sound.playElfDelivery();
  updateCopyAndSummary();
  renderCommunityUI();
  renderShopUI();
  showToast(
    visitor
      ? `🎅 ¡Un duende dejó el regalo ${newGift.size === 'large' ? 'grande' : 'pequeño'} de ${newGift.sender} en ${visitor.tree.name}! ✨`
      : `🎅 ¡Un duende colocó tu regalo y ganaste ❤️ +${heartsEarned} Corazones! ✨`,
    5400
  );
});

// ============================================================================
// Simultaneous Live Participants, Read-Only Tree Visiting & Gift-Swap Requests
// ============================================================================
function getActiveParticipant() {
  if (!visitingParticipantId) return null;
  return community.participants.find((p) => p.id === visitingParticipantId) || null;
}

function getDisplayedTree() {
  return getActiveParticipant()?.tree || state.tree;
}

function switchToTreeView(participantId) {
  visitingParticipantId = participantId || null;
  const visitor = getActiveParticipant();
  const activeTree = visitor ? visitor.tree : state.tree;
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
      `🎄 Visitando el árbol de ${visitor.name} (${activeGifts.length} regalos · vista privada sin apertura).`,
      4600
    );
  } else {
    showToast(`✨ Volviste a ${state.tree.name}.`, 3000);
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
  const part = community.participants.find((p) => p.id === participantId) || community.participants[0];
  el.swapGiftSelect.innerHTML = '';
  if (!part) return;

  part.gifts.forEach((g) => {
    const opt = document.createElement('option');
    opt.value = g.id;
    opt.textContent = `🎁 Regalo de ${g.sender}`;
    el.swapGiftSelect.appendChild(opt);
  });

  const anyOpt = document.createElement('option');
  anyOpt.value = '__any__';
  anyOpt.textContent = '✨ Cualquier regalo especial';
  el.swapGiftSelect.appendChild(anyOpt);

  if (preselectGiftId && part.gifts.some((g) => g.id === preselectGiftId)) {
    el.swapGiftSelect.value = preselectGiftId;
  }
}

function populateSwapSelectors(preselectParticipantId = null, preselectGiftId = null) {
  if (!el.swapParticipantSelect) return;
  const prevVal = preselectParticipantId || el.swapParticipantSelect.value;
  el.swapParticipantSelect.innerHTML = '';
  community.participants.forEach((p) => {
    const opt = document.createElement('option');
    opt.value = p.id;
    opt.textContent = `${p.name} (${p.gifts.length} regalos)`;
    el.swapParticipantSelect.appendChild(opt);
  });
  if (prevVal && community.participants.some((p) => p.id === prevVal)) {
    el.swapParticipantSelect.value = prevVal;
  }
  populateSwapGiftOptions(el.swapParticipantSelect.value, preselectGiftId);
}

function openRequestFor(participantId, giftId = null) {
  openDrawer('community');
  setCommunityTab('requests');
  populateSwapSelectors(participantId, giftId);
  el.swapMessageInput?.focus();
}

function respondToRequest(requestId, decision) {
  const req = community.requests.find((r) => r.id === requestId);
  if (!req || req.status !== 'pending') return;
  req.status = decision;

  if (decision === 'accepted' && req.direction === 'incoming') {
    const targetPart = community.participants.find((p) => p.id === req.participantId);
    const giftIdx = state.gifts.findIndex((g) => g.id === req.giftId);
    if (targetPart && giftIdx !== -1) {
      const [transferred] = state.gifts.splice(giftIdx, 1);
      targetPart.gifts.push({ ...transferred, id: `tr-${Date.now()}` });
      TreeStore.save(state);
      if (!visitingParticipantId) {
        treeScene.updateGifts(state.gifts);
      } else if (visitingParticipantId === targetPart.id) {
        treeScene.updateGifts(targetPart.gifts);
      }
      treeScene.summonElfVisit();
      sound.playElfDelivery();
      updateCopyAndSummary();
      showToast(`🎁 ¡Cediste "${req.giftLabel}" a ${req.participantName}! Un duende lo llevó a su árbol ✨`, 5200);
    } else {
      sound.playSparkle();
      showToast(`✨ ¡Aceptaste la solicitud de ${req.participantName}!`, 3800);
    }
  } else {
    sound.playSoftClick();
    showToast(`Solicitud de ${req.participantName} declinada.`, 3000);
  }

  CommunityStore.save(community);
  renderCommunityUI();
}

function renderCommunityUI() {
  const onlineCount = 1 + community.participants.filter((p) => p.online).length;
  const pendingIncoming = community.requests.filter(
    (r) => r.direction === 'incoming' && r.status === 'pending'
  ).length;

  if (el.liveCommunityLabel) el.liveCommunityLabel.textContent = `${onlineCount} en vivo`;
  if (el.liveReqBadge) {
    el.liveReqBadge.textContent = String(pendingIncoming);
    el.liveReqBadge.hidden = pendingIncoming === 0;
  }
  if (el.tabLiveLabel) el.tabLiveLabel.textContent = `En vivo (${onlineCount})`;
  if (el.tabRequestsLabel) {
    el.tabRequestsLabel.textContent = `Mensajes (${community.requests.length})`;
  }

  // Render simultaneous participants list (You + team members)
  if (el.participantsList) {
    el.participantsList.innerHTML = '';

    const selfCard = document.createElement('div');
    selfCard.className = `participant-card${visitingParticipantId === null ? ' is-viewing' : ''}`;
    selfCard.innerHTML = `
      <div class="participant-card__top">
        <div class="participant-avatar" style="background:linear-gradient(135deg,#fff3d6,#e7b86c)">
          <span>Tú</span>
          <span class="participant-avatar__dot" aria-hidden="true"></span>
        </div>
        <div class="participant-info">
          <div class="participant-name-row">
            <span class="participant-name"></span>
            <span class="participant-you-tag">Tu árbol</span>
          </div>
          <div class="participant-activity">Participando ahora · Propietario</div>
        </div>
        <span class="participant-count">🎁 ${state.gifts.length}</span>
      </div>
      <div class="participant-actions">
        <button type="button" class="participant-btn ${visitingParticipantId === null ? 'participant-btn--primary' : ''}">
          ${visitingParticipantId === null ? '✦ Viendo ahora' : 'Volver a mi árbol'}
        </button>
      </div>
    `;
    selfCard.querySelector('.participant-name').textContent = getOwnerPublicTreeName();
    selfCard.querySelector('.participant-btn').addEventListener('click', () => {
      switchToTreeView(null);
    });
    el.participantsList.appendChild(selfCard);

    community.participants.forEach((p) => {
      const isViewing = visitingParticipantId === p.id;
      const card = document.createElement('div');
      card.className = `participant-card${isViewing ? ' is-viewing' : ''}`;
      card.innerHTML = `
        <div class="participant-card__top">
          <div class="participant-avatar" style="background:${p.avatarBg}">
            <span>${p.initials}</span>
            <span class="participant-avatar__dot" aria-hidden="true"></span>
          </div>
          <div class="participant-info">
            <div class="participant-name-row">
              <span class="participant-name"></span>
            </div>
            <div class="participant-activity"></div>
          </div>
          <span class="participant-count" title="Regalos privados (solo lectura)">🔒 ${p.gifts.length}</span>
        </div>
        <div class="participant-actions">
          <button type="button" class="participant-btn js-visit-tree ${isViewing ? 'participant-btn--primary' : ''}">
            ${isViewing ? '✦ Viendo árbol' : 'Ver árbol 3D'}
          </button>
          <button type="button" class="participant-btn js-ask-gift">
            💌 Pedir regalo
          </button>
        </div>
      `;
      card.querySelector('.participant-name').textContent = p.name;
      card.querySelector('.participant-activity').textContent = p.activity;
      card.querySelector('.js-visit-tree').addEventListener('click', () => switchToTreeView(p.id));
      card.querySelector('.js-ask-gift').addEventListener('click', () => openRequestFor(p.id));
      el.participantsList.appendChild(card);
    });
  }

  populateSwapSelectors();

  // Render requests inbox
  if (el.requestsList) {
    el.requestsList.innerHTML = '';
    if (community.requests.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'drawer__sub';
      empty.textContent = 'Aún no hay mensajes de intercambio. ¡Envía el primero arriba!';
      el.requestsList.appendChild(empty);
    } else {
      community.requests.forEach((req) => {
        const card = document.createElement('div');
        card.className = 'request-card';
        const statusLabel =
          req.status === 'accepted'
            ? 'Aceptada ✨'
            : req.status === 'declined'
              ? 'Declinada'
              : req.direction === 'incoming'
                ? 'Te escribió'
                : 'Enviada';
        const statusMod =
          req.status === 'accepted'
            ? ' request-status--accepted'
            : req.status === 'declined'
              ? ' request-status--declined'
              : '';
        const whoText =
          req.direction === 'incoming'
            ? `De ${req.participantName}`
            : `Para ${req.participantName}`;

        card.innerHTML = `
          <div class="request-card__head">
            <span class="request-card__who"></span>
            <span class="request-status${statusMod}">${statusLabel}</span>
          </div>
          <div class="request-card__gift"></div>
          <p class="request-card__msg"></p>
        `;
        card.querySelector('.request-card__who').textContent = whoText;
        card.querySelector('.request-card__gift').textContent = `🎁 ${req.giftLabel}`;
        card.querySelector('.request-card__msg').textContent = req.message;

        if (req.direction === 'incoming' && req.status === 'pending') {
          const actions = document.createElement('div');
          actions.className = 'request-card__actions';
          const acceptBtn = document.createElement('button');
          acceptBtn.type = 'button';
          acceptBtn.className = 'participant-btn participant-btn--primary';
          acceptBtn.textContent = 'Aceptar y ceder 🎁';
          acceptBtn.addEventListener('click', () => respondToRequest(req.id, 'accepted'));

          const declineBtn = document.createElement('button');
          declineBtn.type = 'button';
          declineBtn.className = 'participant-btn';
          declineBtn.textContent = 'Declinar';
          declineBtn.addEventListener('click', () => respondToRequest(req.id, 'declined'));

          actions.append(acceptBtn, declineBtn);
          card.appendChild(actions);
        }

        el.requestsList.appendChild(card);
      });
    }
  }
}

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

el.swapRequestForm?.addEventListener('submit', (e) => {
  e.preventDefault();
  const partId = el.swapParticipantSelect?.value;
  const giftId = el.swapGiftSelect?.value;
  const msg = el.swapMessageInput?.value.trim();
  const part = community.participants.find((p) => p.id === partId);
  if (!part) return;
  if (!msg || msg.length < 4) {
    showToast('Escribe un mensaje breve pidiendo el regalo antes de enviar.', 3400);
    el.swapMessageInput?.focus();
    return;
  }

  const chosenGift = part.gifts.find((g) => g.id === giftId);
  const giftLabel = chosenGift ? `Regalo de ${chosenGift.sender}` : 'Regalo especial de su árbol';

  community.requests.unshift({
    id: `req-${Date.now()}`,
    direction: 'outgoing',
    participantId: part.id,
    participantName: part.name,
    giftId: giftId || '__any__',
    giftLabel,
    message: msg,
    status: 'pending',
    createdAt: new Date().toISOString(),
  });
  CommunityStore.save(community);
  el.swapMessageInput.value = '';
  sound.playSparkle();
  renderCommunityUI();
  showToast(`💌 ¡Mensaje enviado a ${part.name} pidiendo "${giftLabel}"! ✨`, 4800);
});

CommunityStore.initLiveSync((fresh) => {
  community = fresh;
  renderCommunityUI();
  if (visitingParticipantId) {
    const v = getActiveParticipant();
    if (v) {
      treeScene.updateGifts(v.gifts);
      updateCopyAndSummary();
    }
  }
});

// Tree customizer live inputs
el.inputTreeName.addEventListener('input', (e) => {
  const val = e.target.value.trim();
  state.tree.name = val || 'El Arbolito de MKT';
  el.treeTitle.textContent = state.tree.name;
  document.title = `${state.tree.name} · 3D`;
  TreeStore.save(state);
});

el.inputUnlockDate.addEventListener('change', (e) => {
  if (!e.target.value) return;
  state.tree.unlockDate = `${e.target.value}T00:00:00`;
  TreeStore.save(state);
  updateCopyAndSummary();
});

el.togglePreviewUnlock.addEventListener('change', (e) => {
  state.previewUnlock = e.target.checked;
  TreeStore.save(state);
  updateCopyAndSummary();
});

el.btnTreeSave.addEventListener('click', () => {
  sound.playSparkle();
  TreeStore.save(state);
  closeDrawers(true);
  showToast('✨ Estilo de El Arbolito de MKT guardado.', 3200);
});

// Share copy actions
el.btnCopyLink.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(el.shareUrlDisplay.textContent);
  } catch {
    // ignore clipboard fallback
  }
  sound.playSoftClick();
  showToast(t().copiedToast);
});

el.btnCopyCode.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(state.tree.accessCode);
  } catch {
    // ignore
  }
  sound.playSoftClick();
  showToast(t().codeCopiedToast);
});

// ============================================================================
// Boutique de Corazones (Canje de Decoraciones para Otros Árboles)
// ============================================================================
function renderShopUI() {
  if (el.heartsBalanceLabel) el.heartsBalanceLabel.textContent = String(heartsWallet.balance);
  if (el.shopBalanceValue) el.shopBalanceValue.textContent = String(heartsWallet.balance);

  // Target tree selector (defaults to visited participant or first participant!)
  if (el.shopTargetSelect) {
    const prev = el.shopTargetSelect.value || visitingParticipantId || community.participants[0]?.id;
    el.shopTargetSelect.innerHTML = '';
    community.participants.forEach((p) => {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = `🎄 ${p.tree.name}`;
      el.shopTargetSelect.appendChild(opt);
    });
    const ownOpt = document.createElement('option');
    ownOpt.value = '__self__';
    ownOpt.textContent = `✦ Mi Árbol de Navidad (${getOwnerPublicTreeName()})`;
    el.shopTargetSelect.appendChild(ownOpt);

    if (prev && [...el.shopTargetSelect.options].some((o) => o.value === prev)) {
      el.shopTargetSelect.value = prev;
    }
  }

  // Category filter pills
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

  // Redeemable items list
  if (el.shopItemsGrid) {
    el.shopItemsGrid.innerHTML = '';
    const items =
      activeShopCategory === 'all'
        ? SHOP_ITEMS
        : SHOP_ITEMS.filter((it) => it.category === activeShopCategory);

    items.forEach((item) => {
      const canAfford = heartsWallet.balance >= item.price;
      const row = document.createElement('div');
      row.className = 'shop-item';
      row.innerHTML = `
        <span class="shop-item__icon" aria-hidden="true">${item.icon}</span>
        <div class="shop-item__info">
          <div class="shop-item__name"></div>
          <div class="shop-item__desc"></div>
        </div>
        <button type="button" class="shop-item__buy" ${canAfford ? '' : 'disabled'}>
          ❤️ ${item.price}
        </button>
      `;
      row.querySelector('.shop-item__name').textContent = item.name;
      row.querySelector('.shop-item__desc').textContent = item.desc;
      row.querySelector('.shop-item__buy').addEventListener('click', () => redeemShopItem(item));
      el.shopItemsGrid.appendChild(row);
    });
  }

  // Transaction history
  if (el.shopHistoryList) {
    el.shopHistoryList.innerHTML = '';
    const recent = heartsWallet.history.slice(0, 8);
    if (recent.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'drawer__sub';
      empty.textContent = 'Recibe regalos para ganar Corazones y regalar decoraciones.';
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

function redeemShopItem(item) {
  if (heartsWallet.balance < item.price) {
    showToast(`Necesitas ❤️ ${item.price} Corazones para canjear "${item.name}".`, 3600);
    return;
  }

  const targetId = el.shopTargetSelect?.value || community.participants[0]?.id;
  const isSelf = targetId === '__self__';
  const targetPart = isSelf ? null : community.participants.find((p) => p.id === targetId);
  const targetTree = isSelf ? state.tree : targetPart?.tree;
  if (!targetTree) return;

  // Deduct Corazones & log
  heartsWallet.balance -= item.price;
  const targetLabel = isSelf ? 'Mi Árbol de Navidad' : targetPart.tree.name;
  heartsWallet.history.unshift({
    id: `h-${Date.now()}`,
    delta: -item.price,
    label: `${item.name} → ${targetLabel}`,
    createdAt: new Date().toISOString(),
  });
  HeartsStore.save(heartsWallet);

  // Apply real 3D decoration to the target tree!
  const { type, value } = item.effect;
  if (type === 'baubles' || type === 'lights' || type === 'topper' || type === 'glaze' || type === 'atmosphere') {
    targetTree[type] = value;
  }

  if (isSelf) {
    TreeStore.save(state);
  } else {
    CommunityStore.save(community);
  }

  // Switch cleanly to view the decorated tree & launch celebratory sparkles + elf!
  if (isSelf && visitingParticipantId !== null) {
    switchToTreeView(null);
  } else if (!isSelf && visitingParticipantId !== targetPart.id) {
    switchToTreeView(targetPart.id);
  } else {
    applyThemeAndTree();
  }

  treeScene.triggerMagicWave();
  if (type === 'magic_show') {
    treeScene.summonElfVisit();
  }
  sound.playElfDelivery();
  updateCopyAndSummary();
  renderShopUI();
  showToast(`❤️ ¡Canjeaste ${item.name} (-${item.price} ❤️) para ${targetLabel}! ✨`, 5200);
}

el.btnHeartsShop?.addEventListener('click', () => {
  sound.playSoftClick();
  if (activeDrawer === 'shop') {
    closeDrawers(true);
  } else {
    openDrawer('shop');
  }
});

// ============================================================================
// Simple Registration & Login (Solo Nombre, Correo y Clave)
// ============================================================================
function setAuthTab(tab) {
  activeAuthTab = tab === 'login' ? 'login' : 'register';
  el.authTabs.forEach((b) => b.setAttribute('aria-selected', String(b.dataset.authTab === activeAuthTab)));
  if (el.authNameField) el.authNameField.hidden = activeAuthTab === 'login';
  if (el.authNameInput) el.authNameInput.required = activeAuthTab === 'register';
  if (el.btnAuthSubmit) {
    el.btnAuthSubmit.textContent =
      activeAuthTab === 'register'
        ? 'Crear y entrar a Mi Árbol de Navidad ✨'
        : 'Ingresar a Mi Árbol de Navidad ✨';
  }
  if (el.authError) el.authError.hidden = true;
}

function openAuthModal() {
  if (el.btnAuthLogout) el.btnAuthLogout.hidden = !currentUser;
  setAuthTab(currentUser ? 'login' : 'register');
  if (currentUser) {
    if (el.authNameInput) el.authNameInput.value = currentUser.name || '';
    if (el.authEmailInput) el.authEmailInput.value = currentUser.email || '';
  }
  el.authDialog?.showModal();
}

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

el.authForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (el.authError) el.authError.hidden = true;

  const name = el.authNameInput?.value.trim() || '';
  const email = el.authEmailInput?.value.trim() || '';
  const password = el.authPasswordInput?.value || '';

  const res =
    activeAuthTab === 'register'
      ? await AuthStore.register({ name, email, password })
      : await AuthStore.login({ email, password });

  if (!res.ok) {
    if (el.authError) {
      el.authError.textContent = res.error;
      el.authError.hidden = false;
    }
    sound.playRattle();
    return;
  }

  currentUser = res.user;
  state.tree.name = `El Arbolito de Navidad de ${currentUser.name}`;
  if (el.inputTreeName) el.inputTreeName.value = state.tree.name;
  TreeStore.save(state);
  CommunityStore.syncUser({
    id: currentUser.id,
    name: currentUser.name,
    email: currentUser.email,
    treeName: state.tree.name,
    createdAt: currentUser.createdAt,
  });

  el.authForm.reset();
  closeDialogSmoothly(el.authDialog);
  visitingParticipantId = null;
  sound.playElfDelivery();
  treeScene.triggerMagicWave();
  updateCopyAndSummary();
  renderCommunityUI();
  renderShopUI();
  showToast(
    `🎄 ¡Bienvenido, ${currentUser.name}! Para los demás tu árbol es "El Arbolito de Navidad de ${currentUser.name}" ✨`,
    5400
  );
});

el.btnAuthLogout?.addEventListener('click', () => {
  AuthStore.logout();
  currentUser = null;
  closeDialogSmoothly(el.authDialog);
  sound.playSoftClick();
  updateCopyAndSummary();
  renderCommunityUI();
  showToast('Cerraste sesión. Puedes ingresar con otro correo cuando quieras.', 3600);
});

// Enhance native dialogs with modern-web-guidance fallbacks
enhanceDialog(el.authDialog);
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
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('./sw.js', { scope: './' })
      .then((reg) => {
        reg.update().catch(() => {});
      })
      .catch(() => {});
  });
}

