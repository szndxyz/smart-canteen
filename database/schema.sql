-- Smart Canteen — unified database
-- Backend lineage: SuryaVamsi-P/Smart-Canteen-Management-Platform (admins, employees, customers, bills)
-- Extended with normalized menu, add-ons, orders and order lines so the szndxyz frontend
-- can run against a real PHP/MySQL backend.
--
-- MySQL / MariaDB 10.4+ (XAMPP). Import with:
--   mysql -u root < database/schema.sql
--
-- WARNING: this file drops and recreates the tables in `canteen_db`.

CREATE DATABASE IF NOT EXISTS `canteen_db`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `canteen_db`;

SET FOREIGN_KEY_CHECKS = 0;
DROP TABLE IF EXISTS `bills`;
DROP TABLE IF EXISTS `order_items`;
DROP TABLE IF EXISTS `orders`;
DROP TABLE IF EXISTS `addons`;
DROP TABLE IF EXISTS `menu_items`;
DROP TABLE IF EXISTS `customers`;
DROP TABLE IF EXISTS `employees`;
DROP TABLE IF EXISTS `admins`;
SET FOREIGN_KEY_CHECKS = 1;

-- ---------------------------------------------------------------------------
-- Role tables (from the SuryaVamsi backend: customers, employees, admins)
-- Passwords are stored as bcrypt hashes instead of the original plaintext.
-- ---------------------------------------------------------------------------
CREATE TABLE `admins` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `username` VARCHAR(50) NOT NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `full_name` VARCHAR(100) NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_admins_username` (`username`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `employees` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `username` VARCHAR(50) NOT NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `full_name` VARCHAR(100) NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_employees_username` (`username`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Normal customers have ONLY a username and password (no full name or
-- student id). picture_ext records which picture format was found on
-- mukschool.com/ckstudent/fileupload/<username>.<ext> when they signed in.
CREATE TABLE `customers` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `username` VARCHAR(50) NOT NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `picture_ext` VARCHAR(10) DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_customers_username` (`username`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- Menu. Slugs match the Figma image ids used by the frontend (`burger`, ...).
-- DECIMAL(10,3) keeps the source menu's three-decimal prices (8.245).
-- ---------------------------------------------------------------------------
CREATE TABLE `menu_items` (
  `id` VARCHAR(40) NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `price` DECIMAL(10,3) NOT NULL,
  `image` VARCHAR(255) NOT NULL,
  `is_available` TINYINT(1) NOT NULL DEFAULT 1,
  `sort_order` INT NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `addons` (
  `id` VARCHAR(40) NOT NULL,
  `name` VARCHAR(80) NOT NULL,
  `price` DECIMAL(10,2) NOT NULL,
  `kind` ENUM('topping','side') NOT NULL,
  `is_available` TINYINT(1) NOT NULL DEFAULT 1,
  `sort_order` INT NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- Orders + lines. Line totals use the same rule as the szndxyz cart:
--   unit_price * qty + add-on price (charged once per configured line).
-- ---------------------------------------------------------------------------
CREATE TABLE `orders` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `order_code` VARCHAR(30) NOT NULL,
  `customer_id` INT UNSIGNED NOT NULL,
  `status` ENUM('pending','preparing','ready','completed','cancelled') NOT NULL DEFAULT 'pending',
  `total_amount` DECIMAL(10,3) NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_orders_code` (`order_code`),
  KEY `idx_orders_customer` (`customer_id`),
  KEY `idx_orders_status` (`status`),
  CONSTRAINT `fk_orders_customer` FOREIGN KEY (`customer_id`) REFERENCES `customers` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `order_items` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `order_id` INT UNSIGNED NOT NULL,
  `item_id` VARCHAR(40) NOT NULL,
  `item_name` VARCHAR(120) NOT NULL,
  `unit_price` DECIMAL(10,3) NOT NULL,
  `qty` SMALLINT UNSIGNED NOT NULL,
  `addons_json` LONGTEXT NOT NULL,
  `addons_price` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `line_total` DECIMAL(10,3) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_order_items_order` (`order_id`),
  CONSTRAINT `fk_order_items_order` FOREIGN KEY (`order_id`) REFERENCES `orders` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- Billing ledger (from the SuryaVamsi backend's bills table / bill_logic.php).
-- One immutable bill row is written for every placed order.
-- ---------------------------------------------------------------------------
CREATE TABLE `bills` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `order_id` INT UNSIGNED DEFAULT NULL,
  `customer_name` VARCHAR(100) NOT NULL,
  `items` LONGTEXT NOT NULL,
  `total_amount` DECIMAL(10,3) NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_bills_order` (`order_id`),
  CONSTRAINT `fk_bills_order` FOREIGN KEY (`order_id`) REFERENCES `orders` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------------
-- Seed data
-- Demo staff logins:
--   employee  ravi      / employee123
--   admin     sumintra  / sumintrakraisin
--
-- Customers are NOT seeded: registering or signing in as a customer checks for
-- a real student picture at mukschool.com/ckstudent/fileupload/<username>.<ext>
-- and rejects usernames that have no picture there. Customers have only a
-- username and password; their picture is the one fetched from the school.
-- ---------------------------------------------------------------------------
INSERT INTO `employees` (`username`, `password_hash`, `full_name`) VALUES
  ('ravi', '$2y$10$1xxppYTI8YWoErRuKBnZ9uCuYAY.RO/rtzT7OssSDY0iCsullLroC', 'Ravi Kumar');

INSERT INTO `admins` (`username`, `password_hash`, `full_name`) VALUES
  ('sumintra', '$2y$10$YznrDPQ7rftTP0TUizUzLOreJN9uN886qJB/vXlYhgkZ7HzRIjxje', 'Sumintra');

-- Start page shops: 10 stalls, including 2 drinks, 2 snacks and 1 fruit.
INSERT INTO `menu_items` (`id`, `name`, `price`, `image`, `is_available`, `sort_order`) VALUES
  ('sip-station',   'Sip Station',    2.500, '/figma/shops/sip-station.svg',   1, 1),
  ('bubble-bay',    'Bubble Bay',     4.500, '/figma/shops/bubble-bay.svg',    1, 2),
  ('crunch-corner', 'Crunch Corner',  3.000, '/figma/shops/crunch-corner.svg', 1, 3),
  ('snack-shack',   'Snack Shack',    3.500, '/figma/shops/snack-shack.svg',   1, 4),
  ('fresh-fruit',   'Fresh Fruit Bar', 2.000, '/figma/shops/fresh-fruit.svg',  1, 5),
  ('burger-hub',    'Burger Hub',     8.245, '/figma/shops/burger-hub.svg',    1, 6),
  ('noodle-nest',   'Noodle Nest',    6.500, '/figma/shops/noodle-nest.svg',   1, 7),
  ('rice-bowl',     'Rice Bowl',      5.500, '/figma/shops/rice-bowl.svg',     1, 8),
  ('sweet-spoon',   'Sweet Spoon',    3.250, '/figma/shops/sweet-spoon.svg',   1, 9),
  ('bakery-basket', 'Bakery Basket',  2.750, '/figma/shops/bakery-basket.svg', 1, 10);

INSERT INTO `addons` (`id`, `name`, `price`, `kind`, `is_available`, `sort_order`) VALUES
  ('tomato',      'Tomato',     0.50, 'topping', 1, 1),
  ('onions',      'Onions',     0.50, 'topping', 1, 2),
  ('pickles',     'Pickles',    0.50, 'topping', 1, 3),
  ('bacons',      'Bacons',     0.50, 'topping', 1, 4),
  ('cheese',      'Cheese',     0.50, 'topping', 1, 5),
  ('mushroom',    'Mushroom',   0.50, 'topping', 1, 6),
  ('avocado',     'Avocado',    0.50, 'topping', 1, 7),
  ('fries',       'Fries',      1.00, 'side',    1, 1),
  ('coleslaw',    'Coleslaw',   1.00, 'side',    1, 2),
  ('salad',       'Salad',      1.00, 'side',    1, 3),
  ('onion',       'Onion',      1.00, 'side',    1, 4),
  ('mozzarella',  'Mozzarella', 1.00, 'side',    1, 5);
