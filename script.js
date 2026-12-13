const REQUIRED_STAMPS = 4;
let currentCustomer = null;
let currentStaff = null;
let scannedCustomer = null;
let qrScanner = null;

function showToast(message, type = 'info') {
  const toast = document.getElementById('toast');
  toast.textContent = message;
  toast.className = `toast ${type}`;
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => {
    toast.className = 'toast hidden';
  }, 3000);
}

document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', async () => {
    document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');

    const targetId = btn.dataset.target;
    document.querySelectorAll('.view').forEach((v) => v.classList.add('hidden'));
    document.getElementById(targetId).classList.remove('hidden');

    if (targetId !== 'staff-view') {
      await stopQrScanner();
    }
  });
});

function renderCustomerCard(customer) {
  currentCustomer = customer;
  localStorage.setItem('loyalty_phone', customer.phone);

  document.getElementById('join-box').classList.add('hidden');
  document.getElementById('card-box').classList.remove('hidden');

  document.getElementById('card-name').textContent = customer.full_name;
  document.getElementById('card-phone').textContent = customer.phone;
  document.getElementById('card-token-text').textContent = customer.qr_token;
  document.getElementById('card-total-stamps').textContent = customer.total_stamps;
  document.getElementById('card-total-rewards').textContent = customer.total_rewards;

  const stampsGrid = document.getElementById('stamps-container');
  stampsGrid.innerHTML = '';
  for (let i = 1; i <= REQUIRED_STAMPS; i++) {
    const slot = document.createElement('div');
    const filled = i <= customer.current_stamps;
    slot.className = `stamp-slot ${i === REQUIRED_STAMPS ? 'reward' : ''} ${filled ? 'filled' : ''}`;
    slot.textContent = i === REQUIRED_STAMPS ? (filled ? '🎁 جاهزة' : '🎁 هدية') : (filled ? '✓ ختم' : `ختم ${i}`);
    stampsGrid.appendChild(slot);
  }

  document.getElementById('reward-banner').classList.toggle('hidden', customer.current_stamps < REQUIRED_STAMPS);

  const qrContainer = document.getElementById('qrcode');
  qrContainer.innerHTML = '';
  new QRCode(qrContainer, {
    text: customer.qr_token,
    width: 150,
    height: 150
  });
}

document.getElementById('join-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const full_name = document.getElementById('full_name').value.trim();
  const phone = document.getElementById('phone').value.trim();
  const email = document.getElementById('email').value.trim();

  try {
    const res = await fetch('/api/customers/join', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ full_name, phone, email })
    });
    const data = await res.json();
    if (!res.ok) return showToast(data.error || 'حدث خطأ', 'error');
    renderCustomerCard(data.customer);
    showToast('تم تحميل البطاقة بنجاح', 'success');
  } catch (err) {
    showToast('تعذر الاتصال بالسيرفر', 'error');
  }
});

document.getElementById('switch-customer-btn').addEventListener('click', () => {
  currentCustomer = null;
  localStorage.removeItem('loyalty_phone');
  document.getElementById('card-box').classList.add('hidden');
  document.getElementById('join-box').classList.remove('hidden');
});

document.getElementById('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const username = document.getElementById('username').value.trim();
  const password = document.getElementById('password').value.trim();

  try {
    const res = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    const data = await res.json();
    if (!res.ok) return showToast(data.error || 'بيانات الدخول غير صحيحة', 'error');

    currentStaff = data.staff;
    document.getElementById('login-box').classList.add('hidden');
    document.getElementById('staff-topbar').classList.remove('hidden');
    document.getElementById('staff-display-name').textContent = currentStaff.name;
    document.getElementById('staff-role-label').textContent = currentStaff.role === 'admin' ? 'مدير' : 'كاشير';

    if (currentStaff.role === 'cashier') {
      document.getElementById('cashier-panel').classList.remove('hidden');
    } else if (currentStaff.role === 'admin') {
      document.getElementById('admin-panel').classList.remove('hidden');
      loadAdminStats();
    }
  } catch (err) {
    showToast('تعذر تسجيل الدخول', 'error');
  }
});

document.getElementById('logout-btn').addEventListener('click', async () => {
  await stopQrScanner();
  currentStaff = null;
  scannedCustomer = null;
  document.getElementById('staff-topbar').classList.add('hidden');
  document.getElementById('cashier-panel').classList.add('hidden');
  document.getElementById('admin-panel').classList.add('hidden');
  document.getElementById('scanned-customer-info').classList.add('hidden');
  document.getElementById('login-box').classList.remove('hidden');
  document.getElementById('login-form').reset();
});

async function lookupCustomer() {
  const token = document.getElementById('scan-token').value.trim();
  if (!token) return showToast('أدخل رمز البطاقة أو امسح الـ QR', 'error');

  try {
    const res = await fetch(`/api/card/${encodeURIComponent(token)}`);
    const data = await res.json();
    if (!res.ok) {
      document.getElementById('scanned-customer-info').classList.add('hidden');
      return showToast(data.error || 'البطاقة غير موجودة', 'error');
    }
    scannedCustomer = data.customer;
    updateScannedBoxUI();
  } catch (err) {
    showToast('تعذر البحث عن البطاقة', 'error');
  }
}

