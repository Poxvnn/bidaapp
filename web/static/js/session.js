let sessionOrders = [];
let serviceFee = 0;

// Tracks extra paused time accumulated during this page session (after page load)
let _localPausedAtMs = SESSION_PAUSED_AT ? new Date(SESSION_PAUSED_AT).getTime() : 0;
let _localExtraPausedSecs = 0;

// Start time is rendered as UTC ISO — format it in the browser's local zone
(function showStartTime() {
  const el = document.getElementById('start-time-display');
  if (el && el.dataset.start) {
    el.textContent = new Date(el.dataset.start).toLocaleString('vi-VN');
  }
})();

function getElapsedSeconds() {
  const start = new Date(SESSION_START).getTime();
  const totalPausedSecs = SESSION_PAUSED_SECS + _localExtraPausedSecs;
  const refMs = IS_PAUSED ? (_localPausedAtMs || Date.now()) : Date.now();
  return Math.max(0, Math.floor((refMs - start) / 1000) - totalPausedSecs);
}

async function togglePause() {
  const btn = document.getElementById('pause-btn');
  if (btn) btn.disabled = true;
  const action = IS_PAUSED ? 'resume' : 'pause';
  const res = await POST(`/api/session/${SESSION_ID}/${action}`, {});
  if (res.ok) {
    if (!IS_PAUSED) {
      _localPausedAtMs = Date.now();
      IS_PAUSED = true;
    } else {
      _localExtraPausedSecs += Math.floor((Date.now() - _localPausedAtMs) / 1000);
      _localPausedAtMs = 0;
      IS_PAUSED = false;
    }
    if (btn) btn.textContent = IS_PAUSED ? '▶ Tiếp tục' : '⏸ Tạm dừng';
  } else {
    Toast.err(res.error || 'Lỗi');
  }
  if (btn) btn.disabled = false;
}

function getTableFee() {
  const secs = getElapsedSeconds();
  if (SESSION_TYPE === 'combo') return COMBO_PRICE;
  const hourlyRate = window.HOURLY_RATE || 30000;
  return Math.ceil(secs / 3600 * hourlyRate);
}

function getServiceFee() {
  return sessionOrders.reduce((s, o) => s + o.subtotal, 0);
}

function tickSession() {
  const secs = getElapsedSeconds();
  document.getElementById('session-timer').textContent = fmtTime(secs);
  document.getElementById('time-display').textContent = fmtDuration(secs);

  const tf = getTableFee();
  const sf = getServiceFee();
  const total = tf + sf;

  document.getElementById('table-fee').textContent = fmtCurrency(tf);
  document.getElementById('service-fee').textContent = fmtCurrency(sf);
  document.getElementById('total-display').textContent = fmtCurrency(total);
}

async function loadSessionData() {
  const res = await GET(`/api/session/${SESSION_ID}/data`);
  if (!res.ok) return;
  sessionOrders = res.data.orders || [];
  renderOrders();
}

function renderOrders() {
  const el = document.getElementById('order-list');
  if (!sessionOrders.length) {
    el.innerHTML = '<div class="empty-state"><p class="text-muted text-sm">Chưa có đơn hàng</p></div>';
    return;
  }
  el.innerHTML = sessionOrders.map(o => `
    <div class="order-item">
      <div class="order-item-name">${o.name}</div>
      <div class="order-item-qty">×${o.qty}</div>
      <div class="order-item-price">${fmtCurrency(o.subtotal)}</div>
    </div>
  `).join('');
}

// ─── Service drawer ──────────────────────────────────────────────────────────
let selectedCat = '';
let pendingCart = {};

function filterCat(btn, cat) {
  document.querySelectorAll('#service-cat-chips .filter-chip').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  selectedCat = cat;
  filterServices();
}

function filterServices() {
  const q = document.getElementById('service-search').value.toLowerCase();
  document.querySelectorAll('.service-item').forEach(el => {
    const name = el.dataset.name.toLowerCase();
    const cat  = el.dataset.cat;
    const show = (!q || name.includes(q)) && (!selectedCat || cat === selectedCat);
    el.style.display = show ? '' : 'none';
  });
}

