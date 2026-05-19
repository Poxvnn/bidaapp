// IIFE — top-level let/const would throw "already declared" on Turbo re-execute
(function() {
function _mrFmtMoney(n) { return (Number(n) || 0).toLocaleString('vi-VN') + 'đ'; }
function _mrFmtMin(min) {
  const m = Math.max(0, Math.floor(min));
  const h = Math.floor(m / 60), mm = m % 60;
  return h ? `${h}h ${mm}m` : `${mm}m`;
}
function _mrFmtDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}
function _mrFmtDateTimeLong(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });
}
function _mrPayBadge(method) {
  const map = {
    cash:     { lbl: 'Tiền mặt',  cls: 'is-cash' },
    transfer: { lbl: 'CK',         cls: 'is-transfer' },
    mixed:    { lbl: 'Hỗn hợp',    cls: 'is-mixed' },
    debt:     { lbl: 'Ghi nợ',     cls: 'is-debt' },
  };
  const m = map[method] || { lbl: method || '—', cls: '' };
  return `<span class="mr-pay-badge ${m.cls}">${m.lbl}</span>`;
}

let mrRange = 'current';
let mrData  = null;

function mrSwitchTab(tab, btn) {
  document.querySelectorAll('.mr-tab').forEach(t => t.classList.remove('is-active'));
  btn.classList.add('is-active');
  document.querySelectorAll('.mr-tab-pane').forEach(p => {
    p.style.display = p.id === 'mr-pane-' + tab ? '' : 'none';
    p.classList.toggle('is-active', p.id === 'mr-pane-' + tab);
  });
}

function mrSetRange(range) {
  if (mrRange === range) return;
  mrRange = range;
  document.getElementById('mr-range-current').classList.toggle('active', range === 'current');
  document.getElementById('mr-range-all').classList.toggle('active', range === 'all');
  // Soft loading on the txns table only (don't replay the full overlay)
  const txEl = document.getElementById('mr-tx-tbody');
  if (txEl) txEl.innerHTML = '<tr><td colspan="5" class="text-center text-muted" style="padding:24px;"><span class="spinner"></span> Đang tải...</td></tr>';
  loadMyReport();
}

function _mrHideLoading() {
  const el = document.getElementById('mr-loading');
  if (!el) return;
  el.classList.add('is-done');
  setTimeout(() => el.remove(), 500);
}

