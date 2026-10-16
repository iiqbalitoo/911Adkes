<?php
defined('API_LOADED') || require_once __DIR__ . '/config.php';

function jsonResponse($data, int $status = 200): void {
    securityHeaders();
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}

function jsonError(string $message, int $status = 400): void {
    jsonResponse(['error' => $message], $status);
}

function sanitize(?string $str): string {
    if ($str === null) return '';
    // TRIM SAJA. Jangan escape di sini: output di-escape saat render (escapeHtml
    // di JS / htmlspecialchars di template email). Escape di input bikin teks
    // tersimpan double-escaped ke DB ("&" jadi "&amp;" permanen).
    return trim($str);
}

function generateTicketCode(PDO $pdo): string {
    for ($i = 0; $i < 100; $i++) {
        $code = 'ADK-' . strtoupper(substr(bin2hex(random_bytes(3)), 0, 6));
        $stmt = $pdo->prepare('SELECT 1 FROM tickets WHERE ticket_code = ? LIMIT 1');
        $stmt->execute([$code]);
        if (!$stmt->fetch()) return $code;
    }
    throw new RuntimeException('Failed to generate unique ticket code');
}

function generateVerificationCode(): string {
    return str_pad((string)(random_int(0, 999999)), 6, '0', STR_PAD_LEFT);
}

function generateUUID(): string {
    $data = random_bytes(16);
    $data[6] = chr(ord($data[6]) & 0x0f | 0x40);
    $data[8] = chr(ord($data[8]) & 0x3f | 0x80);
    return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($data), 4));
}

function requireMethod(string $method): void {
    if ($_SERVER['REQUEST_METHOD'] !== $method) {
        jsonError('Method not allowed', 405);
    }
}

function getJsonInput(): array {
    $raw = file_get_contents('php://input');
    $data = json_decode($raw, true);
    return is_array($data) ? $data : [];
}

function setCorsHeaders(): void {
    securityHeaders();

    // Preflight: dijawab dulu, dan hanya untuk asal yang diizinkan
    if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
        $preflightOrigin = $_SERVER['HTTP_ORIGIN'] ?? '';
        if ($preflightOrigin !== '' && isAllowedOrigin($preflightOrigin)) {
            header("Access-Control-Allow-Origin: {$preflightOrigin}");
            header('Vary: Origin');
            header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
            header('Access-Control-Allow-Headers: Content-Type');
            header('Access-Control-Allow-Credentials: true');
        }
        http_response_code(204);
        exit;
    }

    // Titik tunggal penolakan lintas-origin (CSRF) — semua endpoint API
    // memanggil fungsi ini, jadi tidak ada yang terlewat.
    requireSameOrigin();

    global $ALLOWED_ORIGINS;
    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    if ($origin !== '' && in_array($origin, $ALLOWED_ORIGINS ?? [], true)) {
        // Vary: Origin wajib ada kalau ACAO dibuat dinamis (agar proxy tidak
        // menyimpan satu respons untuk semua asal)
        header("Access-Control-Allow-Origin: {$origin}");
        header('Vary: Origin');
        header('Access-Control-Allow-Credentials: true');
    }
    header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
    header('Access-Control-Allow-Headers: Content-Type');
}

$VALID_CATEGORIES = ['AKADEMIK', 'UKT_FINANSIAL', 'FASILITAS', 'KEAMANAN_DIGITAL', 'ASPIRASI_GENERAL'];
$VALID_STATUSES   = ['PENDING', 'IN_REVIEW', 'AUDIENSI', 'RESOLVED', 'REJECTED'];

/* ================================================================
   KEAMANAN — dipakai bersama oleh seluruh endpoint API
   ================================================================ */

/** Header keamanan standar untuk semua respons API. */
function securityHeaders(): void
{
    header('X-Content-Type-Options: nosniff');
    header('X-Frame-Options: SAMEORIGIN');
    header('Referrer-Policy: strict-origin-when-cross-origin');
    header('Cache-Control: no-store');
}

