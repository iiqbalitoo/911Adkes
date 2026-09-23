<?php
require_once __DIR__ . '/config.php';
require_once __DIR__ . '/helpers.php';

setCorsHeaders();
requireMethod('POST');

$data = getJsonInput();
$ticketCode = sanitize($data['p_ticket_code'] ?? '');
$verification = sanitize($data['p_verification'] ?? '');

if (!$ticketCode || !$verification) {
    jsonError('Kode tiket dan PIN wajib diisi.', 400);
}

$stmt = $pdo->prepare('SELECT COUNT(*) as cnt FROM ticket_access_attempts WHERE UPPER(TRIM(ticket_code)) = UPPER(?) AND attempted_at > DATE_SUB(NOW(), INTERVAL 15 MINUTE)');
$stmt->execute([$ticketCode]);
$failedAttempts = $stmt->fetch()['cnt'];

if ($failedAttempts >= 10) {
    jsonError('Terlalu banyak percobaan. Coba lagi dalam beberapa menit.', 429);
}

$stmt = $pdo->prepare('SELECT 1 FROM tickets WHERE UPPER(TRIM(ticket_code)) = UPPER(?) AND TRIM(verification_code) = TRIM(?) LIMIT 1');
$stmt->execute([$ticketCode, $verification]);
if (!$stmt->fetch()) {
    $stmt = $pdo->prepare('INSERT INTO ticket_access_attempts (id, ticket_code, attempted_at) VALUES (?, ?, NOW())');
    $stmt->execute([generateUUID(), $ticketCode]);
    jsonError('Kode tiket atau PIN tidak cocok.', 401);
}

$stmt = $pdo->prepare('SELECT created_at, sender_type, sender_name, message FROM messages WHERE UPPER(TRIM(ticket_code)) = UPPER(?) ORDER BY created_at ASC');
$stmt->execute([$ticketCode]);
$messages = $stmt->fetchAll();

$pdo->prepare('DELETE FROM ticket_access_attempts WHERE UPPER(TRIM(ticket_code)) = UPPER(?)')->execute([$ticketCode]);

jsonResponse($messages, 200);
