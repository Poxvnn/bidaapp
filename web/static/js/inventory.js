let invFilter = 'all';

function _invThreshold() {
  const el = document.querySelector('.filter-chip[data-threshold]');
  return el ? (parseInt(el.dataset.threshold) || 5) : 5;
}

function filterInv() {
  const q = document.getElementById('inv-search').value.toLowerCase();
  const threshold = _invThreshold();
  document.querySelectorAll('#inv-grid .inv-card-v2').forEach(el => {
    const name = el.dataset.name;
    const stock = parseInt(el.dataset.stock);
    const matchQ = !q || name.includes(q);
    const matchF = invFilter === 'all' || (invFilter === 'low' && stock <= threshold);
    el.style.display = matchQ && matchF ? '' : 'none';
  });
}

function setInvFilter(filter, btn) {
  invFilter = filter;
  document.querySelectorAll('.filter-chip').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  filterInv();
}

/* ─── Single adjust (giữ nguyên) ─────────────────────────────────────────── */
function openAdjust(id, name, current, action) {
  document.getElementById('adjust-item-id').value = id;
  document.getElementById('adjust-action').value = action;
  document.getElementById('adjust-item-name').textContent = name;
  document.getElementById('adjust-current').textContent = current;
  document.getElementById('adjust-title').textContent = action === 'in' ? 'Nhập Kho' : 'Xuất Kho';
  document.getElementById('adjust-confirm-btn').className = 'btn btn-' + (action === 'in' ? 'ok' : 'destructive');
  document.getElementById('adjust-qty').value = '';
  document.getElementById('adjust-note').value = '';
  openOverlay('adjust-overlay');
  setTimeout(() => document.getElementById('adjust-qty').focus(), 100);
}

async function confirmAdjust() {
  const itemId = document.getElementById('adjust-item-id').value;
  const action = document.getElementById('adjust-action').value;
  const qty = parseInt(document.getElementById('adjust-qty').value);
  const note = document.getElementById('adjust-note').value;

  if (!qty || qty < 1) { Toast.warn('Số lượng không hợp lệ'); return; }

  const res = await POST('/api/inventory/adjust', { item_id: itemId, action, qty, note });
  if (res.ok) {
    Toast.ok(`Đã ${action === 'in' ? 'nhập' : 'xuất'} kho ${qty} đơn vị`);
    closeOverlay('adjust-overlay');
    setTimeout(() => location.reload(), 600);
  } else {
    Toast.err(res.error || 'Lỗi điều chỉnh kho');
  }
}

/* ─── Bulk adjust (visual cart) ──────────────────────────────────────────── */
let bulkMode = 'in';                    // 'in' | 'out'
let bulkCart = {};                      // { itemId: { name, stock, img, qty } }

function openBulk(mode) {
  bulkMode = mode;
  bulkCart = {};
  const modal = document.getElementById('bulk-modal');
  modal.dataset.mode = mode;

  const isIn = mode === 'in';
  document.getElementById('bulk-title').textContent       = isIn ? 'Nhập kho hàng loạt' : 'Xuất kho hàng loạt';
  document.getElementById('bulk-list-title').textContent  = isIn ? 'Danh sách nhập' : 'Danh sách xuất';
  document.getElementById('bulk-confirm-label').textContent = isIn ? 'Xác nhận nhập kho' : 'Xác nhận xuất kho';

  document.getElementById('bulk-search').value = '';
  document.getElementById('bulk-note').value = '';
  // Reset card selection state + filter
  document.querySelectorAll('#bulk-grid .bulk-card').forEach(c => {
    c.classList.remove('is-selected');
    c.style.display = '';
    c.querySelector('.bulk-card-qty').textContent = '+1';
  });
  renderBulkCart();
  openOverlay('bulk-overlay');
}

function filterBulk() {
  const q = document.getElementById('bulk-search').value.toLowerCase();
  document.querySelectorAll('#bulk-grid .bulk-card').forEach(c => {
    c.style.display = (!q || c.dataset.name.includes(q)) ? '' : 'none';
  });
}

function bulkToggle(cardEl) {
  const id    = cardEl.dataset.id;
  const stock = parseInt(cardEl.dataset.stock) || 0;
  if (bulkCart[id]) {
    delete bulkCart[id];
    cardEl.classList.remove('is-selected');
    cardEl.querySelector('.bulk-card-qty').textContent = '+1';
  } else {
    if (bulkMode === 'out' && stock <= 0) { Toast.warn('Sản phẩm này đã hết'); return; }
    bulkCart[id] = {
      name:  cardEl.dataset.display,
      stock: stock,
      img:   cardEl.dataset.img,
      qty:   1,
    };
    cardEl.classList.add('is-selected');
    cardEl.querySelector('.bulk-card-qty').textContent = '+1';
  }
  renderBulkCart();
}

