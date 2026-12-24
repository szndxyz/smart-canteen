<?php
/**
 * Order history:
 *   - customers see only their own orders (profile sheet)
 *   - employees and admins see the whole canteen queue (staff portal)
 */
declare(strict_types=1);
require __DIR__ . '/../../../src/bootstrap.php';

require_method('GET');
$user = require_user();

$rawLimit = $_GET['limit'] ?? '50';
$limit = filter_var($rawLimit, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1, 'max_range' => 100]]);
if ($limit === false) {
    throw new ApiException('Limit must be between 1 and 100.', 422);
}

$status = $_GET['status'] ?? '';
$allowedStatuses = ['pending', 'preparing', 'ready', 'completed', 'cancelled'];
if ($status !== '' && (!is_string($status) || !in_array($status, $allowedStatuses, true))) {
    throw new ApiException('Unknown order status filter.', 422);
}

$where = [];
$types = '';
$params = [];

if ($user['role'] === 'customer') {
    $where[] = 'o.customer_id = ?';
    $types .= 'i';
    $params[] = (int) $user['id'];
} elseif (!in_array($user['role'], ['employee', 'admin'], true)) {
    throw new ApiException('You do not have permission to do that.', 403);
}

if ($status !== '') {
    $where[] = 'o.status = ?';
    $types .= 's';
    $params[] = $status;
}

$sql = order_select_sql();
if ($where !== []) {
    $sql .= ' WHERE ' . implode(' AND ', $where);
}
$sql .= ' ORDER BY o.created_at DESC, o.id DESC LIMIT ?';
$types .= 'i';
$params[] = (int) $limit;

$stmt = $conn->prepare($sql);
$stmt->bind_param($types, ...$params);
$stmt->execute();
$result = $stmt->get_result();

$rows = [];
while ($row = $result->fetch_assoc()) {
    $rows[] = $row;
}
$stmt->close();

json_response(200, ['orders' => hydrate_orders($conn, $rows)]);