function addServiceItem(el, itemId, name, price) {
  flyToCart(el);
  if (pendingCart[itemId]) {
    pendingCart[itemId].qty++;
  } else {
    pendingCart[itemId] = { name, price, qty: 1 };
  }
  updateServiceBadge();
  renderPendingCart();
}

function changePendingQty(itemId, delta) {
  if (!pendingCart[itemId]) return;
  pendingCart[itemId].qty += delta;
  if (pendingCart[itemId].qty <= 0) delete pendingCart[itemId];
  updateServiceBadge();
  renderPendingCart();
}

function updateServiceBadge() {
  const qty = Object.values(pendingCart).reduce((s, i) => s + i.qty, 0);
  const amt = Object.values(pendingCart).reduce((s, i) => s + i.price * i.qty, 0);
  const badge = document.getElementById('service-cart-badge');
  badge.style.display = qty > 0 ? '' : 'none';
  document.getElementById('cart-count').textContent = qty;
  document.getElementById('cart-total-display').textContent = fmtCurrency(amt);
  document.getElementById('pending-total').textContent = fmtCurrency(amt);
}

function renderPendingCart() {
  const el = document.getElementById('pending-cart-list');
  const items = Object.entries(pendingCart);
  if (!items.length) {
    el.innerHTML = '<div class="text-muted text-sm text-center" style="padding:32px 0;">Chưa chọn món nào</div>';
    return;
  }
  el.innerHTML = items.map(([id, item]) => `
    <div style="display:flex;align-items:center;gap:8px;padding:10px;background:var(--card);border-radius:var(--r-md);border:1px solid var(--border);">
      <div style="flex:1;min-width:0;">
        <div style="font-size:12px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${item.name}</div>
        <div style="font-size:11px;color:var(--muted-fg);">${fmtCurrency(item.price)}</div>
      </div>
      <div style="display:flex;align-items:center;gap:4px;">
        <button onclick="changePendingQty('${id}',-1)" style="width:22px;height:22px;border:1px solid var(--border);border-radius:var(--r-sm);background:none;cursor:pointer;display:flex;align-items:center;justify-content:center;font-size:14px;line-height:1;">−</button>
        <span style="font-size:13px;font-weight:700;min-width:18px;text-align:center;">${item.qty}</span>
        <button onclick="changePendingQty('${id}',1)"  style="width:22px;height:22px;border:1px solid var(--border);border-radius:var(--r-sm);background:none;cursor:pointer;display:flex;align-items:center;justify-content:center;font-size:14px;line-height:1;">+</button>
        <button onclick="changePendingQty('${id}',-999)" style="width:22px;height:22px;border:1px solid var(--err);border-radius:var(--r-sm);background:none;cursor:pointer;color:var(--err);display:flex;align-items:center;justify-content:center;">
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/></svg>
        </button>
      </div>
    </div>`).join('');
}

function flyToCart(srcEl) {
  const badge = document.getElementById('service-cart-badge');
  badge.style.display = '';
  const srcRect = srcEl.getBoundingClientRect();
  const dstRect = badge.getBoundingClientRect();

  const dot = document.createElement('div');
  dot.style.cssText = `position:fixed;width:28px;height:28px;border-radius:50%;background:var(--purple);color:#fff;font-size:11px;font-weight:700;display:flex;align-items:center;justify-content:center;left:${srcRect.left + srcRect.width/2 - 14}px;top:${srcRect.top + srcRect.height/2 - 14}px;z-index:99999;pointer-events:none;box-shadow:0 2px 10px rgba(124,58,237,.5);`;
  dot.textContent = '+1';
  document.body.appendChild(dot);

  requestAnimationFrame(() => requestAnimationFrame(() => {
    dot.style.transition = 'all 0.5s cubic-bezier(0.25,0.46,0.45,0.94)';
    dot.style.left    = `${dstRect.left + dstRect.width/2 - 14}px`;
    dot.style.top     = `${dstRect.top  + dstRect.height/2 - 14}px`;
    dot.style.opacity = '0';
    dot.style.transform = 'scale(0.2)';
  }));
  setTimeout(() => dot.remove(), 550);
}