function bulkChangeQty(id, delta) {
  if (!bulkCart[id]) return;
  const item = bulkCart[id];
  const next = item.qty + delta;
  if (next <= 0) {
    delete bulkCart[id];
    const card = document.querySelector(`#bulk-grid .bulk-card[data-id="${id}"]`);
    if (card) { card.classList.remove('is-selected'); card.querySelector('.bulk-card-qty').textContent = '+1'; }
  } else {
    if (bulkMode === 'out' && next > item.stock) {
      Toast.warn(`Tối đa ${item.stock} cho ${item.name}`); return;
    }
    item.qty = next;
    syncCardQty(id);
  }
  renderBulkCart();
}

function bulkSetQty(id, val) {
  if (!bulkCart[id]) return;
  let n = parseInt(val) || 1;
  if (n < 1) n = 1;
  if (bulkMode === 'out' && n > bulkCart[id].stock) {
    n = bulkCart[id].stock;
    Toast.warn(`Tối đa ${n}`);
  }
  bulkCart[id].qty = n;
  syncCardQty(id);
  renderBulkCart();
}

function bulkRemove(id) {
  delete bulkCart[id];
  const card = document.querySelector(`#bulk-grid .bulk-card[data-id="${id}"]`);
  if (card) { card.classList.remove('is-selected'); card.querySelector('.bulk-card-qty').textContent = '+1'; }
  renderBulkCart();
}

function syncCardQty(id) {
  const card = document.querySelector(`#bulk-grid .bulk-card[data-id="${id}"]`);
  if (card && bulkCart[id]) card.querySelector('.bulk-card-qty').textContent = '+' + bulkCart[id].qty;
}

function renderBulkCart() {
  const cart = document.getElementById('bulk-cart');
  const empty = document.getElementById('bulk-cart-empty');
  const entries = Object.entries(bulkCart);
  const count = entries.length;

  document.getElementById('bulk-count').textContent       = `${count} sản phẩm`;
  document.getElementById('bulk-footer-count').textContent = count;

  // Remove all rows but keep the empty placeholder element
  cart.querySelectorAll('.bulk-cart-row').forEach(r => r.remove());

  if (!count) { empty.style.display = ''; return; }
  empty.style.display = 'none';

  const html = entries.map(([id, it]) => `
    <div class="bulk-cart-row" data-id="${id}">
      <div class="bulk-cart-thumb">
        ${it.img
          ? `<img src="${it.img}" alt="" onerror="this.remove()">`
          : `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/></svg>`}
      </div>
      <div class="bulk-cart-info">
        <div class="bulk-cart-name">${it.name}</div>
        <div class="bulk-cart-stock">Tồn: ${it.stock.toLocaleString('vi-VN')} cái</div>
      </div>
      <div class="bulk-cart-qty">
        <button class="bulk-cart-btn" onclick="bulkChangeQty('${id}',-1)">−</button>
        <input class="bulk-cart-input" type="number" min="1" value="${it.qty}" onchange="bulkSetQty('${id}',this.value)">
        <button class="bulk-cart-btn" onclick="bulkChangeQty('${id}',1)">+</button>
      </div>
      <button class="bulk-cart-rm" onclick="bulkRemove('${id}')" title="Bỏ chọn">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
      </button>
    </div>`).join('');

  // Insert before the empty placeholder
  empty.insertAdjacentHTML('beforebegin', html);
}

async function confirmBulk() {
  const note = document.getElementById('bulk-note').value;
  const entries = Object.entries(bulkCart);
  if (!entries.length) { Toast.warn('Chưa chọn sản phẩm nào'); return; }

  const items = entries.map(([id, it]) => ({ item_id: id, action: bulkMode, qty: it.qty }));
  const btn = document.getElementById('bulk-confirm-btn');
  btn.disabled = true; btn.classList.add('is-loading');

  const res = await POST('/api/inventory/bulk-adjust', { items, note });
  if (res.ok) {
    Toast.ok(`Đã ${bulkMode === 'in' ? 'nhập' : 'xuất'} ${items.length} sản phẩm`);
    closeOverlay('bulk-overlay');
    setTimeout(() => location.reload(), 600);
  } else {
    btn.disabled = false; btn.classList.remove('is-loading');
    Toast.err(res.error || 'Lỗi điều chỉnh hàng loạt');
  }
}
