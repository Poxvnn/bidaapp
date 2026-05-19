const cart = {};
let currentCat = '';

// Reset state when entering /retail (Turbo navigation re-runs this)
pageReady(() => {
  if (!document.getElementById('product-grid')) return;
  Object.keys(cart).forEach(k => delete cart[k]);
  currentCat = '';
  if (typeof renderCart === 'function') renderCart();
});

function setCat(btn, cat) {
  document.querySelectorAll('#cat-chips .filter-chip').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  currentCat = cat;
  filterProducts();
}

function filterProducts() {
  const q = document.getElementById('product-search').value.toLowerCase();
  document.querySelectorAll('#product-grid .product-card').forEach(el => {
    const name = el.dataset.name.toLowerCase();
    const cat = el.dataset.cat;
    el.style.display = ((!q || name.includes(q)) && (!currentCat || cat === currentCat)) ? '' : 'none';
  });
}

function addToCart(id, name, price) {
  if (cart[id]) {
    cart[id].qty++;
  } else {
    cart[id] = { id, name, price, qty: 1 };
  }
  renderCart();
  Toast.ok(`+1 ${name}`);
}

function changeQty(id, delta) {
  if (!cart[id]) return;
  cart[id].qty += delta;
  if (cart[id].qty <= 0) delete cart[id];
  renderCart();
}

function renderCart() {
  const items = Object.values(cart);
  const cartEl = document.getElementById('cart-items');
  const emptyEl = document.getElementById('cart-empty');
  const countEl = document.getElementById('cart-count');
  const checkoutBtn = document.getElementById('checkout-btn');

  const totalQty = items.reduce((s, i) => s + i.qty, 0);
  countEl.textContent = totalQty;
  checkoutBtn.disabled = !items.length;

  if (!items.length) {
    emptyEl.style.display = '';
    cartEl.querySelectorAll('.cart-item').forEach(e => e.remove());
    updateTotals();
    return;
  }

  emptyEl.style.display = 'none';
  cartEl.querySelectorAll('.cart-item').forEach(e => e.remove());

  items.forEach(item => {
    const el = document.createElement('div');
    el.className = 'cart-item';
    el.innerHTML = `
      <div class="cart-item-name">${item.name}</div>
      <div class="cart-item-qty-wrap">
        <button class="qty-btn" onclick="changeQty('${item.id}',-1)">−</button>
        <span style="font-size:13px;font-weight:600;min-width:20px;text-align:center;">${item.qty}</span>
        <button class="qty-btn" onclick="changeQty('${item.id}',1)">+</button>
      </div>
      <div style="font-size:13px;font-weight:600;">${fmtCurrency(item.price * item.qty)}</div>
    `;
    cartEl.appendChild(el);
  });

  updateTotals();
}

// Discount mode: 'pct' (percent) or 'amt' (fixed amount)
let _discountMode = 'pct';

function setDiscountMode(mode) {
  _discountMode = mode;
  document.querySelectorAll('.discount-toggle-btn').forEach(b => {
    b.classList.toggle('is-active', b.dataset.mode === mode);
  });
  const input = document.getElementById('discount-value');
  const suffix = document.getElementById('discount-suffix');
  if (mode === 'pct') {
    suffix.textContent = '%';
    input.max = 100;
  } else {
    suffix.textContent = 'đ';
    input.removeAttribute('max');
  }
  input.value = 0;
  updateTotals();
}

function _calcDiscount(subtotal) {
  const raw = parseInt(document.getElementById('discount-value').value) || 0;
  if (_discountMode === 'pct') {
    const pct = Math.min(100, Math.max(0, raw));
    return Math.round(subtotal * pct / 100);
  }
  return Math.min(subtotal, Math.max(0, raw));   // fixed amount, capped at subtotal
}

function updateTotals() {
  const items = Object.values(cart);
  const subtotal = items.reduce((s, i) => s + i.price * i.qty, 0);
  const discount = _calcDiscount(subtotal);
  const total = subtotal - discount;

  document.getElementById('subtotal-val').textContent = fmtCurrency(subtotal);
  document.getElementById('total-val').textContent = fmtCurrency(total);

  const sumEl = document.getElementById('discount-summary');
  if (discount > 0 && subtotal > 0) {
    sumEl.style.display = '';
    const pct = (discount / subtotal * 100).toFixed(1).replace('.0', '');
    sumEl.textContent = `− ${fmtCurrency(discount)} (${pct}%)`;
  } else {
    sumEl.style.display = 'none';
  }
}

// Payment method chips
document.querySelectorAll('input[name="retail-pay"]').forEach(r => {
  r.addEventListener('change', () => {
    document.querySelectorAll('input[name="retail-pay"]').forEach(x => {
      x.closest('.filter-chip').classList.toggle('active', x === r);
    });
    document.getElementById('retail-debt-fields').style.display = r.value === 'debt' ? 'flex' : 'none';
    document.getElementById('retail-mixed-fields').style.display = r.value === 'mixed' ? 'flex' : 'none';
    if (r.value === 'mixed') retailMixedCalc('cash');
  });
});

document.querySelectorAll('label.filter-chip').forEach(chip => {
  chip.addEventListener('click', () => {
    const radio = chip.querySelector('input[type="radio"]');
    if (radio) { radio.checked = true; radio.dispatchEvent(new Event('change', { bubbles: true })); }
  });
});

function retailMixedCalc(changed) {
  const items = Object.values(cart);
  const subtotal = items.reduce((s, i) => s + i.price * i.qty, 0);
  const total = subtotal - _calcDiscount(subtotal);
  if (changed === 'cash') {
    const cash = parseInt(document.getElementById('retail-cash-amount').value) || 0;
    document.getElementById('retail-transfer-amount').value = Math.max(0, total - cash);
  } else {
    const xfer = parseInt(document.getElementById('retail-transfer-amount').value) || 0;
    document.getElementById('retail-cash-amount').value = Math.max(0, total - xfer);
  }
}

async function checkout() {
  const items = Object.values(cart);
  if (!items.length) { Toast.warn('Giỏ hàng trống'); return; }

  const subtotal = items.reduce((s, i) => s + i.price * i.qty, 0);
  const discount = _calcDiscount(subtotal);
  const total = subtotal - discount;
  const method = document.querySelector('input[name="retail-pay"]:checked').value;

  const body = {
    items: items.map(i => ({ item_id: i.id, name: i.name, price: i.price, qty: i.qty })),
    subtotal, discount, total,
    payment_method: method,
    debt_customer: document.getElementById('retail-debt-name').value,
    debt_phone: document.getElementById('retail-debt-phone').value,
    debt_note: document.getElementById('retail-debt-note').value,
  };
  if (method === 'mixed') {
    body.cash_amount     = parseInt(document.getElementById('retail-cash-amount').value) || 0;
    body.transfer_amount = parseInt(document.getElementById('retail-transfer-amount').value) || 0;
    if (body.cash_amount + body.transfer_amount !== total) {
      Toast.warn(`Tổng hỗn hợp phải bằng ${fmtCurrency(total)}`); return;
    }
  }

  const res = await POST('/api/retail/checkout', body);
  if (res.ok) {
    Toast.ok(`Thanh toán thành công ${fmtCurrency(total)}`);
    Object.keys(cart).forEach(k => delete cart[k]);
    renderCart();
    document.getElementById('discount-value').value = 0;
    updateTotals();
    if (typeof _updateUserCard === 'function') _updateUserCard();
  } else {
    Toast.err(res.error || 'Lỗi thanh toán');
  }
}
