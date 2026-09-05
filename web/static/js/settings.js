async function saveShop() {
  const res = await POST('/api/settings/shop', {
    shop_name:    document.getElementById('shop-name').value,
    shop_address: document.getElementById('shop-address').value,
    shop_phone:   document.getElementById('shop-phone').value,
    hourly_rate:  document.getElementById('hourly-rate').value,
  });
  if (res.ok) Toast.ok('Đã lưu cài đặt cửa hàng');
  else Toast.err(res.error || 'Lỗi lưu');
}

async function saveR2() {
  const res = await POST('/api/settings/r2', {
    r2_account_id: document.getElementById('r2-account-id').value,
    r2_access_key:  document.getElementById('r2-access-key').value,
    r2_secret_key:  document.getElementById('r2-secret-key').value,
    r2_bucket:      document.getElementById('r2-bucket').value,
    r2_public_url:  document.getElementById('r2-public-url').value,
  });
  if (res.ok) Toast.ok('Đã lưu cấu hình R2');
  else Toast.err(res.error || 'Lỗi lưu');
}

async function saveSystem() {
  const printEnabled = document.getElementById('print-enabled').checked;
  const res = await POST('/api/settings/shop', { print_enabled: printEnabled });
  if (res.ok) {
    localStorage.setItem('bida_print_enabled', printEnabled ? 'true' : 'false');
    Toast.ok('Đã lưu');
  } else Toast.err(res.error || 'Lỗi lưu');
}
