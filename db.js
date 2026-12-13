const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const dbPath = path.join(__dirname, 'loyalty.db');
const db = new sqlite3.Database(dbPath);

db.serialize(() => {
  db.run(`CREATE TABLE IF NOT EXISTS customers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    full_name TEXT NOT NULL,
    email TEXT,
    phone TEXT NOT NULL UNIQUE,
    qr_token TEXT NOT NULL UNIQUE,
    total_stamps INTEGER DEFAULT 0,
    total_rewards INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS staff (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    username TEXT NOT NULL UNIQUE,
    password TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'staff',
    branch TEXT DEFAULT 'الفرع الرئيسي'
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_id INTEGER NOT NULL,
    staff_id INTEGER,
    type TEXT NOT NULL,
    amount REAL DEFAULT 0,
    stamps_delta INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (customer_id) REFERENCES customers(id)
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  )`);

  db.run(`INSERT OR IGNORE INTO staff (name, username, password, role, branch)
          VALUES ('مدير معرض كرم أبو مينا', 'admin', '1234', 'admin', 'الفرع الرئيسي')`);

  db.run(`INSERT OR IGNORE INTO staff (name, username, password, role, branch)
          VALUES ('كاشير المعرض', 'cashier', '1111', 'staff', 'الفرع الرئيسي')`);

  db.run(`INSERT OR IGNORE INTO settings (key, value) VALUES ('store_lat', '31.2001')`);
  db.run(`INSERT OR IGNORE INTO settings (key, value) VALUES ('store_lng', '29.9187')`);
  db.run(`INSERT OR IGNORE INTO settings (key, value) VALUES ('geofence_meters', '100')`);
  db.run(`INSERT OR IGNORE INTO settings (key, value) VALUES ('stamps_goal', '4')`);
});

module.exports = db;
