let currentFilter = 'unpaid';

async function loadDebts(status) {
  currentFilter = status;
  const res = await GET(`/api/debts?status=${status}`);
  if (!res.ok) return;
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
          ${d.status !== 'paid' ? `<button class="btn btn-ok btn-xs" onclick="openPay('${d._id}','${d.customer_name}',${d.remaining})">Trả</button>` : ''}
          <button class="btn btn-destructive btn-xs" onclick="deleteDebt('${d._id}')">Xoá</button>
        </div>
      </td>
    </tr>`;
  }).join('');
}

async function loadStats() {
  const res = await GET('/api/debts/stats');
  if (!res.ok) return;
  const s = res.data.stats;
  document.getElementById('st-remaining').textContent = fmtCurrency(s.total_remaining);
  document.getElementById('st-unpaid').textContent = s.count_unpaid + s.count_partial;
  document.getElementById('st-paid-total').textContent = fmtCurrency(s.total_paid);

  const top = res.data.top;
  if (top && top.length) {
    document.getElementById('top-debtors-section').style.display = '';
    document.getElementById('top-debtors').innerHTML = top.map(d => `
      <div class="card" style="padding:14px;">
        <div class="font-semi">${d.customer_name}</div>
        <div class="text-sm text-muted">${d.phone || '—'}</div>
        <div class="text-err font-bold" style="font-size:16px;margin-top:6px;">${fmtCurrency(d.remaining)}</div>
      </div>
    `).join('');
  }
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

function openPay(id, name, remaining) {
  document.getElementById('pay-debt-id').value = id;
  document.getElementById('pay-customer-name').textContent = name;
  document.getElementById('pay-remaining').textContent = fmtCurrency(remaining);
  document.getElementById('pay-amount').value = remaining;
  document.getElementById('pay-note').value = '';
  openOverlay('pay-debt-overlay');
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
