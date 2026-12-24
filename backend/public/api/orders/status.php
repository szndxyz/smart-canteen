<?php
/**
 * Move an order through the kitchen workflow.
 * pending -> preparing -> ready -> completed (or cancelled before completion)
 * Available to employees and admins.
 */
declare(strict_types=1);
require __DIR__ . '/../../../src/bootstrap.php';

require_method('POST');
require_csrf();
require_role('employee', 'admin');

$body = json_body();
$orderId = filter_var($body['orderId'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
$newStatus = $body['status'] ?? null;
$allowedStatuses = ['pending', 'preparing', 'ready', 'completed', 'cancelled'];

if ($orderId === false) {
    throw new ApiException('A valid order id is required.', 422);
}
if (!is_string($newStatus) || !in_array($newStatus, $allowedStatuses, true)) {
    throw new ApiException('Unknown order status.', 422);
}

$transitions = order_next_statuses();

$conn->begin_transaction();
try {
    $stmt = $conn->prepare('SELECT status FROM orders WHERE id = ? FOR UPDATE');
    $stmt->bind_param('i', $orderId);
    $stmt->execute();
    $row = $stmt->get_result()->fetch_assoc();
    $stmt->close();

    if (!$row) {
        throw new ApiException('Order not found.', 404);
    }

    $current = (string) $row['status'];
    if ($current !== $newStatus) {
        if (!in_array($newStatus, $transitions[$current] ?? [], true)) {
            throw new ApiException("An order cannot move from {$current} to {$newStatus}.", 409);
        }
        $update = $conn->prepare('UPDATE orders SET status = ? WHERE id = ?');
        $update->bind_param('si', $newStatus, $orderId);
        $update->execute();
        $update->close();
    }

    $conn->commit();
} catch (Throwable $e) {
    $conn->rollback();
    throw $e;
}

$order = fetch_order($conn, (int) $orderId);
if ($order === null) {
    throw new RuntimeException('Order was updated but could not be reloaded.');
}

json_response(200, ['order' => $order]);
