import { GIFT_COLORS, RIBBON_COLORS } from '../data/catalog.js';
import { SHOP_ITEMS } from '../data/shopCatalog.js';
import { CommunityStore } from '../services/communityStore.js';
import { GIF_PRESETS, MUSIC_PRESETS, sanitizeExternalUrl } from '../services/mediaStore.js';

const BUNDLABLE_SHOP_ITEMS = SHOP_ITEMS.filter(
  (it) => !['krampus_heist', 'super_krampus_heist', 'jefe_supremo'].includes(it.effect?.type)
);

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getBoxHex(colorId) {
  return GIFT_COLORS.find((c) => c.id === colorId)?.hex || '#9E3326';
}

function getRibbonHex(ribbonId) {
  return RIBBON_COLORS.find((r) => r.id === ribbonId)?.hex || '#C9A45C';
}

function formatMediaBadges(kinds = [], hasBoutiqueItem = false) {
  const chips = [];
  if (hasBoutiqueItem) {
    chips.push('<span class="mkt-chip mkt-chip--boutique">🛍️ Incluye artículo sorpresa de la Tienda</span>');
  }
  if (!Array.isArray(kinds) || kinds.length === 0) {
    if (!hasBoutiqueItem) chips.push('<span class="mkt-chip">💌 Mensaje secreto</span>');
    return chips.join('');
  }
  const map = {
    photo: '📸 Foto',
    gif: '🎞️ GIF',
    video: '🎬 Video',
    music: '🎵 Música',
  };
  const uniq = [...new Set(kinds)];
  uniq.forEach((k) => chips.push(`<span class="mkt-chip">${map[k] || '🎁 Sorpresa'}</span>`));
  return chips.join('');
}

/**
 * Downscales an uploaded photo into a lightweight JPEG data URL (max 760px)
 * so every participant across Web, Android, and iPhone can view it when unwrapped.
 */
function compressImageToDataUrl(file, maxDim = 760, quality = 0.8) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer la imagen'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Formato de imagen no soportado'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function readAudioAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    if (file.size > 1024 * 1024) {
      reject(new Error('El audio subido debe pesar menos de 1 MB (o pega un enlace de Spotify/YouTube).'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer el audio'));
    reader.onload = () => resolve(String(reader.result || ''));
    reader.readAsDataURL(file);
  });
}

