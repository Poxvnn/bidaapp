/* ─── Tab switching ──────────────────────────────────────────────────────── */
let arReportLoaded = false;
function switchTab(tab, btn) {
  document.querySelectorAll('.admin-tab-btn').forEach(b => b.classList.remove('active'));
  document.querySelectorAll('.tab-content').forEach(c => c.style.display = 'none');
  btn.classList.add('active');
  document.getElementById(`tab-${tab}`).style.display = 'block';

  if (tab === 'report' && !arReportLoaded) { arReportLoaded = true; arInit(); }
}

/* ─── Tables ─────────────────────────────────────────────────────────────── */
function editTable(id, name, type, hourlyRate, specialHours) {
  document.getElementById('table-edit-id').value = id;
  document.getElementById('table-name').value = name;
  document.getElementById('table-type').value = type;
  document.getElementById('table-hourly-rate').value = hourlyRate || 0;
  const container = document.getElementById('special-hours-container');
  container.innerHTML = '';
  (specialHours || []).forEach(h => addSpecialHourRow(h));
  document.getElementById('table-overlay-title').textContent = 'Sửa Bàn';
  openOverlay('add-table-overlay');
}

function resetTableForm() {
  document.getElementById('table-edit-id').value = '';
  document.getElementById('table-name').value = '';
  document.getElementById('table-type').value = 'standard';
  document.getElementById('table-hourly-rate').value = '80000';
  document.getElementById('special-hours-container').innerHTML = '';
  document.getElementById('table-overlay-title').textContent = 'Thêm Bàn';
}

function addSpecialHourRow(data = {}) {
  const container = document.getElementById('special-hours-container');
  const fromHour = data.from_hour ?? 0;
  const toHour   = data.to_hour   ?? 24;
  const mkOpts = (selected) =>
    Array.from({length: 25}, (_, i) =>
      `<option value="${i}"${i === selected ? ' selected' : ''}>${i}:00</option>`
    ).join('');

  const row = document.createElement('div');
  row.className = 'special-hour-row';
  row.style.cssText = 'background:var(--secondary);border-radius:var(--r-md);padding:12px;border:1px solid var(--border);';
  row.innerHTML = `
    <div style="display:grid;grid-template-columns:1fr 86px 86px 120px 32px;gap:8px;align-items:end;">
      <div style="display:flex;flex-direction:column;gap:4px;">
        <label style="font-size:11px;font-weight:600;color:var(--muted-fg);">Tên khung giờ</label>
        <input class="input" style="height:34px;font-size:13px;" placeholder="VD: Giờ vàng (1h-5h)" value="${data.name || ''}">
      </div>
      <div style="display:flex;flex-direction:column;gap:4px;">
        <label style="font-size:11px;font-weight:600;color:var(--muted-fg);">Từ giờ</label>
        <select class="select" style="height:34px;font-size:13px;">${mkOpts(fromHour)}</select>
      </div>
      <div style="display:flex;flex-direction:column;gap:4px;">
        <label style="font-size:11px;font-weight:600;color:var(--muted-fg);">Đến giờ</label>
        <select class="select" style="height:34px;font-size:13px;">${mkOpts(toHour)}</select>
      </div>
      <div style="display:flex;flex-direction:column;gap:4px;">
        <label style="font-size:11px;font-weight:600;color:var(--muted-fg);">Giá giờ (VNĐ)</label>
        <input class="input" style="height:34px;font-size:13px;" type="number" placeholder="40000" value="${data.price || ''}">
      </div>
      <button type="button" onclick="this.closest('.special-hour-row').remove()" style="height:34px;width:32px;border:1px solid var(--border);border-radius:var(--r-md);background:none;cursor:pointer;color:var(--destructive);font-size:18px;display:flex;align-items:center;justify-content:center;">×</button>
    </div>`;
  container.appendChild(row);
}

