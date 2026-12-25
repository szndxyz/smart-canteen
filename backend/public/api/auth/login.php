<?php
/**
 * Role-based login.
 *
 * Students (customers) have only a school username / student number: the
 * school has no passwords. Before the account is touched, the username is
 * checked against the school picture server
 * (mukschool.com/ckstudent/fileupload/<username>.<ext>) — no picture means
 * the username is not a real student username. The canteen account is created
 * on first sign-in.
 *
 * Employees and admins keep their full-name accounts and username + password.
 */
declare(strict_types=1);
require __DIR__ . '/../../../src/bootstrap.php';

require_method('POST');
require_csrf();

$body = json_body();
$role = $body['role'] ?? 'customer';
$username = body_string($body, 'username', 1, 50);

if (!is_string($role) || !in_array($role, ['customer', 'employee', 'admin'], true)) {
    throw new ApiException('Unknown account role.', 422);
}

if ($role === 'customer') {
    if (!student_username_is_valid($username)) {
        throw new ApiException('That username is not a real student username.', 401);
    }
    // Check the school picture first: fails when no picture can be fetched.
    $picture = require_student_picture($username, 401);
    $ext = (string) $picture['ext'];

    $stmt = $conn->prepare('SELECT id, username FROM customers WHERE username = ? LIMIT 1');
    $stmt->bind_param('s', $username);
    $stmt->execute();
    $row = $stmt->get_result()->fetch_assoc();
    $stmt->close();

    if ($row) {
        $customerId = (int) $row['id'];
        $name = (string) $row['username'];
        // Remember which extension the school server served for /api/avatar.php.
        $update = $conn->prepare('UPDATE customers SET picture_ext = ? WHERE id = ?');
        $update->bind_param('si', $ext, $customerId);
        $update->execute();
        $update->close();
    } else {
        // First sign-in creates the student account (no password exists).
        $insert = $conn->prepare("INSERT INTO customers (username, password_hash, picture_ext) VALUES (?, '', ?)");
        $insert->bind_param('ss', $username, $ext);
        try {
            $insert->execute();
            $customerId = (int) $conn->insert_id;
        } catch (mysqli_sql_exception $e) {
            if ((int) $e->getCode() !== 1062) {
                throw $e;
            }
            $customerId = 0;
        }
        $insert->close();
        if ($customerId === 0) {
            $lookup = $conn->prepare('SELECT id FROM customers WHERE username = ? LIMIT 1');
            $lookup->bind_param('s', $username);
            $lookup->execute();
            $found = $lookup->get_result()->fetch_assoc();
            $lookup->close();
            $customerId = (int) ($found['id'] ?? 0);
        }
        $name = $username;
    }

    login_session([
        'id' => $customerId,
        'role' => 'customer',
        'username' => $username,
        'name' => $name,
    ]);
    json_response(200, ['user' => public_user($_SESSION['user'])]);
}

$password = $body['password'] ?? null;
if (!is_string($password) || $password === '') {
    throw new ApiException('Password is required.', 422);
}

$stmt = $conn->prepare('SELECT id, username, password_hash, full_name FROM ' . ($role === 'admin' ? 'admins' : 'employees') . ' WHERE username = ? LIMIT 1');
$stmt->bind_param('s', $username);
$stmt->execute();
$row = $stmt->get_result()->fetch_assoc();
$stmt->close();

if (!$row || !password_verify($password, (string) $row['password_hash'])) {
    throw new ApiException('Invalid username or password.', 401);
}

$user = [
    'id' => (int) $row['id'],
    'role' => $role,
    'username' => (string) $row['username'],
    'name' => (string) $row['full_name'],
];

login_session($user);
json_response(200, ['user' => public_user($_SESSION['user'])]);
