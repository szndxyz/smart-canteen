<?php
/**
 * Order read helpers shared by customer and staff endpoints.
 */
declare(strict_types=1);

/** @return array<string, list<string>> */
function order_next_statuses(): array
{
    return [
        'pending' => ['preparing', 'cancelled'],
        'preparing' => ['ready', 'cancelled'],
        'ready' => ['completed', 'cancelled'],
        'completed' => [],
        'cancelled' => [],
    ];
}

function iso_time(string $mysqlDatetime): string
{
    return (new DateTimeImmutable($mysqlDatetime, new DateTimeZone('UTC')))->format('Y-m-d\TH:i:s\Z');
}

/**
 * Turn order rows (joined with customers.username) into API order objects,
 * loading their lines in one extra query. Customer accounts only have a
 * username, so customer_name and customer_username are both that username.
 *
 * @param list<array<string, mixed>> $rows
 * @return list<array<string, mixed>>
 */
function hydrate_orders(mysqli $conn, array $rows): array
{
    if ($rows === []) {
        return [];
    }

    $ids = array_map(static fn (array $r): int => (int) $r['id'], $rows);
    $placeholders = implode(',', array_fill(0, count($ids), '?'));

    $stmt = $conn->prepare(
        "SELECT order_id, item_id, item_name, unit_price, qty, addons_json, addons_price, line_total
         FROM order_items
         WHERE order_id IN ($placeholders)
         ORDER BY id ASC"
    );
    $stmt->bind_param(str_repeat('i', count($ids)), ...$ids);
    $stmt->execute();
    $linesByOrder = [];
    $result = $stmt->get_result();
    while ($line = $result->fetch_assoc()) {
        $orderId = (int) $line['order_id'];
        $addons = json_decode((string) $line['addons_json'], true);
        $linesByOrder[$orderId][] = [
            'itemId' => (string) $line['item_id'],
            'name' => (string) $line['item_name'],
            'unitPrice' => (float) $line['unit_price'],
            'qty' => (int) $line['qty'],
            'addons' => is_array($addons) ? $addons : [],
            'addonsPrice' => (float) $line['addons_price'],
            'lineTotal' => (float) $line['line_total'],
        ];
    }
    $stmt->close();

    $orders = [];
    foreach ($rows as $row) {
        $id = (int) $row['id'];
        $orders[] = [
            'id' => $id,
            'code' => (string) $row['order_code'],
            'status' => (string) $row['status'],
            'total' => (float) $row['total_amount'],
            'createdAt' => iso_time((string) $row['created_at']),
            'updatedAt' => iso_time((string) $row['updated_at']),
            'customerName' => (string) ($row['customer_name'] ?? ''),
            'customerUsername' => (string) ($row['customer_username'] ?? ''),
            'items' => $linesByOrder[$id] ?? [],
        ];
    }
    return $orders;
}

function order_select_sql(): string
{
    return "SELECT o.id, o.order_code, o.status, o.total_amount, o.created_at, o.updated_at,
                   c.username AS customer_name, c.username AS customer_username
            FROM orders o
            JOIN customers c ON c.id = o.customer_id";
}

function fetch_order(mysqli $conn, int $orderId): ?array
{
    $stmt = $conn->prepare(order_select_sql() . ' WHERE o.id = ? LIMIT 1');
    $stmt->bind_param('i', $orderId);
    $stmt->execute();
    $row = $stmt->get_result()->fetch_assoc();
    $stmt->close();

    if (!$row) {
        return null;
    }
    return hydrate_orders($conn, [$row])[0];
}
