<?php
require_once __DIR__ . '/config.php';
require_once __DIR__ . '/helpers.php';

setCorsHeaders();
requireMethod('POST');

if (!$TURNSTILE_SECRET || strpos($TURNSTILE_SECRET, 'GANTI_') === 0) {
    error_log('verify-captcha: TURNSTILE_SECRET belum dikonfigurasi. Melewati verifikasi CAPTCHA.');
    jsonResponse(['ok' => true, 'skipped' => true], 200);
}

$data = getJsonInput();
$token = is_string($data['token'] ?? null) ? $data['token'] : '';

if ($token === '') {
    jsonResponse(['ok' => false, 'error' => 'token_missing'], 400);
}

$ch = curl_init('https://challenges.cloudflare.com/turnstile/v0/siteverify');
curl_setopt_array($ch, [
    CURLOPT_POST           => true,
    CURLOPT_POSTFIELDS     => http_build_query(['secret' => $TURNSTILE_SECRET, 'response' => $token]),
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_TIMEOUT        => 15,
]);
$resp = curl_exec($ch);
$httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
curl_close($ch);

if ($resp === false || $httpCode !== 200) {
    jsonResponse(['ok' => false, 'error' => 'verify_failed'], 502);
}

$body = json_decode($resp, true);
jsonResponse(['ok' => (bool)($body['success'] ?? false)], 200);