async function saveTable() {
  const id = document.getElementById('table-edit-id').value;
  const name = document.getElementById('table-name').value.trim();
  const type = document.getElementById('table-type').value;
  const hourly_rate = parseInt(document.getElementById('table-hourly-rate').value) || 0;

  const special_hours = Array.from(document.querySelectorAll('.special-hour-row')).map(row => {
    const inputs   = row.querySelectorAll('input');
    const selects  = row.querySelectorAll('select');
    return {
      name:      inputs[0].value.trim(),
      from_hour: parseInt(selects[0].value),
      to_hour:   parseInt(selects[1].value),
      price:     parseInt(inputs[1].value) || 0,
    };
  }).filter(h => h.name);

  if (!name) { Toast.warn('Nhập tên bàn'); return; }

  const body = { name, type, hourly_rate, special_hours };
  let res;
  if (id) {
    res = await PUT(`/api/admin/tables/${id}`, body);
  } else {
    res = await POST('/api/admin/tables', body);
  }

  if (res.ok) {
    Toast.ok(id ? 'Đã cập nhật bàn' : 'Đã thêm bàn');
    closeOverlay('add-table-overlay');
    setTimeout(() => location.reload(), 600);
  } else {
    Toast.err(res.error || 'Lỗi lưu');
  }
}

async function delTable(id) {
  if (!confirm('Xoá bàn này?')) return;
  const res = await DEL(`/api/admin/tables/${id}`);
  if (res.ok) { Toast.ok('Đã xoá'); setTimeout(() => location.reload(), 600); }
  else Toast.err(res.error || 'Lỗi xoá');
}

document.getElementById('add-table-overlay').addEventListener('click', (e) => {
  if (e.target.dataset && e.target.dataset.reset !== undefined) resetTableForm();
});
document.querySelector('[onclick="openOverlay(\'add-table-overlay\')"]')?.addEventListener('click', resetTableForm);

/* ─── Menu ───────────────────────────────────────────────────────────────── */
function editMenuItem(id, name, category, price, sku, imageUrl) {
  document.getElementById('menu-edit-id').value = id;
  document.getElementById('menu-name').value = name;
  document.getElementById('menu-category').value = category;
  document.getElementById('menu-price').value = price;
  document.getElementById('menu-sku').value = sku || '';
  document.getElementById('menu-image-url').value = imageUrl || '';
  document.getElementById('menu-overlay-title').textContent = 'Sửa sản phẩm';
  document.getElementById('menu-overlay-sub').textContent = 'Cập nhật thông tin sản phẩm';
  document.getElementById('menu-save-btn').textContent = 'Lưu';
  openOverlay('add-menu-overlay');
}

function resetMenuForm() {
  document.getElementById('menu-edit-id').value = '';
  document.getElementById('menu-name').value = '';
  document.getElementById('menu-category').value = '';
  document.getElementById('menu-price').value = '';
  document.getElementById('menu-sku').value = '';
  document.getElementById('menu-image-url').value = '';
  document.getElementById('menu-overlay-title').textContent = 'Thêm sản phẩm mới';
  document.getElementById('menu-overlay-sub').textContent = 'Điền thông tin sản phẩm mới';
  document.getElementById('menu-save-btn').textContent = 'Thêm';
}

document.querySelector('[onclick="openOverlay(\'add-menu-overlay\')"]')?.addEventListener('click', resetMenuForm);

async function saveMenuItem() {
  const id = document.getElementById('menu-edit-id').value;
  const name = document.getElementById('menu-name').value.trim();
  const category = document.getElementById('menu-category').value;
  const price = parseInt(document.getElementById('menu-price').value);
  const sku = document.getElementById('menu-sku').value.trim();
  const image_url = document.getElementById('menu-image-url').value.trim();

  if (!name || !category || !price) { Toast.warn('Điền đầy đủ thông tin'); return; }

  const body = { name, category, price, sku, image_url };
  let res;
  if (id) {
    res = await PUT(`/api/admin/menu/${id}`, body);
  } else {
    res = await POST('/api/admin/menu', body);
  }

  if (res.ok) {
    Toast.ok(id ? 'Đã cập nhật' : 'Đã thêm sản phẩm');
    closeOverlay('add-menu-overlay');
    setTimeout(() => location.reload(), 600);
  } else {
    Toast.err(res.error || 'Lỗi lưu');
  }
}

