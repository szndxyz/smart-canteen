<?php
/**
 * New customer registration (username only).
 *
 * A normal customer account has only a school username / student number — the
 * school has no passwords, and there is no full name or student id field. The
 * username is verified first against the school picture server; if no picture
 * can be fetched the username is rejected as not real. Successful registration
 * signs the customer in immediately. Signing in through login.php also creates
 * the account on first use.
 */
declare(strict_types=1);
require __DIR__ . '/../../../src/bootstrap.php';

require_method('POST');
require_csrf();

$body = json_body();
$username = body_string($body, 'username', 3, 50);

if (!student_username_is_valid($username)) {
    throw new ApiException(
        'Username must be 3–50 characters using letters, numbers, dots, underscores or hyphens.',
        422
    );
}

// Check the school picture first: no picture -> username is not real.
$picture = require_student_picture($username, 422);

$stmt = $conn->prepare('SELECT id FROM customers WHERE username = ? LIMIT 1');
$stmt->bind_param('s', $username);
$stmt->execute();
if ($stmt->get_result()->fetch_assoc()) {
    $stmt->close();
    throw new ApiException('That username already has a canteen account. Sign in instead.', 409);
}
$stmt->close();

$ext = (string) $picture['ext'];
$stmt = $conn->prepare("INSERT INTO customers (username, password_hash, picture_ext) VALUES (?, '', ?)");
$stmt->bind_param('ss', $username, $ext);

try {
    $stmt->execute();
} catch (mysqli_sql_exception $e) {
    if ((int) $e->getCode() === 1062) {
        throw new ApiException('That username already has a canteen account. Sign in instead.', 409);
    }
    throw $e;
}
$id = (int) $conn->insert_id;
$stmt->close();

$user = ['id' => $id, 'role' => 'customer', 'username' => $username, 'name' => $username];
login_session($user);
json_response(201, ['user' => public_user($_SESSION['user'])]);
