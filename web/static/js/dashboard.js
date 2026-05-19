let dashData = { tables: [], stats: {} };
let _tableCache = {}; // tableId -> JSON snapshot for diff

/* ─── Refresh & Render ───────────────────────────────────────────────────── */
async function refreshDashboard() {
  const res = await GET('/api/dashboard/data');
  if (!res.ok) return;
  dashData = res.data;
  renderStats(res.data.stats);
  renderTables(res.data.tables);
}

function renderStats(s) {
  document.getElementById('st-total').textContent = s.total;
  document.getElementById('st-playing').textContent = s.playing;
  document.getElementById('st-empty').textContent = s.empty;
  document.getElementById('st-revenue').textContent = fmtCurrency(s.today_revenue);
}

function fmtHHMM(isoStr) {
  return new Date(isoStr).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
}

function getEffectiveRateForTable(t) {
  const nowH = new Date(Date.now() + 7 * 3600000).getUTCHours();
  for (const sh of (t.special_hours || [])) {
    const { from_hour: f, to_hour: to } = sh;
    if (f < to ? nowH >= f && nowH < to : nowH >= f || nowH < to) return sh.price;
  }
  return t.hourly_rate || 0;
}

/* ─── Combo fee calculator (shared by render + tick + checkout) ───────────── */
function calcComboFee(t, nowMs) {
  const rate    = getEffectiveRateForTable(t);
  const elapsed = (nowMs - new Date(t.start_time).getTime()) / 1000;

  // Not a combo session → pure hourly
  if (t.session_type !== 'combo') {
    return { tableFee: Math.ceil(elapsed / 3600 * rate), comboRemainSecs: 0 };
  }

  // Combo session but no duration stored (old data) → flat combo_price, no overtime
  if (!t.combo_duration_min) {
    return { tableFee: t.combo_price || 0, comboRemainSecs: 0 };
  }

  // Full combo with duration: countdown + optional overtime
  const comboStartMs = t.combo_start_time
    ? new Date(t.combo_start_time).getTime()
    : new Date(t.start_time).getTime();          // fallback: combo started at session open
  const comboEndMs   = comboStartMs + t.combo_duration_min * 60000;
  const preComboFee  = Math.ceil((t.pre_combo_secs || 0) / 3600 * rate);

  if (nowMs < comboEndMs) {
    return {
      tableFee:        preComboFee + (t.combo_price || 0),
      comboRemainSecs: Math.ceil((comboEndMs - nowMs) / 1000),
    };
  }
  const overtimeSecs = (nowMs - comboEndMs) / 1000;
  return {
    tableFee:        preComboFee + (t.combo_price || 0) + Math.ceil(overtimeSecs / 3600 * rate),
    comboRemainSecs: 0,
  };
}

function renderTableCard(t) {
  const isPlaying = t.status === 'playing';
  const isCombo   = t.session_type === 'combo';
  const statusClass = isPlaying ? (isCombo ? 'combo' : 'playing') : 'empty';
  const rate = getEffectiveRateForTable(t);
  const typeLabel = t.type === 'vip' ? 'VIP' : 'Thường';
  const badgeClass = isPlaying ? (isCombo ? 'badge-combo' : 'badge-playing') : 'badge-empty';
  const badgeText  = isPlaying ? (isCombo ? 'Combo' : 'Đang chơi') : 'Trống';

  let bodyHtml;
  if (isPlaying && t.start_time) {
    const now = Date.now();
    const elapsed = Math.floor((now - new Date(t.start_time).getTime()) / 1000);
    const { tableFee, comboRemainSecs } = calcComboFee(t, now);
    const serviceFee = t.service_fee || 0;

    const comboRowHtml = isCombo && t.combo_duration_min ? `
        <div class="tc-fee-row" id="combo-row-${t._id}">
          <span class="tc-fee-label" style="color:${comboRemainSecs > 0 ? 'var(--green)' : 'var(--err)'};">
            ${comboRemainSecs > 0 ? '⏱ Combo còn' : '⚡ Hết combo'}
          </span>
          <span class="tc-fee-val tc-combo-remain"
            data-combo-end="${new Date(new Date(t.combo_start_time).getTime() + t.combo_duration_min*60000).toISOString()}"
            style="color:${comboRemainSecs > 0 ? 'var(--green)' : 'var(--err);font-weight:700'};">
            ${comboRemainSecs > 0 ? fmtTime(comboRemainSecs) : 'Tính giờ'}
          </span>
        </div>` : '';

    // data attrs for tickTimers
    const feeDataAttrs = [
      `data-start="${t.start_time}"`,
      `data-rate="${rate}"`,
      `data-type="${t.session_type || 'hourly'}"`,
      `data-combo-price="${t.combo_price || 0}"`,
      `data-combo-start="${t.combo_start_time || ''}"`,
      `data-combo-dur="${t.combo_duration_min || 0}"`,
      `data-pre-secs="${t.pre_combo_secs || 0}"`,
    ].join(' ');

    bodyHtml = `
      <div class="tc-timer-block">
        <div class="tc-timer tc-duration" data-start="${t.start_time}">${fmtTime(elapsed)}</div>
        <div class="tc-timer-sub">Vào lúc ${fmtHHMM(t.start_time)}</div>
      </div>
      <div class="tc-fees">
        ${comboRowHtml}
        <div class="tc-fee-row">
          <span class="tc-fee-label">Tiền ${isCombo ? 'combo' : 'giờ'}</span>
          <span class="tc-fee-val tc-table-fee" ${feeDataAttrs}>${fmtCurrency(tableFee)}</span>
        </div>
        <div class="tc-fee-row">
          <span class="tc-fee-label">Dịch vụ</span>
          <span class="tc-fee-val tc-service" data-service="${serviceFee}">${fmtCurrency(serviceFee)}</span>
        </div>
        <div class="tc-fee-row tc-fee-total-row">
          <span class="tc-fee-label">Tổng</span>
          <span class="tc-fee-val tc-total">${fmtCurrency(tableFee + serviceFee)}</span>
        </div>
      </div>
      <div class="tc-actions">
        <button class="tc-btn" onclick="event.stopPropagation();cardPause('${t._id}')">
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>Tạm dừng
        </button>
        <button class="tc-btn" onclick="event.stopPropagation();cardEditTime('${t._id}')">
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>Sửa giờ
        </button>
        <button class="tc-btn tc-btn-service" onclick="event.stopPropagation();cardService('${t._id}',event)">
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 001.98 1.61h9.72a2 2 0 001.98-1.61L23 6H6"/></svg>Dịch vụ
        </button>
        <button class="tc-btn tc-btn-checkout" onclick="event.stopPropagation();cardCheckout('${t._id}')">
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>Thanh toán
        </button>
      </div>
      `;
  } else {
    bodyHtml = `
      <div class="table-card-open" onclick="selectTable('${t._id}')">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polygon points="5 3 19 12 5 21 5 3"/></svg>
        Mở Phiên Chơi
      </div>`;
  }

  return `
    <div class="table-card ${statusClass}" data-table-id="${t._id}">
      <div class="table-card-accent"></div>
      <div class="table-card-inner">
        <div class="table-card-top">
          <div>
            <div class="table-card-name">${t.name}</div>
            <div class="table-card-type">${typeLabel}${rate ? ' · ' + fmtCurrency(rate) + '/giờ' : ''}</div>
          </div>
          <span class="badge ${badgeClass}"><span class="badge-dot"></span>${badgeText}</span>
        </div>
        ${bodyHtml}
      </div>
    </div>`;
}

