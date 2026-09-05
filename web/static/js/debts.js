let currentFilter = 'unpaid';
let _topDebtorsAll = [];
let _topExpanded = false;
let _payRemaining = 0;
const MAX_TOP_VISIBLE = 4;

async function loadDebts(status) {
  currentFilter = status;
  const res = await GET(`/api/debts?status=${status}`);
  if (!res.ok) {
    document.getElementById('debt-table-body').innerHTML =
      '<tr><td colspan="8" class="text-center text-muted" style="padding:32px;">Lỗi tải dữ liệu</td></tr>';
    return;
  }
  renderDebts(res.data);
}

function renderDebts(debts) {
  const tbody = document.getElementById('debt-table-body');
  if (!debts.length) {
    tbody.innerHTML = '<tr><td colspan="8" class="text-center text-muted" style="padding:32px;">Không có dữ liệu</td></tr>';
    return;
  }
  tbody.innerHTML = debts.map(d => {
    const pct = d.amount > 0 ? Math.round(d.paid / d.amount * 100) : 0;
    const statusBadge = { unpaid: 'badge-err', partial: 'badge-partial', paid: 'badge-ok' }[d.status] || 'badge-empty';
    const statusText  = { unpaid: 'Chưa trả', partial: 'Trả một phần', paid: 'Đã trả' }[d.status] || d.status;
    const sub = [d.note, d.created_by_name ? `NV: ${d.created_by_name}` : ''].filter(Boolean).join(' · ');
    const payArgs = `'${d._id}','${esc(d.customer_name)}','${esc(d.phone||'')}',${d.remaining},${d.amount},${d.paid||0}`;
    return `<tr>
      <td class="font-semi">
        ${d.customer_name}
        ${sub ? `<div class="text-sm text-muted" style="font-weight:400;margin-top:2px;">${sub}</div>` : ''}
      </td>
      <td class="text-muted">${d.phone || '—'}</td>
      <td>${fmtCurrency(d.amount)}</td>
      <td class="text-ok">${fmtCurrency(d.paid)}</td>
      <td class="text-err font-semi">${fmtCurrency(d.remaining)}</td>
      <td><span class="badge ${statusBadge}">${statusText}</span></td>
      <td style="min-width:120px;">
        <div class="debt-progress"><div class="debt-progress-bar" style="width:${pct}%"></div></div>
        <div class="text-sm text-muted mt-1">${pct}%</div>
      </td>
      <td>
        <div style="display:flex;gap:6px;">
          ${d.status !== 'paid' ? `<button class="btn btn-ok btn-xs" onclick="openPay(${payArgs})">Trả</button>` : ''}
          <button class="btn btn-destructive btn-xs" onclick="deleteDebt('${d._id}')">Xoá</button>
        </div>
      </td>
    </tr>`;
  }).join('');
}

