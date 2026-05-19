// Tick shift duration
function tickShift() {
  if (!CHECKIN_AT) return;
  const el = document.getElementById('shift-duration');
  if (!el) return;
  const secs = Math.floor((Date.now() - new Date(CHECKIN_AT).getTime()) / 1000);
  el.textContent = fmtDuration(secs);
}

async function checkin() {
  const cashStart = parseInt(document.getElementById('cash-start').value) || 0;
  const res = await POST('/api/shift/checkin', { cash_start: cashStart });
  if (res.ok) {
    Toast.ok('Đã bắt đầu ca làm việc');
    closeOverlay('checkin-overlay');
    setTimeout(() => location.reload(), 800);
  } else {
    Toast.err(res.error || 'Lỗi check-in');
  }
}

async function checkout() {
  const cashEnd = parseInt(document.getElementById('cash-end').value) || 0;
  const res = await POST('/api/shift/checkout', { cash_end: cashEnd });
  if (res.ok) {
    Toast.ok(`Kết thúc ca. Doanh thu: ${fmtCurrency(res.data.revenue)}`);
    closeOverlay('checkout-overlay');
    setTimeout(() => location.reload(), 800);
  } else {
    Toast.err(res.error || 'Lỗi check-out');
  }
}

pageReady(() => {
  if (typeof CHECKIN_AT === 'undefined' || !CHECKIN_AT) return;
  tickShift();
  pageInterval(tickShift, 1000);
});