function renderTables(tables) {
  const grid = document.getElementById('tables-grid');
  if (!tables.length) {
    grid.innerHTML = '<div class="empty-state"><div class="empty-state-icon"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="var(--ring)" stroke-width="2"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg></div><p>Chưa có bàn nào. Thêm bàn trong trang Quản trị.</p></div>';
    _tableCache = {};
    return;
  }

  // Check if table set (ids/order) changed — if so, full re-render
  const newIds = tables.map(t => t._id).join(',');
  const oldIds = [...grid.querySelectorAll('[data-table-id]')].map(el => el.dataset.tableId).join(',');
  if (newIds !== oldIds) {
    grid.innerHTML = tables.map(t => renderTableCard(t)).join('');
    _tableCache = {};
    tables.forEach(t => { _tableCache[t._id] = JSON.stringify(t); });
    return;
  }

  // Diff: only replace cards whose data changed
  tables.forEach(t => {
    const key = JSON.stringify(t);
    if (_tableCache[t._id] === key) return;
    _tableCache[t._id] = key;
    const el = grid.querySelector(`[data-table-id="${t._id}"]`);
    if (!el) return;
    const tmp = document.createElement('div');
    tmp.innerHTML = renderTableCard(t);
    el.replaceWith(tmp.firstElementChild);
  });
}

function tickTimers() {
  const now = Date.now();
  document.querySelectorAll('.tc-duration').forEach(el => {
    const elapsed = Math.floor((now - new Date(el.dataset.start).getTime()) / 1000);
    el.textContent = fmtTime(elapsed);
  });
  document.querySelectorAll('.tc-table-fee').forEach(el => {
    const d = el.dataset;
    let fee;
    if (d.type === 'combo' && d.comboDur > 0 && d.comboStart) {
      const comboStartMs = new Date(d.comboStart).getTime();
      const comboEndMs   = comboStartMs + parseInt(d.comboDur) * 60000;
      const preComboFee  = Math.ceil(parseInt(d.preSecs || 0) / 3600 * parseInt(d.rate || 0));
      const comboPrice   = parseInt(d.comboPrice) || 0;
      if (now < comboEndMs) {
        fee = preComboFee + comboPrice;
      } else {
        const overtime = (now - comboEndMs) / 1000;
        fee = preComboFee + comboPrice + Math.ceil(overtime / 3600 * parseInt(d.rate || 0));
      }
      // update combo countdown
      const card = el.closest('.table-card');
      const remEl = card && card.querySelector('.tc-combo-remain');
      if (remEl) {
        const endMs = new Date(remEl.dataset.comboEnd).getTime();
        const rem   = Math.ceil((endMs - now) / 1000);
        const label = card.querySelector('#combo-row-' + card.dataset.tableId + ' .tc-fee-label') ||
                      remEl.previousElementSibling;
        if (rem > 0) {
          remEl.textContent = fmtTime(rem);
          remEl.style.color = 'var(--green)';
          if (label) { label.textContent = '⏱ Combo còn'; label.style.color = 'var(--green)'; }
        } else {
          remEl.textContent = 'Tính giờ';
          remEl.style.color = 'var(--err)';
          if (label) { label.textContent = '⚡ Hết combo'; label.style.color = 'var(--err)'; }
        }
      }
    } else if (d.type === 'combo') {
      fee = parseInt(d.comboPrice) || 0;
    } else {
      const secs = (now - new Date(d.start).getTime()) / 1000;
      fee = Math.ceil(secs / 3600 * (parseInt(d.rate) || 0));
    }
    el.textContent = fmtCurrency(fee);
    const card    = el.closest('.table-card');
    const svcEl   = card && card.querySelector('.tc-service');
    const totalEl = card && card.querySelector('.tc-total');
    if (totalEl && svcEl) totalEl.textContent = fmtCurrency(fee + (parseInt(svcEl.dataset.service) || 0));
  });
}