function updateScannedBoxUI() {
  if (!scannedCustomer) return;
  document.getElementById('scanned-customer-info').classList.remove('hidden');
  document.getElementById('scanned-name').textContent = `${scannedCustomer.full_name} (${scannedCustomer.phone})`;
  document.getElementById('scanned-stamps').textContent = `${scannedCustomer.current_stamps} / ${REQUIRED_STAMPS} أختام`;

  const eligible = scannedCustomer.current_stamps >= REQUIRED_STAMPS;
  document.getElementById('stamp-action-box').classList.toggle('hidden', eligible);
  document.getElementById('redeem-action-box').classList.toggle('hidden', !eligible);
}

document.getElementById('lookup-btn').addEventListener('click', lookupCustomer);

document.getElementById('add-stamp-btn').addEventListener('click', async () => {
  if (!scannedCustomer) return;
  const purchase_amount = Number(document.getElementById('purchase-amount').value || 0);

  try {
    const res = await fetch('/api/stamp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        qr_token: scannedCustomer.qr_token,
        purchase_amount,
        staff_name: currentStaff?.name || 'الكاشير'
      })
    });
    const data = await res.json();
    if (!res.ok) return showToast(data.error || 'تعذر إضافة الختم', 'error');

    showToast(data.message, 'success');
    document.getElementById('purchase-amount').value = '';
    scannedCustomer.current_stamps = data.current_stamps;
    updateScannedBoxUI();
  } catch (err) {
    showToast('حدث خطأ أثناء إضافة الختم', 'error');
  }
});

document.getElementById('redeem-btn').addEventListener('click', async () => {
  if (!scannedCustomer) return;

  try {
    const res = await fetch('/api/redeem', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        qr_token: scannedCustomer.qr_token,
        staff_name: currentStaff?.name || 'الكاشير'
      })
    });
    const data = await res.json();
    if (!res.ok) return showToast(data.error || 'تعذر صرف الهدية', 'error');

    showToast(data.message, 'success');
    scannedCustomer.current_stamps = 0;
    updateScannedBoxUI();
  } catch (err) {
    showToast('حدث خطأ أثناء صرف الهدية', 'error');
  }
});

async function loadAdminStats() {
  try {
    const res = await fetch('/api/admin/stats');
    const data = await res.json();
    if (!res.ok) return;

    document.getElementById('stat-customers').textContent = data.totalCustomers;
    document.getElementById('stat-sales').textContent = data.totalSales.toFixed(2);
    document.getElementById('stat-rewards').textContent = data.totalRewards;

    const txBody = document.getElementById('transactions-tbody');
    txBody.innerHTML = data.transactions
      .map(
        (t) => `
        <tr>
          <td>${t.full_name}<br><small class="muted">${t.phone}</small></td>
          <td>${t.action_type === 'stamp' ? 'ختم شراء' : '🎁 صرف هدية'}</td>
          <td>${t.action_type === 'stamp' ? t.purchase_amount : '-'}</td>
          <td>${t.staff_name}</td>
          <td>${new Date(t.created_at).toLocaleString('ar-EG')}</td>
        </tr>
      `
      )
      .join('');

    const custBody = document.getElementById('customers-tbody');
    custBody.innerHTML = data.customers
      .map(
        (c) => `
        <tr>
          <td>${c.full_name}</td>
          <td>${c.phone}</td>
          <td>${c.current_stamps} / ${REQUIRED_STAMPS}</td>
          <td>${c.total_stamps}</td>
          <td>${c.total_rewards}</td>
          <td><code>${c.qr_token}</code></td>
        </tr>
      `
      )
      .join('');
  } catch (err) {
    showToast('تعذر تحميل بيانات الإدارة', 'error');
  }
}

document.getElementById('refresh-admin-btn').addEventListener('click', loadAdminStats);

async function startQrScanner() {
  const readerEl = document.getElementById('qr-reader');
  const stopBtn = document.getElementById('stop-scan-btn');
  readerEl.classList.remove('hidden');
  stopBtn.classList.remove('hidden');

  if (!qrScanner) {
    qrScanner = new Html5Qrcode('qr-reader');
  }

  try {
    await qrScanner.start(
      { facingMode: 'environment' },
      { fps: 10, qrbox: { width: 220, height: 220 } },
      async (decodedText) => {
        document.getElementById('scan-token').value = decodedText.trim();
        await stopQrScanner();
        await lookupCustomer();
      },
      () => {}
    );
  } catch (err) {
    showToast('تعذر تشغيل الكاميرا، تأكد من منح الإذن للمتصفح', 'error');
    await stopQrScanner();
  }
}

async function stopQrScanner() {
  const readerEl = document.getElementById('qr-reader');
  const stopBtn = document.getElementById('stop-scan-btn');
  stopBtn.classList.add('hidden');
  readerEl.classList.add('hidden');

  if (qrScanner && qrScanner.isScanning) {
    try {
      await qrScanner.stop();
      await qrScanner.clear();
    } catch (e) {}
  }
}

document.getElementById('scan-qr-btn').addEventListener('click', startQrScanner);
document.getElementById('stop-scan-btn').addEventListener('click', stopQrScanner);
