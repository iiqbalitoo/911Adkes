<?php
require_once __DIR__ . '/config.php';
require_once __DIR__ . '/helpers.php';
require_once __DIR__ . '/auth.php';

setCorsHeaders();
requireMethod('GET');

if (!isLoggedIn()) {
    jsonResponse(['session' => null], 200);
    return;
}

$stmt = $pdo->prepare('SELECT id, email, role FROM admin_users WHERE id = ? LIMIT 1');
$stmt->execute([$_SESSION['admin_id']]);
$admin = $stmt->fetch();

if ($admin) {
    jsonResponse([
        'session' => [
            'user' => ['id' => $admin['id'], 'email' => $admin['email']],
            'role' => $admin['role']
        ]
    ], 200);
} else {
    session_destroy();
    jsonResponse(['session' => null], 200);
}
