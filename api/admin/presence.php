<?php
require_once __DIR__ . '/../config.php';
require_once __DIR__ . '/../helpers.php';
require_once __DIR__ . '/../auth.php';

setCorsHeaders();

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    requireAuth();
    $pdo->prepare('UPDATE admin_users SET last_seen = NOW() WHERE id = ?')->execute([$_SESSION['admin_id']]);
    jsonResponse(['ok' => true], 200);
}

$stmt = $pdo->query('SELECT COUNT(*) as cnt FROM admin_users WHERE last_seen > DATE_SUB(NOW(), INTERVAL 5 MINUTE)');
$count = (int)$stmt->fetch()['cnt'];

jsonResponse(['online' => $count > 0, 'count' => $count], 200);