/**
 * IP klien asli.
 * X-Forwarded-For TIDAK dipercaya secara bawaan: klien mana pun bisa
 * memalsukannya. Aktifkan hanya bila di belakang proxy milik sendiri.
 */
function clientIp(): string
{
    $ip = $_SERVER['REMOTE_ADDR'] ?? '';
    if (filter_var($ip, FILTER_VALIDATE_IP) === false) {
        $ip = '0.0.0.0';
    }
    return $ip;
}

/**
 * Apakah URL ini berasal dari asal yang diizinkan — same-host atau terdaftar
 * di ALLOWED_ORIGINS?
 * URL kosong dianggap sah: permintaan same-origin non-browser (curl, webhook)
 * tidak selalu mengirim Origin/Referer.
 */
function isAllowedOrigin(string $url): bool
{
    global $ALLOWED_ORIGINS;

    $url = trim($url);
    if ($url === '') {
        return true;
    }

    $parsed = parse_url($url);
    if ($parsed === false || empty($parsed['host'])) {
        return false;
    }

    $scheme = strtolower($parsed['scheme'] ?? '');
    $authority = strtolower($parsed['host'] . (isset($parsed['port']) ? ':' . $parsed['port'] : ''));

    // Same-origin: cocok dengan Host yang dilayani server
    if ($authority === strtolower($_SERVER['HTTP_HOST'] ?? '')) {
        return true;
    }

    // Asal yang diizinkan eksplisit lewat .env
    foreach ($ALLOWED_ORIGINS ?? [] as $allowed) {
        $a = parse_url(strtolower(rtrim($allowed, '/')));
        if ($a === false || empty($a['host'])) continue;
        $aAuthority = $a['host'] . (isset($a['port']) ? ':' . $a['port'] : '');
        $aScheme = $a['scheme'] ?? '';
        if ($aAuthority === $authority && ($aScheme === '' || $aScheme === $scheme)) {
            return true;
        }
    }

    return false;
}

/**
 * Tolak permintaan lintas-origin untuk endpoint yang mengubah data (CSRF).
 *
 * CORS tidak mencegah "simple request" dari halaman lain — permintaan
 * tetap terkirim dan efeknya tetap terjadi walau responsnya diblokir.
 * Pengecekan Origin/Referer inilah yang menghentikannya.
 * Dipanggil otomatis oleh setCorsHeaders(), jadi semua endpoint kebagian.
 */
function requireSameOrigin(): void
{
    if (!isAllowedOrigin($_SERVER['HTTP_ORIGIN'] ?? '') || !isAllowedOrigin($_SERVER['HTTP_REFERER'] ?? '')) {
        jsonError('Origin tidak diizinkan.', 403);
    }
}

/**
 * Verifikasi token Cloudflare Turnstile di sisi SERVER.
 *
 * Verifikasi dari browser tidak berarti apa-apa (bisa dilewati),
 * jadi token wajib ikut dikirim saat submit dan dicek di sini.
 * Gagal dibuka hanya bila: (a) secret belum diisi — karena menghalangi
 * semua pengguna sama buruknya, dan itu sudah dicatat ke error_log;
 * (b) cURL tidak bisa menjangkau Cloudflare (gangguan jaringan).
 */