/* ─── Open Table (empty) ─────────────────────────────────────────────────── */
function selectTable(id) {
  const t = dashData.tables.find(t => t._id === id);
  if (!t) return;
  document.getElementById('start-table-id').value = id;
  document.getElementById('start-modal-title').textContent = `Mở bàn - ${t.name}`;
  const rate = getEffectiveRateForTable(t);
  document.getElementById('start-hourly-rate-display').textContent = rate ? fmtCurrency(rate) + '/giờ' : '—';
  selectMode('hourly');
  openOverlay('start-overlay');
}

function selectMode(mode) {
  document.getElementById('mode-hourly').checked = mode === 'hourly';
  document.getElementById('mode-combo').checked  = mode === 'combo';
  document.getElementById('mode-hourly-card').classList.toggle('active', mode === 'hourly');
  document.getElementById('mode-combo-card').classList.toggle('active',  mode === 'combo');
  document.getElementById('combo-group').style.display = mode === 'combo' ? 'block' : 'none';
}

async function startSession() {
  const tableId = document.getElementById('start-table-id').value;
  if (!tableId) { Toast.warn('Vui lòng chọn bàn'); return; }
  const type    = document.getElementById('mode-combo').checked ? 'combo' : 'hourly';
  const comboId = type === 'combo' ? document.getElementById('start-combo').value : null;
  if (type === 'combo' && !comboId) { Toast.warn('Vui lòng chọn combo'); return; }

  // Loading: disable button + add card opening animation
  const btn = document.getElementById('start-confirm-btn');
  btn?.classList.add('loading');
  const card = document.querySelector(`.table-card[data-table-id="${tableId}"]`);
  card?.classList.add('opening');
  closeOverlay('start-overlay');

  try {
    const res = await POST('/api/session/start', { table_id: tableId, type, combo_id: comboId });
    if (res.ok) {
      Toast.ok('Đã mở phiên chơi');
      await refreshDashboard();
    } else {
      Toast.err(res.error || 'Lỗi mở phiên');
      card?.classList.remove('opening');
    }
  } finally {
    btn?.classList.remove('loading');
  }
}

/* ─── Card Action Helpers ─────────────────────────────────────────────────── */
let currentSession = null;

function setCurrentSessionFromCard(tableId) {
  const t = dashData.tables.find(t => t._id === tableId);
  if (!t || !t.session_id) return null;
  currentSession = {
    _id: t.session_id,
    table: t,
    start_time: t.start_time,
    type: t.session_type || 'hourly',
    combo_price: t.combo_price || 0,
    orders: [],
  };
  return currentSession;
}

function cardPause(tableId) {
  Toast.warn('Tính năng tạm dừng đang phát triển');
}