export function createGiftMarketController({
  dialog,
  getCommunity,
  getCurrentUser,
  getHeartsBalance,
  applyLiveSnapshot,
  showToast,
  sound,
  openAuthModal,
  openDialogSmoothly,
  onGiftSentToTree,
}) {
  if (!dialog) {
    return { open: () => {}, sync: () => {} };
  }

  let activeTab = 'browse'; // 'browse' | 'sell' | 'inventory'
  let expandedBuyListingId = null;
  let draftAttachments = [];
  let draftColor = 'sealing_red';
  let draftRibbon = 'brass';
  let draftSize = 'small';

  const balanceEl = dialog.querySelector('#market-hearts-balance');
  const browseBadgeEl = dialog.querySelector('#market-tab-browse-count');
  const invBadgeEl = dialog.querySelector('#market-tab-inv-count');
  const tabBtns = dialog.querySelectorAll('[data-market-tab]');
  const panelBrowse = dialog.querySelector('#market-panel-browse');
  const panelSell = dialog.querySelector('#market-panel-sell');
  const panelInventory = dialog.querySelector('#market-panel-inventory');

  const browseListEl = dialog.querySelector('#market-listings-grid');
  const inventoryListEl = dialog.querySelector('#market-inventory-grid');

  // Sell form refs
  const sellForm = dialog.querySelector('#market-sell-form');
  const sellTitleInput = dialog.querySelector('#market-sell-title');
  const sellPriceInput = dialog.querySelector('#market-sell-price');
  const sellMessageInput = dialog.querySelector('#market-sell-message');
  const sellSizeBtns = dialog.querySelectorAll('[data-market-size]');
  const sellColorWrap = dialog.querySelector('#market-color-swatches');
  const sellRibbonWrap = dialog.querySelector('#market-ribbon-swatches');
  const sellMediaKind = dialog.querySelector('#market-media-kind');
  const sellMediaUrl = dialog.querySelector('#market-media-url');
  const sellBtnAddUrl = dialog.querySelector('#market-btn-add-url');
  const sellFileInput = dialog.querySelector('#market-media-file');
  const sellPresetsWrap = dialog.querySelector('#market-media-presets');
  const sellAttList = dialog.querySelector('#market-draft-attachments');
  const sellShopSelect = dialog.querySelector('#market-sell-shop-item');
  const sellShopHint = dialog.querySelector('#market-sell-shop-hint');
  const sellSubmitBtn = dialog.querySelector('#market-btn-publish');

  function populateBoutiqueSelect() {
    if (!sellShopSelect) return;
    const prev = sellShopSelect.value;
    sellShopSelect.innerHTML = '<option value="">— Ninguno (solo mensaje y/o multimedia) —</option>';
    BUNDLABLE_SHOP_ITEMS.forEach((it) => {
      const opt = document.createElement('option');
      opt.value = it.id;
      opt.textContent = `${it.icon || '✨'} ${it.name} (costo: ❤️ ${it.price})`;
      sellShopSelect.appendChild(opt);
    });
    if (prev && BUNDLABLE_SHOP_ITEMS.some((it) => it.id === prev)) {
      sellShopSelect.value = prev;
    }
    updatePublishBtnLabel();
  }

  function getSelectedBundledShopItem() {
    const id = sellShopSelect?.value || '';
    if (!id) return null;
    return BUNDLABLE_SHOP_ITEMS.find((it) => it.id === id) || null;
  }

  function updatePublishBtnLabel() {
    const picked = getSelectedBundledShopItem();
    if (sellSubmitBtn) {
      sellSubmitBtn.textContent = picked
        ? `🏷️ Publicar Regalo con ${picked.icon} ${picked.name} (−${picked.price} ❤️)`
        : '🏷️ Publicar Regalo Sorpresa en Venta ✨';
    }
    if (sellShopHint) {
      sellShopHint.textContent = picked
        ? `✨ Se descontarán ❤️ ${picked.price} al publicar para meter "${picked.name}" dentro de la caja (100% reembolsables si retiras la publicación). ¡Quien la compre verá un aviso sorpresa y el destinatario la recibirá directo en su árbol!`
        : 'Puedes meter una Casa 3D, Estrella, Compañero 3D, Bambalinas, Luces, Vagón del Tren o Tropas. Al enviarse la caja, el artículo se aplica automáticamente en el árbol del destinatario (si retiras la publicación sin venderse, te reembolsamos los ❤️).';
    }
  }

  sellShopSelect?.addEventListener('change', () => {
    sound?.playSoftClick?.();
    updatePublishBtnLabel();
  });

  function getActiveRecipients() {
    const community = getCommunity();
    const me = getCurrentUser();
    return (Array.isArray(community.participants) ? community.participants : []).filter(
      (p) => !p.banned && p.approvalStatus !== 'pending' && (!me || p.id !== me.id)
    );
  }

  function getMyRecord() {
    const community = getCommunity();
    const me = getCurrentUser();
    if (!me?.id) return null;
    return (community.participants || []).find((p) => p.id === me.id) || null;
  }

  function setTab(tabId) {
    activeTab = ['browse', 'sell', 'inventory'].includes(tabId) ? tabId : 'browse';
    tabBtns.forEach((btn) => {
      const sel = btn.dataset.marketTab === activeTab;
      btn.classList.toggle('is-active', sel);
      btn.setAttribute('aria-selected', String(sel));
    });
    if (panelBrowse) panelBrowse.hidden = activeTab !== 'browse';
    if (panelSell) panelSell.hidden = activeTab !== 'sell';
    if (panelInventory) panelInventory.hidden = activeTab !== 'inventory';
    render();
  }

  tabBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      sound?.playSoftClick?.();
      setTab(btn.dataset.marketTab);
    });
  });

  // Render box color & ribbon swatches in Sell tab
  function renderSellSwatches() {
    if (sellColorWrap) {
      sellColorWrap.innerHTML = '';
      GIFT_COLORS.slice(0, 8).forEach((c) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'swatch';
        b.style.backgroundColor = c.hex;
        b.title = c.name.es;
        b.setAttribute('aria-checked', String(draftColor === c.id));
        b.addEventListener('click', () => {
          draftColor = c.id;
          sound?.playSoftClick?.();
          renderSellSwatches();
        });
        sellColorWrap.appendChild(b);
      });
    }
    if (sellRibbonWrap) {
      sellRibbonWrap.innerHTML = '';
      RIBBON_COLORS.forEach((r) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'swatch';
        b.style.backgroundColor = r.hex;
        b.title = r.name.es;
        b.setAttribute('aria-checked', String(draftRibbon === r.id));
        b.addEventListener('click', () => {
          draftRibbon = r.id;
          sound?.playSoftClick?.();
          renderSellSwatches();
        });
        sellRibbonWrap.appendChild(b);
      });
    }
  }

  sellSizeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      draftSize = btn.dataset.marketSize === 'large' ? 'large' : 'small';
      sellSizeBtns.forEach((b) => b.setAttribute('aria-checked', String(b.dataset.marketSize === draftSize)));
      sound?.playSoftClick?.();
    });
  });

  function renderDraftAttachments() {
    if (!sellAttList) return;
    sellAttList.innerHTML = '';
    if (draftAttachments.length === 0) {
      sellAttList.hidden = true;
      return;
    }
    sellAttList.hidden = false;
    draftAttachments.forEach((att) => {
      const chip = document.createElement('div');
      chip.className = 'mkt-draft-att';
      const icon =
        att.kind === 'photo' ? '📸' : att.kind === 'gif' ? '🎞️' : att.kind === 'video' ? '🎬' : '🎵';
      chip.innerHTML = `<span>${icon} ${escapeHtml(att.name)}</span><button type="button" aria-label="Quitar">✕</button>`;
      chip.querySelector('button').addEventListener('click', () => {
        draftAttachments = draftAttachments.filter((x) => x.id !== att.id);
        renderDraftAttachments();
      });
      sellAttList.appendChild(chip);
    });
  }

  function renderQuickPresets() {
    if (!sellPresetsWrap) return;
    sellPresetsWrap.innerHTML = '';
    const kind = sellMediaKind?.value || 'photo';
    if (kind === 'gif') {
      GIF_PRESETS.slice(0, 4).forEach((p) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'mkt-preset-btn';
        btn.textContent = `🎞️ ${p.label}`;
        btn.addEventListener('click', () => {
          if (draftAttachments.length >= 4) {
            showToast('Máximo 4 adjuntos por regalo sorpresa.', 3200);
            return;
          }
          draftAttachments.push({
            id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            kind: 'gif',
            sourceType: 'preset',
            presetId: p.id,
            name: p.label,
            url: p.url,
          });
          sound?.playSoftClick?.();
          renderDraftAttachments();
        });
        sellPresetsWrap.appendChild(btn);
      });
    } else if (kind === 'music') {
      MUSIC_PRESETS.slice(0, 4).forEach((p) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'mkt-preset-btn';
        btn.textContent = `🎵 ${p.label}`;
        btn.addEventListener('click', () => {
          if (draftAttachments.length >= 4) {
            showToast('Máximo 4 adjuntos por regalo sorpresa.', 3200);
            return;
          }
          draftAttachments.push({
            id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            kind: 'music',
            sourceType: 'preset',
            presetId: p.id,
            name: p.label,
            url: '',
          });
          sound?.playSoftClick?.();
          renderDraftAttachments();
        });
        sellPresetsWrap.appendChild(btn);
      });
    }
  }

  sellMediaKind?.addEventListener('change', renderQuickPresets);

  sellBtnAddUrl?.addEventListener('click', () => {
    const kind = sellMediaKind?.value || 'photo';
    const clean = sanitizeExternalUrl(sellMediaUrl?.value || '');
    if (!clean) {
      showToast('Pega un enlace válido (https://...) de foto, GIF, YouTube, Spotify o video.', 3600);
      return;
    }
    if (draftAttachments.length >= 4) {
      showToast('Máximo 4 adjuntos por regalo sorpresa.', 3200);
      return;
    }
    draftAttachments.push({
      id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      kind,
      sourceType: 'url',
      name: kind === 'music' ? 'Canción / Enlace' : kind === 'video' ? 'Video adjunto' : kind === 'gif' ? 'GIF animado' : 'Foto adjunta',
      url: clean,
    });
    if (sellMediaUrl) sellMediaUrl.value = '';
    sound?.playSoftClick?.();
    renderDraftAttachments();
  });

  sellFileInput?.addEventListener('change', async () => {
    const file = sellFileInput.files?.[0];
    if (!file) return;
    if (draftAttachments.length >= 4) {
      showToast('Máximo 4 adjuntos por regalo sorpresa.', 3200);
      sellFileInput.value = '';
      return;
    }
    try {
      if (file.type.startsWith('image/')) {
        const isGif = file.type === 'image/gif';
        let dataUrl = '';
        if (isGif && file.size <= 650 * 1024) {
          dataUrl = await new Promise((res, rej) => {
            const fr = new FileReader();
            fr.onload = () => res(String(fr.result || ''));
            fr.onerror = () => rej(new Error('No se pudo leer el GIF'));
            fr.readAsDataURL(file);
          });
        } else {
          dataUrl = await compressImageToDataUrl(file);
        }
        draftAttachments.push({
          id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          kind: isGif ? 'gif' : 'photo',
          sourceType: 'url',
          name: file.name.slice(0, 36),
          url: dataUrl,
        });
      } else if (file.type.startsWith('audio/')) {
        const dataUrl = await readAudioAsDataUrl(file);
        draftAttachments.push({
          id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          kind: 'music',
          sourceType: 'url',
          name: file.name.slice(0, 36),
          url: dataUrl,
        });
      } else {
        showToast('Para videos largos pega el enlace (YouTube/Vimeo/MP4). Aquí puedes subir fotos, GIFs o audios cortos.', 4400);
      }
      renderDraftAttachments();
    } catch (err) {
      showToast(err?.message || 'No se pudo adjuntar ese archivo.', 4000);
    } finally {
      sellFileInput.value = '';
    }
  });

  sellForm?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const me = getCurrentUser();
    if (!me?.id) {
      openAuthModal('Inicia sesión para publicar y vender regalos sorpresa.');
      return;
    }
    const title = (sellTitleInput?.value || '').trim();
    const price = Math.floor(Number(sellPriceInput?.value || 0));
    const message = (sellMessageInput?.value || '').trim();
    if (title.length < 2) {
      showToast('Escribe un título o pista misteriosa para tu regalo.', 3600);
      sellTitleInput?.focus();
      return;
    }
    if (!Number.isFinite(price) || price < 1 || price > 10000) {
      showToast('Pon un precio válido entre 1 y 10,000 ❤️ Corazones.', 3600);
      sellPriceInput?.focus();
      return;
    }
    const pickedShop = getSelectedBundledShopItem();
    if (!message && draftAttachments.length === 0 && !pickedShop) {
      showToast('Agrega un mensaje secreto, multimedia o un artículo de la Tienda dentro del regalo.', 3800);
      return;
    }
    if (pickedShop && getHeartsBalance() < pickedShop.price) {
      showToast(`Te faltan ${pickedShop.price - getHeartsBalance()} ❤️ para meter "${pickedShop.name}" dentro del regalo.`, 4200);
      return;
    }

    if (sellSubmitBtn) sellSubmitBtn.disabled = true;
    try {
      const res = await CommunityStore.createMarketListing({
        sellerId: me.id,
        title,
        price,
        size: draftSize,
        shape: draftSize === 'large' ? 'hatbox' : 'cube',
        material: 'glossy',
        color: draftColor,
        ribbon: draftRibbon,
        message,
        attachments: draftAttachments,
        bundledShopItem: pickedShop
          ? {
              id: pickedShop.id,
              icon: pickedShop.icon,
              name: pickedShop.name,
              price: pickedShop.price,
              effect: pickedShop.effect,
            }
          : null,
      });
      if (!res?.ok) {
        showToast(res?.error || 'No se pudo publicar tu regalo.', 4200);
        return;
      }
      if (sellTitleInput) sellTitleInput.value = '';
      if (sellPriceInput) sellPriceInput.value = '25';
      if (sellMessageInput) sellMessageInput.value = '';
      if (sellShopSelect) sellShopSelect.value = '';
      updatePublishBtnLabel();
      draftAttachments = [];
      renderDraftAttachments();
      if (res.snapshot) applyLiveSnapshot(res.snapshot);
      sound?.playPlaceGift?.();
      showToast(
        pickedShop
          ? `🏷️🛍️ ¡Publicaste "${title}" con ${pickedShop.icon} ${pickedShop.name} por ${price} ❤️!`
          : `🏷️✨ ¡Publicaste "${title}" por ${price} ❤️! Cuando alguien lo compre recibirás los Corazones al instante.`,
        5800
      );
      setTab('browse');
    } catch {
      showToast('Error de conexión al publicar el regalo.', 4000);
    } finally {
      if (sellSubmitBtn) sellSubmitBtn.disabled = false;
    }
  });

  function renderBrowse() {
    if (!browseListEl) return;
    const community = getCommunity();
    const me = getCurrentUser();
    const balance = getHeartsBalance();
    const listings = Array.isArray(community.giftMarket) ? community.giftMarket : [];
    const recipients = getActiveRecipients();

    browseListEl.innerHTML = '';
    if (listings.length === 0) {
      browseListEl.innerHTML = `
        <div class="mkt-empty">
          <div class="mkt-empty__ico">🏷️🎁</div>
          <strong>El Mercado de Regalos Sorpresa está esperando el primer vendedor</strong>
          <p>¡Publica tu propio regalo sorpresa al precio que quieras (con mensaje, foto, GIF, video, música o un artículo de la Tienda) y gana ❤️ Corazones cuando alguien lo compre!</p>
          <button type="button" class="btn btn--primary btn--sm" id="btn-mkt-empty-sell">➕ Publicar mi primer regalo</button>
        </div>
      `;
      browseListEl.querySelector('#btn-mkt-empty-sell')?.addEventListener('click', () => {
        sound?.playSoftClick?.();
        setTab('sell');
      });
      return;
    }

    listings.forEach((item) => {
      const isMine = Boolean(me?.id && item.sellerId === me.id);
      const canAfford = Boolean(me?.id) && balance >= item.price;
      const boxHex = getBoxHex(item.color);
      const ribHex = getRibbonHex(item.ribbon);
      const isExpanded = expandedBuyListingId === item.id;

      const card = document.createElement('article');
      card.className = `mkt-card${isMine ? ' mkt-card--mine' : ''}`;
      card.innerHTML = `
        <div class="mkt-card__top">
          <div class="mkt-box-icon" style="--box-c:${boxHex};--rib-c:${ribHex}" aria-hidden="true">
            <span class="mkt-box-icon__bow">🎀</span>
            <span class="mkt-box-icon__q">?</span>
          </div>
          <div class="mkt-card__info">
            <div class="mkt-card__meta">
              <span class="mkt-seller">Por <strong>${escapeHtml(item.sellerName)}</strong></span>
              <span class="mkt-size-tag">${item.size === 'large' ? '🎁 Grande (+20 ❤️)' : '🎁 Pequeño (+10 ❤️)'}</span>
            </div>
            <h3 class="mkt-card__title">${escapeHtml(item.title)}</h3>
            <div class="mkt-chips">${formatMediaBadges(item.attachmentKinds, Boolean(item.hasBoutiqueItem))}</div>
          </div>
          <div class="mkt-card__price">
            <span class="mkt-price-val">❤️ ${item.price}</span>
            ${
              isMine
                ? `<button type="button" class="btn btn--ghost btn--xs mkt-cancel-btn">✕ Retirar</button>`
                : `<button type="button" class="btn btn--primary btn--xs mkt-open-buy-btn${!canAfford ? ' is-locked-price' : ''}">${isExpanded ? 'Cerrar' : 'Comprar'}</button>`
            }
          </div>
        </div>
        ${
          !isMine && isExpanded
            ? `
          <div class="mkt-buy-panel">
            <p class="mkt-buy-panel__hint">🔒 El contenido es sorpresa. ¿Qué quieres hacer al comprarlo por <strong>❤️ ${item.price}</strong>?</p>
            <div class="mkt-buy-actions">
              <div class="mkt-buy-direct">
                <label class="swap-mini-label">Opción 1 · Enviar directo a un participante:</label>
                <div class="mkt-buy-row">
                  <select class="glass-select mkt-target-select">
                    ${
                      recipients.length === 0
                        ? '<option value="">No hay otros participantes aún</option>'
                        : recipients.map((p) => `<option value="${escapeHtml(p.id)}">🎄 ${escapeHtml(p.name)} (${(p.gifts || []).length} 🎁)</option>`).join('')
                    }
                  </select>
                  <button type="button" class="btn btn--primary btn--sm mkt-buy-send-btn" ${recipients.length === 0 ? 'disabled' : ''}>🚀 Comprar y Enviar</button>
                </div>
              </div>
              <div class="mkt-buy-store">
                <button type="button" class="btn btn--ghost btn--sm btn--full mkt-buy-store-btn">🎒 Opción 2 · Comprar y Guardar en mi Inventario</button>
              </div>
            </div>
          </div>
        `
            : ''
        }
      `;

      card.querySelector('.mkt-cancel-btn')?.addEventListener('click', async (ev) => {
        ev.currentTarget.disabled = true;
        try {
          const res = await CommunityStore.cancelMarketListing(me.id, item.id);
          if (!res?.ok) {
            showToast(res?.error || 'No se pudo retirar.', 3600);
            return;
          }
          if (res.snapshot) applyLiveSnapshot(res.snapshot);
          sound?.playSoftClick?.();
          showToast('Retiraste tu regalo del mercado.', 3200);
        } finally {
          render();
        }
      });

      card.querySelector('.mkt-open-buy-btn')?.addEventListener('click', () => {
        if (!me?.id) {
          openAuthModal('Inicia sesión para comprar regalos sorpresa.');
          return;
        }
        if (balance < item.price) {
          showToast(`Te faltan ${item.price - balance} ❤️ para comprar "${item.title}".`, 3800);
          return;
        }
        sound?.playSoftClick?.();
        expandedBuyListingId = isExpanded ? null : item.id;
        renderBrowse();
      });

      card.querySelector('.mkt-buy-send-btn')?.addEventListener('click', async (ev) => {
        const targetId = card.querySelector('.mkt-target-select')?.value || '';
        if (!targetId) {
          showToast('Selecciona a quién enviarle el regalo.', 3200);
          return;
        }
        ev.currentTarget.disabled = true;
        try {
          const res = await CommunityStore.buyMarketListing(me.id, item.id, 'send', targetId);
          if (!res?.ok) {
            showToast(res?.error || 'No se pudo completar la compra.', 4200);
            return;
          }
          expandedBuyListingId = null;
          if (res.snapshot) applyLiveSnapshot(res.snapshot);
          sound?.playElfDelivery?.();
          showToast(res.message || '🎁 ¡Regalo sorpresa comprado y enviado!', 5800);
          onGiftSentToTree?.(targetId, res.deliveredGiftId);
        } finally {
          render();
        }
      });

      card.querySelector('.mkt-buy-store-btn')?.addEventListener('click', async (ev) => {
        ev.currentTarget.disabled = true;
        try {
          const res = await CommunityStore.buyMarketListing(me.id, item.id, 'store', '');
          if (!res?.ok) {
            showToast(res?.error || 'No se pudo completar la compra.', 4200);
            return;
          }
          expandedBuyListingId = null;
          if (res.snapshot) applyLiveSnapshot(res.snapshot);
          sound?.playPlaceGift?.();
          showToast(res.message || '🎒 ¡Regalo guardado en tu Inventario!', 5400);
          setTab('inventory');
        } finally {
          render();
        }
      });

      browseListEl.appendChild(card);
    });
  }

  function renderInventory() {
    if (!inventoryListEl) return;
    const me = getCurrentUser();
    const myRec = getMyRecord();
    const inv = Array.isArray(myRec?.inventoryGifts) ? myRec.inventoryGifts : [];
    const recipients = getActiveRecipients();

    inventoryListEl.innerHTML = '';
    if (!me?.id) {
      inventoryListEl.innerHTML = `
        <div class="mkt-empty">
          <div class="mkt-empty__ico">🔒🎒</div>
          <strong>Inicia sesión para ver tu Inventario</strong>
          <p>Los regalos sorpresa que compres y guardes aparecerán aquí listos para enviarlos al árbol de quien quieras.</p>
        </div>
      `;
      return;
    }

    if (inv.length === 0) {
      inventoryListEl.innerHTML = `
        <div class="mkt-empty">
          <div class="mkt-empty__ico">🎒✨</div>
          <strong>Tu inventario está vacío</strong>
          <p>Compra regalos sorpresa en el Mercado y elige «Guardar en mi Inventario» para regalarlos cuando quieras.</p>
          <button type="button" class="btn btn--primary btn--sm" id="btn-mkt-go-browse">🛒 Explorar Mercado</button>
        </div>
      `;
      inventoryListEl.querySelector('#btn-mkt-go-browse')?.addEventListener('click', () => {
        sound?.playSoftClick?.();
        setTab('browse');
      });
      return;
    }

    inv.forEach((gift) => {
      const boxHex = getBoxHex(gift.color);
      const ribHex = getRibbonHex(gift.ribbon);
      const card = document.createElement('article');
      card.className = 'mkt-card mkt-card--inventory';
      card.innerHTML = `
        <div class="mkt-card__top">
          <div class="mkt-box-icon" style="--box-c:${boxHex};--rib-c:${ribHex}" aria-hidden="true">
            <span class="mkt-box-icon__bow">🎀</span>
            <span class="mkt-box-icon__q">🎁</span>
          </div>
          <div class="mkt-card__info">
            <div class="mkt-card__meta">
              <span class="mkt-seller">De <strong>${escapeHtml(gift.sellerName)}</strong> · Comprado por ❤️ ${gift.boughtPrice}</span>
            </div>
            <h3 class="mkt-card__title">${escapeHtml(gift.title)}</h3>
            <div class="mkt-chips">${formatMediaBadges(gift.attachmentKinds, Boolean(gift.hasBoutiqueItem))}</div>
          </div>
        </div>
        <div class="mkt-buy-row" style="margin-top:10px">
          <select class="glass-select mkt-inv-target">
            ${
              recipients.length === 0
                ? '<option value="">No hay otros participantes aún</option>'
                : recipients.map((p) => `<option value="${escapeHtml(p.id)}">🎄 ${escapeHtml(p.name)} (${(p.gifts || []).length} 🎁)</option>`).join('')
            }
          </select>
          <button type="button" class="btn btn--primary btn--sm mkt-inv-send-btn" ${recipients.length === 0 ? 'disabled' : ''}>🚀 Enviar ahora</button>
        </div>
      `;

      card.querySelector('.mkt-inv-send-btn')?.addEventListener('click', async (ev) => {
        const targetId = card.querySelector('.mkt-inv-target')?.value || '';
        if (!targetId) return;
        ev.currentTarget.disabled = true;
        try {
          const res = await CommunityStore.sendInventoryGift(me.id, gift.id, targetId);
          if (!res?.ok) {
            showToast(res?.error || 'No se pudo enviar este regalo.', 4000);
            return;
          }
          if (res.snapshot) applyLiveSnapshot(res.snapshot);
          sound?.playElfDelivery?.();
          showToast(res.message || '🎁 ¡Regalo enviado desde tu inventario!', 5600);
          onGiftSentToTree?.(targetId, res.deliveredGiftId);
        } finally {
          render();
        }
      });

      inventoryListEl.appendChild(card);
    });
  }

  function render() {
    const community = getCommunity();
    const myRec = getMyRecord();
    const listingsCount = Array.isArray(community.giftMarket) ? community.giftMarket.length : 0;
    const invCount = Array.isArray(myRec?.inventoryGifts) ? myRec.inventoryGifts.length : 0;

    if (balanceEl) balanceEl.textContent = String(getHeartsBalance());
    if (browseBadgeEl) browseBadgeEl.textContent = String(listingsCount);
    if (invBadgeEl) invBadgeEl.textContent = String(invCount);

    const topBadge = document.getElementById('market-count-badge');
    if (topBadge) {
      const totalBadge = listingsCount + invCount;
      topBadge.textContent = String(totalBadge);
      topBadge.hidden = totalBadge === 0;
    }

    if (dialog.open) {
      if (activeTab === 'browse') renderBrowse();
      else if (activeTab === 'sell') {
        renderSellSwatches();
        renderQuickPresets();
        renderDraftAttachments();
        populateBoutiqueSelect();
      } else if (activeTab === 'inventory') {
        renderInventory();
      }
    }
  }

  function open(initialTab = 'browse') {
    expandedBuyListingId = null;
    setTab(initialTab);
    if (!dialog.open) {
      openDialogSmoothly ? openDialogSmoothly(dialog) : dialog.showModal();
    }
    render();
  }

  renderSellSwatches();
  renderQuickPresets();
  populateBoutiqueSelect();

  return {
    open,
    sync: render,
  };
}