async function delMenuItem(id) {
  if (!confirm('Xoá sản phẩm này?')) return;
  const res = await DEL(`/api/admin/menu/${id}`);
  if (res.ok) { Toast.ok('Đã xoá'); setTimeout(() => location.reload(), 600); }
  else Toast.err(res.error || 'Lỗi xoá');
}

/* ─── Combos ─────────────────────────────────────────────────────────────── */
function editCombo(id, name, duration, price, desc) {
  document.getElementById('combo-edit-id').value = id;
  document.getElementById('combo-name').value = name;
  document.getElementById('combo-duration').value = duration;
  document.getElementById('combo-price').value = price;
  document.getElementById('combo-desc').value = desc;
  document.getElementById('combo-overlay-title').textContent = 'Sửa Combo';
  openOverlay('add-combo-overlay');
}

function resetComboForm() {
  document.getElementById('combo-edit-id').value = '';
  document.getElementById('combo-name').value = '';
  document.getElementById('combo-duration').value = '';
  document.getElementById('combo-price').value = '';
  document.getElementById('combo-desc').value = '';
  document.getElementById('combo-overlay-title').textContent = 'Thêm Combo';
}

document.querySelector('[onclick="openOverlay(\'add-combo-overlay\')"]')?.addEventListener('click', resetComboForm);

async function saveCombo() {
  const id = document.getElementById('combo-edit-id').value;
  const name = document.getElementById('combo-name').value.trim();
  const duration = parseInt(document.getElementById('combo-duration').value);
  const price = parseInt(document.getElementById('combo-price').value);
  const description = document.getElementById('combo-desc').value.trim();

  if (!name || !duration || !price) { Toast.warn('Điền đầy đủ thông tin'); return; }

  let res;
  if (id) {
    res = await PUT(`/api/admin/combos/${id}`, { name, duration, price, description });
  } else {
    res = await POST('/api/admin/combos', { name, duration, price, description });
  }

  if (res.ok) {
    Toast.ok(id ? 'Đã cập nhật combo' : 'Đã thêm combo');
    closeOverlay('add-combo-overlay');
    setTimeout(() => location.reload(), 600);
  } else {
    Toast.err(res.error || 'Lỗi lưu');
  }
}

async function delCombo(id) {
  if (!confirm('Xoá combo này?')) return;
  const res = await DEL(`/api/admin/combos/${id}`);
  if (res.ok) { Toast.ok('Đã xoá'); setTimeout(() => location.reload(), 600); }
  else Toast.err(res.error || 'Lỗi xoá');
}

/* ─── Staff ──────────────────────────────────────────────────────────────── */
function editStaff(id, fullName, username, role, commissionRate) {
  document.getElementById('staff-edit-id').value = id;
  document.getElementById('staff-fullname').value = fullName;
  document.getElementById('staff-username').value = username;
  document.getElementById('staff-role').value = role;
  document.getElementById('staff-commission').value = Math.round(commissionRate * 100);
  document.getElementById('staff-password').value = '';
  document.getElementById('staff-overlay-title').textContent = 'Sửa Nhân Viên';
  openOverlay('add-staff-overlay');
}

function resetStaffForm() {
  document.getElementById('staff-edit-id').value = '';
  document.getElementById('staff-fullname').value = '';
  document.getElementById('staff-username').value = '';
  document.getElementById('staff-password').value = '';
  document.getElementById('staff-role').value = 'staff';
  document.getElementById('staff-commission').value = '0';
  document.getElementById('staff-overlay-title').textContent = 'Thêm Nhân Viên';
}

