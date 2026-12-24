<?php
/**
 * Serve the student picture fetched from the school picture server.
 * GET /api/avatar.php?username=<username>
 *
 * The image comes from the local cache filled by login/register verification;
 * if the cache is missing, the stored remote extension is fetched again.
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

$picture = student_picture_cache_load($username, $ext);
if ($picture === null) {
    $picture = student_picture_fetch_remote($username, [$ext]);
    if ($picture === null) {
        throw new ApiException('Picture not found.', 404);
    }
    student_picture_cache_store($username, $picture);
}

header('Content-Type: ' . $picture['mime']);
header('Content-Length: ' . strlen($picture['bytes']));
header('Cache-Control: private, max-age=300');
header('X-Content-Type-Options: nosniff');
echo $picture['bytes'];
