<?php
/**
 * Shared bootstrap for every /api endpoint.
 *
 * Provides: JSON responses, API exceptions, session auth, CSRF protection and
 * the database handle. The session keys intentionally include SuryaVamsi's
 * original `$_SESSION['customer' | 'employee' | 'admin']` markers alongside
 * the normalized `$_SESSION['user']` record.
 */
declare(strict_types=1);

date_default_timezone_set('UTC');
ini_set('display_errors', '0');
ini_set('log_errors', '1');
error_reporting(E_ALL);

final class ApiException extends RuntimeException
{
    public int $status;

    public function __construct(string $message, int $status = 400)
    {
        parent::__construct($message);
        $this->status = $status;
    }
}

function json_response(int $status, array $payload): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_PRESERVE_ZERO_FRACTION);
    exit;
}

set_exception_handler(static function (Throwable $e): void {
    if ($e instanceof ApiException) {
        json_response($e->status, ['error' => $e->getMessage()]);
    }

    error_log('[smart-canteen] ' . $e->getMessage() . ' in ' . $e->getFile() . ':' . $e->getLine());
    json_response(500, ['error' => 'Unexpected server error. Please try again.']);
});

// ---------------------------------------------------------------------------
// Session + CSRF
// ---------------------------------------------------------------------------
if (session_status() !== PHP_SESSION_ACTIVE) {
    $https = !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off';
    session_name('CANTEEN_SESSID');
    session_set_cookie_params([
        'lifetime' => 0,
        'path' => '/',
        'httponly' => true,
        'secure' => $https,
        'samesite' => 'Lax',
    ]);
    session_start();
}

function csrf_token(): string
{
    if (empty($_SESSION['csrf_token']) || !is_string($_SESSION['csrf_token'])) {
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
    }
    return $_SESSION['csrf_token'];
}

function reset_csrf_token(): string
{
    $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
    return $_SESSION['csrf_token'];
}

function require_csrf(): void
{
    $sent = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
    if (!is_string($sent) || $sent === '' || !hash_equals(csrf_token(), $sent)) {
        throw new ApiException('Your session token is missing or expired. Refresh the page and try again.', 419);
    }
}

// Expose the current CSRF token to the SPA on every response.
header('X-CSRF-Token: ' . csrf_token());

// ---------------------------------------------------------------------------
// Request helpers
// ---------------------------------------------------------------------------
function require_method(string $method): void
{
    $actual = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
    if ($actual !== strtoupper($method)) {
        header('Allow: ' . strtoupper($method));
        throw new ApiException('Method not allowed.', 405);
    }
}

function json_body(): array
{
    $raw = file_get_contents('php://input');
    if ($raw === false || trim($raw) === '') {
        throw new ApiException('Request body is required.', 400);
    }

    $data = json_decode($raw, true);
    if (!is_array($data)) {
        throw new ApiException('Request body must be a JSON object.', 400);
    }
    return $data;
}

function body_string(array $body, string $key, int $min = 0, int $max = 255): string
{
    $value = $body[$key] ?? null;
    if (!is_string($value)) {
        throw new ApiException(ucfirst(str_replace('_', ' ', $key)) . ' is required.', 422);
    }
    $value = trim($value);
    $length = function_exists('mb_strlen') ? mb_strlen($value) : strlen($value);
    if ($length < $min) {
        throw new ApiException(ucfirst(str_replace('_', ' ', $key)) . ' is required.', 422);
    }
    if ($length > $max) {
        throw new ApiException(ucfirst(str_replace('_', ' ', $key)) . ' is too long.', 422);
    }
    return $value;
}

// ---------------------------------------------------------------------------
// Database
// ---------------------------------------------------------------------------
try {
    /** @var mysqli $conn */
    $conn = require __DIR__ . '/../config/connect.php';
} catch (Throwable $e) {
    error_log('[smart-canteen] database connection failed: ' . $e->getMessage());
    json_response(503, [
        'error' => 'Database is unavailable. Start MySQL and import database/schema.sql.',
    ]);
}

// ---------------------------------------------------------------------------
// Authentication
// ---------------------------------------------------------------------------
function surya_role_key(string $role): string
{
    if ($role === 'employee') {
        return 'employee';
    }
    if ($role === 'admin') {
        return 'admin';
    }
    return 'customer';
}

/**
 * Log a verified account into the session. Keeps Surya's role markers
 * ($_SESSION['customer'] / ['employee'] / ['admin']) beside the canonical user.
 */
function login_session(array $user): void
{
    session_regenerate_id(true);
    $_SESSION['user'] = [
        'id' => (int) $user['id'],
        'role' => (string) $user['role'],
        'username' => (string) $user['username'],
        'name' => (string) $user['name'],
    ];
    $_SESSION[surya_role_key((string) $user['role'])] = (string) $user['username'];
    header('X-CSRF-Token: ' . reset_csrf_token());
}

function current_user(): ?array
{
    $user = $_SESSION['user'] ?? null;
    return is_array($user) ? $user : null;
}

function require_user(): array
{
    $user = current_user();
    if ($user === null) {
        throw new ApiException('You need to sign in to continue.', 401);
    }
    return $user;
}

function require_role(string ...$roles): array
{
    $user = require_user();
    if (!in_array($user['role'], $roles, true)) {
        throw new ApiException('You do not have permission to do that.', 403);
    }
    return $user;
}

function public_user(array $user): array
{
    $role = (string) $user['role'];
    $username = (string) $user['username'];
    return [
        'id' => (int) $user['id'],
        'role' => $role,
        'username' => $username,
        'name' => (string) $user['name'],
        // Customers show the student picture fetched from the school server;
        // staff accounts keep their full names and have no picture.
        'avatar' => $role === 'customer' ? customer_avatar_url($username) : null,
    ];
}

// Shared order + student-picture helpers.
require_once __DIR__ . '/student_picture.php';
require_once __DIR__ . '/orders.php';
