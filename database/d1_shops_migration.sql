-- Smart Canteen — additive migration: shop products + per-shop add-ons.
--
-- Keeps existing tables and data (no drops). Use this on a database that was
-- created before the shop detail page existed:
--   bunx wrangler d1 execute smart-canteen-db --remote --file=database/d1_shops_migration.sql
-- Fresh installs get the same tables and rows from database/d1_schema.sql.

CREATE TABLE IF NOT EXISTS shop_products (
  id TEXT PRIMARY KEY,
  shop_id TEXT NOT NULL REFERENCES menu_items (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  price REAL NOT NULL,
  image TEXT NOT NULL,
  is_available INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_shop_products_shop ON shop_products (shop_id);

CREATE TABLE IF NOT EXISTS shop_addons (
  shop_id TEXT NOT NULL REFERENCES menu_items (id) ON DELETE CASCADE,
  addon_id TEXT NOT NULL REFERENCES addons (id) ON DELETE CASCADE,
  PRIMARY KEY (shop_id, addon_id)
);

DELETE FROM shop_addons;
DELETE FROM shop_products;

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
