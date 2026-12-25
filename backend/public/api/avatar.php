<?php
/**
 * Send the browser to the student picture on the school picture server.
 * GET /api/avatar.php?username=<username>
 *
 * The picture bytes never pass through PHP. The 302 can be cached by the
 * browser, and the browser caches the school image itself so it loads fast.
 */
declare(strict_types=1);
require __DIR__ . '/../../src/bootstrap.php';

require_method('GET');

$username = $_GET['username'] ?? '';
if (!is_string($username) || !student_username_is_valid($username)) {
    throw new ApiException('Picture not found.', 404);
}

$stmt = $conn->prepare('SELECT picture_ext FROM customers WHERE username = ? LIMIT 1');
$stmt->bind_param('s', $username);
$stmt->execute();
$row = $stmt->get_result()->fetch_assoc();
$stmt->close();

$ext = is_array($row) ? (string) ($row['picture_ext'] ?? '') : '';
if ($ext === '') {
    throw new ApiException('Picture not found.', 404);
}

header('Cache-Control: public, max-age=86400');
header('Location: ' . student_picture_url($username, $ext), true, 302);
exit;
