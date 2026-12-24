<?php
/**
 * Universal logout — replaces SuryaVamsi's Session Logout/logout.php.
 */
declare(strict_types=1);
require __DIR__ . '/../../../src/bootstrap.php';

require_method('POST');
require_csrf();

$_SESSION = [];
if (ini_get('session.use_cookies')) {
    $params = session_get_cookie_params();
    setcookie(session_name(), '', [
        'expires' => time() - 42000,
        'path' => $params['path'],
        'domain' => $params['domain'],
        'secure' => $params['secure'],
        'httponly' => $params['httponly'],
        'samesite' => $params['samesite'] ?? 'Lax',
    ]);
}
session_destroy();

json_response(200, ['ok' => true]);
