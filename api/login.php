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

// Batas percobaan dua arah: per IP (sebaran akun tidak bisa brute-force
// tanpa henti) dan per email (satu akun tidak bisa ditebak terus-menerus).
rateLimit('login_ip_15m', clientIp(), 20, 900);
rateLimit('login_ip_day', clientIp(), 150, 86400);
rateLimit('login_email_15m', strtolower($email), 10, 900);

$stmt = $pdo->prepare('SELECT id, email, password_hash, role FROM admin_users WHERE email = ? LIMIT 1');
$stmt->execute([$email]);
$admin = $stmt->fetch();

if (!$admin || !password_verify($password, $admin['password_hash'])) {
    $pdo->prepare('INSERT INTO login_attempts (id, email, attempted_at) VALUES (?, ?, NOW())')
        ->execute([generateUUID(), strtolower($email)]);
    jsonError('Email atau password salah', 401);
}

$pdo->prepare('DELETE FROM login_attempts WHERE email = ?')->execute([strtolower($email)]);

// Perbarui hash bila parameter default PHP sudah usang (otomatis saat ada login)
if (password_needs_rehash($admin['password_hash'], PASSWORD_DEFAULT)) {
    $pdo->prepare('UPDATE admin_users SET password_hash = ? WHERE id = ?')
        ->execute([password_hash($password, PASSWORD_DEFAULT), $admin['id']]);
}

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