async function loadMyReport() {
  const res = await GET('/api/staff/my-report?range=' + mrRange);
  if (!res.ok) { _mrHideLoading(); return; }
  mrData = res.data;
  const d = mrData;

  // Top stats
  const cur = d.current;
  const sum = cur ? (cur.summary || {}) : {};
  document.getElementById('mr-revenue').textContent      = _mrFmtMoney(sum.revenue);
  document.getElementById('mr-period-hours').textContent = _mrFmtMin(d.period_min);

  if (cur && cur.checkin_at) {
    const ci = new Date(cur.checkin_at);
    const mins = Math.max(0, Math.floor((Date.now() - ci.getTime()) / 60000));
    document.getElementById('mr-current-hours').textContent = _mrFmtMin(mins);
    document.getElementById('mr-current-wrap').style.display = '';
    document.getElementById('mr-current-meta').textContent =
      `Bắt đầu lúc ${_mrFmtDate(cur.checkin_at)} · Tiền mặt đầu: ${_mrFmtMoney(cur.cash_start)}`;
    document.getElementById('mr-cur-cash').textContent     = _mrFmtMoney(sum.cash_revenue);
    document.getElementById('mr-cur-transfer').textContent = _mrFmtMoney(sum.transfer_revenue);
    document.getElementById('mr-cur-sessions').textContent = sum.session_count || 0;
    document.getElementById('mr-cur-retail').textContent   = sum.retail_count  || 0;
  } else {
    document.getElementById('mr-current-hours').textContent = '—';
  }

  // Transactions
  const txEl = document.getElementById('mr-tx-tbody');
  document.getElementById('mr-tx-count').textContent = `${d.transactions.length} giao dịch`;
  if (!d.transactions.length) {
    const msg = mrRange === 'current' ? 'Chưa có giao dịch trong ca này' : 'Chưa có giao dịch nào';
    txEl.innerHTML = `<tr><td colspan="5" class="text-center text-muted" style="padding:24px;">${msg}</td></tr>`;
  } else {
    txEl.innerHTML = d.transactions.map(t => `
      <tr class="mr-tx-row" onclick="mrShowDetail('${t.type}','${t.id}')">
        <td>${_mrFmtDate(t.when)}</td>
        <td><span class="mr-type-pill ${t.type}">${t.type === 'session' ? 'Bida' : 'Bán lẻ'}</span></td>
        <td>${t.label}${t.note ? `<div class="text-sm text-muted" style="margin-top:2px;">${t.note}</div>` : ''}</td>
        <td>${_mrPayBadge(t.method)}</td>
        <td style="text-align:right;font-weight:700;color:var(--purple);">${_mrFmtMoney(t.total)}</td>
      </tr>`).join('');
  }

  // Pending debts
  const debts = d.pending_debts || [];
  const totalDebt = debts.reduce((s, x) => s + (x.remaining || 0), 0);
  document.getElementById('mr-debt-total').textContent = _mrFmtMoney(totalDebt);
  document.getElementById('mr-debt-count').textContent = `${debts.length} khoản`;
  const debtBadge = document.getElementById('mr-tab-debt-count');
  if (debts.length) {
    debtBadge.style.display = '';
    debtBadge.textContent = debts.length;
  } else {
    debtBadge.style.display = 'none';
  }
  const dbEl = document.getElementById('mr-debt-tbody');
  if (!debts.length) {
    dbEl.innerHTML = '<tr><td colspan="6" class="text-center text-muted" style="padding:24px;">Không có khoản nợ nào</td></tr>';
  } else {
    dbEl.innerHTML = debts.map(x => `
      <tr>
        <td class="font-semi">${x.customer_name || '—'}</td>
        <td class="text-muted">${x.phone || '—'}</td>
        <td class="text-sm text-muted">${x.note || '—'}</td>
        <td style="text-align:right;">${_mrFmtMoney(x.amount)}</td>
        <td style="text-align:right;font-weight:700;color:var(--err);">${_mrFmtMoney(x.remaining)}</td>
        <td>${_mrFmtDate(x.created_at)}</td>
      </tr>`).join('');
  }

  // Shift history
  const hist = d.history || [];
  document.getElementById('mr-hist-count').textContent = `${hist.length} ca`;
  const hsEl = document.getElementById('mr-hist-tbody');
  if (!hist.length) {
    hsEl.innerHTML = '<tr><td colspan="7" class="text-center text-muted" style="padding:24px;">Chưa có ca nào kết thúc</td></tr>';
  } else {
    hsEl.innerHTML = hist.map(h => {
      const sh = h.shortage || 0;
      const shTxt = sh > 0
        ? `<span style="color:var(--err);font-weight:700;">−${_mrFmtMoney(sh)}</span>`
        : sh < 0
          ? `<span style="color:var(--green);font-weight:700;">+${_mrFmtMoney(-sh)}</span>`
          : `<span style="color:var(--muted-fg);">0đ</span>`;
      return `
        <tr>
          <td>${_mrFmtDate(h.checkin_at)}</td>
          <td>${_mrFmtDate(h.checkout_at)}</td>
          <td class="font-semi">${h.hours || 0}h</td>
          <td style="text-align:right;font-weight:700;">${_mrFmtMoney(h.revenue)}</td>
          <td style="text-align:right;color:var(--green);">${_mrFmtMoney(h.cash_revenue)}</td>
          <td style="text-align:right;color:var(--blue);">${_mrFmtMoney(h.transfer_revenue)}</td>
          <td style="text-align:right;">${shTxt}${h.shortage_reason ? `<div class="text-sm text-muted" style="margin-top:2px;font-weight:400;">${h.shortage_reason}</div>` : ''}</td>
        </tr>`;
    }).join('');
  }

  _mrHideLoading();
}

/* ─── Transaction detail drill-down ─────────────────────────────────────── */
let _mrLastDetail = null;   // last fetched detail (used by print button)

