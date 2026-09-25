<?php
require_once __DIR__ . '/config.php';
require_once __DIR__ . '/helpers.php';

setCorsHeaders();
requireMethod('POST');

$data = getJsonInput();
$ticketCode = sanitize($data['p_ticket_code'] ?? '');
$verification = sanitize($data['p_verification'] ?? '');
$message = trim((string)($data['p_message'] ?? ''));

if (!$ticketCode || !$verification || !$message) {
    jsonError('Kode tiket, PIN, dan pesan wajib diisi.', 400);
}

if (strlen($message) < 1 || strlen($message) > 2000) {
    jsonError('Pesan harus berisi 1 sampai 2000 karakter.', 400);
}

$stmt = $pdo->prepare('SELECT COUNT(*) as cnt FROM ticket_access_attempts WHERE UPPER(TRIM(ticket_code)) = UPPER(?) AND attempted_at > DATE_SUB(NOW(), INTERVAL 15 MINUTE)');
$stmt->execute([$ticketCode]);
$failedAttempts = $stmt->fetch()['cnt'];

if ($failedAttempts >= 10) {
    jsonError('Terlalu banyak percobaan. Coba lagi dalam beberapa menit.', 429);
}

$stmt = $pdo->prepare('SELECT ticket_code FROM tickets WHERE UPPER(TRIM(ticket_code)) = UPPER(?) AND TRIM(verification_code) = TRIM(?) LIMIT 1');
$stmt->execute([$ticketCode, $verification]);
$ticket = $stmt->fetch();

if (!$ticket) {
    $stmt = $pdo->prepare('INSERT INTO ticket_access_attempts (id, ticket_code, attempted_at) VALUES (?, ?, NOW())');
    $stmt->execute([generateUUID(), $ticketCode]);
    jsonError('Tiket atau PIN tidak valid.', 401);
}

$stmt = $pdo->prepare('SELECT COUNT(*) as cnt FROM messages WHERE ticket_code = ? AND sender_type = ? AND created_at > DATE_SUB(NOW(), INTERVAL 1 HOUR)');
$stmt->execute([$ticket['ticket_code'], 'student']);
$hourlyCount = $stmt->fetch()['cnt'];

if ($hourlyCount >= 30) {
    jsonError('Terlalu banyak pesan dalam satu jam. Tunggu sebentar.', 429);
}

$pdo->prepare('DELETE FROM ticket_access_attempts WHERE UPPER(TRIM(ticket_code)) = UPPER(?)')->execute([$ticketCode]);

try {
     $stmt = $pdo->prepare('INSERT INTO messages (id, ticket_code, sender_type, sender_name, message, created_at) VALUES (?, ?, ?, ?, ?, NOW())');
     $stmt->execute([
         generateUUID(),
         $ticket['ticket_code'],
         'student',
         'Mahasiswa Pelapor',
         $message
     ]);
 } catch (Exception $e) {
     error_log('Send message error: ' . $e->getMessage());
     jsonError('Gagal menyimpan pesan. Silakan coba lagi.', 500);
 }

jsonResponse(['sent' => true], 201);
