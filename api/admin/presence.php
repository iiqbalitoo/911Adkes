<?php
/**
 * Status "Tim Adkesma online" — dipakai halaman publik (titik status)
 * dan dashboard admin (heartbeat).
 *
 * Publik hanya boleh tahu ADA/TIDAK, bukan berapa orang — jumlah pasti
 * adalah informasi internal. Heartbeat (mutasi last_seen) wajib login.
 */
require_once __DIR__ . '/../config.php';
require_once __DIR__ . '/../helpers.php';
require_once __DIR__ . '/../auth.php';

setCorsHeaders();

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    requireAuth();
    $pdo->prepare('UPDATE admin_users SET last_seen = NOW() WHERE id = ?')
        ->execute([$_SESSION['admin_id']]);
    jsonResponse(['ok' => true], 200);
}

requireMethod('GET');

// Endpoint publik yang di-poll → jaga agar tidak jadi beban
rateLimit('presence_get', clientIp(), 60, 300);

$stmt = $pdo->query('SELECT COUNT(*) as cnt FROM admin_users WHERE last_seen > DATE_SUB(NOW(), INTERVAL 5 MINUTE)');
$isOnline = (int)$stmt->fetch()['cnt'] > 0;

jsonResponse(['online' => $isOnline], 200);
