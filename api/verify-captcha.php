<?php
/**
 * Pra-cek token Turnstile (opsional, untuk umpan balik lebih cepat ke pengguna).
 *
 * PERINGATAN: verifikasi yang sesungguhnya ada di submit-ticket.php
 * (verifyTurnstile() dipanggil ulang dengan token yang sama). Endpoint ini
 * tidak boleh menjadi satu-satunya penjaga — token Turnstile bisa dipakai
 * ulang, jadi verifikasi harus terjadi tepat saat data disimpan.
 */
require_once __DIR__ . '/config.php';
require_once __DIR__ . '/helpers.php';

setCorsHeaders();
requireMethod('POST');

$data = getJsonInput();
$token = is_string($data['token'] ?? null) ? $data['token'] : '';

jsonResponse(['ok' => verifyTurnstile($token)], $token === '' ? 400 : 200);