async function mrShowDetail(type, id) {
  _mrLastDetail = null;
  document.getElementById('mr-detail-title').textContent = type === 'session' ? 'Chi tiết phiên Bida' : 'Chi tiết bán lẻ';
  document.getElementById('mr-detail-sub').textContent = 'Đang tải...';
  document.getElementById('mr-detail-body').innerHTML = '<div class="text-center text-muted" style="padding:30px;">Đang tải...</div>';
  openOverlay('mr-detail-overlay');

  const res = await GET(`/api/staff/transaction/${type}/${id}`);
  if (!res.ok) {
    document.getElementById('mr-detail-body').innerHTML = `<div class="text-center text-err" style="padding:30px;">${res.error || 'Lỗi tải chi tiết'}</div>`;
    return;
  }
  const d = res.data;
  _mrLastDetail = d;

  if (type === 'session') {
    const durMs = (d.start_time && d.end_time) ? (new Date(d.end_time) - new Date(d.start_time)) : 0;
    const h = Math.floor(durMs / 3600000);
    const m = Math.floor((durMs % 3600000) / 60000);
    const durTxt = (h || m) ? `${h}h ${String(m).padStart(2,'0')}m` : '—';

    document.getElementById('mr-detail-sub').textContent = `Bàn ${d.table_name} · ${_mrFmtDateTimeLong(d.end_time || d.start_time)}`;

    const ordersHtml = (d.orders || []).filter(o => !o.is_combo).map(o => `
      <div class="mr-d-order-row">
        <div class="mr-d-order-name">${o.name}</div>
        <div class="mr-d-order-qty">×${o.qty}</div>
        <div class="mr-d-order-sub">${_mrFmtMoney(o.subtotal)}</div>
      </div>`).join('') || '<div class="text-sm text-muted" style="padding:6px;">Không có dịch vụ</div>';

    const comboOrder = (d.orders || []).find(o => o.is_combo);
    const comboHtml = comboOrder ? `
      <div class="mr-d-order-row" style="background:linear-gradient(135deg,rgba(168,85,247,.08),rgba(56,189,248,.05));border-radius:8px;padding:8px 10px;">
        <div class="mr-d-order-name"><span class="mr-pay-badge is-mixed" style="margin-right:6px;">COMBO</span>${comboOrder.name}</div>
        <div class="mr-d-order-qty">—</div>
        <div class="mr-d-order-sub">${_mrFmtMoney(comboOrder.subtotal)}</div>
      </div>` : '';

    const mixHtml = d.payment_method === 'mixed' ? `
      <div class="mr-d-row"><span>↳ Tiền mặt</span><span>${_mrFmtMoney(d.cash_amount)}</span></div>
      <div class="mr-d-row"><span>↳ Chuyển khoản</span><span>${_mrFmtMoney(d.transfer_amount)}</span></div>` : '';

    document.getElementById('mr-detail-body').innerHTML = `
      <div class="mr-d-grid">
        <div class="mr-d-block">
          <div class="mr-d-block-title">Thời gian</div>
          <div class="mr-d-row"><span>Bắt đầu</span><span>${_mrFmtDateTimeLong(d.start_time)}</span></div>
          <div class="mr-d-row"><span>Kết thúc</span><span>${_mrFmtDateTimeLong(d.end_time)}</span></div>
          <div class="mr-d-row"><span>Thời lượng</span><span class="font-semi">${durTxt}</span></div>
        </div>
        <div class="mr-d-block">
          <div class="mr-d-block-title">Thanh toán</div>
          <div class="mr-d-row"><span>Tiền bàn</span><span>${_mrFmtMoney(d.table_fee)}</span></div>
          <div class="mr-d-row"><span>Dịch vụ</span><span>${_mrFmtMoney(d.subtotal - d.table_fee)}</span></div>
          <div class="mr-d-row"><span>Tạm tính</span><span>${_mrFmtMoney(d.subtotal)}</span></div>
          ${d.discount ? `<div class="mr-d-row"><span>Giảm giá</span><span style="color:var(--err);">−${_mrFmtMoney(d.discount)}</span></div>` : ''}
          <div class="mr-d-row mr-d-row-total"><span>Tổng</span><span>${_mrFmtMoney(d.total)}</span></div>
          <div class="mr-d-row"><span>Phương thức</span><span>${_mrPayBadge(d.payment_method)}</span></div>
          ${mixHtml}
          ${d.note ? `<div class="mr-d-row"><span>Ghi chú</span><span class="text-muted">${d.note}</span></div>` : ''}
        </div>
      </div>
      <div class="mr-d-block">
        <div class="mr-d-block-title">Dịch vụ đã đặt</div>
        ${comboHtml}
        ${ordersHtml}
      </div>`;
  } else {
    // Retail
    document.getElementById('mr-detail-sub').textContent = `Bán lẻ · ${_mrFmtDateTimeLong(d.created_at)}`;

    const itemsHtml = (d.items || []).map(i => `
      <div class="mr-d-order-row">
        <div class="mr-d-order-name">${i.name}</div>
        <div class="mr-d-order-qty">×${i.qty || 1}</div>
        <div class="mr-d-order-sub">${_mrFmtMoney((i.price || 0) * (i.qty || 1))}</div>
      </div>`).join('') || '<div class="text-sm text-muted" style="padding:6px;">Không có sản phẩm</div>';

    const mixHtml = d.payment_method === 'mixed' ? `
      <div class="mr-d-row"><span>↳ Tiền mặt</span><span>${_mrFmtMoney(d.cash_amount)}</span></div>
      <div class="mr-d-row"><span>↳ Chuyển khoản</span><span>${_mrFmtMoney(d.transfer_amount)}</span></div>` : '';

    const debtHtml = d.payment_method === 'debt' ? `
      <div class="mr-d-row"><span>Khách nợ</span><span>${d.debt_customer || '—'}</span></div>
      <div class="mr-d-row"><span>SĐT</span><span>${d.debt_phone || '—'}</span></div>` : '';

    document.getElementById('mr-detail-body').innerHTML = `
      <div class="mr-d-block">
        <div class="mr-d-block-title">Thanh toán</div>
        <div class="mr-d-row"><span>Tạm tính</span><span>${_mrFmtMoney(d.subtotal)}</span></div>
        ${d.discount ? `<div class="mr-d-row"><span>Giảm giá</span><span style="color:var(--err);">−${_mrFmtMoney(d.discount)}</span></div>` : ''}
        <div class="mr-d-row mr-d-row-total"><span>Tổng</span><span>${_mrFmtMoney(d.total)}</span></div>
        <div class="mr-d-row"><span>Phương thức</span><span>${_mrPayBadge(d.payment_method)}</span></div>
        ${mixHtml}
        ${debtHtml}
        ${d.note ? `<div class="mr-d-row"><span>Ghi chú</span><span class="text-muted">${d.note}</span></div>` : ''}
      </div>
      <div class="mr-d-block">
        <div class="mr-d-block-title">Sản phẩm đã bán</div>
        ${itemsHtml}
      </div>`;
  }
}

