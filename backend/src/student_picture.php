<?php
/**
 * Student identity pictures from mukschool.com.
 *
 * A normal (customer) username is only accepted when a picture exists at
 *   https://mukschool.com/ckstudent/fileupload/<username>.<picture-format>
 * (jpg, jpeg, png, gif, webp or bmp, lower- or uppercase extension).
 * Staff accounts (employees / admins) do not use this check.
 *
 * The picture bytes are cached under backend/storage/avatars so the SPA can
 * show the fetched picture through /api/avatar.php without re-downloading it
 * on every page view. STUDENT_PICTURE_BASE overrides the base URL for tests.
 */
declare(strict_types=1);

const STUDENT_PICTURE_MAX_BYTES = 6291456; // 6 MB

function student_username_is_valid(string $username): bool
{
    return preg_match('/^[A-Za-z0-9][A-Za-z0-9._-]{0,49}$/', $username) === 1
        && !str_contains($username, '..')
        && !str_ends_with($username, '.');
}

function student_picture_base_url(): string
{
    $base = getenv('STUDENT_PICTURE_BASE');
    if (!is_string($base) || trim($base) === '') {
        $base = 'https://mukschool.com/ckstudent/fileupload/';
    }
    return rtrim($base, '/') . '/';
}

/** @return list<string> */
function student_picture_extensions(): array
{
    return ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'JPG', 'JPEG', 'PNG', 'WEBP', 'GIF', 'BMP'];
}

function student_picture_url(string $username, string $ext): string
{
    return student_picture_base_url() . rawurlencode($username) . '.' . $ext;
}

function student_picture_mime(string $bytes): ?string
{
    if ($bytes === '') {
        return null;
    }
    $info = @getimagesizefromstring($bytes);
    if (!is_array($info) || empty($info['mime'])) {
        return null;
    }
    $mime = strtolower((string) $info['mime']);
    $allowed = ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/bmp', 'image/x-ms-bmp'];
    return in_array($mime, $allowed, true) ? $mime : null;
}

/**
 * Look for <username>.<ext> on the school picture host.
 *
 * @param list<string>|null $extensions
 * @return array{ext: string, bytes: string, mime: string}|null
 */
function student_picture_fetch_remote(string $username, ?array $extensions = null): ?array
{
    if (!student_username_is_valid($username)) {
        return null;
    }
    $extensions = $extensions ?? student_picture_extensions();
    if ($extensions === []) {
        return null;
    }

    if (function_exists('curl_multi_init')) {
        return student_picture_fetch_curl_multi($username, $extensions);
    }

    foreach ($extensions as $ext) {
        $picture = student_picture_fetch_stream($username, $ext);
        if ($picture !== null) {
            return $picture;
        }
    }
    return null;
}

/**
 * Fetch every candidate extension in parallel and keep the first valid image
 * in preference order. Anything that is not HTTP 200 + real image bytes
 * (404 pages, Cloudflare errors, HTML, empty files) is rejected.
 *
 * @param list<string> $extensions
 * @return array{ext: string, bytes: string, mime: string}|null
 */
function student_picture_fetch_curl_multi(string $username, array $extensions): ?array
{
    $mh = curl_multi_init();
    if ($mh === false) {
        return null;
    }

    $handles = [];
    $buffers = [];
    $oversize = [];

    foreach (array_values($extensions) as $i => $ext) {
        $buffers[$i] = '';
        $oversize[$i] = false;
        $ch = curl_init(student_picture_url($username, $ext));
        if ($ch === false) {
            continue;
        }
        curl_setopt_array($ch, [
            CURLOPT_TIMEOUT => 6,
            CURLOPT_CONNECTTIMEOUT => 3,
            CURLOPT_FOLLOWLOCATION => true,
            CURLOPT_MAXREDIRS => 2,
            CURLOPT_USERAGENT => 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
            CURLOPT_HTTPHEADER => ['Accept: image/avif,image/webp,image/apng,image/*,*/*;q=0.8'],
            CURLOPT_WRITEFUNCTION => static function ($handle, string $chunk) use (&$buffers, &$oversize, $i): int {
                $length = strlen($chunk);
                if (strlen($buffers[$i]) + $length > STUDENT_PICTURE_MAX_BYTES) {
                    $oversize[$i] = true;
                    return 0; // abort this handle; it is too large to be an avatar
                }
                $buffers[$i] .= $chunk;
                return $length;
            },
        ]);
        if (defined('CURLOPT_PROTOCOLS')) {
            curl_setopt($ch, CURLOPT_PROTOCOLS, CURLPROTO_HTTP | CURLPROTO_HTTPS);
        }
        curl_multi_add_handle($mh, $ch);
        $handles[$i] = ['handle' => $ch, 'ext' => $ext];
    }

    if ($handles === []) {
        curl_multi_close($mh);
        return null;
    }

    $deadline = microtime(true) + 8.0;
    do {
        $status = curl_multi_exec($mh, $running);
        if ($running > 0) {
            if (curl_multi_select($mh, 0.2) === -1) {
                usleep(20000);
            }
        }
    } while ($running > 0 && in_array($status, [CURLM_OK, -1], true) && microtime(true) < $deadline);

    $best = null;
    foreach ($handles as $i => $entry) {
        $ch = $entry['handle'];
        $code = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        $errno = curl_errno($ch);
        $bytes = $buffers[$i] ?? '';
        if ($best === null && $errno === 0 && $code === 200 && empty($oversize[$i])) {
            $mime = student_picture_mime($bytes);
            if ($mime !== null) {
                $best = ['ext' => $entry['ext'], 'bytes' => $bytes, 'mime' => $mime];
            }
        }
        curl_multi_remove_handle($mh, $ch);
        curl_close($ch);
    }
    curl_multi_close($mh);

    return $best;
}

