<?php
/**
 * Database connection — adapted from SuryaVamsi-P/Smart-Canteen-Management-Platform's
 * PHP/connect.php. Credentials default to a stock XAMPP install (root, no password)
 * and can be overridden with environment variables for other machines.
 */
declare(strict_types=1);

mysqli_report(MYSQLI_REPORT_ERROR | MYSQLI_REPORT_STRICT);

$host = getenv('CANTEEN_DB_HOST') ?: '127.0.0.1';
$port = (int) (getenv('CANTEEN_DB_PORT') ?: 3306);
$db_user = getenv('CANTEEN_DB_USER') ?: 'root';
$db_password = getenv('CANTEEN_DB_PASS') ?: '';
$db_name = getenv('CANTEEN_DB_NAME') ?: 'canteen_db';

$conn = new mysqli($host, $db_user, $db_password, $db_name, $port);
$conn->set_charset('utf8mb4');
// Keep MySQL timestamps in UTC so PHP and the browser agree on instants.
$conn->query("SET time_zone = '+00:00'");

return $conn;
