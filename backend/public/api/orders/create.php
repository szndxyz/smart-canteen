<?php
/**
 * Place an order.
 *
 * This is the production version of SuryaVamsi's PHP/bill_logic.php:
 * the server (never the browser) prices every line from the database, writes
 * an immutable bill row, and now also creates a normalized order that the
 * canteen staff portal can process.
 */
declare(strict_types=1);
require __DIR__ . '/../../../src/bootstrap.php';

require_method('POST');
require_csrf();

$user = require_role('customer');
$body = json_body();
$rawLines = $body['items'] ?? null;

if (!is_array($rawLines) || count($rawLines) === 0) {
    throw new ApiException('Your cart is empty.', 422);
}
if (count($rawLines) > 40) {
    throw new ApiException('That is too many items for one order.', 422);
}

// Load the authoritative catalog.
$menu = [];
$result = $conn->query('SELECT id, name, price, is_available FROM menu_items');
while ($row = $result->fetch_assoc()) {
    $menu[(string) $row['id']] = [
        'name' => (string) $row['name'],
        'price' => (float) $row['price'],
        'available' => (bool) $row['is_available'],
    ];
}

$addons = [];
$result = $conn->query('SELECT id, name, price, is_available FROM addons');
while ($row = $result->fetch_assoc()) {
    $addons[(string) $row['id']] = [
        'name' => (string) $row['name'],
        'price' => (float) $row['price'],
        'available' => (bool) $row['is_available'],
    ];
}

$prepared = [];
$total = 0.0;

foreach ($rawLines as $raw) {
    if (!is_array($raw)) {
        throw new ApiException('Each cart line must be an object.', 422);
    }

    $itemId = $raw['itemId'] ?? null;
    if (!is_string($itemId) || !isset($menu[$itemId])) {
        throw new ApiException('One of the items is no longer on the menu.', 422);
    }
    if (!$menu[$itemId]['available']) {
        throw new ApiException($menu[$itemId]['name'] . ' is sold out right now.', 409);
    }

    // JSON numbers only: "2", 1.5 and out-of-range values are all rejected.
    $qty = $raw['qty'] ?? null;
    if (!is_int($qty) || $qty < 1 || $qty > 99) {
        throw new ApiException('Each quantity must be a whole number from 1 to 99.', 422);
    }

    $rawAddons = $raw['addons'] ?? [];
    if (!is_array($rawAddons)) {
        throw new ApiException('Add-ons must be a list.', 422);
    }

    $seen = [];
    $lineAddons = [];
    $addonsPrice = 0.0;
    foreach ($rawAddons as $addonId) {
        if (!is_string($addonId) || !isset($addons[$addonId])) {
            throw new ApiException('One of the add-ons is no longer available.', 422);
        }
        if (isset($seen[$addonId])) {
            continue;
        }
        $seen[$addonId] = true;
        if (!$addons[$addonId]['available']) {
            throw new ApiException($addons[$addonId]['name'] . ' is currently unavailable.', 409);
        }
        $lineAddons[] = [
            'id' => $addonId,
            'name' => $addons[$addonId]['name'],
            'price' => $addons[$addonId]['price'],
        ];
        $addonsPrice += $addons[$addonId]['price'];
    }

    $qty = (int) $qty;
    $addonsPrice = round($addonsPrice, 2);
    $unitPrice = $menu[$itemId]['price'];
    $lineTotal = round($unitPrice * $qty + $addonsPrice, 3);
    $total += $lineTotal;

    $prepared[] = [
        'itemId' => $itemId,
        'name' => $menu[$itemId]['name'],
        'unitPrice' => $unitPrice,
        'qty' => $qty,
        'addons' => $lineAddons,
        'addonsPrice' => $addonsPrice,
        'lineTotal' => $lineTotal,
    ];
}

$total = round($total, 3);
$customerName = (string) $user['name'];
$customerId = (int) $user['id'];
$orderCode = 'SC-' . gmdate('Ymd') . '-' . strtoupper(bin2hex(random_bytes(3)));

$conn->begin_transaction();
try {
    $orderStmt = $conn->prepare(
        "INSERT INTO orders (order_code, customer_id, status, total_amount)
         VALUES (?, ?, 'pending', ?)"
    );
    $orderStmt->bind_param('sid', $orderCode, $customerId, $total);
    $orderStmt->execute();
    $orderId = (int) $conn->insert_id;
    $orderStmt->close();

    $lineStmt = $conn->prepare(
        'INSERT INTO order_items
           (order_id, item_id, item_name, unit_price, qty, addons_json, addons_price, line_total)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    );
    foreach ($prepared as $line) {
        $addonJson = json_encode($line['addons'], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
        $lineStmt->bind_param(
            'issdisdd',
            $orderId,
            $line['itemId'],
            $line['name'],
            $line['unitPrice'],
            $line['qty'],
            $addonJson,
            $line['addonsPrice'],
            $line['lineTotal']
        );
        $lineStmt->execute();
    }
    $lineStmt->close();

    // SuryaVamsi's billing ledger: one bill per placed order.
    $billItems = json_encode($prepared, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    $billStmt = $conn->prepare(
        'INSERT INTO bills (order_id, customer_name, items, total_amount) VALUES (?, ?, ?, ?)'
    );
    $billStmt->bind_param('issd', $orderId, $customerName, $billItems, $total);
    $billStmt->execute();
    $billStmt->close();

    $conn->commit();
} catch (Throwable $e) {
    $conn->rollback();
    throw $e;
}

$order = fetch_order($conn, $orderId);
if ($order === null) {
    throw new RuntimeException('Order was created but could not be reloaded.');
}

json_response(201, ['order' => $order]);
