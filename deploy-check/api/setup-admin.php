<?php
// SEKALI-PAKAI: seed akun admin / ubah password. HAPUS FILE INI SETELAH DIGUNAKAN.
require_once __DIR__ . '/config.php';

$key = $_GET['key'] ?? '';
if (!hash_equals('911FRESH-2026-SETUP', $key)) {
    http_response_code(403);
    exit('Forbidden');
}

header('Content-Type: application/json; charset=utf-8');

// Mode ubah password: ?key=...&email=...&password=...
if (!empty($_GET['email']) && !empty($_GET['password'])) {
    $stmt = $pdo->prepare('UPDATE admin_users SET password_hash = ? WHERE email = ?');
    $stmt->execute([password_hash($_GET['password'], PASSWORD_BCRYPT), $_GET['email']]);
    echo json_encode(['ok' => $stmt->rowCount() > 0, 'mode' => 'update']);
    exit;
}

$pw = password_hash('K3mahasiswaan!26', PASSWORD_BCRYPT);
$users = [
    ['admin@kemahasiswaan.tech', 'superadmin'],
    ['2510111226@mahasiswa.upnvj.ac.id', 'admin'],
    ['2410116082@mahasiswa.upnvj.ac.id', 'admin'],
];
$stmt = $pdo->prepare(
    'INSERT INTO admin_users (id, email, password_hash, role) VALUES (UUID(), ?, ?, ?)
     ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash), role = VALUES(role)'
);
foreach ($users as $u) {
    $stmt->execute([$u[0], $pw, $u[1]]);
}
echo json_encode(['ok' => true, 'mode' => 'seed', 'accounts' => array_column($users, 0)]);
