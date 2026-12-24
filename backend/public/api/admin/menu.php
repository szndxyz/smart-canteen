<?php
/**
 * Admin: toggle whether a menu item is available for ordering.
 */
declare(strict_types=1);
require __DIR__ . '/../../../src/bootstrap.php';

require_method('POST');
require_csrf();
require_role('admin');

$body = json_body();
$itemId = body_string($body, 'itemId', 1, 40);
$available = $body['available'] ?? null;

if (!is_bool($available)) {
    throw new ApiException('Available must be true or false.', 422);
}

$stmt = $conn->prepare('SELECT id, name FROM menu_items WHERE id = ? LIMIT 1');
$stmt->bind_param('s', $itemId);
$stmt->execute();
$row = $stmt->get_result()->fetch_assoc();
$stmt->close();

if (!$row) {
    throw new ApiException('Menu item not found.', 404);
}

$flag = $available ? 1 : 0;
$stmt = $conn->prepare('UPDATE menu_items SET is_available = ? WHERE id = ?');
$stmt->bind_param('is', $flag, $itemId);
$stmt->execute();
$stmt->close();

json_response(200, [
    'item' => [
        'id' => (string) $row['id'],
        'name' => (string) $row['name'],
        'available' => $available,
    ],
]);
