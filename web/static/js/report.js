// IIFE — top-level let/const would throw "already declared" on Turbo re-execute
// (base.html sets turbo-cache-control:no-cache, so this script re-runs every visit)
(function () {
/* ─── Date range state ────────────────────────────────────────────────────── */
let currentPreset = 'today';
let customStart   = null;
let customEnd     = null;
let currentTab    = 'overview';

// Build query string for current date selection
function buildQuery() {
  if (customStart && customEnd) {
    return `start=${customStart.toISOString()}&end=${customEnd.toISOString()}`;
  }
  return `range=${currentPreset}`;
}

// Compute start/end from preset (local midnight, so +7 zone is handled by browser)
function presetToDates(preset) {
  const now  = new Date();
  const tod  = new Date(now.getFullYear(), now.getMonth(), now.getDate()); // local midnight
  const tod1 = new Date(tod.getTime() + 86400000);
  switch (preset) {
    case 'today':     return { start: tod,                                end: tod1 };
    case 'yesterday': return { start: new Date(tod.getTime() - 86400000), end: tod };
    case '7days':     return { start: new Date(tod.getTime() - 6*86400000), end: tod1 };
    case '30days':    return { start: new Date(tod.getTime() - 29*86400000), end: tod1 };
    default:          return { start: tod, end: tod1 };
  }
}

function fmtDT(isoStr) {
  if (!isoStr) return '—';
  return new Date(isoStr).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' });
}

function fmtTime(isoStr) {
  if (!isoStr) return '—';
  return new Date(isoStr).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
}

function fmtTimeShort(isoStr) {
  if (!isoStr) return '—';
  return new Date(isoStr).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
}

function fmtDur(mins) {
  if (mins == null) return '—';
  const h = Math.floor(mins / 60), m = mins % 60;
  return h ? `${h}g ${m}p` : `${m} phút`;
}

function fmtPay(method) {
  return { cash: 'Tiền mặt', transfer: 'Chuyển khoản', debt: 'Ghi nợ', mixed: 'Hỗn hợp' }[method] || method || '—';
}

/* ─── Preset & custom date ───────────────────────────────────────────────── */
function setPreset(btn, preset) {
  currentPreset = preset;
  customStart   = null;
  customEnd     = null;
  document.querySelectorAll('#preset-chips .filter-chip').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');

  const { start, end } = presetToDates(preset);
  document.getElementById('date-from').value = toDateInput(start);
  document.getElementById('date-to').value   = toDateInput(new Date(end.getTime() - 1));
  loadCurrentTab();
}

function toDateInput(d) {
  return d.toISOString().slice(0, 10);
}

function onCustomDate() {
  // Deselect all presets when user touches the date inputs
  document.querySelectorAll('#preset-chips .filter-chip').forEach(b => b.classList.remove('active'));
}

function applyCustomDate() {
  const fromVal = document.getElementById('date-from').value;
  const toVal   = document.getElementById('date-to').value;
  if (!fromVal || !toVal) { Toast.warn('Chọn đủ ngày bắt đầu và kết thúc'); return; }
  customStart = new Date(fromVal);           // local midnight
  customEnd   = new Date(toVal);
  customEnd.setHours(23, 59, 59, 999);
  currentPreset = null;
  loadCurrentTab();
}

/* ─── Tab switching ──────────────────────────────────────────────────────── */
function switchTab(tab, btn) {
  currentTab = tab;
  ['overview', 'transactions', 'shifts', 'hours'].forEach(t => {
    document.getElementById(`tab-${t}`).style.display = t === tab ? '' : 'none';
  });
  document.querySelectorAll('#report-tabs .filter-chip').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  loadCurrentTab();
}

function loadCurrentTab() {
  if (currentTab === 'overview')     loadOverview();
  if (currentTab === 'transactions') loadTransactions();
  if (currentTab === 'shifts')       loadShifts();
  if (currentTab === 'hours')        loadHours();
}

/* ─── Overview ───────────────────────────────────────────────────────────── */
async function loadOverview() {
  const res = await GET(`/api/report?${buildQuery()}`);
  if (!res.ok) { Toast.err('Lỗi tải báo cáo'); return; }
  const d = res.data;

  document.getElementById('rp-total').textContent          = fmtCurrency(d.total_revenue);
  document.getElementById('rp-sessions').textContent       = d.session_count + ' phiên';
  document.getElementById('rp-session-revenue').textContent = fmtCurrency(d.session_revenue);
  document.getElementById('rp-retail').textContent         = d.retail_count + ' đơn';
  document.getElementById('rp-retail-revenue').textContent  = fmtCurrency(d.retail_revenue);

  // By table
  const tableEl = document.getElementById('table-revenue-list');
  if (!d.by_table.length) {
    tableEl.innerHTML = '<div class="empty-state"><p class="text-muted">Không có dữ liệu</p></div>';
  } else {
    const max = d.by_table[0].revenue;
    tableEl.innerHTML = d.by_table.map(t => `
      <div class="report-bar">
        <div class="report-bar-label truncate">${t.name}</div>
        <div class="report-bar-track"><div class="report-bar-fill" style="width:${max ? Math.round(t.revenue/max*100) : 0}%"></div></div>
        <div class="report-bar-value">${fmtCurrency(t.revenue)}</div>
      </div>`).join('');
  }

  // Payment analysis
  const payColors = { cash: 'var(--green)', transfer: 'var(--blue)', debt: 'var(--err)' };
  const payLabels = { cash: 'Tiền mặt', transfer: 'Chuyển khoản', debt: 'Ghi nợ' };
  const totalPay  = Object.values(d.by_payment).reduce((a, b) => a + b, 0);
  document.getElementById('payment-analysis').innerHTML = Object.entries(d.by_payment).map(([k, v]) => {
    const pct = totalPay ? Math.round(v / totalPay * 100) : 0;
    return `
      <div class="flex items-center gap-3 mb-3">
        <div style="width:10px;height:10px;border-radius:50%;background:${payColors[k]};flex-shrink:0;"></div>
        <div style="flex:1;">
          <div class="flex justify-between mb-1 text-sm"><span>${payLabels[k]}</span><span class="font-semi">${fmtCurrency(v)}</span></div>
          <div class="debt-progress"><div class="debt-progress-bar" style="width:${pct}%;background:${payColors[k]}"></div></div>
        </div>
        <div class="text-sm text-muted" style="width:36px;text-align:right;">${pct}%</div>
      </div>`;
  }).join('');

  // Top items
  const itemsEl = document.getElementById('top-items-list');
  if (!d.top_items.length) {
    itemsEl.innerHTML = '<div class="empty-state"><p class="text-muted">Không có dữ liệu</p></div>';
  } else {
    const maxQty = d.top_items[0].qty;
    itemsEl.innerHTML = '<div style="margin-top:12px;">' + d.top_items.map((item, i) => `
      <div class="report-bar">
        <div class="report-bar-label truncate">${i + 1}. ${item.name}</div>
        <div class="report-bar-track"><div class="report-bar-fill" style="width:${maxQty ? Math.round(item.qty/maxQty*100) : 0}%"></div></div>
        <div class="report-bar-value">${item.qty} sp</div>
      </div>`).join('') + '</div>';
  }
}

/* ─── Transactions ───────────────────────────────────────────────────────── */
async function loadTransactions() {
  document.getElementById('txn-body').innerHTML =
    '<tr><td colspan="7" style="text-align:center;padding:32px;color:var(--muted-fg);">Đang tải...</td></tr>';
  const res = await GET(`/api/report/transactions?${buildQuery()}`);
  if (!res.ok) { Toast.err('Lỗi tải giao dịch'); return; }
  const txns = res.data.transactions;
  document.getElementById('txn-count').textContent = txns.length + ' giao dịch';

  if (!txns.length) {
    document.getElementById('txn-body').innerHTML =
      '<tr><td colspan="7" style="text-align:center;padding:32px;color:var(--muted-fg);">Không có giao dịch</td></tr>';
    return;
  }

  const payColors = { cash: '#16a34a', transfer: '#2563eb', debt: 'var(--err)' };
  document.getElementById('txn-body').innerHTML = txns.map((t, i) => `
    <tr style="cursor:pointer;" onclick="showTxnDetail(${i})" title="Xem chi tiết">
      <td style="white-space:nowrap;font-size:12px;">${fmtDT(t.time)}</td>
      <td>
        <span class="badge ${t.type === 'bida' ? 'badge-playing' : 'badge-empty'}" style="font-size:10px;">
          <span class="badge-dot"></span>${t.type === 'bida' ? 'Bida' : 'Bán lẻ'}
        </span>
      </td>
      <td class="font-semi">${t.desc}${t.note ? `<div style="font-size:11px;color:var(--muted-fg);font-weight:400;">${t.note}</div>` : ''}</td>
      <td style="color:var(--muted-fg);font-size:12px;">${t.duration || '—'}</td>
      <td>
        <span style="font-size:11px;font-weight:600;color:${payColors[t.payment] || 'var(--muted-fg)'};">${fmtPay(t.payment)}</span>
      </td>
      <td style="font-size:12px;color:var(--muted-fg);">${t.staff}</td>
      <td style="text-align:right;font-weight:700;color:var(--purple);">${fmtCurrency(t.total)}</td>
    </tr>`).join('');
  window._txnList = txns;
}

/* ─── Shifts ─────────────────────────────────────────────────────────────── */
async function loadShifts() {
  document.getElementById('shift-body').innerHTML =
    '<tr><td colspan="8" style="text-align:center;padding:32px;color:var(--muted-fg);">Đang tải...</td></tr>';
  const res = await GET(`/api/report/shifts?${buildQuery()}`);
  if (!res.ok) { Toast.err('Lỗi tải ca làm việc'); return; }
  const shifts = res.data.shifts;
  document.getElementById('shift-count').textContent = shifts.length + ' ca';

  if (!shifts.length) {
    document.getElementById('shift-body').innerHTML =
      '<tr><td colspan="8" style="text-align:center;padding:32px;color:var(--muted-fg);">Không có ca làm việc</td></tr>';
    return;
  }

  document.getElementById('shift-body').innerHTML = shifts.map(s => `
    <tr>
      <td class="font-semi">${s.staff}</td>
      <td style="white-space:nowrap;font-size:12px;">${fmtDT(s.checkin_at)}</td>
      <td style="white-space:nowrap;font-size:12px;">${s.checkout_at ? fmtDT(s.checkout_at) : '<span style="color:var(--green);">Đang làm</span>'}</td>
      <td style="font-weight:600;">${fmtDur(s.duration_min)}</td>
      <td style="font-size:12px;">${fmtCurrency(s.cash_start)}</td>
      <td style="font-size:12px;">${s.status === 'ended' ? fmtCurrency(s.cash_end) : '—'}</td>
      <td style="text-align:right;font-weight:700;color:var(--purple);">${fmtCurrency(s.revenue)}</td>
      <td>
        <span class="badge ${s.status === 'active' ? 'badge-playing' : 'badge-empty'}" style="font-size:10px;">
          <span class="badge-dot"></span>${s.status === 'active' ? 'Đang làm' : 'Đã kết thúc'}
        </span>
      </td>
    </tr>`).join('');
}

/* ─── Hours ──────────────────────────────────────────────────────────────── */
async function loadHours() {
  document.getElementById('hours-body').innerHTML =
    '<tr><td colspan="4" style="text-align:center;padding:32px;color:var(--muted-fg);">Đang tải...</td></tr>';
  const res = await GET(`/api/report/hours?${buildQuery()}`);
  if (!res.ok) { Toast.err('Lỗi tải giờ làm'); return; }
  const staff = res.data.staff_hours;

  if (!staff.length) {
    document.getElementById('hours-body').innerHTML =
      '<tr><td colspan="4" style="text-align:center;padding:32px;color:var(--muted-fg);">Không có dữ liệu</td></tr>';
    return;
  }

  const maxMin = staff[0].duration_min || 1;
  document.getElementById('hours-body').innerHTML = staff.map(s => {
    const pct = Math.round(s.duration_min / maxMin * 100);
    return `
      <tr>
        <td class="font-semi">${s.name}</td>
        <td style="text-align:center;">${s.shifts} ca</td>
        <td style="min-width:180px;">
          <div style="display:flex;align-items:center;gap:8px;">
            <div style="flex:1;height:6px;background:var(--secondary);border-radius:3px;overflow:hidden;">
              <div style="width:${pct}%;height:100%;background:var(--grad-brand);border-radius:3px;"></div>
            </div>
            <span style="font-weight:700;white-space:nowrap;">${fmtDur(s.duration_min)}</span>
          </div>
        </td>
        <td style="text-align:right;font-weight:700;color:var(--purple);">${fmtCurrency(s.revenue)}</td>
      </tr>`;
  }).join('');
}

/* ─── Transaction Detail ─────────────────────────────────────────────────── */
function showTxnDetail(idx) {
  const t = (window._txnList || [])[idx];
  if (!t) return;
  document.getElementById('txd-title').textContent =
    t.type === 'bida' ? `Chi tiết — ${t.desc}` : 'Chi tiết bán lẻ';

  const payLabel = { cash: 'Tiền mặt', transfer: 'Chuyển khoản', mixed: 'Hỗn hợp', debt: 'Công nợ' };
  const payColor = { cash: 'var(--green)', transfer: 'var(--blue)', debt: 'var(--err)', mixed: 'var(--purple)' };

  const timeRange = t.type === 'bida'
    ? `<div style="display:flex;gap:16px;margin-bottom:6px;font-size:13px;">
         <span><b>Vào:</b> ${fmtDT(t.start_time)}</span>
         <span><b>Ra:</b> ${fmtDT(t.end_time)}</span>
         ${t.duration ? `<span><b>Thời lượng:</b> ${t.duration}</span>` : ''}
       </div>`
    : `<div style="font-size:13px;margin-bottom:6px;"><b>Thời gian:</b> ${fmtDT(t.end_time)}</div>`;

  const orders = (t.orders || []).filter(o => !o.is_combo);
  const comboOrder = t.type === 'bida' ? (t.orders || []).find(o => o.is_combo) : null;

  const ordersHtml = orders.length ? `
    <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:10px;">
      <thead>
        <tr style="color:var(--muted-fg);font-size:11px;">
          <th style="text-align:left;padding:4px 0;font-weight:600;">Dịch vụ / Nước</th>
          <th style="text-align:center;padding:4px 0;font-weight:600;">SL</th>
          <th style="text-align:right;padding:4px 0;font-weight:600;">Thành tiền</th>
        </tr>
      </thead>
      <tbody>
        ${orders.map(o => `<tr>
          <td style="padding:4px 0;">${o.name}</td>
          <td style="text-align:center;padding:4px 0;">${o.qty || 1}</td>
          <td style="text-align:right;padding:4px 0;font-weight:600;">${fmtCurrency(o.subtotal || (o.price * (o.qty || 1)))}</td>
        </tr>`).join('')}
      </tbody>
    </table>` : '';

  const comboHtml = comboOrder ? `
    <div style="background:rgba(124,58,237,.08);border:1px solid rgba(124,58,237,.25);border-radius:var(--r-md);padding:8px 12px;margin-bottom:10px;display:flex;justify-content:space-between;align-items:center;">
      <span style="font-size:13px;font-weight:600;">🎯 ${comboOrder.name || t.combo_name}</span>
      <span style="font-size:13px;font-weight:700;color:var(--purple);">${fmtCurrency(comboOrder.subtotal || t.combo_price || 0)}</span>
    </div>` : '';

  const tableFeeRow = t.type === 'bida' ? `
    <div style="display:flex;justify-content:space-between;font-size:13px;padding:3px 0;">
      <span>Giờ chơi</span>
      <span style="font-weight:600;">${fmtCurrency(Math.max(0, t.subtotal - (t.orders || []).reduce((s,o)=>s+o.subtotal,0)))}</span>
    </div>` : '';

  // Build session events timeline
  const events = t.events || [];
  const eventsHtml = events.length ? `
    <div style="margin-top:14px;">
      <div style="font-size:11px;font-weight:700;letter-spacing:.06em;color:var(--muted-fg);text-transform:uppercase;margin-bottom:8px;">Nhật ký phiên</div>
      <div class="txd-timeline">
        ${events.map(e => {
          if (e.type === 'pause') {
            const t_str = fmtTime(e.at);
            return `<div class="txd-evt txd-evt-pause">
              <div class="txd-evt-dot"></div>
              <div class="txd-evt-body">
                <span class="txd-evt-label">Tạm dừng</span>
                <span class="txd-evt-time">${t_str}</span>
              </div>
            </div>`;
          }
          if (e.type === 'resume') {
            const mins = Math.round((e.secs || 0) / 60);
            const dur  = mins >= 60 ? `${Math.floor(mins/60)}g${mins%60}p` : `${mins} phút`;
            return `<div class="txd-evt txd-evt-resume">
              <div class="txd-evt-dot"></div>
              <div class="txd-evt-body">
                <span class="txd-evt-label">Tiếp tục <span style="color:var(--muted-fg);font-weight:400;">(nghỉ ${dur})</span></span>
                <span class="txd-evt-time">${fmtTime(e.at)}</span>
              </div>
            </div>`;
          }
          if (e.type === 'edit_time') {
            return `<div class="txd-evt txd-evt-edit">
              <div class="txd-evt-dot"></div>
              <div class="txd-evt-body">
                <span class="txd-evt-label">Sửa giờ vào <span style="color:var(--muted-fg);font-weight:400;">${fmtTimeShort(e.old_start)} → ${fmtTimeShort(e.new_start)}</span></span>
                <span class="txd-evt-time">${fmtTime(e.at)}</span>
              </div>
            </div>`;
          }
          return '';
        }).join('')}
      </div>
    </div>` : '';

  document.getElementById('txd-body').innerHTML = `
    ${timeRange}
    ${comboHtml}
    ${ordersHtml}
    <div style="background:var(--secondary);border-radius:var(--r-md);padding:12px;font-size:13px;">
      ${tableFeeRow}
      ${t.discount > 0 ? `
      <div style="display:flex;justify-content:space-between;padding:3px 0;"><span>Tạm tính</span><span>${fmtCurrency(t.subtotal)}</span></div>
      <div style="display:flex;justify-content:space-between;padding:3px 0;color:var(--green);align-items:center;">
        <span>Giảm giá${t.discount_reason ? `<span style="font-size:11px;opacity:.7;font-style:italic;margin-left:4px;">(${t.discount_reason})</span>` : ''}</span>
        <span>-${fmtCurrency(t.discount)}</span>
      </div>` : ''}
      <div style="display:flex;justify-content:space-between;padding:6px 0 0;border-top:1px solid var(--border);font-weight:700;font-size:15px;">
        <span>Tổng cộng</span>
        <span style="color:var(--purple);">${fmtCurrency(t.total)}</span>
      </div>
    </div>
    <div style="display:flex;justify-content:space-between;margin-top:10px;font-size:13px;">
      <span style="color:var(--muted-fg);">Phương thức:</span>
      <span style="font-weight:600;color:${payColor[t.payment] || 'var(--fg)'};">${payLabel[t.payment] || t.payment}</span>
    </div>
    <div style="display:flex;justify-content:space-between;font-size:13px;">
      <span style="color:var(--muted-fg);">Nhân viên:</span>
      <span style="font-weight:600;">${t.staff}</span>
    </div>
    ${t.note ? `<div style="display:flex;justify-content:space-between;font-size:13px;"><span style="color:var(--muted-fg);">Ghi chú:</span><span>${t.note}</span></div>` : ''}
    ${eventsHtml}
  `;
  openOverlay('txn-detail-overlay');
}

/* ─── Init ───────────────────────────────────────────────────────────────── */
// Expose for inline onclick / oninput handlers in report.html
window.setPreset       = setPreset;
window.onCustomDate    = onCustomDate;
window.applyCustomDate = applyCustomDate;
window.switchTab       = switchTab;
window.showTxnDetail   = showTxnDetail;

pageReady(() => {
  const fromEl = document.getElementById('date-from');
  if (!fromEl) return;
  const { start, end } = presetToDates('today');
  fromEl.value = toDateInput(start);
  document.getElementById('date-to').value = toDateInput(new Date(end.getTime() - 1));
  loadOverview();
});
})();