/* ─── Print receipt (80mm) ─────────────────────────────────────────────── */
function mrPrintCurrent() {
  if (!_mrLastDetail) { Toast.warn('Chưa có chi tiết để in'); return; }
  _mrPrintReceipt(_mrLastDetail);
}

function _mrPrintReceipt(d) {
  const payLabel = { cash: 'Tiền mặt', transfer: 'Chuyển khoản', mixed: 'Hỗn hợp', debt: 'Công nợ' };
  const now = new Date().toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' });

  let header, lines, subtotal, discount, total, methodTxt, mixedLines = '', extraTimeLines = '';

  if (d.type === 'session') {
    header = `Bàn ${d.table_name}`;
    const startFmt = d.start_time ? new Date(d.start_time).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) : '—';
    const endFmt   = d.end_time   ? new Date(d.end_time).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })   : '—';
    extraTimeLines = `
      <tr><td>Giờ vào</td><td style="text-align:right;">${startFmt}</td></tr>
      <tr><td>Giờ ra</td><td style="text-align:right;">${endFmt}</td></tr>
      <tr><td>Tiền bàn</td><td style="text-align:right;">${_mrFmtMoney(d.table_fee)}</td></tr>`;
    const orders = (d.orders || []).filter(o => !o.is_combo);
    const combo  = (d.orders || []).find(o => o.is_combo);
    lines = orders.map(o => `<tr><td>${o.name}</td><td style="text-align:center;">${o.qty}</td><td style="text-align:right;">${_mrFmtMoney(o.subtotal)}</td></tr>`).join('');
    if (combo) lines = `<tr><td><b>${combo.name}</b></td><td style="text-align:center;">1</td><td style="text-align:right;">${_mrFmtMoney(combo.subtotal)}</td></tr>` + lines;
  } else {
    header = 'Bán lẻ';
    lines = (d.items || []).map(i => `<tr><td>${i.name}</td><td style="text-align:center;">${i.qty || 1}</td><td style="text-align:right;">${_mrFmtMoney((i.price || 0) * (i.qty || 1))}</td></tr>`).join('');
  }
  subtotal = d.subtotal || 0;
  discount = d.discount || 0;
  total    = d.total    || 0;
  methodTxt = payLabel[d.payment_method] || d.payment_method || '—';
  if (d.payment_method === 'mixed') {
    mixedLines = `
      <tr><td style="padding-left:8px;">↳ Tiền mặt</td><td style="text-align:right;">${_mrFmtMoney(d.cash_amount)}</td></tr>
      <tr><td style="padding-left:8px;">↳ Chuyển khoản</td><td style="text-align:right;">${_mrFmtMoney(d.transfer_amount)}</td></tr>`;
  }

  const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Hoá đơn</title>
