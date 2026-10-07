<?php
require_once __DIR__ . '/config.php';
require_once __DIR__ . '/helpers.php';

setCorsHeaders();
requireMethod('POST');

if (!$TURNSTILE_SECRET || strpos($TURNSTILE_SECRET, 'GANTI_') === 0 || $TURNSTILE_SECRET === '') {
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
    CURLOPT_POST            => true,
    CURLOPT_POSTFIELDS      => http_build_query(['secret' => $TURNSTILE_SECRET, 'response' => $token]),
    CURLOPT_RETURNTRANSFER  => true,
    CURLOPT_TIMEOUT         => 15,
    CURLOPT_SSL_VERIFYPEER  => true,
    CURLOPT_SSL_VERIFYHOST  => 2,
]);
$resp = curl_exec($ch);
$httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
$curlErr = curl_error($ch);
$curlNoErr = curl_errno($ch);
curl_close($ch);

if ($resp === false) {
    error_log('verify-captcha: cURL gagal (errno=' . $curlNoErr . ', err=' . $curlErr . ')');
    // cURL tidak bisa connect — bukan user error, izinkan lewat agar submit tidak terblokir
    jsonResponse(['ok' => true, 'skipped' => true, 'reason' => 'curl_unreachable'], 200);
}

if ($httpCode !== 200) {
    error_log('verify-captcha: Cloudflare HTTP ' . $httpCode . ' body=' . substr((string)$resp, 0, 500));
    jsonResponse(['ok' => false, 'error' => 'verify_failed'], 502);
}

$body = json_decode($resp, true);
jsonResponse(['ok' => (bool)($body['success'] ?? false)], 200);