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

$stmt = $pdo->prepare('SELECT id, email, password_hash, role FROM admin_users WHERE email = ? LIMIT 1');
$stmt->execute([$email]);
$admin = $stmt->fetch();

if (!$admin || !password_verify($password, $admin['password_hash'])) {
    jsonError('Email atau password salah', 401);
}

session_regenerate_id(true);
$_SESSION['admin_id']    = $admin['id'];
$_SESSION['admin_email'] = $admin['email'];
$_SESSION['admin_role']  = $admin['role'];

$pdo->prepare('UPDATE admin_users SET last_seen = NOW() WHERE id = ?')->execute([$admin['id']]);

jsonResponse([
    'session' => [
        'user' => ['id' => $admin['id'], 'email' => $admin['email']],
        'role' => $admin['role']
    ]
], 200);
