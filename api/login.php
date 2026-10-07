<?php
require_once __DIR__ . '/config.php';
require_once __DIR__ . '/helpers.php';
require_once __DIR__ . '/auth.php';

setCorsHeaders();
requireMethod('POST');

$data = getJsonInput();
$email = sanitize($data['email'] ?? '');
$password = $data['password'] ?? '';

if (!$email || !$password) {
    jsonError('Email dan password wajib diisi', 400);
}

$limStmt = $pdo->prepare('SELECT COUNT(*) as cnt FROM login_attempts WHERE email = ? AND attempted_at > DATE_SUB(NOW(), INTERVAL 15 MINUTE)');
$limStmt->execute([strtolower($email)]);
if ((int)$limStmt->fetch()['cnt'] >= 100) {
    jsonError('Terlalu banyak percobaan. Coba lagi dalam beberapa menit.', 429);
}

$stmt = $pdo->prepare('SELECT id, email, password_hash, role FROM admin_users WHERE email = ? LIMIT 1');
$stmt->execute([$email]);
$admin = $stmt->fetch();

if (!$admin || !password_verify($password, $admin['password_hash'])) {
    $pdo->prepare('INSERT INTO login_attempts (id, email, attempted_at) VALUES (?, ?, NOW())')
        ->execute([generateUUID(), strtolower($email)]);
    jsonError('Email atau password salah', 401);
}

$pdo->prepare('DELETE FROM login_attempts WHERE email = ?')->execute([strtolower($email)]);

session_regenerate_id(true);
$_SESSION['admin_id']    = $admin['id'];
$_SESSION['admin_email'] = $admin['email'];
$_SESSION['admin_role']  = $admin['role'];

$pdo->prepare('UPDATE admin_users SET last_seen = NOW() WHERE id = ?')->execute([$admin['id']]);

require_once __DIR__ . '/lib/mailer.php';
sendAdminLoginNotification($admin['email'], $admin['role']);

jsonResponse([
    'session' => [
        'user' => ['id' => $admin['id'], 'email' => $admin['email']],
        'role' => $admin['role']
    ]
], 200);