document.querySelector('[onclick="openOverlay(\'add-staff-overlay\')"]')?.addEventListener('click', resetStaffForm);

async function saveStaff() {
  const id = document.getElementById('staff-edit-id').value;
  const fullName = document.getElementById('staff-fullname').value.trim();
  const username = document.getElementById('staff-username').value.trim();
  const password = document.getElementById('staff-password').value;
  const role = document.getElementById('staff-role').value;
  const commissionRate = (parseInt(document.getElementById('staff-commission').value) || 0) / 100;

  if (!fullName || !username) { Toast.warn('Điền đầy đủ thông tin'); return; }
  if (!id && !password) { Toast.warn('Cần nhập mật khẩu cho nhân viên mới'); return; }

  const body = { full_name: fullName, username, role, commission_rate: commissionRate };
  if (password) body.password = password;

  let res;
  if (id) {
    res = await PUT(`/api/admin/users/${id}`, body);
  } else {
    res = await POST('/api/admin/users', body);
  }

  if (res.ok) {
    Toast.ok(id ? 'Đã cập nhật nhân viên' : 'Đã thêm nhân viên');
    closeOverlay('add-staff-overlay');
    setTimeout(() => location.reload(), 600);
  } else {
    Toast.err(res.error || 'Lỗi lưu');
  }
}

async function delStaff(id) {
  if (!confirm('Xoá nhân viên này?')) return;
  const res = await DEL(`/api/admin/users/${id}`);
  if (res.ok) { Toast.ok('Đã xoá'); setTimeout(() => location.reload(), 600); }
  else Toast.err(res.error || 'Lỗi xoá');
}

/* ─── Admin Report ────────────────────────────────────────────────────────── */
let arPreset     = 'today';
let arCustomStart = null;
let arCustomEnd   = null;
let arCurrentTab  = 'overview';

function arBuildQuery() {
  if (arCustomStart && arCustomEnd)
    return `start=${arCustomStart.toISOString()}&end=${arCustomEnd.toISOString()}`;
  return `range=${arPreset}`;
}

function arToDateInput(d) { return d.toISOString().slice(0, 10); }

function arPresetDates(preset) {
  const now = new Date();
  const tod = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const tod1 = new Date(tod.getTime() + 86400000);
  switch (preset) {
    case 'yesterday': return { start: new Date(tod.getTime() - 86400000), end: tod };
    case '7days':  return { start: new Date(tod.getTime() - 6 * 86400000), end: tod1 };
    case '30days': return { start: new Date(tod.getTime() - 29 * 86400000), end: tod1 };
    default:       return { start: tod, end: tod1 };
  }
}

function arSetPreset(btn, preset) {
  arPreset = preset; arCustomStart = null; arCustomEnd = null;
  document.querySelectorAll('#ar-preset-chips .filter-chip').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  const { start, end } = arPresetDates(preset);
  document.getElementById('ar-date-from').value = arToDateInput(start);
  document.getElementById('ar-date-to').value   = arToDateInput(new Date(end.getTime() - 1));
  arLoadCurrentTab();
}

function arOnCustomDate() {
  document.querySelectorAll('#ar-preset-chips .filter-chip').forEach(b => b.classList.remove('active'));
}

function arApplyCustomDate() {
  const fromVal = document.getElementById('ar-date-from').value;
  const toVal   = document.getElementById('ar-date-to').value;
  if (!fromVal || !toVal) { Toast.warn('Chọn đủ ngày'); return; }
  arCustomStart = new Date(fromVal);
  arCustomEnd   = new Date(toVal); arCustomEnd.setHours(23, 59, 59, 999);
  arPreset = null;
  arLoadCurrentTab();
}

function arSwitchTab(tab, btn) {
  arCurrentTab = tab;
  ['overview','transactions','shifts','hours'].forEach(t => {
    document.getElementById(`ar-tab-${t}`).style.display = t === tab ? '' : 'none';
  });
  document.querySelectorAll('#ar-tabs .filter-chip').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  arLoadCurrentTab();
}

