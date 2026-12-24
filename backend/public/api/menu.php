<?php
/**
 * Public menu + add-ons catalog.
 * Prices and availability are owned by the database; the frontend only owns
 * the Figma image geometry for the add-on cards.
 */
declare(strict_types=1);
require __DIR__ . '/../../src/bootstrap.php';

require_method('GET');

$items = [];
$result = $conn->query(
    'SELECT id, name, price, image, is_available, sort_order
     FROM menu_items
     ORDER BY sort_order ASC, id ASC'
);
while ($row = $result->fetch_assoc()) {
    $items[] = [
        'id' => (string) $row['id'],
        'name' => (string) $row['name'],
        'price' => (float) $row['price'],
        'image' => (string) $row['image'],
        'available' => (bool) $row['is_available'],
        'sortOrder' => (int) $row['sort_order'],
    ];
}

$addons = [];
$result = $conn->query(
    "SELECT id, name, price, kind, is_available, sort_order
     FROM addons
     ORDER BY FIELD(kind, 'topping', 'side'), sort_order ASC, id ASC"
);
while ($row = $result->fetch_assoc()) {
    $addons[] = [
        'id' => (string) $row['id'],
        'name' => (string) $row['name'],
        'price' => (float) $row['price'],
        'kind' => (string) $row['kind'],
        'available' => (bool) $row['is_available'],
        'sortOrder' => (int) $row['sort_order'],
    ];
}

json_response(200, ['items' => $items, 'addons' => $addons]);