function verifyTurnstile(?string $token): bool
{
    global $TURNSTILE_SECRET;

    if ($TURNSTILE_SECRET === '' || strpos((string)$TURNSTILE_SECRET, 'GANTI_') === 0) {
        error_log('SECURITY: TURNSTILE_SECRET belum diisi — verifikasi CAPTCHA dilewati.');
        return true;
    }
    if (!is_string($token) || $token === '') {
        return false;
    }

    $ch = curl_init('https://challenges.cloudflare.com/turnstile/v0/siteverify');
    curl_setopt_array($ch, [
        CURLOPT_POST            => true,
        CURLOPT_POSTFIELDS      => http_build_query([
            'secret'   => $TURNSTILE_SECRET,
            'response' => $token,
            'remoteip' => clientIp(),
        ]),
        CURLOPT_RETURNTRANSFER  => true,
        CURLOPT_TIMEOUT         => 10,
        CURLOPT_SSL_VERIFYPEER  => true,
        CURLOPT_SSL_VERIFYHOST  => 2,
    ]);
    $resp = curl_exec($ch);
    $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $errno = curl_errno($ch);
    $err = curl_error($ch);
    curl_close($ch);

    if ($resp === false) {
        error_log("SECURITY: verifikasi Turnstile gagal dijangkau (errno={$errno}, err={$err}). Lolos sementara.");
        return true;
    }
    if ($httpCode !== 200) {
        error_log("SECURITY: Turnstile membalas HTTP {$httpCode}.");
        return false;
    }

    $body = json_decode((string)$resp, true);
    $ok = (bool)($body['success'] ?? false);
    if (!$ok) {
        $codes = isset($body['error-codes']) && is_array($body['error-codes'])
            ? implode(',', $body['error-codes']) : '-';
        error_log("SECURITY: Turnstile menolak token (error-codes={$codes}).");
    }
    return $ok;
}

/**
 * Rate limit berbasis database — dipakai untuk login dan submit laporan.
 *
 * Mengembalikan sisa kuota. Melempar 429 bila kuota habis.
 * Tabel dibuat otomatis bila belum ada (idempoten, sekali saja),
 * agar deploy baru tidak perlu menjalankan migrasi manual lebih dulu.
 */
function rateLimit(string $bucket, string $key, int $max, int $windowSeconds): int
{
    global $pdo;

    static $ready = null;
    if ($ready === null) {
        $ready = false;
        try {
            $pdo->exec(
                'CREATE TABLE IF NOT EXISTS `rate_limits` (
                    `id` CHAR(64) NOT NULL,
                    `bucket` VARCHAR(64) NOT NULL,
                    `window_start` DATETIME NOT NULL,
                    `hits` INT NOT NULL DEFAULT 0,
                    PRIMARY KEY (`id`),
                    KEY `idx_bucket_window` (`bucket`, `window_start`)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4'
            );
            $ready = true;
        } catch (PDOException $e) {
            error_log('SECURITY: tabel rate_limits gagal dibuat — rate limit NONAKTIF. ' . $e->getMessage());
        }
    }
    if (!$ready) {
        return $max;
    }

    $id = hash('sha256', $bucket . '|' . $key);

    try {
        $pdo->beginTransaction();

        $stmt = $pdo->prepare(
            'SELECT hits, UNIX_TIMESTAMP(window_start) AS ws FROM rate_limits WHERE id = ? FOR UPDATE'
        );
        $stmt->execute([$id]);
        $row = $stmt->fetch();

        $now = time();
        $expired = !$row || ($now - (int)$row['ws']) >= $windowSeconds;

        if ($expired) {
            $pdo->prepare(
                'INSERT INTO rate_limits (id, bucket, window_start, hits) VALUES (?, ?, UTC_TIMESTAMP(), 1)
                 ON DUPLICATE KEY UPDATE bucket = VALUES(bucket), window_start = VALUES(window_start), hits = 1'
            )->execute([$id, $bucket]);
            $hits = 1;
        } else {
            $hits = (int)$row['hits'] + 1;
            $pdo->prepare('UPDATE rate_limits SET hits = ? WHERE id = ?')->execute([$hits, $id]);
        }

        $pdo->commit();
    } catch (PDOException $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        error_log('SECURITY: rate limit gagal dihitung. ' . $e->getMessage());
        return $max;
    }

    // Bersihkan jendela lama sesekali agar tabel tidak membengkak
    if (random_int(1, 25) === 1) {
        $pdo->prepare('DELETE FROM rate_limits WHERE window_start < UTC_TIMESTAMP() - INTERVAL 1 DAY')
            ->execute();
    }

    if ($hits > $max) {
        jsonError('Terlalu banyak permintaan. Coba lagi beberapa menit lagi.', 429);
    }
    return $max - $hits;
}