<style>
  * { margin:0; padding:0; box-sizing:border-box; }
  body { font-family: monospace; font-size: 12px; width: 80mm; padding: 4mm; }
  h2 { font-size: 15px; text-align: center; margin-bottom: 2px; }
  .sub { text-align: center; font-size: 11px; color: #555; margin-bottom: 6px; }
  hr { border: 0; border-top: 1px dashed #000; margin: 4px 0; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; }
  td { padding: 2px 0; }
  .total { font-size: 14px; font-weight: bold; }
</style></head><body>
  <h2>HÓA ĐƠN</h2>
  <div class="sub">${header} · ${now}</div>
  <hr>
  <table>${extraTimeLines}</table>
  ${extraTimeLines ? '<hr>' : ''}
  <table>${lines}</table>
  <hr>
  <table>
    <tr><td>Tạm tính</td><td style="text-align:right;">${_mrFmtMoney(subtotal)}</td></tr>
    ${discount ? `<tr><td>Giảm giá</td><td style="text-align:right;">-${_mrFmtMoney(discount)}</td></tr>` : ''}
    <tr class="total"><td>TỔNG CỘNG</td><td style="text-align:right;">${_mrFmtMoney(total)}</td></tr>
    <tr><td>Thanh toán</td><td style="text-align:right;">${methodTxt}</td></tr>
    ${mixedLines}
    ${d.note ? `<tr><td colspan="2" style="padding-top:4px;font-style:italic;">${d.note}</td></tr>` : ''}
  </table>
  <hr>
  <div style="text-align:center;font-size:11px;margin-top:6px;">Cảm ơn quý khách!</div>
</body></html>`;

  // Hidden iframe to render and print (pywebview doesn't support window.open)
  const ifr = document.createElement('iframe');
  ifr.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
  document.body.appendChild(ifr);
  const doc = ifr.contentWindow.document;
  doc.open(); doc.write(html); doc.close();
  setTimeout(() => {
    try { ifr.contentWindow.focus(); ifr.contentWindow.print(); } catch {}
    setTimeout(() => ifr.remove(), 1000);
  }, 300);
}

// Expose for inline onclick handlers
window.mrSwitchTab    = mrSwitchTab;
window.mrSetRange     = mrSetRange;
window.mrShowDetail   = mrShowDetail;
window.mrPrintCurrent = mrPrintCurrent;
window.loadMyReport   = loadMyReport;

// Call immediately (script runs on page render) + also register for Turbo re-entries
if (document.getElementById('mr-stats')) loadMyReport();
if (typeof pageReady === 'function') {
  pageReady(() => {
    if (document.getElementById('mr-stats')) loadMyReport();
  });
}
})();
