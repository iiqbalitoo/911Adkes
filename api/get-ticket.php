<?php
require_once __DIR__ . '/config.php';
require_once __DIR__ . '/helpers.php';

setCorsHeaders();
requireMethod('POST');

// Batas per IP juga: kode tiket bisa dirotasi antar akun, jadi PIN enam digit
// tidak boleh bisa ditebak habis-habisan dari satu sumber.
rateLimit('track_ip_15m', clientIp(), 60, 900);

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

$stmt = $pdo->prepare('SELECT ticket_code, title, category, status, created_at, admin_notes FROM tickets WHERE UPPER(TRIM(ticket_code)) = UPPER(?) AND TRIM(verification_code) = TRIM(?) LIMIT 1');
$stmt->execute([$ticketCode, $verification]);
$ticket = $stmt->fetch();

if (!$ticket) {
    $stmt = $pdo->prepare('INSERT INTO ticket_access_attempts (id, ticket_code, attempted_at) VALUES (?, ?, NOW())');
    $stmt->execute([generateUUID(), $ticketCode]);
    // Cleanup baris tua JANGAN hanya saat tiket ketemu — kalau tidak, spammer
    // mengunci tabel rate-limit secara permanen.
    $pdo->prepare('DELETE FROM ticket_access_attempts WHERE attempted_at <= DATE_SUB(NOW(), INTERVAL 1 DAY)')->execute();
    jsonError('Kode tiket atau PIN tidak cocok.', 401);
}

jsonResponse([
    'ticket_code'  => $ticket['ticket_code'],
    'title'        => $ticket['title'],
    'category'     => $ticket['category'],
    'status'       => $ticket['status'],
    'created_at'   => $ticket['created_at'],
    'admin_notes'  => $ticket['admin_notes']
], 200);
