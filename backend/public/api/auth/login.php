<?php
/**
 * Role-based login. Replaces the plaintext lookups in SuryaVamsi's
 * admin_login.php / emp_login.php / customer_login.php with one prepared,
 * password_hash-verified endpoint.
 *
 * Normal customers are identified by username only. Before their account is
 * touched, the username is checked against the school picture server
 * (mukschool.com/ckstudent/fileupload/<username>.<ext>) — no picture means
 * the username is not a real student username. Employees and admins keep
 * their full-name accounts and are not picture-checked.
 */
declare(strict_types=1);
require __DIR__ . '/../../../src/bootstrap.php';

require_method('POST');
require_csrf();

$body = json_body();
$role = $body['role'] ?? 'customer';
$username = body_string($body, 'username', 1, 50);
$password = $body['password'] ?? null;

if (!is_string($role) || !in_array($role, ['customer', 'employee', 'admin'], true)) {
    throw new ApiException('Unknown account role.', 422);
}
if (!is_string($password) || $password === '') {
    throw new ApiException('Password is required.', 422);
}

$picture = null;
if ($role === 'customer') {
    if (!student_username_is_valid($username)) {
        throw new ApiException('That username is not a real student username.', 401);
    }
    // Check the school picture first: fails when no picture can be fetched.
    $picture = require_student_picture($username, 401);
}

if ($role === 'customer') {
    $stmt = $conn->prepare('SELECT id, username, password_hash FROM customers WHERE username = ? LIMIT 1');
} else {
    $stmt = $conn->prepare('SELECT id, username, password_hash, full_name FROM ' . ($role === 'admin' ? 'admins' : 'employees') . ' WHERE username = ? LIMIT 1');
}
$stmt->bind_param('s', $username);
$stmt->execute();
$row = $stmt->get_result()->fetch_assoc();
$stmt->close();

if (!$row || !password_verify($password, (string) $row['password_hash'])) {
    throw new ApiException('Invalid username or password.', 401);
}

if ($role === 'customer') {
    $name = (string) $row['username'];
    // Remember which extension the school server served so /api/avatar.php
    // can fetch the picture again later (and refresh cache on every login).
    $ext = (string) $picture['ext'];
    $update = $conn->prepare('UPDATE customers SET picture_ext = ? WHERE id = ?');
    $customerId = (int) $row['id'];
    $update->bind_param('si', $ext, $customerId);
    $update->execute();
    $update->close();
} else {
    $name = (string) $row['full_name'];
}

$user = [
    'id' => (int) $row['id'],
    'role' => $role,
    'username' => (string) $row['username'],
    'name' => $name,
];

login_session($user);
json_response(200, ['user' => public_user($_SESSION['user'])]);
