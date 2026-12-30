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
DROP TABLE IF EXISTS product_options;
DROP TABLE IF EXISTS shop_requests;
DROP TABLE IF EXISTS employee_requests;
DROP TABLE IF EXISTS media;
DROP TABLE IF EXISTS bills;
DROP TABLE IF EXISTS order_items;
DROP TABLE IF EXISTS orders;
DROP TABLE IF EXISTS shop_addons;
DROP TABLE IF EXISTS shop_products;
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
  sort_order INTEGER NOT NULL DEFAULT 0,
  category TEXT,
  owner_id INTEGER
);
CREATE INDEX idx_menu_items_sort ON menu_items (sort_order ASC, id ASC);
CREATE INDEX idx_menu_items_owner ON menu_items (owner_id);

CREATE TABLE addons (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  price REAL NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('topping', 'side')),
  is_available INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0
);

-- Products sold by each shop (a shop tile on the start page).
CREATE TABLE shop_products (
  id TEXT PRIMARY KEY,
  shop_id TEXT NOT NULL REFERENCES menu_items (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  price REAL NOT NULL,
  image TEXT NOT NULL,
  is_available INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_shop_products_shop ON shop_products (shop_id);
CREATE INDEX idx_shop_products_shop_sort ON shop_products (shop_id, sort_order ASC, id ASC);

-- Which add-ons (toppings / side options) belong to which shop.
CREATE TABLE shop_addons (
  shop_id TEXT NOT NULL REFERENCES menu_items (id) ON DELETE CASCADE,
  addon_id TEXT NOT NULL REFERENCES addons (id) ON DELETE CASCADE,
  PRIMARY KEY (shop_id, addon_id)
);
CREATE INDEX idx_shop_addons_addon ON shop_addons (addon_id);

-- Uploaded images (shop logos and food photos), stored as base64 and served
-- by /api/media.php?id=m_<hex>.
CREATE TABLE media (
  id TEXT PRIMARY KEY,
  mime TEXT NOT NULL,
  data TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

-- Employee account requests: an admin approves or rejects each one.
CREATE TABLE employee_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL,
  full_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  reviewed_at TEXT
);
CREATE INDEX idx_employee_requests_username ON employee_requests (username);
CREATE INDEX idx_employee_requests_status ON employee_requests (status, created_at DESC, id DESC);

-- Shop requests from employees: approved ones become a menu_items row.
CREATE TABLE shop_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  employee_id INTEGER NOT NULL REFERENCES employees (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  image TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected')),
  shop_id TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  reviewed_at TEXT
);
CREATE INDEX idx_shop_requests_employee ON shop_requests (employee_id);
CREATE INDEX idx_shop_requests_employee_created ON shop_requests (employee_id, created_at DESC, id DESC);

-- Side options and extras that belong to one product.
CREATE TABLE product_options (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES shop_products (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  price REAL NOT NULL DEFAULT 0,
  kind TEXT NOT NULL CHECK (kind IN ('side', 'extra')),
  is_available INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_product_options_product ON product_options (product_id);
CREATE INDEX idx_product_options_product_sort ON product_options (product_id, sort_order ASC, id ASC);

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
CREATE INDEX idx_orders_customer_created ON orders (customer_id, created_at DESC, id DESC);
CREATE INDEX idx_orders_status_created ON orders (status, created_at DESC, id DESC);
CREATE INDEX idx_orders_created ON orders (created_at DESC, id DESC);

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
INSERT INTO menu_items (id, name, price, image, is_available, sort_order, category) VALUES
  ('sip-station',   'Sip Station',    2.5,   '/figma/shops/sip-station.svg',   1, 1,  'Drinks'),
  ('bubble-bay',    'Bubble Bay',     4.5,   '/figma/shops/bubble-bay.svg',    1, 2,  'Drinks'),
  ('crunch-corner', 'Crunch Corner',  3.0,   '/figma/shops/crunch-corner.svg', 1, 3,  'Snacks'),
  ('snack-shack',   'Snack Shack',    3.5,   '/figma/shops/snack-shack.svg',   1, 4,  'Snacks'),
  ('fresh-fruit',   'Fresh Fruit Bar', 2.0,  '/figma/shops/fresh-fruit.svg',   1, 5,  'Fruit'),
  ('burger-hub',    'Burger Hub',     8.245, '/figma/shops/burger-hub.svg',    1, 6,  'Meals'),
  ('noodle-nest',   'Noodle Nest',    6.5,   '/figma/shops/noodle-nest.svg',   1, 7,  'Meals'),
  ('rice-bowl',     'Rice Bowl',      5.5,   '/figma/shops/rice-bowl.svg',     1, 8,  'Meals'),
  ('sweet-spoon',   'Sweet Spoon',    3.25,  '/figma/shops/sweet-spoon.svg',   1, 9,  'Desserts'),
  ('bakery-basket', 'Bakery Basket',  2.75,  '/figma/shops/bakery-basket.svg', 1, 10, 'Bakery');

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

-- Products each shop sells (the shop detail page lists these).
INSERT INTO shop_products (id, shop_id, name, price, image, is_available, sort_order) VALUES
  ('sip-matcha',        'sip-station',   'Iced Matcha Latte',      3.25,  '/figma/shops/sip-station.svg',   1, 1),
  ('sip-thai',          'sip-station',   'Thai Milk Tea',          2.75,  '/figma/shops/sip-station.svg',   1, 2),
  ('sip-lemon',         'sip-station',   'Honey Lemon Tea',        2.25,  '/figma/shops/sip-station.svg',   1, 3),
  ('boba-brown',        'bubble-bay',    'Brown Sugar Boba',       4.5,   '/figma/shops/bubble-bay.svg',    1, 1),
  ('boba-taro',         'bubble-bay',    'Taro Milk Tea',          4.25,  '/figma/shops/bubble-bay.svg',    1, 2),
  ('boba-strawberry',   'bubble-bay',    'Strawberry Boba',        4.75,  '/figma/shops/bubble-bay.svg',    1, 3),
  ('crunch-fries',      'crunch-corner', 'Crispy Fries',           2.5,   '/figma/fries.png',               1, 1),
  ('crunch-onion',      'crunch-corner', 'Onion Rings',            2.75,  '/figma/onion-rings.png',         1, 2),
  ('crunch-mozz',       'crunch-corner', 'Mozzarella Sticks',      3.0,   '/figma/mozzarella.png',          1, 3),
  ('snack-cheese',      'snack-shack',   'Cheese Bites',           3.0,   '/figma/cheese.png',              1, 1),
  ('snack-bacon',       'snack-shack',   'Bacon Bites',            3.5,   '/figma/bacons.png',              1, 2),
  ('snack-pickles',     'snack-shack',   'Pickle Chips',           2.75,  '/figma/pickles.png',             1, 3),
  ('fruit-salad',       'fresh-fruit',   'Garden Salad',           4.2,   '/figma/salad.png',               1, 1),
  ('fruit-avocado',     'fresh-fruit',   'Avocado Bowl',           4.5,   '/figma/avocado.png',             1, 2),
  ('fruit-tomato',      'fresh-fruit',   'Tomato Slices',          2.0,   '/figma/tomato.png',              1, 3),
  ('burger-classic',    'burger-hub',    'Classic Cheeseburger',   8.245, '/figma/burger.png',              1, 1),
  ('burger-double',     'burger-hub',    'Double Bacon Burger',    9.5,   '/figma/burger.png',              1, 2),
  ('burger-chicken',    'burger-hub',    'Crispy Chicken Burger',  7.95,  '/figma/burger.png',              1, 3),
  ('noodle-mushroom',   'noodle-nest',   'Mushroom Noodle Soup',   6.5,   '/figma/mushroom.png',            1, 1),
  ('noodle-veggie',     'noodle-nest',   'Veggie Ramen',           6.0,   '/figma/onions.png',              1, 2),
  ('noodle-avocado',    'noodle-nest',   'Avocado Cold Noodles',   6.75,  '/figma/avocado.png',             1, 3),
  ('rice-chicken',      'rice-bowl',     'Chicken Rice Bowl',      5.5,   '/figma/shops/rice-bowl.svg',     1, 1),
  ('rice-veggie',       'rice-bowl',     'Veggie Rice Bowl',       4.95,  '/figma/shops/rice-bowl.svg',     1, 2),
  ('rice-avocado',      'rice-bowl',     'Avocado Rice Bowl',      6.25,  '/figma/shops/rice-bowl.svg',     1, 3),
  ('sweet-pudding',     'sweet-spoon',   'Vanilla Pudding',        3.25,  '/figma/shops/sweet-spoon.svg',   1, 1),
  ('sweet-sorbet',      'sweet-spoon',   'Berry Sorbet',           3.5,   '/figma/shops/sweet-spoon.svg',   1, 2),
  ('sweet-mango',       'sweet-spoon',   'Sweet Mango Cup',        3.75,  '/figma/shops/sweet-spoon.svg',   1, 3),
  ('bakery-croissant',  'bakery-basket', 'Butter Croissant',       2.75,  '/figma/shops/bakery-basket.svg', 1, 1),
  ('bakery-cheese',     'bakery-basket', 'Cheese Toast',           3.0,   '/figma/cheese.png',              1, 2),
  ('bakery-focaccia',   'bakery-basket', 'Tomato Focaccia',        3.25,  '/figma/tomato.png',              1, 3);

-- Add-ons that belong to each shop (the product page shows only these).
INSERT INTO shop_addons (shop_id, addon_id) VALUES
  ('burger-hub',    'tomato'), ('burger-hub', 'onions'), ('burger-hub', 'pickles'),
  ('burger-hub',    'bacons'), ('burger-hub', 'cheese'), ('burger-hub', 'mushroom'),
  ('burger-hub',    'avocado'), ('burger-hub', 'fries'), ('burger-hub', 'coleslaw'),
  ('burger-hub',    'salad'), ('burger-hub', 'onion'), ('burger-hub', 'mozzarella'),
  ('noodle-nest',   'onions'), ('noodle-nest', 'mushroom'), ('noodle-nest', 'avocado'),
  ('noodle-nest',   'cheese'), ('noodle-nest', 'coleslaw'), ('noodle-nest', 'salad'),
  ('noodle-nest',   'onion'),
  ('rice-bowl',     'onions'), ('rice-bowl', 'tomato'), ('rice-bowl', 'avocado'),
  ('rice-bowl',     'mushroom'), ('rice-bowl', 'coleslaw'), ('rice-bowl', 'salad'),
  ('rice-bowl',     'fries'),
  ('fresh-fruit',   'tomato'), ('fresh-fruit', 'avocado'), ('fresh-fruit', 'salad'),
  ('crunch-corner', 'cheese'), ('crunch-corner', 'pickles'), ('crunch-corner', 'fries'),
  ('crunch-corner', 'onion'), ('crunch-corner', 'mozzarella'), ('crunch-corner', 'coleslaw'),
  ('snack-shack',   'pickles'), ('snack-shack', 'bacons'), ('snack-shack', 'cheese'),
  ('snack-shack',   'fries'), ('snack-shack', 'onion'), ('snack-shack', 'mozzarella'),
  ('bakery-basket', 'cheese'), ('bakery-basket', 'tomato');