function arLoadCurrentTab() {
  if (arCurrentTab === 'overview')     arLoadOverview();
  if (arCurrentTab === 'transactions') arLoadTransactions();
  if (arCurrentTab === 'shifts')       arLoadShifts();
  if (arCurrentTab === 'hours')        arLoadHours();
}

function arFmtDT(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' });
}
function arFmtDur(mins) {
  if (mins == null) return '—';
  const h = Math.floor(mins / 60), m = mins % 60;
  return h ? `${h}g ${m}p` : `${m} phút`;
}
function arFmtPay(m) {
  return { cash:'Tiền mặt', transfer:'Chuyển khoản', debt:'Ghi nợ', mixed:'Hỗn hợp' }[m] || m || '—';
}

async function arLoadOverview() {
  const res = await GET(`/api/report?${arBuildQuery()}`);
  if (!res.ok) return;
  const d = res.data;
  document.getElementById('ar-total').textContent      = fmtCurrency(d.total_revenue);
  document.getElementById('ar-sessions').textContent   = d.session_count + ' phiên';
  document.getElementById('ar-session-rev').textContent = fmtCurrency(d.session_revenue);
  document.getElementById('ar-retail').textContent     = d.retail_count + ' đơn';
  document.getElementById('ar-retail-rev').textContent  = fmtCurrency(d.retail_revenue);

  const tableEl = document.getElementById('ar-table-list');
  if (!d.by_table.length) { tableEl.innerHTML = '<p class="text-muted text-sm">Không có dữ liệu</p>'; }
  else {
    const max = d.by_table[0].revenue;
    tableEl.innerHTML = d.by_table.map(t => `
      <div class="report-bar">
        <div class="report-bar-label truncate">${t.name}</div>
        <div class="report-bar-track"><div class="report-bar-fill" style="width:${max ? Math.round(t.revenue/max*100) : 0}%"></div></div>
        <div class="report-bar-value">${fmtCurrency(t.revenue)}</div>
      </div>`).join('');
  }

  const payColors = { cash:'var(--green)', transfer:'var(--blue)', debt:'var(--err)' };
  const payLabels = { cash:'Tiền mặt', transfer:'Chuyển khoản', debt:'Ghi nợ' };
  const totalPay  = Object.values(d.by_payment).reduce((a,b) => a+b, 0);
  document.getElementById('ar-payment-list').innerHTML = Object.entries(d.by_payment).map(([k, v]) => {
    const pct = totalPay ? Math.round(v / totalPay * 100) : 0;
    return `<div class="flex items-center gap-3 mb-3">
      <div style="width:10px;height:10px;border-radius:50%;background:${payColors[k]};flex-shrink:0;"></div>
      <div style="flex:1;">
        <div class="flex justify-between mb-1 text-sm"><span>${payLabels[k]}</span><span class="font-semi">${fmtCurrency(v)}</span></div>
        <div class="debt-progress"><div class="debt-progress-bar" style="width:${pct}%;background:${payColors[k]}"></div></div>
      </div>
      <div class="text-sm text-muted" style="width:36px;text-align:right;">${pct}%</div>
    </div>`;
  }).join('');

  const itemsEl = document.getElementById('ar-top-items');
  if (!d.top_items.length) { itemsEl.innerHTML = '<p class="text-muted text-sm" style="padding-top:12px;">Không có dữ liệu</p>'; }
  else {
    const maxQty = d.top_items[0].qty;
    itemsEl.innerHTML = '<div style="margin-top:12px;">' + d.top_items.map((item, i) => `
      <div class="report-bar">
        <div class="report-bar-label truncate">${i+1}. ${item.name}</div>
        <div class="report-bar-track"><div class="report-bar-fill" style="width:${maxQty ? Math.round(item.qty/maxQty*100) : 0}%"></div></div>
        <div class="report-bar-value">${item.qty} sp</div>
      </div>`).join('') + '</div>';
  }
}