function cardEditTime(tableId) {
  const s = setCurrentSessionFromCard(tableId);
  if (!s) return;
  const dt = new Date(s.start_time);
  // Populate 3 fields using local (+07) values
  const pad = (n) => String(n).padStart(2, '0');
  document.getElementById('sp-edit-date').value = `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
  document.getElementById('sp-edit-hour').value = pad(dt.getHours());
  document.getElementById('sp-edit-min').value  = pad(dt.getMinutes());
  openOverlay('sp-edittime-overlay');
}


async function cardService(tableId, event) {
  const t = dashData.tables.find(t => t._id === tableId);
  if (!t || !t.session_id) return;
  // Capture origin button rect for the expand animation
  let originRect = null;
  if (event && event.currentTarget) {
    const r = event.currentTarget.getBoundingClientRect();
    originRect = { cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
  }
  const res = await GET(`/api/session/${t.session_id}/data`);
  if (!res.ok) return;
  currentSession = { ...res.data, table: t };
  ssOpen(originRect);
}

async function cardCheckout(tableId) {
  const t = dashData.tables.find(t => t._id === tableId);
  if (!t || !t.session_id) return;
  const res = await GET(`/api/session/${t.session_id}/data`);
  if (!res.ok) return;
  currentSession = { ...res.data, table: t };
  spOpenCheckout();
}

/* ─── Edit Time Popup ────────────────────────────────────────────────────── */
async function spSaveEditTime() {
  const date = document.getElementById('sp-edit-date').value;
  const h    = parseInt(document.getElementById('sp-edit-hour').value, 10);
  const m    = parseInt(document.getElementById('sp-edit-min').value, 10);
  if (!date || Number.isNaN(h) || Number.isNaN(m)) { Toast.warn('Nhập đủ ngày giờ'); return; }
  if (h < 0 || h > 23) { Toast.warn('Giờ phải từ 0 đến 23'); return; }
  if (m < 0 || m > 59) { Toast.warn('Phút phải từ 0 đến 59'); return; }
  const [Y, Mo, D] = date.split('-').map(Number);
  const dt = new Date(Y, Mo - 1, D, h, m, 0, 0);  // local time, then to ISO (UTC)
  const newStart = dt.toISOString();
  const res = await PUT(`/api/session/${currentSession._id}/edit-time`, { start_time: newStart });
  if (res.ok) {
    Toast.ok('Đã cập nhật giờ vào');
    closeOverlay('sp-edittime-overlay');
    await refreshDashboard();
  } else Toast.err(res.error || 'Lỗi cập nhật');
}

/* ─── Checkout ───────────────────────────────────────────────────────────── */
let _checkoutTableFee = 0;

function spOpenCheckout() {
  if (!currentSession) return;
  document.getElementById('co-table-name').textContent = currentSession.table.name;
  document.getElementById('co-discount').value = '0';
  // Snapshot table fee at open time — price is frozen during checkout
  const sess = currentSession;
  const tbl  = sess.table || {};
  const t = {
    hourly_rate:        tbl.hourly_rate,
    special_hours:      tbl.special_hours,
    session_type:       sess.type              || tbl.session_type,
    start_time:         sess.start_time        || tbl.start_time,
    combo_price:        sess.combo_price       ?? tbl.combo_price,
    combo_duration_min: sess.combo_duration_min ?? tbl.combo_duration_min,
    combo_start_time:   sess.combo_start_time  || tbl.combo_start_time,
    pre_combo_secs:     sess.pre_combo_secs    ?? tbl.pre_combo_secs ?? 0,
  };
  _checkoutTableFee = calcComboFee(t, Date.now()).tableFee;
  coUpdateTotal();
  document.querySelectorAll('input[name="co-method"]').forEach(r => r.checked = r.value === 'cash');
  ['co-cash-chip','co-transfer-chip','co-mixed-chip','co-debt-chip'].forEach(id => {
    document.getElementById(id).classList.toggle('active', id === 'co-cash-chip');
  });
  document.getElementById('co-debt-fields').style.display = 'none';
  document.getElementById('co-mixed-fields').style.display = 'none';
  document.getElementById('co-note').value = '';
  openOverlay('sp-checkout-overlay');
}

function coUpdateTotal() {
  const tf = _checkoutTableFee;
  const sf = (currentSession.orders || []).reduce((s, o) => s + o.subtotal, 0);
  const subtotal = tf + sf;
  const pct = parseFloat(document.getElementById('co-discount').value) || 0;
  const discountAmt = Math.round(subtotal * pct / 100);
  // Round down to nearest 1,000đ
  const total = Math.floor((subtotal - discountAmt) / 1000) * 1000;
  document.getElementById('co-table-fee').textContent   = fmtCurrency(tf);
  document.getElementById('co-service-fee').textContent = fmtCurrency(sf);
  document.getElementById('co-total').textContent       = fmtCurrency(total);
  return { subtotal, total, discount: discountAmt };
}

document.querySelectorAll('input[name="co-method"]').forEach(r => {
  r.addEventListener('change', () => {
    ['co-cash-chip','co-transfer-chip','co-mixed-chip','co-debt-chip'].forEach(id =>
      document.getElementById(id).classList.remove('active'));
    document.getElementById(`co-${r.value}-chip`).classList.add('active');
    document.getElementById('co-debt-fields').style.display = r.value === 'debt' ? 'flex' : 'none';
    document.getElementById('co-mixed-fields').style.display = r.value === 'mixed' ? 'flex' : 'none';
    if (r.value === 'mixed') coMixedCalc('cash');
  });
});
['co-cash-chip','co-transfer-chip','co-mixed-chip','co-debt-chip'].forEach(id => {
  document.getElementById(id).addEventListener('click', () => {
    const r = document.getElementById(id).querySelector('input');
    if (r) { r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); }
  });
});

function coMixedCalc(changed) {
  const { total } = coUpdateTotal();
  if (changed === 'cash') {
    const cash = parseInt(document.getElementById('co-cash-amount').value) || 0;
    document.getElementById('co-transfer-amount').value = Math.max(0, total - cash);
  } else {
    const xfer = parseInt(document.getElementById('co-transfer-amount').value) || 0;
    document.getElementById('co-cash-amount').value = Math.max(0, total - xfer);
  }
}

async function coConfirm() {
  const { subtotal, total, discount } = coUpdateTotal();
  const method = document.querySelector('input[name="co-method"]:checked').value;
  const note   = document.getElementById('co-note').value;
  const body   = { subtotal, discount, total, payment_method: method, note };
  if (method === 'debt') {
    body.customer_name = document.getElementById('co-debt-name').value || 'Khách';
    body.phone         = document.getElementById('co-debt-phone').value;
    body.debt_note     = document.getElementById('co-debt-note').value;
  }
  if (method === 'mixed') {
    body.cash_amount     = parseInt(document.getElementById('co-cash-amount').value) || 0;
    body.transfer_amount = parseInt(document.getElementById('co-transfer-amount').value) || 0;
    if (body.cash_amount + body.transfer_amount !== total) {
      Toast.warn(`Tổng hỗn hợp phải bằng ${fmtCurrency(total)}`); return;
    }
  }
  const snapshot = {
    tableName: currentSession.table.name,
    orders: [...(currentSession.orders || [])],
    tableFee: _checkoutTableFee,
    subtotal, discount, total, method, note,
    startTime: currentSession.start_time || currentSession.table.start_time,
  };
  const res = await POST(`/api/session/${currentSession._id}/end`, body);
  if (res.ok) {
    Toast.ok('Đã thanh toán');
    currentSession = null;
    closeOverlay('sp-checkout-overlay');
    await refreshDashboard();
    if (typeof _updateUserCard === 'function') _updateUserCard();
    if (confirm('Có muốn in hóa đơn không?')) printReceipt(snapshot);
  } else Toast.err(res.error || 'Lỗi thanh toán');
}

function printReceipt(s) {
  const payLabel = { cash: 'Tiền mặt', transfer: 'Chuyển khoản', mixed: 'Hỗn hợp', debt: 'Công nợ' };
  const now = new Date().toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' });
  const startFmt = s.startTime ? new Date(s.startTime).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : '—';
  const ordersHtml = s.orders.filter(o => !o.is_combo).map(o =>
    `<tr><td>${o.name}</td><td style="text-align:center;">${o.qty}</td><td style="text-align:right;">${fmtCurrency(o.subtotal)}</td></tr>`
  ).join('');
  const comboOrder = s.orders.find(o => o.is_combo);
  const comboHtml  = comboOrder
    ? `<tr><td>${comboOrder.name}</td><td style="text-align:center;">1</td><td style="text-align:right;">${fmtCurrency(comboOrder.subtotal)}</td></tr>`
    : '';
  const html = `<!DOCTYPE html><html><head><meta charset="UTF-8">
<title>Hóa đơn</title>
<style>
  * { margin:0; padding:0; box-sizing:border-box; }
  body { font-family: monospace; font-size: 12px; width: 80mm; padding: 4mm; }
  h2 { font-size: 15px; text-align: center; margin-bottom: 2px; }
  .center { text-align: center; }
  .divider { border-top: 1px dashed #000; margin: 4px 0; }
  table { width: 100%; border-collapse: collapse; }
  td { padding: 2px 0; vertical-align: top; }
  .total-row td { font-weight: bold; font-size: 13px; border-top: 1px solid #000; padding-top: 4px; }
  @media print { @page { size: 80mm auto; margin: 0; } }
</style></head><body>
<h2>HÓA ĐƠN THANH TOÁN</h2>
<div class="center" style="margin-bottom:6px;">${now}</div>
<div class="divider"></div>
<div><b>Bàn:</b> ${s.tableName}</div>
<div><b>Giờ vào:</b> ${startFmt}</div>
<div class="divider"></div>
<table>
  <thead><tr><td><b>Dịch vụ</b></td><td style="text-align:center;"><b>SL</b></td><td style="text-align:right;"><b>Tiền</b></td></tr></thead>
  <tbody>
    <tr><td>Giờ chơi</td><td style="text-align:center;">1</td><td style="text-align:right;">${fmtCurrency(s.tableFee)}</td></tr>
    ${comboHtml}${ordersHtml}
  </tbody>
</table>
<div class="divider"></div>
<table>
  ${s.discount > 0 ? `<tr><td>Tạm tính</td><td style="text-align:right;">${fmtCurrency(s.subtotal)}</td></tr><tr><td>Giảm giá</td><td style="text-align:right;">-${fmtCurrency(s.discount)}</td></tr>` : ''}
  <tr class="total-row"><td>TỔNG CỘNG</td><td style="text-align:right;">${fmtCurrency(s.total)}</td></tr>
</table>
<div style="margin-top:4px;"><b>Thanh toán:</b> ${payLabel[s.method] || s.method}</div>
${s.note ? `<div><b>Ghi chú:</b> ${s.note}</div>` : ''}
<div class="divider"></div>
<div class="center" style="margin-top:4px;">Cảm ơn quý khách!</div>
</body></html>`;
  const iframe = document.createElement('iframe');
  iframe.style.cssText = 'position:fixed;top:-9999px;left:-9999px;width:80mm;height:0;border:none;';
  document.body.appendChild(iframe);
  iframe.contentDocument.open();
  iframe.contentDocument.write(html);
  iframe.contentDocument.close();
  iframe.contentWindow.focus();
  setTimeout(() => {
    iframe.contentWindow.print();
    setTimeout(() => document.body.removeChild(iframe), 1000);
  }, 300);
}

/* ─── Service Sheet (slides from bottom — fresh CSS namespace ss-*) ────── */
let ssMenuData    = null;
let ssPendingCart = {};
let ssSelectedCat = '';
let ssOriginRect  = null;   // remembered origin (table service button) for open/close anim

function _ssApplyOrigin(originRect) {
  const sheet = document.querySelector('.ss-sheet');
  if (!sheet) return;
  if (!originRect) {
    sheet.style.transformOrigin = '';
    sheet.classList.remove('is-anim-origin');
    return;
  }
  // offsetWidth/Height ignore CSS transforms — gives true layout size
  const w  = sheet.offsetWidth;
  const h  = sheet.offsetHeight;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  // Sheet sits centered horizontally at the bottom of the viewport (overlay = flex end)
  const left = (vw - w) / 2;
  const top  = vh - h;
  const ox = Math.max(0, Math.min(w, originRect.cx - left));
  const oy = Math.max(0, Math.min(h, originRect.cy - top));
  sheet.style.transformOrigin = `${ox}px ${oy}px`;
  sheet.classList.add('is-anim-origin');
}

// Keep legacy name so cardService() still works
async function spOpenService() { return ssOpen(); }

async function ssOpen(originRect) {
  if (!currentSession) return;
  ssOriginRect = originRect || null;
  document.getElementById('ss-title').textContent = `Dịch vụ — ${currentSession.table.name}`;
  ssPendingCart = {};
  ssSelectedCat = '';
  document.getElementById('ss-search-input').value = '';
  ssRenderPending();

  const ov = document.getElementById('ss-overlay');
  _ssApplyOrigin(ssOriginRect);
  // rAF to flush the transform-origin write before triggering the transition
  requestAnimationFrame(() => ov.classList.add('is-open'));

  if (!ssMenuData) {
    const res = await GET('/api/menu');
    if (!res.ok) return;
    ssMenuData = res.data;
  }
  ssRenderMenu();
  ssRenderExisting();
}

function ssClose() {
  const ov = document.getElementById('ss-overlay');
  ov.classList.remove('is-open');
  // Keep transform-origin so it shrinks back to the origin; clean up after anim
  setTimeout(() => {
    const sheet = document.querySelector('.ss-sheet');
    if (sheet) {
      sheet.style.transformOrigin = '';
      sheet.classList.remove('is-anim-origin');
    }
    ssOriginRect = null;
  }, 700);
}

function ssOutsideClick(e) {
  if (ssSaving) return;
  if (e.target === e.currentTarget) ssSaveAndClose();
}

function ssRenderMenu() {
  const { menu = [], combos = [] } = ssMenuData;
  const cats = [...new Set(menu.map(i => i.category))];
  const tabs = document.getElementById('ss-tabs');
  tabs.innerHTML = `<button class="ss-chip is-active" onclick="ssFilterCat(this,'')">Tất cả</button>`
    + cats.map(c => `<button class="ss-chip" onclick="ssFilterCat(this,'${c}')">${c}</button>`).join('');

  const allItems = [
    ...menu.map(i => ({ ...i, _type: 'menu' })),
    ...combos.map(c => ({ ...c, _type: 'combo', category: 'Combo', stock: 99 })),
  ];

  const grid = document.getElementById('ss-grid');
  grid.innerHTML = allItems.map(item => {
    const oos = item.stock <= 0;
    const name = String(item.name || '');
    const imgInner = item.image_url
      ? `<img src="${item.image_url}" alt="" loading="lazy" onerror="this.remove()">`
      : `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/></svg>`;
    const stockLabel = item._type === 'combo'
      ? `<span class="ss-item-stock">Combo</span>`
      : `<span class="ss-item-stock${item.stock < 10 ? ' is-low' : ''}">Kho: ${item.stock}</span>`;
    // Use data-* + event delegation (more reliable than escaping inline onclick args)
    return `
      <button type="button" class="ss-item${oos ? ' is-out' : ''}${item._type === 'combo' ? ' is-combo' : ''}"
              data-id="${item._id}"
              data-name-lc="${name.toLowerCase().replace(/"/g, '&quot;')}"
              data-cat="${String(item.category || '').replace(/"/g, '&quot;')}"
              data-price="${item.price || 0}"
              data-type="${item._type}"
              data-display-name="${name.replace(/"/g, '&quot;')}"
              ${oos ? 'disabled' : ''}>
        <span class="ss-item-img">${imgInner}${oos ? '<span class="ss-item-out">Hết</span>' : ''}</span>
        <span class="ss-item-name">${name}</span>
        <span class="ss-item-price">${fmtCurrency(item.price)}</span>
        ${stockLabel}
      </button>`;
  }).join('');

  // Bind delegated click (idempotent — only attach once per grid element)
  if (!grid._ssBound) {
    grid._ssBound = true;
    grid.addEventListener('click', (e) => {
      const btn = e.target.closest('.ss-item');
      if (!btn || btn.disabled) return;
      ssAddItem(
        btn,
        btn.dataset.id,
        btn.dataset.displayName,
        Number(btn.dataset.price) || 0,
        btn.dataset.type || 'menu'
      );
    });
  }
}

function ssFilterCat(btn, cat) {
  document.querySelectorAll('#ss-tabs .ss-chip').forEach(b => b.classList.remove('is-active'));
  btn.classList.add('is-active');
  ssSelectedCat = cat;
  ssFilterItems();
}

function ssFilterItems() {
  const q = document.getElementById('ss-search-input').value.toLowerCase();
  document.querySelectorAll('#ss-grid .ss-item').forEach(el => {
    const match = (!q || el.dataset.nameLc.includes(q))
               && (!ssSelectedCat || el.dataset.cat === ssSelectedCat);
    el.style.display = match ? '' : 'none';
  });
}

function _ssToggleSideEmpty() {
  const ex = document.getElementById('ss-existing-wrap');
  const pe = document.getElementById('ss-pending-wrap');
  const em = document.getElementById('ss-side-empty');
  if (!em) return;
  const hasAny = (ex && ex.style.display !== 'none') || (pe && pe.style.display !== 'none');
  em.style.display = hasAny ? 'none' : '';
}

function ssAddItem(el, itemId, name, price, type = 'menu') {
  if (type === 'combo') {
    if (Object.values(ssPendingCart).some(i => i._type === 'combo')) {
      Toast.warn('Chỉ áp dụng được 1 combo mỗi lần'); return;
    }
    if (currentSession.combo_name && currentSession.combo_duration_min) {
      Toast.warn(`Đang có combo "${currentSession.combo_name}" chạy`); return;
    }
    ssPendingCart[itemId] = { name, price, qty: 1, _type: 'combo' };
  } else {
    // Stock guard: don't allow pending qty to exceed currently displayed stock
    const stockItem = (ssMenuData && ssMenuData.menu) ? ssMenuData.menu.find(i => String(i._id) === String(itemId)) : null;
    const remainingStock = stockItem ? Number(stockItem.stock) || 0 : 0;
    const currentPending = (ssPendingCart[itemId] && ssPendingCart[itemId].qty) || 0;
    if (currentPending + 1 > remainingStock) {
      Toast.warn(`Không đủ kho — còn ${remainingStock} sản phẩm`);
      return;
    }
    if (ssPendingCart[itemId]) ssPendingCart[itemId].qty++;
    else ssPendingCart[itemId] = { name, price, qty: 1, _type: 'menu' };
  }
  // Fly-to-cart animation, then render pending after the clone lifts off
  _ssFlyToCart(el);
  setTimeout(ssRenderPending, 220);
  setTimeout(_ssRefreshStockLabels, 50);
  // brief pulse on the card
  el.classList.add('is-pulse');
  setTimeout(() => el.classList.remove('is-pulse'), 250);
}

// Update each product card's stock label to reflect pending qty
function _ssRefreshStockLabels() {
  if (!ssMenuData || !ssMenuData.menu) return;
  document.querySelectorAll('#ss-grid .ss-item').forEach(card => {
    const id = card.dataset.id;
    const item = ssMenuData.menu.find(i => String(i._id) === String(id));
    if (!item) return;  // skip combos
    const pending = (ssPendingCart[id] && ssPendingCart[id].qty) || 0;
    const remaining = (Number(item.stock) || 0) - pending;
    const stockEl = card.querySelector('.ss-item-stock');
    if (stockEl) {
      stockEl.textContent = pending > 0
        ? `Còn: ${remaining} / ${item.stock}`
        : `Kho: ${item.stock}`;
      stockEl.classList.toggle('is-low', remaining > 0 && remaining < 10);
    }
    // Toggle out-of-stock visual when remaining hits 0
    if (remaining <= 0) {
      card.classList.add('is-out');
      const out = card.querySelector('.ss-item-out');
      if (!out) {
        const tag = document.createElement('span');
        tag.className = 'ss-item-out';
        tag.textContent = 'Hết';
        card.querySelector('.ss-item-img').appendChild(tag);
      }
    } else {
      card.classList.remove('is-out');
      const out = card.querySelector('.ss-item-out');
      if (out && pending === 0) out.remove();   // only remove if no pending (to avoid flicker)
    }
  });
}

function _ssFlyToCart(srcEl) {
  const imgWrap = srcEl.querySelector('.ss-item-img');
  if (!imgWrap) return;
  const side = document.querySelector('.ss-side');
  if (!side) return;
  const src = imgWrap.getBoundingClientRect();
  const tgt = side.getBoundingClientRect();

  const clone = imgWrap.cloneNode(true);
  // Strip badges from clone
  clone.querySelectorAll('.ss-item-out').forEach(n => n.remove());
  Object.assign(clone.style, {
    position: 'fixed',
    left: src.left + 'px',
    top:  src.top  + 'px',
    width:  src.width  + 'px',
    height: src.height + 'px',
    margin: '0',
    pointerEvents: 'none',
    zIndex: '9999',
    borderRadius: '10px',
    overflow: 'hidden',
    boxShadow: '0 10px 30px rgba(168,85,247,.45)',
    transition: 'transform .55s cubic-bezier(.5, -.15, .55, 1.25), opacity .55s ease, border-radius .55s',
    willChange: 'transform, opacity',
  });
  document.body.appendChild(clone);

  requestAnimationFrame(() => {
    const dx = (tgt.left + 30) - src.left;
    const dy = (tgt.top  + 30) - src.top;
    clone.style.transform = `translate(${dx}px, ${dy}px) scale(.18) rotate(8deg)`;
    clone.style.opacity = '.25';
    clone.style.borderRadius = '50%';
  });

  setTimeout(() => clone.remove(), 620);

  // Pulse the side panel header to acknowledge arrival
  setTimeout(() => {
    const t = side.querySelector('.ss-side-title');
    if (t) { t.classList.add('is-bump'); setTimeout(() => t.classList.remove('is-bump'), 400); }
  }, 380);
}

function ssChangeQty(id, delta) {
  if (!ssPendingCart[id]) return;
  if (delta > 0 && ssMenuData && ssMenuData.menu) {
    const item = ssMenuData.menu.find(i => String(i._id) === String(id));
    if (item) {
      const remaining = (Number(item.stock) || 0) - ssPendingCart[id].qty;
      if (remaining < delta) {
        Toast.warn(`Không đủ kho — còn ${item.stock}`);
        return;
      }
    }
  }
  ssPendingCart[id].qty += delta;
  if (ssPendingCart[id].qty <= 0) delete ssPendingCart[id];
  ssRenderPending();
  _ssRefreshStockLabels();
}

function ssRenderPending() {
  const list = document.getElementById('ss-pending-list');
  const wrap = document.getElementById('ss-pending-wrap');
  const items = Object.entries(ssPendingCart);
  const total = items.reduce((s, [, i]) => s + i.price * i.qty, 0);
  document.getElementById('ss-pending-total').textContent = fmtCurrency(total);

  if (!items.length) { wrap.style.display = 'none'; _ssToggleSideEmpty(); return; }
  wrap.style.display = '';
  _ssToggleSideEmpty();

  // Build image lookup from menu data so pending rows can show thumbs too
  const imgMap = {};
  if (ssMenuData) {
    [...(ssMenuData.menu || []), ...(ssMenuData.combos || [])].forEach(i => {
      if (i.image_url) imgMap[i.name] = i.image_url;
    });
  }
  const thumbHtml = (name) => {
    const url = imgMap[name];
    return url
      ? `<div class="ss-existing-thumb"><img src="${url}" alt="" onerror="this.remove()"></div>`
      : `<div class="ss-existing-thumb"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/></svg></div>`;
  };

  list.innerHTML = items.map(([id, item]) => {
    if (item._type === 'combo') {
      return `
        <div class="ss-pending-row is-combo">
          <span class="ss-pending-badge">COMBO</span>
          <div class="ss-pending-info">
            <div class="ss-pending-name">${item.name}</div>
            <div class="ss-pending-price">${fmtCurrency(item.price)}</div>
          </div>
          <button class="ss-pending-rm" onclick="ssChangeQty('${id}',-999)">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/></svg>
          </button>
        </div>`;
    }
    return `
      <div class="ss-pending-row">
        ${thumbHtml(item.name)}
        <div class="ss-pending-info">
          <div class="ss-pending-name">${item.name}</div>
          <div class="ss-pending-price">${fmtCurrency(item.price)}</div>
        </div>
        <div class="ss-qty">
          <button class="ss-qty-btn" onclick="ssChangeQty('${id}',-1)">−</button>
          <span class="ss-qty-val">${item.qty}</span>
          <button class="ss-qty-btn" onclick="ssChangeQty('${id}',1)">+</button>
        </div>
        <button class="ss-pending-rm" onclick="ssChangeQty('${id}',-999)">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/></svg>
        </button>
      </div>`;
  }).join('');
}

function ssRenderExisting() {
  const sess     = currentSession;
  const orders   = (sess.orders || []).filter(o => !o.is_combo);
  const hasCombo = sess.combo_name && sess.combo_duration_min;
  const wrap     = document.getElementById('ss-existing-wrap');
  const list     = document.getElementById('ss-existing-list');
  if (!orders.length && !hasCombo) { wrap.style.display = 'none'; _ssToggleSideEmpty(); return; }
  wrap.style.display = '';
  _ssToggleSideEmpty();
  const sid = sess._id;

  const imgMap = {};
  if (ssMenuData) {
    [...(ssMenuData.menu || []), ...(ssMenuData.combos || [])].forEach(i => {
      if (i.image_url) imgMap[i.name] = i.image_url;
    });
  }

  const comboHtml = hasCombo ? `
    <div class="ss-existing-row is-combo">
      <span class="ss-pending-badge">COMBO</span>
      <div class="ss-pending-info">
        <div class="ss-pending-name">${sess.combo_name}</div>
        <div class="ss-pending-price">${sess.combo_duration_min} phút · ${fmtCurrency(sess.combo_price)}</div>
      </div>
      <span class="ss-existing-applied">Đã áp dụng</span>
    </div>` : '';

  const ordersHtml = orders.map(o => {
    const itemId = typeof o.item_id === 'object' ? (o.item_id['$oid'] || String(o.item_id)) : String(o.item_id);
    const img = imgMap[o.name] || '';
    const thumb = img
      ? `<img src="${img}" alt="" onerror="this.remove()">`
      : `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/></svg>`;
    return `
      <div class="ss-existing-row">
        <div class="ss-existing-thumb">${thumb}</div>
        <div class="ss-pending-info">
          <div class="ss-pending-name">${o.name}</div>
          <div class="ss-pending-price">${fmtCurrency(o.subtotal)}</div>
        </div>
        <div class="ss-qty">
          <button class="ss-qty-btn" onclick="ssEditExistingOrder('${sid}','${itemId}',-1)">−</button>
          <span class="ss-qty-val">×${o.qty}</span>
          <button class="ss-qty-btn" onclick="ssEditExistingOrder('${sid}','${itemId}',1)">+</button>
        </div>
        <button class="ss-pending-rm" onclick="ssEditExistingOrder('${sid}','${itemId}',-999)">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/></svg>
        </button>
      </div>`;
  }).join('');

  list.innerHTML = comboHtml + ordersHtml;
}

async function ssEditExistingOrder(sessionId, itemId, delta) {
  const res = await PUT(`/api/session/${sessionId}/order/${itemId}`, { delta });
  if (!res.ok) { Toast.err(res.error || 'Lỗi cập nhật'); return; }
  // Re-fetch menu so the cards' stock labels reflect what backend just changed
  try {
    const m = await GET('/api/menu');
    if (m.ok) { ssMenuData = m.data; _ssRefreshStockLabels(); }
  } catch {}
  const r = await GET(`/api/session/${sessionId}/data`);
  if (r.ok) {
    currentSession.orders = r.data.orders || [];
    ssRenderExisting();
    const newServiceFee = currentSession.orders.reduce((s, o) => s + o.subtotal, 0);
    const tIdx = dashData.tables.findIndex(t => t._id === currentSession.table._id);
    if (tIdx !== -1) {
      dashData.tables[tIdx].service_fee = newServiceFee;
      _tableCache[currentSession.table._id] = null;
      renderTables(dashData.tables);
    }
  }
}

let ssSaving = false;

async function ssSaveAndClose() {
  if (ssSaving) return;
  const items = Object.entries(ssPendingCart);
  if (!items.length) { ssClose(); return; }

  const comboItems = items.filter(([, item]) => item._type === 'combo');
  const menuItems  = items.filter(([, item]) => item._type !== 'combo');

  ssSaving = true;
  _ssSetSavingUI(true);

  let ok = true;
  try {
    // Apply combos first (only 1 max), then fire all menu adds in parallel
    for (const [comboId] of comboItems) {
      const res = await POST(`/api/session/${currentSession._id}/apply-combo`, { combo_id: comboId });
      if (!res.ok) { Toast.err(res.error || 'Lỗi áp combo'); ok = false; break; }
    }
    if (ok && menuItems.length) {
      const results = await Promise.all(menuItems.map(([itemId, item]) =>
        POST(`/api/session/${currentSession._id}/add-service`, { item_id: itemId, qty: item.qty })
      ));
      const failed = results.find(r => !r.ok);
      if (failed) { Toast.err(failed.error || 'Lỗi lưu'); ok = false; }
    }

    if (ok) {
      const addedCount = menuItems.reduce((s, [, i]) => s + i.qty, 0);
      const msgs = [];
      if (comboItems.length) msgs.push(`áp combo ${comboItems[0][1].name}`);
      if (addedCount) msgs.push(`thêm ${addedCount} món`);
      Toast.ok('Đã ' + msgs.join(', '));
      ssPendingCart = {};
      // Invalidate cached menu so the NEXT popup open re-fetches fresh stock
      ssMenuData = null;
      const r = await GET(`/api/session/${currentSession._id}/data`);
      if (r.ok) {
        currentSession = { ...r.data, table: currentSession.table };
        const newServiceFee = (r.data.orders || []).reduce((s, o) => s + o.subtotal, 0);
        const tIdx = dashData.tables.findIndex(t => t._id === currentSession.table._id);
        if (tIdx !== -1) {
          dashData.tables[tIdx].service_fee = newServiceFee;
          if (comboItems.length) {
            dashData.tables[tIdx].session_type = r.data.type;
            dashData.tables[tIdx].combo_price = r.data.combo_price;
            dashData.tables[tIdx].combo_duration_min = r.data.combo_duration_min;
            dashData.tables[tIdx].combo_start_time = r.data.combo_start_time;
            dashData.tables[tIdx].pre_combo_secs = r.data.pre_combo_secs;
          }
          _tableCache[currentSession.table._id] = null;
          renderTables(dashData.tables);
        }
      }
    }
  } finally {
    ssSaving = false;
    _ssSetSavingUI(false);
  }
  ssClose();
}

function _ssSetSavingUI(on) {
  const overlay = document.getElementById('ss-overlay');
  const btn     = overlay && overlay.querySelector('.ss-save-btn');
  const closeBtn = overlay && overlay.querySelector('.ss-close');
  if (!btn) return;
  if (on) {
    btn.classList.add('is-loading');
    btn.disabled = true;
    if (closeBtn) closeBtn.disabled = true;
    overlay.classList.add('is-saving');
  } else {
    btn.classList.remove('is-loading');
    btn.disabled = false;
    if (closeBtn) closeBtn.disabled = false;
    overlay.classList.remove('is-saving');
  }
}

pageReady(() => {
  if (!document.getElementById('tables-grid')) return;
  refreshDashboard();
  pageInterval(refreshDashboard, 4000);
  pageInterval(tickTimers, 1000);
});
