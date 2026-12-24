<?php
declare(strict_types=1);
require __DIR__ . '/../../../src/bootstrap.php';

require_method('GET');

$user = current_user();
json_response(200, ['user' => $user ? public_user($user) : null]);