async function arLoadTransactions() {
  document.getElementById('ar-txn-body').innerHTML =
    '<tr><td colspan="7" style="text-align:center;padding:24px;color:var(--muted-fg);">Đang tải...</td></tr>';
  const res = await GET(`/api/report/transactions?${arBuildQuery()}`);
  if (!res.ok) return;
  const txns = res.data.transactions;
  document.getElementById('ar-txn-count').textContent = txns.length + ' giao dịch';
  if (!txns.length) {
    document.getElementById('ar-txn-body').innerHTML =
      '<tr><td colspan="7" style="text-align:center;padding:24px;color:var(--muted-fg);">Không có giao dịch</td></tr>';
    return;
  }
  const payColors = { cash:'#16a34a', transfer:'#2563eb', debt:'var(--err)' };
  document.getElementById('ar-txn-body').innerHTML = txns.map(t => `
    <tr>
      <td style="white-space:nowrap;font-size:12px;">${arFmtDT(t.time)}</td>
      <td><span class="badge ${t.type==='bida'?'badge-playing':'badge-empty'}" style="font-size:10px;"><span class="badge-dot"></span>${t.type==='bida'?'Bida':'Bán lẻ'}</span></td>
      <td class="font-semi">${t.desc}${t.note?`<div style="font-size:11px;color:var(--muted-fg);font-weight:400;">${t.note}</div>`:''}</td>
      <td style="color:var(--muted-fg);font-size:12px;">${t.duration||'—'}</td>
      <td><span style="font-size:11px;font-weight:600;color:${payColors[t.payment]||'var(--muted-fg)'};">${arFmtPay(t.payment)}</span></td>
      <td style="font-size:12px;color:var(--muted-fg);">${t.staff}</td>
      <td style="text-align:right;font-weight:700;color:var(--purple);">${fmtCurrency(t.total)}</td>
    </tr>`).join('');
}

async function arLoadPeriodInfo() {
  try {
    const [lastRes, cfgRes] = await Promise.all([
      GET('/api/pay-period/last'),
      GET('/api/pay-period/config'),
    ]);
    if (lastRes.ok) {
      const last = lastRes.data.last;
      document.getElementById('ar-period-start').textContent = last
        ? new Date(last).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' })
        : 'Chưa có chu kỳ nào';
    }
    if (cfgRes.ok) {
      document.getElementById('ar-auto-day').value = cfgRes.data.auto_day;
      document.getElementById('ar-auto-enabled').checked = cfgRes.data.auto_enabled;
    }
  } catch {}
}

async function arClosePeriod() {
  if (!confirm('Xác nhận chốt chu kỳ lương?\n\nTổng giờ làm của tất cả nhân viên sẽ được reset về 0. Lịch sử ca làm việc vẫn được giữ nguyên trong báo cáo.')) return;
  const res = await POST('/api/pay-period/close', {});
  if (res.ok) {
    Toast.ok('Đã chốt chu kỳ — tất cả nhân viên reset về 0h');
    arLoadPeriodInfo();
    // Cập nhật widget user-card ngay (period_min của admin = 0 sau khi chốt)
    if (typeof _updateUserCard === 'function') _updateUserCard();
  }
  else Toast.err(res.error || 'Lỗi chốt chu kỳ');
}

async function arSavePeriodConfig() {
  const day     = parseInt(document.getElementById('ar-auto-day').value) || 1;
  const enabled = document.getElementById('ar-auto-enabled').checked;
  const res = await PUT('/api/pay-period/config', { auto_enabled: enabled, auto_day: day });
  if (res.ok) Toast.ok('Đã lưu cấu hình tự động chốt');
  else Toast.err(res.error || 'Lỗi lưu');
}

