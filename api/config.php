<?php
defined('API_LOADED') || define('API_LOADED', true);

// Load .env file if exists
$envFile = __DIR__ . '/../.env';
if (is_file($envFile)) {
    $lines = file($envFile, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
    foreach ($lines as $line) {
        $line = trim($line);
        if ($line === '' || str_starts_with($line, '#')) continue;
        $pos = strpos($line, '=');
        if ($pos === false) continue;
        $key = trim(substr($line, 0, $pos));
        $value = substr($line, $pos + 1);
        if (!getenv($key)) {
            putenv(sprintf('%s=%s', $key, $value));
        }
    }
}

// ============================================================
// KONFIGURASI — isi via .env (file terpisah, tidak di-commit)
// ============================================================
$DB_HOST = getenv('DB_HOST') ?: 'localhost';
$DB_NAME = getenv('DB_NAME') ?: 'GANTI_NAMA_DB';
$DB_USER = getenv('DB_USER') ?: 'GANTI_USER_DB';
$DB_PASS = getenv('DB_PASS') ?: 'GANTI_PASSWORD_DB';

$TURNSTILE_SECRET = getenv('TURNSTILE_SECRET') ?: 'GANTI_TURNSTILE_SECRET';
$MAIL_FROM_EMAIL  = getenv('MAIL_FROM_EMAIL') ?: 'noreply@kemahasiswaan.tech';
$MAIL_FROM_NAME   = getenv('MAIL_FROM_NAME') ?: 'Kemahasiswaan UPNVJ';
$BREVO_API_KEY    = getenv('BREVO_API_KEY') ?: '';
$PUBLIC_TRACKING_URL = getenv('PUBLIC_TRACKING_URL') ?: 'https://kemahasiswaan.tech/#hotline';

// Asal yang boleh memanggil API (dipakai CORS + penolakan CSRF lintas-origin).
// Pisahkan dengan koma. Untuk pengembangan di mesin sendiri, tambahkan
// http://localhost:3000 di .env (file itu tidak ikut di-commit).
$ALLOWED_ORIGINS = array_values(array_filter(array_map(
    'strtolower',
    array_map('trim', explode(',', getenv('ALLOWED_ORIGINS') ?: 'https://kemahasiswaan.tech,https://www.kemahasiswaan.tech'))
)));

$SESSION_LIFETIME = 8 * 3600;
$UPLOAD_DIR = __DIR__ . '/../uploads/attachments/';
$MAX_UPLOAD_SIZE = 5 * 1024 * 1024;

// Warning jika placeholder belum diganti
if (strpos($DB_NAME, 'GANTI_') !== false || strpos($DB_USER, 'GANTI_') !== false) {
    error_log('CONFIG ERROR: Ganti DB_NAME, DB_USER, DB_PASS di .env sebelum deploy.');
}
if (strpos($TURNSTILE_SECRET, 'GANTI_') !== false) {
    error_log('CONFIG WARNING: TURNSTILE_SECRET belum diisi. CAPTCHA akan dilewati.');
}
if ($BREVO_API_KEY === '') {
    error_log('CONFIG WARNING: BREVO_API_KEY belum diisi. Notifikasi email tidak akan terkirim.');
}

try {
    $pdo = new PDO(
        "mysql:host={$DB_HOST};dbname={$DB_NAME};charset=utf8mb4",
        $DB_USER,
        $DB_PASS,
        [
            PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES   => false,
        ]
    );
} catch (PDOException $e) {
    http_response_code(500);
    echo json_encode(['error' => 'Database connection failed']);
    exit;
}

session_set_cookie_params([
    'lifetime' => $SESSION_LIFETIME,
    'path'     => '/',
    'secure'   => true,
    'httponly'  => true,
    'samesite'  => 'Strict',
]);
if (session_status() === PHP_SESSION_NONE) {
    session_start();
}