function handleServiceOverlayClick(e) {
  if (e.target === e.currentTarget) saveServiceAndClose();
}

async function saveServiceAndClose() {
  const items = Object.entries(pendingCart);
  if (!items.length) { closeOverlay('add-service-overlay'); return; }

  let ok = true;
  for (const [itemId, item] of items) {
    const res = await POST(`/api/session/${SESSION_ID}/add-service`, { item_id: itemId, qty: item.qty });
    if (!res.ok) { Toast.err(res.error || 'Lỗi lưu'); ok = false; break; }
  }
  if (ok) {
    const total = items.reduce((s, [, i]) => s + i.qty, 0);
    Toast.ok(`Đã thêm ${total} món`);
    pendingCart = {};
    await loadSessionData();
  }
  closeOverlay('add-service-overlay');
}

// Reset pending cart each time overlay opens
document.querySelector('[onclick*="add-service-overlay"]')?.addEventListener('click', () => {
  pendingCart = {};
  updateServiceBadge();
  renderPendingCart();
});

async function addCombo(comboId, comboName) {
  const res = await POST(`/api/session/${SESSION_ID}/add-combo`, { combo_id: comboId });
  if (res.ok) {
    Toast.ok(`Đã thêm ${comboName}`);
    closeOverlay('add-combo-overlay');
    await loadSessionData();
  } else {
    Toast.err(res.error || 'Lỗi thêm combo');
  }
}

// End session
function updateBill() {
  const tf = getTableFee();
  const sf = getServiceFee();
  const subtotal = tf + sf;
  const pct = parseFloat(document.getElementById('bill-discount-pct').value) || 0;
  const discount = Math.round(subtotal * pct / 100);
  const total = subtotal - discount;

  document.getElementById('bill-table').textContent = fmtCurrency(tf);
  document.getElementById('bill-service').textContent = fmtCurrency(sf);
  document.getElementById('bill-total').textContent = fmtCurrency(total);
  return { subtotal, discount, total };
}

// Payment method chips
document.querySelectorAll('input[name="pay-method"]').forEach(r => {
  r.addEventListener('change', () => {
    ['cash', 'transfer', 'debt'].forEach(v => {
      document.getElementById(`pay-${v}-chip`).classList.remove('active');
    });
    document.getElementById(`pay-${r.value}-chip`).classList.add('active');
    document.getElementById('debt-fields').style.display = r.value === 'debt' ? 'flex' : 'none';
  });
});

['pay-cash-chip', 'pay-transfer-chip', 'pay-debt-chip'].forEach(id => {
  document.getElementById(id).addEventListener('click', () => {
    const radio = document.getElementById(id).querySelector('input');
    if (radio) { radio.checked = true; radio.dispatchEvent(new Event('change', { bubbles: true })); }
  });
});

document.getElementById('end-overlay').addEventListener('click', (e) => {
  if (e.target === e.currentTarget) return;
});

// When opening end overlay, update bill
document.querySelector('[onclick*="end-overlay"]').addEventListener('click', updateBill);

async function endSession() {
  const { subtotal, discount, total } = updateBill();
  const method = document.querySelector('input[name="pay-method"]:checked').value;
  const note = document.getElementById('bill-note').value;
  const body = { subtotal, discount, total, payment_method: method, note };

  if (method === 'debt') {
    body.customer_name = document.getElementById('debt-name').value || 'Khách';
    body.phone = document.getElementById('debt-phone').value;
  }

  const res = await POST(`/api/session/${SESSION_ID}/end`, body);
  if (res.ok) {
    Toast.ok('Đã kết thúc phiên');
    setTimeout(() => window.location = '/dashboard', 1000);
  } else {
    Toast.err(res.error || 'Lỗi kết thúc phiên');
  }
}

pageReady(() => {
  if (typeof SESSION_ID === 'undefined' || !SESSION_ID) return;
  loadSessionData();
  pageInterval(tickSession, 1000);
  tickSession();
});
