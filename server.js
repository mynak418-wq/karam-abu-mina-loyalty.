const express = require('express');
const path = require('path');
const crypto = require('crypto');
const db = require('./db');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.static(path.join(__dirna...
function getSettings(cb) {
  db.all('SELECT key, value FROM settings', (err, rows) => {
    if (err) return cb(err);
    const map = {};
    (rows || []).forEach(r => { map[r.key] = r.value; });
    cb(null, {
      store_lat: parseFloat(map.store_lat || '31.2001'),
      store_lng: parseFloat(map.store_lng || '29.9187'),
      geofence_meters: parseFloat(map.geofence_meters || '100'),
      stamps_goal: parseInt(map.stamps_goal || '4', 10)
    });
  });
}

app.get('/api/config', (req, res) => {
  getSettings((err, cfg) => {
    if (err) return res.status(500).json({ error: 'تعذر تحميل الإعدادات' });
    res.json({
      store_name: 'معرض كرم أبو مينا',
      subtitle: 'مفروشات • أجهزة • أدوات منزلية',
      ...cfg
    });
  });
});

app.post('/api/admin/geofence', (req, res) => {
  const { role, store_lat, store_lng, geofence_meters, stamps_goal } = req.body || {};
  if (role !== 'admin') return res.status(403).json({ error: 'مسموح للمدير فقط بتعديل إعدادات الموقع' });
  const lat = parseFloat(store_lat);
  const lng = parseFloat(store_lng);
  const radius = parseFloat(geofence_meters || '100');
  const goal = parseInt(stamps_goal || '4', 10);
  if (Number.isNaN(lat) || Number.isNaN(lng)) {
    return res.status(400).json({ error: 'إحداثيات الموقع غير صحيحة' });
  }
  db.run("INSERT OR REPLACE INTO settings (key, value) VALUES ('store_lat', ?)", [String(lat)]);
  db.run("INSERT OR REPLACE INTO settings (key, value) VALUES ('store_lng', ?)", [String(lng)]);
  db.run("INSERT OR REPLACE INTO settings (key, value) VALUES ('geofence_meters', ?)", [String(radius > 0 ? radius : 100)]);
  db.run("INSERT OR REPLACE INTO settings (key, value) VALUES ('stamps_goal', ?)", [String(goal > 0 ? goal : 4)], (err) => {
    if (err) return res.status(500).json({ error: 'تعذر حفظ الإعدادات' });
    res.json({ ok: true, message: 'تم تحديث إحداثيات المعرض ونطاق 100 متر بنجاح' });
  });
});

app.post('/api/customers/register', (req, res) => {
  const { full_name, email, phone } = req.body || {};
  const cleanName = (full_name || '').trim();
  const cleanPhone = (phone || '').trim();
  const cleanEmail = (email || '').trim();
  if (!cleanName || !cleanPhone) {
    return res.status(400).json({ error: 'يرجى إدخال الاسم الكامل ورقم الموبايل' });
  }

  db.get('SELECT * FROM customers WHERE phone = ?', [cleanPhone], (err, existing) => {
    if (err) return res.status(500).json({ error: 'خطأ في قاعدة البيانات' });
    if (existing) {
      if (cleanEmail && !existing.email) {
        db.run('UPDATE customers SET email = ? WHERE id = ?', [cleanEmail, existing.id]);
        existing.email = cleanEmail;
      }
      return res.json({ customer: existing, existing: true });
    }

    const qrToken = 'KAM-' + crypto.randomBytes(4).toString('hex').toUpperCase();
    db.run(
      'INSERT INTO customers (full_name, email, phone, qr_token) VALUES (?, ?, ?, ?)',
      [cleanName, cleanEmail || null, cleanPhone, qrToken],
      function (insErr) {
        if (insErr) return res.status(500).json({ error: 'تعذر إنشاء البطاقة' });
        db.get('SELECT * FROM customers WHERE id = ?', [this.lastID], (gErr, row) => {
          if (gErr) return res.status(500).json({ error: 'تعذر جلب البطاقة' });
          res.json({ customer: row, existing: false });
        });
      }
    );
  });
});

app.get('/api/customers/lookup', (req, res) => {
  const q = (req.query.q || '').trim();
  if (!q) return res.status(400).json({ error: 'أدخل كود البطاقة أو رقم الموبايل' });
  db.get(
    'SELECT * FROM customers WHERE qr_token = ? OR phone = ?',
    [q.toUpperCase(), q],
    (err, customer) => {
      if (err) return res.status(500).json({ error: 'خطأ في البحث' });
      if (!customer) return res.status(404).json({ error: 'لم يتم العثور على بطاقة بهذا الكود أو الرقم' });
      res.json({ customer });
    }
  );
});

app.post('/api/staff/login', (req, res) => {
  const { username, password } = req.body || {};
  db.get(
    'SELECT id, name, username, role, branch FROM staff WHERE username = ? AND password = ?',
    [(username || '').trim(), (password || '').trim()],
    (err, user) => {
      if (err) return res.status(500).json({ error: 'خطأ أثناء تسجيل الدخول' });
      if (!user) return res.status(401).json({ error: 'اسم المستخدم أو كلمة السر غير صحيحة' });
      res.json({ staff: user });
    }
  );
});

app.post('/api/staff/change-password', (req, res) => {
  const { staffId, oldPassword, newPassword } = req.body || {};
  if (!staffId || !newPassword || String(newPassword).trim().length < 4) {
    return res.status(400).json({ error: 'كلمة السر الجديدة يجب أن تكون 4 أحرف أو أرقام على الأقل' });
  }
  db.get('SELECT id, password FROM staff WHERE id = ?', [staffId], (err, row) => {
    if (err || !row) return res.status(404).json({ error: 'الحساب غير موجود' });
    if (oldPassword && row.password !== oldPassword) {
      return res.status(401).json({ error: 'كلمة السر الحالية غير صحيحة' });
    }
    db.run('UPDATE staff SET password = ? WHERE id = ?', [String(newPassword).trim(), staffId], (uErr) => {
      if (uErr) return res.status(500).json({ error: 'تعذر تحديث كلمة السر' });
      res.json({ ok: true, message: 'تم تغيير كلمة السر بنجاح' });
    });
  });
});

app.post('/api/staff/stamp', (req, res) => {
  const { qr_token, staff_id, amount } = req.body || {};
  const token = (qr_token || '').trim().toUpperCase();
  const invoiceAmount = parseFloat(amount || '0') || 0;
  if (!token) return res.status(400).json({ error: 'يرجى تحديد أو مسح كود بطاقة العميل' });

  getSettings((cfgErr, cfg) => {
    if (cfgErr) return res.status(500).json({ error: 'خطأ في تحميل إعدادات الأختام' });
    db.get('SELECT * FROM customers WHERE qr_token = ?', [token], (err, customer) => {
      if (err || !customer) return res.status(404).json({ error: 'البطاقة غير موجودة' });

      let nextStamps = customer.total_stamps + 1;
      let nextRewards = customer.total_rewards;
      let rewardEarned = false;

      if (nextStamps >= cfg.stamps_goal) {
        nextRewards += 1;
        nextStamps = 0;
        rewardEarned = true;
      }

      db.run(
        'UPDATE customers SET total_stamps = ?, total_rewards = ? WHERE id = ?',
        [nextStamps, nextRewards, customer.id],
        function (uErr) {
          if (uErr) return res.status(500).json({ error: 'تعذر إضافة الختم' });
          db.run(
            'INSERT INTO transactions (customer_id, staff_id, type, amount, stamps_delta) VALUES (?, ?, ?, ?, ?)',
            [customer.id, staff_id || null, 'stamp', invoiceAmount, 1]
          );
          db.get('SELECT * FROM customers WHERE id = ?', [customer.id], (gErr, updated) => {
            res.json({
              customer: updated,
              rewardEarned,
              message: rewardEarned
                ? 'اكتملت الأختام وتم إضافة هدية جديدة للعميل!'
                : 'تم إضافة ختم جديد بنجاح'
            });
          });
        }
      );
    });
  });
});

app.post('/api/staff/redeem', (req, res) => {
  const { qr_token, staff_id } = req.body || {};
  const token = (qr_token || '').trim().toUpperCase();
  if (!token) return res.status(400).json({ error: 'يرجى تحديد أو مسح كود بطاقة العميل' });

  db.get('SELECT * FROM customers WHERE qr_token = ?', [token], (err, customer) => {
    if (err || !customer) return res.status(404).json({ error: 'البطاقة غير موجودة' });
    if (customer.total_rewards <= 0) {
      return res.status(400).json({ error: 'لا توجد هدايا متاحة للصرف على هذه البطاقة' });
    }
    const nextRewards = customer.total_rewards - 1;
    db.run('UPDATE customers SET total_rewards = ? WHERE id = ?', [nextRewards, customer.id], (uErr) => {
      if (uErr) return res.status(500).json({ error: 'تعذر صرف الهدية' });
      db.run(
        'INSERT INTO transactions (customer_id, staff_id, type, amount, stamps_delta) VALUES (?, ?, ?, ?, ?)',
        [customer.id, staff_id || null, 'redeem', 0, 0]
      );
      db.get('SELECT * FROM customers WHERE id = ?', [customer.id], (gErr, updated) => {
        res.json({ customer: updated, message: 'تم صرف الهدية للعميل بنجاح' });
      });
    });
  });
});

app.get('/api/admin/stats', (req, res) => {
  const role = (req.query.role || '').trim();
  if (role !== 'admin') {
    return res.status(403).json({ error: 'غير مصرح للموظف بالاطلاع على بيانات الإدارة' });
  }

  db.get('SELECT COUNT(*) AS customers_count, COALESCE(SUM(total_stamps), 0) AS active_stamps, COALESCE(SUM(total_rewards), 0) AS available_rewards FROM customers', (e1, summary) => {
    if (e1) return res.status(500).json({ error: 'تعذر تحميل الإحصائيات' });
    db.get("SELECT COALESCE(SUM(amount), 0) AS total_sales, COUNT(*) AS total_ops FROM transactions WHERE type = 'stamp'", (e2, sales) => {
      if (e2) return res.status(500).json({ error: 'تعذر تحميل المبيعات' });
      db.all('SELECT id, full_name, email, phone, qr_token, total_stamps, total_rewards, created_at FROM customers ORDER BY id DESC', (e3, customers) => {
        if (e3) return res.status(500).json({ error: 'تعذر تحميل قائمة العملاء' });
        res.json({
          summary: {
            ...summary,
            total_sales: sales ? sales.total_sales : 0,
            total_ops: sales ? sales.total_ops : 0
          },
          customers: customers || []
        });
      });
    });
  });
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});