async function arLoadShifts() {
  arLoadPeriodInfo();
  document.getElementById('ar-shift-body').innerHTML =
    '<tr><td colspan="8" style="text-align:center;padding:24px;color:var(--muted-fg);">Đang tải...</td></tr>';
  const res = await GET(`/api/report/shifts?${arBuildQuery()}`);
  if (!res.ok) return;
  const shifts = res.data.shifts;
  document.getElementById('ar-shift-count').textContent = shifts.length + ' ca';
  if (!shifts.length) {
    document.getElementById('ar-shift-body').innerHTML =
      '<tr><td colspan="8" style="text-align:center;padding:24px;color:var(--muted-fg);">Không có ca làm việc</td></tr>';
    return;
  }
  document.getElementById('ar-shift-body').innerHTML = shifts.map(s => `
    <tr>
      <td class="font-semi">${s.staff}</td>
      <td style="white-space:nowrap;font-size:12px;">${arFmtDT(s.checkin_at)}</td>
      <td style="white-space:nowrap;font-size:12px;">${s.checkout_at ? arFmtDT(s.checkout_at) : '<span style="color:var(--green);">Đang làm</span>'}</td>
      <td style="font-weight:600;">${arFmtDur(s.duration_min)}</td>
      <td style="font-size:12px;">${fmtCurrency(s.cash_start)}</td>
      <td style="font-size:12px;">${s.status==='ended' ? fmtCurrency(s.cash_end) : '—'}</td>
      <td style="text-align:right;font-weight:700;color:var(--purple);">${fmtCurrency(s.revenue)}</td>
      <td><span class="badge ${s.status==='active'?'badge-playing':'badge-empty'}" style="font-size:10px;"><span class="badge-dot"></span>${s.status==='active'?'Đang làm':'Đã kết thúc'}</span></td>
    </tr>`).join('');
}

async function arLoadHours() {
  document.getElementById('ar-hours-body').innerHTML =
    '<tr><td colspan="4" style="text-align:center;padding:24px;color:var(--muted-fg);">Đang tải...</td></tr>';
  const res = await GET(`/api/report/hours?${arBuildQuery()}`);
  if (!res.ok) return;
  const staff = res.data.staff_hours;
  if (!staff.length) {
    document.getElementById('ar-hours-body').innerHTML =
      '<tr><td colspan="4" style="text-align:center;padding:24px;color:var(--muted-fg);">Không có dữ liệu</td></tr>';
    return;
  }
  const maxMin = staff[0].duration_min || 1;
  document.getElementById('ar-hours-body').innerHTML = staff.map(s => {
    const pct = Math.round(s.duration_min / maxMin * 100);
    return `<tr>
      <td class="font-semi">${s.name}</td>
      <td style="text-align:center;">${s.shifts} ca</td>
      <td style="min-width:160px;">
        <div style="display:flex;align-items:center;gap:8px;">
          <div style="flex:1;height:6px;background:var(--secondary);border-radius:3px;overflow:hidden;">
            <div style="width:${pct}%;height:100%;background:var(--grad-brand);border-radius:3px;"></div>
          </div>
          <span style="font-weight:700;white-space:nowrap;">${arFmtDur(s.duration_min)}</span>
        </div>
      </td>
      <td style="text-align:right;font-weight:700;color:var(--purple);">${fmtCurrency(s.revenue)}</td>
    </tr>`;
  }).join('');
}

function arInit() {
  const now = new Date();
  const tod = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  document.getElementById('ar-date-from').value = arToDateInput(tod);
  document.getElementById('ar-date-to').value   = arToDateInput(tod);
  arLoadPeriodInfo();   // Card "Chốt chu kỳ" giờ ở cấp ngoài, luôn cần load info
  arLoadOverview();
}

/* ─── ImagePicker ────────────────────────────────────────────────────────── */
const IMG_API  = 'https://pos-api.ffood.com.vn/api/v1/resource/images';
const IMG_CDN  = 'https://cdn.ffood.com.vn/images/';
let imgPickerCallback = null;
let imgPickerImages   = [];

function openImagePicker(callback) {
  imgPickerCallback = callback;
  openOverlay('image-picker-overlay');
  switchImgTab('album', document.getElementById('img-tab-album'));
}

