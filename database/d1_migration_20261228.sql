-- Additive migration (2026-12-28): employee account requests, shop requests,
-- uploaded images, product side options/extras, and shop categories.
-- Keeps all existing rows (do NOT run d1_schema.sql on the remote database).
--
-- Apply with:
--   bunx wrangler d1 execute smart-canteen-db --remote --file=database/d1_migration_20261228.sql

CREATE TABLE IF NOT EXISTS media (
  id TEXT PRIMARY KEY,
  mime TEXT NOT NULL,
  data TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE IF NOT EXISTS employee_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL,
  full_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  reviewed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_employee_requests_username ON employee_requests (username);

CREATE TABLE IF NOT EXISTS shop_requests (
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
CREATE INDEX IF NOT EXISTS idx_shop_requests_employee ON shop_requests (employee_id);

CREATE TABLE IF NOT EXISTS product_options (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES shop_products (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  price REAL NOT NULL DEFAULT 0,
  kind TEXT NOT NULL CHECK (kind IN ('side', 'extra')),
  is_available INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_product_options_product ON product_options (product_id);

ALTER TABLE menu_items ADD COLUMN category TEXT;
ALTER TABLE menu_items ADD COLUMN owner_id INTEGER;

UPDATE menu_items SET category = 'Drinks'   WHERE id IN ('sip-station', 'bubble-bay') AND category IS NULL;
UPDATE menu_items SET category = 'Snacks'   WHERE id IN ('crunch-corner', 'snack-shack') AND category IS NULL;
UPDATE menu_items SET category = 'Fruit'    WHERE id IN ('fresh-fruit') AND category IS NULL;
UPDATE menu_items SET category = 'Meals'    WHERE id IN ('burger-hub', 'noodle-nest', 'rice-bowl') AND category IS NULL;
UPDATE menu_items SET category = 'Desserts' WHERE id IN ('sweet-spoon') AND category IS NULL;
UPDATE menu_items SET category = 'Bakery'   WHERE id IN ('bakery-basket') AND category IS NULL;
