<?php
/**
 * Admin overview: sales/order counters, accounts and menu availability.
 * Replaces the placeholder text in SuryaVamsi's admin_dashboard.php.
 */
declare(strict_types=1);
require __DIR__ . '/../../../src/bootstrap.php';

require_method('GET');
require_role('admin');

$row = $conn->query(
    "SELECT
        COUNT(*) AS total_orders,
        COALESCE(SUM(status IN ('pending','preparing','ready')), 0) AS active_orders,
        COALESCE(SUM(status = 'pending'), 0) AS pending_orders,
        COALESCE(SUM(status = 'completed'), 0) AS completed_orders,
        COALESCE(SUM(status = 'cancelled'), 0) AS cancelled_orders,
        COALESCE(SUM(CASE WHEN status <> 'cancelled' THEN total_amount ELSE 0 END), 0) AS revenue_total,
        COALESCE(SUM(CASE WHEN status <> 'cancelled' AND DATE(created_at) = UTC_DATE() THEN total_amount ELSE 0 END), 0) AS revenue_today,
        COALESCE(SUM(CASE WHEN status <> 'cancelled' AND DATE(created_at) = UTC_DATE() THEN 1 ELSE 0 END), 0) AS orders_today
     FROM orders"
)->fetch_assoc();

$stats = [
    'totalOrders' => (int) $row['total_orders'],
    'activeOrders' => (int) $row['active_orders'],
    'pendingOrders' => (int) $row['pending_orders'],
    'completedOrders' => (int) $row['completed_orders'],
    'cancelledOrders' => (int) $row['cancelled_orders'],
    'revenueTotal' => (float) $row['revenue_total'],
    'revenueToday' => (float) $row['revenue_today'],
    'ordersToday' => (int) $row['orders_today'],
];

$customers = [];
$result = $conn->query(
    'SELECT c.id, c.username, c.created_at, COUNT(o.id) AS order_count
     FROM customers c
     LEFT JOIN orders o ON o.customer_id = c.id
     GROUP BY c.id
     ORDER BY c.created_at ASC, c.id ASC'
);
while ($r = $result->fetch_assoc()) {
    $customers[] = [
        'id' => (int) $r['id'],
        'username' => (string) $r['username'],
        'orderCount' => (int) $r['order_count'],
        'createdAt' => iso_time((string) $r['created_at']),
    ];
}

$employees = [];
$result = $conn->query('SELECT id, username, full_name, created_at FROM employees ORDER BY id ASC');
while ($r = $result->fetch_assoc()) {
    $employees[] = [
        'id' => (int) $r['id'],
        'username' => (string) $r['username'],
        'name' => (string) $r['full_name'],
        'createdAt' => iso_time((string) $r['created_at']),
    ];
}

$admins = [];
$result = $conn->query('SELECT id, username, full_name, created_at FROM admins ORDER BY id ASC');
while ($r = $result->fetch_assoc()) {
    $admins[] = [
        'id' => (int) $r['id'],
        'username' => (string) $r['username'],
        'name' => (string) $r['full_name'],
        'createdAt' => iso_time((string) $r['created_at']),
    ];
}

$menu = [];
$result = $conn->query(
    'SELECT id, name, price, image, is_available
     FROM menu_items
     ORDER BY sort_order ASC, id ASC'
);
while ($r = $result->fetch_assoc()) {
    $menu[] = [
        'id' => (string) $r['id'],
        'name' => (string) $r['name'],
        'price' => (float) $r['price'],
        'image' => (string) $r['image'],
        'available' => (bool) $r['is_available'],
    ];
}

json_response(200, [
    'stats' => $stats,
    'users' => [
        'customers' => $customers,
        'employees' => $employees,
        'admins' => $admins,
        'counts' => [
            'customers' => count($customers),
            'employees' => count($employees),
            'admins' => count($admins),
        ],
    ],
    'menu' => $menu,
]);