function switchImgTab(tab, btn) {
  document.querySelectorAll('.img-tab-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  document.getElementById('img-panel-album').style.display = tab === 'album' ? '' : 'none';
  document.getElementById('img-panel-url').style.display   = tab === 'url'   ? '' : 'none';
  if (tab === 'album' && !imgPickerImages.length) loadAlbum();
}

async function loadAlbum() {
  const grid = document.getElementById('img-album-grid');
  grid.innerHTML = '<div class="text-muted text-sm text-center" style="padding:24px;grid-column:1/-1;">Đang tải...</div>';
  try {
    const res = await fetch(IMG_API);
    const json = await res.json();
    imgPickerImages = json.data || [];
    renderAlbum(imgPickerImages);
  } catch (e) {
    grid.innerHTML = '<div class="text-muted text-sm text-center" style="padding:24px;grid-column:1/-1;">Không thể tải ảnh</div>';
  }
}

function renderAlbum(list) {
  const grid = document.getElementById('img-album-grid');
  if (!list.length) {
    grid.innerHTML = '<div class="text-muted text-sm text-center" style="padding:24px;grid-column:1/-1;">Không có ảnh</div>';
    return;
  }
  grid.innerHTML = list.map(f => `
    <div class="img-thumb" onclick="selectImage('${IMG_CDN}${f}')" title="${f}">
      <img src="${IMG_CDN}${f}" alt="${f}" loading="lazy" onerror="this.parentElement.style.display='none'">
    </div>
  `).join('');
}

function filterAlbum() {
  const q = document.getElementById('img-search').value.toLowerCase();
  const filtered = imgPickerImages.filter(f => f.toLowerCase().includes(q));
  renderAlbum(filtered);
}

function selectImage(url) {
  if (imgPickerCallback) imgPickerCallback(url);
  closeOverlay('image-picker-overlay');
}

document.addEventListener('DOMContentLoaded', () => {
  const urlInput = document.getElementById('img-url-input');
  if (urlInput) {
    urlInput.addEventListener('input', () => {
      const url = urlInput.value.trim();
      const prev = document.getElementById('img-url-preview');
      prev.innerHTML = url
        ? `<img src="${url}" style="max-height:160px;border-radius:var(--r-lg);border:1px solid var(--border);" onerror="this.style.display='none'">`
        : '';
    });
  }
});

function confirmUrlImage() {
  const url = document.getElementById('img-url-input').value.trim();
  if (!url) { Toast.warn('Nhập URL ảnh'); return; }
  selectImage(url);
}

/* ─── Admin Settings ─────────────────────────────────────────────────────── */
async function saveAdminShop() {
  const res = await POST('/api/settings/shop', {
    shop_name:    document.getElementById('as-shop-name').value,
    shop_phone:   document.getElementById('as-shop-phone').value,
    shop_address: document.getElementById('as-shop-address').value,
    hourly_rate:  document.getElementById('as-hourly-rate').value,
  });
  if (res.ok) Toast.ok('Đã lưu cài đặt');
  else Toast.err(res.error || 'Lỗi lưu');
}

async function savePermissions() {
  const res = await POST('/api/settings/permissions', {
    staff_inv_in:  document.getElementById('perm-inv-in').checked,
    staff_inv_out: document.getElementById('perm-inv-out').checked,
  });
  if (res.ok) Toast.ok('Đã lưu quyền nhân viên');
  else Toast.err(res.error || 'Lỗi lưu');
}

async function saveLowStockThreshold() {
  const v = parseInt(document.getElementById('as-low-threshold').value);
  if (Number.isNaN(v) || v < 0) { Toast.warn('Ngưỡng không hợp lệ'); return; }
  const res = await POST('/api/settings/shop', { low_stock_threshold: v });
  if (res.ok) Toast.ok('Đã lưu ngưỡng cảnh báo');
  else Toast.err(res.error || 'Lỗi lưu');
}