function esc(s) { return String(s).replace(/'/g, "\\'"); }

async function loadStats() {
  const res = await GET('/api/debts/stats');
  if (!res.ok) return;
  const s = res.data.stats;
  document.getElementById('st-remaining').textContent = fmtCurrency(s.total_remaining);
  document.getElementById('st-unpaid').textContent = s.count_unpaid + s.count_partial;
  document.getElementById('st-paid-total').textContent = fmtCurrency(s.total_paid);

  const top = res.data.top || [];
  renderTopDebtors(top);
}

function renderTopDebtors(top) {
  _topDebtorsAll = top;
  _topExpanded = false;
  _drawTopDebtors();
}

function _drawTopDebtors() {
  const section = document.getElementById('top-debtors-section');
  const container = document.getElementById('top-debtors');
  if (!_topDebtorsAll.length) { section.style.display = 'none'; return; }
  section.style.display = '';

  const visible = _topExpanded ? _topDebtorsAll : _topDebtorsAll.slice(0, MAX_TOP_VISIBLE);
  const overflow = _topDebtorsAll.length - MAX_TOP_VISIBLE;

  const cards = visible.map((d, i) => {
    const initials = (d.customer_name || '?').trim()[0].toUpperCase();
    const pct = d.amount > 0 ? Math.round((d.paid || 0) / d.amount * 100) : 0;
    const payArgs = `'${d._id}','${esc(d.customer_name)}','${esc(d.phone||'')}',${d.remaining},${d.amount},${d.paid||0}`;
    return `<div class="top-debtor-card" onclick="openPay(${payArgs})" title="Nhấn để thanh toán">
      <div class="debtor-avatar" style="--av-hue:${(initials.charCodeAt(0) * 37) % 360}deg">${initials}</div>
      <div class="debtor-info">
        <div class="debtor-name">${d.customer_name}</div>
        <div class="debtor-phone">${d.phone || '—'}</div>
        <div class="debtor-mini-bar"><div class="debtor-mini-fill" style="width:${pct}%"></div></div>
      </div>
      <div class="debtor-amount">${fmtCurrency(d.remaining)}</div>
    </div>`;
  }).join('');

  let extra = '';
  if (!_topExpanded && overflow > 0) {
    extra = `<div class="top-debtor-card top-debtor-more" onclick="toggleTopExpand()">
      <div class="debtor-avatar debtor-expand-av">+${overflow}</div>
      <div class="debtor-info">
        <div class="debtor-name">Xem thêm</div>
        <div class="debtor-phone">${overflow} người nữa</div>
      </div>
    </div>`;
  } else if (_topExpanded && _topDebtorsAll.length > MAX_TOP_VISIBLE) {
    extra = `<div class="top-debtor-card top-debtor-more" onclick="toggleTopExpand()">
      <div class="debtor-avatar debtor-expand-av" style="font-size:18px;">↑</div>
      <div class="debtor-info">
        <div class="debtor-name">Thu gọn</div>
        <div class="debtor-phone"></div>
      </div>
    </div>`;
  }
  container.innerHTML = cards + extra;
}

function toggleTopExpand() {
  _topExpanded = !_topExpanded;
  _drawTopDebtors();
}

function setActiveFilter(btn) {
  document.querySelectorAll('.filter-chip').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
}

async function addDebt() {
  const name = document.getElementById('new-debt-name').value.trim();
  const phone = document.getElementById('new-debt-phone').value.trim();
  const amount = parseInt(document.getElementById('new-debt-amount').value);
  const note = document.getElementById('new-debt-note').value.trim();
  if (!name) { Toast.warn('Vui lòng nhập tên khách hàng'); return; }
  if (!amount || amount < 1000) { Toast.warn('Số tiền không hợp lệ'); return; }
  const res = await POST('/api/debts', { customer_name: name, phone, amount, note });
  if (res.ok) {
    Toast.ok('Đã thêm nợ');
    closeOverlay('add-debt-overlay');
    document.getElementById('new-debt-name').value = '';
    document.getElementById('new-debt-phone').value = '';
    document.getElementById('new-debt-amount').value = '';
    document.getElementById('new-debt-note').value = '';
    loadDebts(currentFilter);
    loadStats();
  } else {
    Toast.err(res.error || 'Lỗi thêm nợ');
  }
}

function openPay(id, name, phone, remaining, amount, paid) {
  _payRemaining = remaining;
  document.getElementById('pay-debt-id').value = id;
  const initials = (name || '?').trim()[0].toUpperCase();
  const av = document.getElementById('pay-avatar');
  av.textContent = initials;
  av.style.setProperty('--av-hue', (initials.charCodeAt(0) * 37) % 360 + 'deg');
  document.getElementById('pay-customer-name').textContent = name || '—';
  document.getElementById('pay-customer-phone').textContent = phone || '—';
  document.getElementById('pay-remaining').textContent = fmtCurrency(remaining);
  const pct = amount > 0 ? Math.round((paid || 0) / amount * 100) : 0;
  document.getElementById('pay-progress-bar').style.width = pct + '%';
  document.getElementById('pay-paid-display').textContent = fmtCurrency(paid || 0);
  document.getElementById('pay-total-display').textContent = fmtCurrency(amount || remaining);
  document.getElementById('pay-amount').value = remaining;
  document.getElementById('pay-note').value = '';
  openOverlay('pay-debt-overlay');
  setTimeout(() => document.getElementById('pay-amount').focus(), 120);
}

function setPayAmount(fraction) {
  document.getElementById('pay-amount').value = Math.round(_payRemaining * fraction);
}

async function payDebt() {
  const id = document.getElementById('pay-debt-id').value;
  const amount = parseInt(document.getElementById('pay-amount').value);
  const note = document.getElementById('pay-note').value;
  if (!amount || amount < 1) { Toast.warn('Số tiền không hợp lệ'); return; }
  const res = await POST(`/api/debts/${id}/pay`, { amount, note });
  if (res.ok) {
    Toast.ok('Thanh toán thành công');
    closeOverlay('pay-debt-overlay');
    loadDebts(currentFilter);
    loadStats();
  } else {
    Toast.err(res.error || 'Lỗi thanh toán');
  }
}

async function deleteDebt(id) {
  if (!confirm('Xoá nợ này?')) return;
  const res = await DEL(`/api/debts/${id}`);
  if (res.ok) {
    Toast.ok('Đã xoá');
    loadDebts(currentFilter);
    loadStats();
  } else {
    Toast.err(res.error || 'Lỗi xoá');
  }
}

pageReady(() => {
  if (!document.getElementById('debt-table-body')) return;
  loadDebts('unpaid');
  loadStats();
});
