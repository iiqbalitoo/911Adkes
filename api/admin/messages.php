<?php
require_once __DIR__ . '/../config.php';
require_once __DIR__ . '/../helpers.php';
require_once __DIR__ . '/../auth.php';

setCorsHeaders();
requireMethod('GET');
requireAuth();

$ticketCode = sanitize($_GET['ticket_code'] ?? '');
$since = sanitize($_GET['since'] ?? '');

if (!$ticketCode) {
    jsonError('ticket_code wajib diisi.', 400);
}

if ($since !== '') {
    $stmt = $pdo->prepare('SELECT created_at, sender_type, sender_name, message FROM messages WHERE ticket_code = ? AND created_at > ? ORDER BY created_at ASC');
    $stmt->execute([$ticketCode, $since]);
} else {
    $stmt = $pdo->prepare('SELECT created_at, sender_type, sender_name, message FROM messages WHERE ticket_code = ? ORDER BY created_at ASC');
    $stmt->execute([$ticketCode]);
}

jsonResponse($stmt->fetchAll(), 200);