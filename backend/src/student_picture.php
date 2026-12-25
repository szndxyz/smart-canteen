<?php
/**
 * Student identity pictures from mukschool.com.
 *
 * A normal (customer) username is only accepted when a picture exists at
 *   https://mukschool.com/ckstudent/fileupload/<username>.<picture-format>
 * (jpg, jpeg, png, gif, webp or bmp, lower- or uppercase extension).
 * Staff accounts (employees / admins) do not use this check.
 *
 * The backend never downloads or stores picture bytes: curl asks for the
 * first 64 bytes only (Range request) and the image magic numbers are checked.
 * /api/avatar.php then redirects the browser to the school URL, so the browser
 * loads and caches the picture itself. STUDENT_PICTURE_BASE overrides the base
 * URL for tests.
 */
declare(strict_types=1);

const STUDENT_PICTURE_PROBE_BYTES = 64;
const STUDENT_PICTURE_USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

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

/** Image type from the file's magic bytes; null for anything else (HTML, empty, ...). */
function student_picture_mime(string $bytes): ?string
{
    if (strlen($bytes) >= 3 && $bytes[0] === "\xFF" && $bytes[1] === "\xD8" && $bytes[2] === "\xFF") {
        return 'image/jpeg';
    }
    if (strlen($bytes) >= 8 && substr($bytes, 0, 8) === "\x89PNG\r\n\x1A\n") {
        return 'image/png';
    }
    if (strlen($bytes) >= 6) {
        $head = substr($bytes, 0, 6);
        if ($head === 'GIF87a' || $head === 'GIF89a') {
            return 'image/gif';
        }
    }
    if (strlen($bytes) >= 12 && substr($bytes, 0, 4) === 'RIFF' && substr($bytes, 8, 4) === 'WEBP') {
        return 'image/webp';
    }
    if (strlen($bytes) >= 2 && $bytes[0] === 'B' && $bytes[1] === 'M') {
        return 'image/bmp';
    }
    return null;
}

/** @return list<mixed> */
function student_picture_curl_options(string $username, string $ext, string &$buffer): array
{
    return [
        CURLOPT_URL => student_picture_url($username, $ext),
        CURLOPT_TIMEOUT => 6,
        CURLOPT_CONNECTTIMEOUT => 3,
        CURLOPT_FOLLOWLOCATION => true,
        CURLOPT_MAXREDIRS => 2,
        CURLOPT_USERAGENT => STUDENT_PICTURE_USER_AGENT,
        CURLOPT_HTTPHEADER => [
            'Accept: image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
            'Range: bytes=0-' . (STUDENT_PICTURE_PROBE_BYTES - 1),
        ],
        CURLOPT_WRITEFUNCTION => static function ($handle, string $chunk) use (&$buffer): int {
            $room = STUDENT_PICTURE_PROBE_BYTES - strlen($buffer);
            if ($room <= 0) {
                return 0; // enough bytes to identify the image: stop the download
            }
            $buffer .= substr($chunk, 0, $room);
            return strlen($chunk) > $room ? 0 : strlen($chunk);
        },
    ];
}

/** @return array{ext: string, mime: string}|null */
function student_picture_probe_ok(string $ext, int $code, int $errno, string $buffer): ?array
{
    // CURLE_WRITE_ERROR (23) means our write callback stopped the transfer
    // after the first bytes; the probe is complete in that case too.
    if ($errno !== 0 && $errno !== 23) {
        return null;
    }
    if ($code !== 200 && $code !== 206) {
        return null;
    }
    $mime = student_picture_mime($buffer);
    return $mime === null ? null : ['ext' => $ext, 'mime' => $mime];
}

/**
 * Probe every candidate extension in parallel and keep the first valid image
 * in preference order. Anything that is not HTTP 200/206 + real image magic
 * bytes (404 pages, Cloudflare errors, HTML, empty files) is rejected.
 *
 * @param list<string> $extensions
 * @return array{ext: string, mime: string}|null
 */
function student_picture_fetch_curl_multi(string $username, array $extensions): ?array
{
    $mh = curl_multi_init();
    if ($mh === false) {
        return null;
    }

    $handles = [];
    $buffers = [];

    foreach (array_values($extensions) as $i => $ext) {
        $buffers[$i] = '';
        $ch = curl_init();
        if ($ch === false) {
            continue;
        }
        curl_setopt_array($ch, student_picture_curl_options($username, $ext, $buffers[$i]));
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
        if ($best === null) {
            $best = student_picture_probe_ok($entry['ext'], $code, $errno, $buffers[$i] ?? '');
        }
        curl_multi_remove_handle($mh, $ch);
        if (PHP_VERSION_ID < 80500) {
            curl_close($ch); // deprecated since PHP 8.5 (no effect since PHP 8.0)
        }
    }
    curl_multi_close($mh);

    return $best;
}

/**
 * Look for <username>.<ext> on the school picture host.
 *
 * @param list<string>|null $extensions
 * @return array{ext: string, mime: string}|null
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
    return null;
}

function customer_avatar_url(string $username): string
{
    return '/api/avatar.php?username=' . rawurlencode($username);
}

/**
 * Verify that the username has a real student picture on the school server.
 *
 * @return array{ext: string, mime: string}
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
    return $picture;
}
