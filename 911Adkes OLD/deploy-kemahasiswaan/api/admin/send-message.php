<?php
require_once __DIR__ . '/../config.php';
require_once __DIR__ . '/../helpers.php';
require_once __DIR__ . '/../auth.php';

setCorsHeaders();
requireMethod('POST');
requireAuth();

$data = getJsonInput();
$ticketCode = sanitize($data['p_ticket_code'] ?? '');
$message = trim((string)($data['p_message'] ?? ''));

if (!$ticketCode) {
    jsonError('Kode tiket wajib diisi.', 400);
}
if ($message === '' || strlen($message) > 2000) {
    jsonError('Pesan harus berisi 1 sampai 2000 karakter.', 400);
}

$stmt = $pdo->prepare('SELECT ticket_code FROM tickets WHERE UPPER(TRIM(ticket_code)) = UPPER(?) LIMIT 1');
$stmt->execute([$ticketCode]);
$realCode = $stmt->fetchColumn();

if (!$realCode) {
    jsonError('Tiket tidak ditemukan.', 404);
}

$stmt = $pdo->prepare('INSERT INTO messages (id, ticket_code, sender_type, sender_name, message, created_at) VALUES (?, ?, ?, ?, ?, NOW())');
$stmt->execute([generateUUID(), $realCode, 'admin', 'Tim Pengurus Adkesma', $message]);

$stmt = $pdo->prepare("UPDATE tickets SET status = CASE WHEN status = 'PENDING' THEN 'IN_REVIEW' ELSE status END, updated_by = ? WHERE ticket_code = ?");
$stmt->execute([getAdminEmail(), $realCode]);

jsonResponse(['sent' => true], 201);