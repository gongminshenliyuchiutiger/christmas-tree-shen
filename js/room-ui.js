/**
 * 大屏掃碼懸浮球、無遮罩可拖曳 QR 小卡、名單管理與手機參與者端介面模組
 */

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i += 1) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function generateParticipantId() {
  return `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * 兩段式確認按鈕輔助（首次點擊顯示確認提示，3 秒後自動復原，禁止使用 confirm()）
 */
export function bindTwoStepConfirm(btn, confirmHtml, onConfirmed) {
  if (!btn) return;
  let armed = false;
  let timer = null;
  const originalHtml = btn.innerHTML;

  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!armed) {
      armed = true;
      btn.classList.add('confirm-armed');
      btn.innerHTML = confirmHtml;
      clearTimeout(timer);
      timer = setTimeout(() => {
        armed = false;
        btn.classList.remove('confirm-armed');
        btn.innerHTML = originalHtml;
      }, 3000);
      return;
    }
    clearTimeout(timer);
    armed = false;
    btn.classList.remove('confirm-armed');
    btn.innerHTML = originalHtml;
    onConfirmed();
  });
}

export function initHostRoomUI({
  getRoomId,
  setRoomId,
  getWishes,
  getShowNames,
  setShowNames,
  onDeleteWish,
  onRerollRoom,
  showToast
}) {
  const fab = document.getElementById('scan-fab');
  const fabBadge = document.getElementById('scan-fab-badge');
  const fabToast = document.getElementById('scan-fab-toast');
  const card = document.getElementById('scan-card');
  const cardHeader = document.getElementById('scan-card-header');
  const qrBox = document.getElementById('scan-qr-box');
  const roomCodeEl = document.getElementById('scan-room-code');
  const peerCountEl = document.getElementById('scan-peer-count');
  const wishCountEl = document.getElementById('scan-wish-count');
  const btnSize = document.getElementById('btn-scan-size');
  const btnClose = document.getElementById('btn-scan-close');
  const btnList = document.getElementById('btn-scan-list');
  const btnCopy = document.getElementById('btn-scan-copy');
  const btnReroll = document.getElementById('btn-scan-reroll');
  const fileUrlWrap = document.getElementById('scan-file-url-wrap');
  const customUrlInput = document.getElementById('scan-custom-url');
  const btnApplyUrl = document.getElementById('btn-scan-apply-url');

  const modal = document.getElementById('participants-modal');
  const btnCloseModal = document.getElementById('btn-close-participants');
  const chkShowNames = document.getElementById('chk-show-wish-names');
  const modalPeerCount = document.getElementById('modal-peer-count');
  const modalWishCount = document.getElementById('modal-wish-count');
  const onlineListEl = document.getElementById('participants-online-list');
  const modalWishListEl = document.getElementById('participants-wish-list');

  let qrSize = 156;
  let customBaseUrl = '';
  let lastPresence = { peerCount: 0, participants: [] };
  let fabToastTimer = null;

  try {
    customBaseUrl = sessionStorage.getItem('cts_custom_base_url') || '';
  } catch (_) {}

  if (fab) fab.classList.remove('hidden');

  if (window.location.protocol === 'file:' && fileUrlWrap) {
    fileUrlWrap.classList.remove('hidden');
    if (customUrlInput && customBaseUrl) customUrlInput.value = customBaseUrl;
  }

  function buildJoinUrl() {
    const code = encodeURIComponent(getRoomId());
    if (customBaseUrl) {
      const sep = customBaseUrl.includes('?') ? '&' : '?';
      return `${customBaseUrl}${sep}host=${code}`;
    }
    const url = new URL(window.location.href);
    url.searchParams.set('host', getRoomId());
    return url.toString();
  }

  function renderQRCode() {
    if (!qrBox) return;
    qrBox.innerHTML = '';
    const joinUrl = buildJoinUrl();
    if (typeof window.QRCode === 'function') {
      // eslint-disable-next-line no-new
      new window.QRCode(qrBox, {
        text: joinUrl,
        width: qrSize,
        height: qrSize,
        colorDark: '#0d1b2a',
        colorLight: '#ffffff',
        correctLevel: window.QRCode.CorrectLevel.M
      });
    } else {
      qrBox.innerHTML = `<div class="qr-fallback">${escapeHtml(getRoomId())}</div>`;
    }
    qrBox.classList.toggle('large', qrSize > 180);
    if (roomCodeEl) roomCodeEl.textContent = getRoomId();
  }

  function toggleQrSize() {
    qrSize = qrSize === 156 ? 236 : 156;
    if (btnSize) {
      btnSize.innerHTML = qrSize > 180
        ? '<i class="fa-solid fa-magnifying-glass-minus"></i>'
        : '<i class="fa-solid fa-magnifying-glass-plus"></i>';
    }
    renderQRCode();
  }

  // 無遮罩浮動小卡標題列拖曳（支援滑鼠與觸控，限制在視窗範圍內）
  if (card && cardHeader) {
    let dragging = false;
    let startX = 0;
    let startY = 0;
    let baseLeft = 0;
    let baseTop = 0;

    const onMove = (clientX, clientY) => {
      if (!dragging) return;
      const rect = card.getBoundingClientRect();
      const maxLeft = Math.max(8, window.innerWidth - rect.width - 8);
      const maxTop = Math.max(8, window.innerHeight - rect.height - 8);
      const nextLeft = Math.min(maxLeft, Math.max(8, baseLeft + (clientX - startX)));
      const nextTop = Math.min(maxTop, Math.max(8, baseTop + (clientY - startY)));
      card.style.left = `${nextLeft}px`;
      card.style.top = `${nextTop}px`;
      card.style.right = 'auto';
      card.style.bottom = 'auto';
    };

    const stopDrag = () => {
      dragging = false;
    };

    cardHeader.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      dragging = true;
      const rect = card.getBoundingClientRect();
      startX = e.clientX;
      startY = e.clientY;
      baseLeft = rect.left;
      baseTop = rect.top;
      cardHeader.setPointerCapture?.(e.pointerId);
    });

    cardHeader.addEventListener('pointermove', (e) => {
      if (dragging) onMove(e.clientX, e.clientY);
    });
    cardHeader.addEventListener('pointerup', stopDrag);
    cardHeader.addEventListener('pointercancel', stopDrag);
  }

  function renderParticipantsModal() {
    const wishes = getWishes();
    if (modalPeerCount) modalPeerCount.textContent = String(lastPresence.peerCount);
    if (modalWishCount) modalWishCount.textContent = String(wishes.length);
    if (chkShowNames) chkShowNames.checked = getShowNames();

    if (onlineListEl) {
      if (lastPresence.participants.length === 0) {
        onlineListEl.innerHTML = '<div class="online-empty"><i class="fa-solid fa-mobile-screen"></i> 目前尚無手機掃碼連入</div>';
      } else {
        onlineListEl.innerHTML = lastPresence.participants
          .map((p) => `<span class="online-chip"><i class="fa-solid fa-circle"></i> ${escapeHtml(p.name || '匿名旅人')}</span>`)
          .join('');
      }
    }

    if (modalWishListEl) {
      if (wishes.length === 0) {
        modalWishListEl.innerHTML = '<div class="online-empty">尚未收到任何願望</div>';
      } else {
        modalWishListEl.innerHTML = wishes
          .map((w) => {
            const authorHtml = w.author
              ? `<span class="wish-item-author">— ${escapeHtml(w.author)}</span>`
              : '';
            return `
              <div class="wish-item" data-modal-wish-id="${escapeHtml(w.id)}">
                <div class="wish-item-main">
                  <div class="wish-item-text">
                    <i class="fa-solid fa-star"></i>
                    <span>${escapeHtml(w.text)}</span>
                  </div>
                  ${authorHtml}
                </div>
                <div class="wish-item-actions">
                  <button type="button" class="wish-mini-btn danger modal-del-wish" data-del-id="${escapeHtml(w.id)}" title="刪除此願望">
                    <i class="fa-solid fa-trash-can"></i>
                  </button>
                </div>
              </div>`;
          })
          .join('');

        modalWishListEl.querySelectorAll('.modal-del-wish').forEach((btn) => {
          bindTwoStepConfirm(
            btn,
            '<i class="fa-solid fa-check"></i> 確定？',
            () => {
              const id = btn.dataset.delId;
              if (id && typeof onDeleteWish === 'function') {
                onDeleteWish(id);
                renderParticipantsModal();
              }
            }
          );
        });
      }
    }
  }

  fab?.addEventListener('click', () => {
    const isHidden = card?.classList.contains('hidden');
    if (isHidden) {
      renderQRCode();
      card?.classList.remove('hidden');
    } else {
      card?.classList.add('hidden');
    }
  });

  btnClose?.addEventListener('click', () => card?.classList.add('hidden'));
  btnSize?.addEventListener('click', toggleQrSize);
  qrBox?.addEventListener('click', toggleQrSize);

  btnCopy?.addEventListener('click', async () => {
    const url = buildJoinUrl();
    try {
      await navigator.clipboard.writeText(url);
      showToast('已複製掃碼加入連結！');
    } catch (_) {
      showToast(`請手動複製連結：${url}`);
    }
  });

  btnApplyUrl?.addEventListener('click', () => {
    const val = (customUrlInput?.value || '').trim();
    if (!val || !/^https?:\/\//i.test(val)) {
      showToast('請輸入有效的 http:// 或 https:// 網址！');
      return;
    }
    customBaseUrl = val.split('?')[0];
    try {
      sessionStorage.setItem('cts_custom_base_url', customBaseUrl);
    } catch (_) {}
    renderQRCode();
    showToast('已套用部署網址並更新 QR Code！');
  });

  bindTwoStepConfirm(
    btnReroll,
    '<i class="fa-solid fa-check"></i> 再點確認',
    async () => {
      const nextCode = generateRoomCode();
      setRoomId(nextCode);
      renderQRCode();
      await onRerollRoom(nextCode);
      showToast(`已更換房間代碼為 ${nextCode}！`);
    }
  );

  btnList?.addEventListener('click', () => {
    renderParticipantsModal();
    modal?.classList.remove('hidden');
  });

  btnCloseModal?.addEventListener('click', () => modal?.classList.add('hidden'));
  modal?.addEventListener('click', (e) => {
    if (e.target === modal) modal.classList.add('hidden');
  });

  chkShowNames?.addEventListener('change', () => {
    setShowNames(Boolean(chkShowNames.checked));
  });

  function updateStats(presence) {
    if (presence) lastPresence = presence;
    const wishLen = getWishes().length;
    if (fabBadge) fabBadge.textContent = String(lastPresence.peerCount + wishLen);
    if (peerCountEl) peerCountEl.textContent = String(lastPresence.peerCount);
    if (wishCountEl) wishCountEl.textContent = String(wishLen);
    if (modal && !modal.classList.contains('hidden')) {
      renderParticipantsModal();
    }
  }

  function pulseFabNotice(text) {
    if (!fabToast) return;
    fabToast.textContent = text;
    fabToast.classList.remove('hidden');
    clearTimeout(fabToastTimer);
    fabToastTimer = setTimeout(() => {
      fabToast.classList.add('hidden');
    }, 3200);
  }

  renderQRCode();
  updateStats(lastPresence);

  return {
    updateStats,
    pulseFabNotice,
    refreshModal: () => {
      if (modal && !modal.classList.contains('hidden')) renderParticipantsModal();
    }
  };
}

export function getOrCreateHostRoomId() {
  try {
    const saved = sessionStorage.getItem('cts_host_room_id');
    if (saved && /^[A-Z0-9]{4,12}$/.test(saved)) return saved;
    const code = generateRoomCode();
    sessionStorage.setItem('cts_host_room_id', code);
    return code;
  } catch (_) {
    return generateRoomCode();
  }
}

export function saveHostRoomId(code) {
  try {
    sessionStorage.setItem('cts_host_room_id', code);
  } catch (_) {}
}

export function initParticipantUI({
  onSendWish,
  onSendFirework,
  onReconnect,
  onProfileChange
}) {
  const connBadge = document.getElementById('p-conn-badge');
  const connText = document.getElementById('p-conn-text');
  const btnReconnect = document.getElementById('btn-p-reconnect');
  const btnSwitchUser = document.getElementById('btn-p-switch-user');
  const nameInput = document.getElementById('p-name-input');
  const wishForm = document.getElementById('p-wish-form');
  const wishInput = document.getElementById('p-wish-input');
  const inlineFeedback = document.getElementById('p-inline-feedback');
  const btnFirework = document.getElementById('btn-p-firework');
  const feedCountEl = document.getElementById('p-feed-count');
  const feedListEl = document.getElementById('p-wish-feed');
  const chips = document.querySelectorAll('.p-wish-chip');

  let selectedTheme = 'gold';
  let participantId = '';
  let feedbackTimer = null;

  try {
    participantId = sessionStorage.getItem('cts_participant_id') || '';
    if (!participantId) {
      participantId = generateParticipantId();
      sessionStorage.setItem('cts_participant_id', participantId);
    }
    const savedName = sessionStorage.getItem('cts_participant_name') || '';
    if (nameInput) nameInput.value = savedName;
  } catch (_) {
    participantId = generateParticipantId();
  }

  function showInlineFeedback(text, isError = false) {
    if (!inlineFeedback) return;
    inlineFeedback.innerHTML = `<i class="fa-solid ${isError ? 'fa-circle-exclamation' : 'fa-circle-check'}"></i> <span>${escapeHtml(text)}</span>`;
    inlineFeedback.classList.toggle('error', isError);
    inlineFeedback.classList.remove('hidden');
    clearTimeout(feedbackTimer);
    feedbackTimer = setTimeout(() => {
      inlineFeedback.classList.add('hidden');
    }, 3600);
  }

  chips.forEach((chip) => {
    chip.addEventListener('click', () => {
      selectedTheme = chip.dataset.pTheme || 'gold';
      chips.forEach((c) => c.classList.toggle('active', c === chip));
    });
  });

  nameInput?.addEventListener('input', () => {
    try {
      sessionStorage.setItem('cts_participant_name', nameInput.value.trim());
    } catch (_) {}
  });

  nameInput?.addEventListener('blur', () => {
    if (typeof onProfileChange === 'function') onProfileChange();
  });

  btnReconnect?.addEventListener('click', () => {
    if (typeof onReconnect === 'function') onReconnect();
  });

  btnSwitchUser?.addEventListener('click', () => {
    participantId = generateParticipantId();
    if (nameInput) nameInput.value = '';
    if (wishInput) wishInput.value = '';
    try {
      sessionStorage.setItem('cts_participant_id', participantId);
      sessionStorage.removeItem('cts_participant_name');
    } catch (_) {}
    if (typeof onProfileChange === 'function') onProfileChange();
    showInlineFeedback('已切換為新使用者身分，請輸入名字或直接許願！');
    nameInput?.focus();
  });

  wishForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = (wishInput?.value || '').trim();
    if (!text) {
      showInlineFeedback('請先寫下你的聖誕願望！', true);
      wishInput?.focus();
      return;
    }
    const author = (nameInput?.value || '').trim();
    onSendWish({
      participantId,
      author,
      text,
      theme: selectedTheme
    });
    if (wishInput) wishInput.value = '';
    showInlineFeedback('已送出願望，正在同步至大屏聖誕樹...');
  });

  btnFirework?.addEventListener('click', () => {
    const author = (nameInput?.value || '').trim();
    onSendFirework({ participantId, author });
    showInlineFeedback('已送出祝福煙火到大屏！');
  });

  function updateStatus(status) {
    if (!connBadge || !connText) return;
    connBadge.classList.remove('connecting', 'connected', 'disconnected');
    connBadge.classList.add(status);
    if (status === 'connected') {
      connBadge.innerHTML = '<i class="fa-solid fa-circle-check"></i> <span id="p-conn-text">已連線至本臺大屏</span>';
      btnReconnect?.classList.add('hidden');
    } else if (status === 'disconnected') {
      connBadge.innerHTML = '<i class="fa-solid fa-triangle-exclamation"></i> <span id="p-conn-text">連線中斷，請重連</span>';
      btnReconnect?.classList.remove('hidden');
    } else {
      connBadge.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> <span id="p-conn-text">正在連線至大屏...</span>';
      btnReconnect?.classList.remove('hidden');
    }
  }

  function renderSyncedState(syncedState) {
    if (!syncedState || !feedListEl) return;
    const wishes = Array.isArray(syncedState.wishes) ? syncedState.wishes : [];
    const showNames = syncedState.showNames !== false;
    if (feedCountEl) feedCountEl.textContent = `${wishes.length} 則`;

    // 若使用者正在輸入願望或名字，不重繪會干擾的區塊，僅更新獨立的願望牆列表
    if (wishes.length === 0) {
      feedListEl.innerHTML = '<div class="p-feed-empty"><i class="fa-solid fa-star"></i> 大屏目前還沒有願望，快來當第一位！</div>';
      return;
    }

    feedListEl.innerHTML = wishes
      .slice(0, 30)
      .map((w) => {
        const author = showNames && w.author
          ? `<span class="p-feed-author">— ${escapeHtml(w.author)}</span>`
          : '';
        return `
          <div class="p-feed-item theme-${escapeHtml(w.theme || 'gold')}">
            <div class="p-feed-text"><i class="fa-solid fa-star"></i> ${escapeHtml(w.text)}</div>
            ${author}
          </div>`;
      })
      .join('');
  }

  return {
    getMeta: () => ({
      participantId,
      name: (nameInput?.value || '').trim()
    }),
    updateStatus,
    renderSyncedState,
    showAckSuccess: (actionName) => {
      if (actionName === 'wish') {
        showInlineFeedback('大屏已收到你的願望並掛上聖誕樹！');
      } else if (actionName === 'fw') {
        showInlineFeedback('大屏已收到並施放你的祝福煙火！');
      }
    },
    showAckFailed: () => {
      showInlineFeedback('傳送逾時，請點擊「重連」後再試一次。', true);
    }
  };
}
