<?php
require_once __DIR__ . '/../config.php';
require_once __DIR__ . '/../helpers.php';
require_once __DIR__ . '/../auth.php';

setCorsHeaders();
requireMethod('POST');
requireSuperadmin();

$data = getJsonInput();
$ids = $data['ids'] ?? [];
if (!is_array($ids) || count($ids) === 0) {
    jsonError('Tidak ada tiket yang dipilih.', 400);
}

$deleted = 0;
foreach ($ids as $id) {
    $id = sanitize((string)$id);
    $stmt = $pdo->prepare('SELECT ticket_code, attachment_url FROM tickets WHERE id = ? LIMIT 1');
    $stmt->execute([$id]);
    $t = $stmt->fetch();
    if (!$t) continue;

    $pdo->prepare('DELETE FROM messages WHERE ticket_code = ?')->execute([$t['ticket_code']]);
    $pdo->prepare('DELETE FROM tickets WHERE id = ?')->execute([$id]);

    if (!empty($t['attachment_url'])) {
        $path = $UPLOAD_DIR . basename($t['attachment_url']);
        if (is_file($path)) @unlink($path);
    }
    $deleted++;
}

jsonResponse(['deleted' => $deleted], 200);