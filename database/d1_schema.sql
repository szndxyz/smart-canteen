-- Smart Canteen — Cloudflare D1 (SQLite) schema + seed data for the Workers backend.
--
-- Apply with:
--   bunx wrangler d1 execute smart-canteen-db --local  --file=database/d1_schema.sql
--   bunx wrangler d1 execute smart-canteen-db --remote --file=database/d1_schema.sql
--
-- WARNING: this file drops and recreates every table.
-- Prices keep the same three-decimal values as database/schema.sql (8.245, 3.5, ...).
-- Timestamps are UTC ISO-8601 text ('YYYY-MM-DDTHH:MM:SSZ'), matching the API output.

DROP TABLE IF EXISTS sessions;
DROP TABLE IF EXISTS bills;
DROP TABLE IF EXISTS order_items;
DROP TABLE IF EXISTS orders;
DROP TABLE IF EXISTS addons;
DROP TABLE IF EXISTS menu_items;
DROP TABLE IF EXISTS customers;
DROP TABLE IF EXISTS employees;
DROP TABLE IF EXISTS admins;

-- Staff accounts. Passwords are PBKDF2-SHA256 hashes (the Workers runtime has no
-- bcrypt); seed logins: ravi / employee123 and sumintra / sumintrakraisin.
CREATE TABLE admins (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE employees (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

-- Normal customers have ONLY a username / student number (no password).
-- picture_ext records which picture format was found on the school picture host
-- when they signed in.
CREATE TABLE customers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  picture_ext TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE menu_items (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  price REAL NOT NULL,
  image TEXT NOT NULL,
  is_available INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE addons (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  price REAL NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('topping', 'side')),
  is_available INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_code TEXT NOT NULL UNIQUE,
  customer_id INTEGER NOT NULL REFERENCES customers (id),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'preparing', 'ready', 'completed', 'cancelled')),
  total_amount REAL NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_orders_customer ON orders (customer_id);
CREATE INDEX idx_orders_status ON orders (status);

CREATE TABLE order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
  item_id TEXT NOT NULL,
  item_name TEXT NOT NULL,
  unit_price REAL NOT NULL,
  qty INTEGER NOT NULL,
  addons_json TEXT NOT NULL,
  addons_price REAL NOT NULL DEFAULT 0,
  line_total REAL NOT NULL
);
CREATE INDEX idx_order_items_order ON order_items (order_id);

-- Billing ledger: one immutable bill row per placed order.
CREATE TABLE bills (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER REFERENCES orders (id) ON DELETE SET NULL,
  customer_name TEXT NOT NULL,
  items TEXT NOT NULL,
  total_amount REAL NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX idx_bills_order ON bills (order_id);

-- Server-side sessions (replaces PHP sessions). One row per CANTEEN_SESSID cookie.
CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  user_json TEXT,
  csrf_token TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX idx_sessions_expires ON sessions (expires_at);

-- Seed data: staff accounts + menu + add-ons. Customers are not seeded.
INSERT INTO employees (username, password_hash, full_name) VALUES
  ('ravi', 'pbkdf2-sha256$100000$243765ab537ba54fdfee2db42bf64e5e$ac01a142df961e5272f9b9abc9df92accc6609120394326e3ffe271b5fe98e5c', 'Ravi Kumar');

INSERT INTO admins (username, password_hash, full_name) VALUES
  ('sumintra', 'pbkdf2-sha256$100000$efced2dd8e8dd456a09b1deb8e0870a0$7798022212a9396eb309c7b390dd662e284c9d347a7fdd36e10b1f4554226799', 'Sumintra');

-- Start page shops: 10 stalls, including 2 drinks, 2 snacks and 1 fruit.
INSERT INTO menu_items (id, name, price, image, is_available, sort_order) VALUES
  ('sip-station',   'Sip Station',    2.5,   '/figma/shops/sip-station.svg',   1, 1),
  ('bubble-bay',    'Bubble Bay',     4.5,   '/figma/shops/bubble-bay.svg',    1, 2),
  ('crunch-corner', 'Crunch Corner',  3.0,   '/figma/shops/crunch-corner.svg', 1, 3),
  ('snack-shack',   'Snack Shack',    3.5,   '/figma/shops/snack-shack.svg',   1, 4),
  ('fresh-fruit',   'Fresh Fruit Bar', 2.0,  '/figma/shops/fresh-fruit.svg',   1, 5),
  ('burger-hub',    'Burger Hub',     8.245, '/figma/shops/burger-hub.svg',    1, 6),
  ('noodle-nest',   'Noodle Nest',    6.5,   '/figma/shops/noodle-nest.svg',   1, 7),
  ('rice-bowl',     'Rice Bowl',      5.5,   '/figma/shops/rice-bowl.svg',     1, 8),
  ('sweet-spoon',   'Sweet Spoon',    3.25,  '/figma/shops/sweet-spoon.svg',   1, 9),
  ('bakery-basket', 'Bakery Basket',  2.75,  '/figma/shops/bakery-basket.svg', 1, 10);

INSERT INTO addons (id, name, price, kind, is_available, sort_order) VALUES
  ('tomato',      'Tomato',     0.5, 'topping', 1, 1),
  ('onions',      'Onions',     0.5, 'topping', 1, 2),
  ('pickles',     'Pickles',    0.5, 'topping', 1, 3),
  ('bacons',      'Bacons',     0.5, 'topping', 1, 4),
  ('cheese',      'Cheese',     0.5, 'topping', 1, 5),
  ('mushroom',    'Mushroom',   0.5, 'topping', 1, 6),
  ('avocado',     'Avocado',    0.5, 'topping', 1, 7),
  ('fries',       'Fries',      1.0, 'side',    1, 1),
  ('coleslaw',    'Coleslaw',   1.0, 'side',    1, 2),
  ('salad',       'Salad',      1.0, 'side',    1, 3),
  ('onion',       'Onion',      1.0, 'side',    1, 4),
  ('mozzarella',  'Mozzarella', 1.0, 'side',    1, 5);