/** @return array{ext: string, bytes: string, mime: string}|null */
function student_picture_fetch_stream(string $username, string $ext): ?array
{
    $context = stream_context_create([
        'http' => [
            'method' => 'GET',
            'timeout' => 5,
            'follow_location' => 1,
            'max_redirects' => 2,
            'ignore_errors' => true,
            'user_agent' => 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
            'header' => "Accept: image/*,*/*;q=0.8\r\n",
        ],
        'ssl' => ['verify_peer' => true, 'verify_peer_name' => true],
    ]);
    $bytes = @file_get_contents(
        student_picture_url($username, $ext),
        false,
        $context,
        0,
        STUDENT_PICTURE_MAX_BYTES + 1
    );
    $headers = $http_response_header ?? [];
    $status = '';
    if (is_array($headers)) {
        foreach ($headers as $line) {
            if (is_string($line) && preg_match('#^HTTP/\S+\s+(\d{3})#i', $line, $m) === 1) {
                $status = $m[1];
            }
        }
    }
    if (!is_string($bytes) || strlen($bytes) > STUDENT_PICTURE_MAX_BYTES || $status !== '200') {
        return null;
    }
    $mime = student_picture_mime($bytes);
    return $mime === null ? null : ['ext' => $ext, 'bytes' => $bytes, 'mime' => $mime];
}

// ---------------------------------------------------------------------------
// Local cache (served by /api/avatar.php)
// ---------------------------------------------------------------------------
function student_picture_storage_dir(): string
{
    return dirname(__DIR__) . DIRECTORY_SEPARATOR . 'storage' . DIRECTORY_SEPARATOR . 'avatars';
}

function student_picture_cache_file(string $username, string $ext): string
{
    $safeExt = strtolower((string) preg_replace('/[^A-Za-z0-9]/', '', $ext));
    return student_picture_storage_dir() . DIRECTORY_SEPARATOR . hash('sha256', strtolower($username)) . '.' . $safeExt;
}

/** @param array{ext: string, bytes: string, mime: string} $picture */
function student_picture_cache_store(string $username, array $picture): void
{
    $dir = student_picture_storage_dir();
    if (!is_dir($dir) && !@mkdir($dir, 0775, true) && !is_dir($dir)) {
        return;
    }

    $target = student_picture_cache_file($username, $picture['ext']);
    $tmp = $target . '.tmp-' . bin2hex(random_bytes(4));
    if (@file_put_contents($tmp, $picture['bytes'], LOCK_EX) === false) {
        @unlink($tmp);
        return;
    }
    if (!@rename($tmp, $target)) {
        @unlink($tmp);
        return;
    }

    foreach (['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp'] as $ext) {
        $path = student_picture_cache_file($username, $ext);
        if ($path !== $target && is_file($path)) {
            @unlink($path);
        }
    }
}

/** @return array{ext: string, bytes: string, mime: string}|null */
function student_picture_cache_load(string $username, string $ext): ?array
{
    $file = student_picture_cache_file($username, $ext);
    if (!is_file($file)) {
        return null;
    }
    $bytes = @file_get_contents($file);
    if (!is_string($bytes) || $bytes === '') {
        return null;
    }
    $mime = student_picture_mime($bytes);
    return $mime === null ? null : ['ext' => $ext, 'bytes' => $bytes, 'mime' => $mime];
}

function customer_avatar_url(string $username): string
{
    return '/api/avatar.php?username=' . rawurlencode($username);
}

/**
 * Verify that the username has a real student picture on the school server.
 * Registers the picture in the local cache and returns it.
 *
 * @return array{ext: string, bytes: string, mime: string}
 */
function require_student_picture(string $username, int $failureStatus = 422): array
{
    $picture = student_picture_fetch_remote($username);
    if ($picture === null) {
        throw new ApiException(
            'That username was not found in the school student records (no school picture could be fetched).',
            $failureStatus
        );
    }
    student_picture_cache_store($username, $picture);
    return $picture;
}
