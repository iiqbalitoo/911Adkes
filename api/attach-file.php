<?php
require_once __DIR__ . '/config.php';
require_once __DIR__ . '/helpers.php';

setCorsHeaders();
requireMethod('POST');

// Batas unggah per IP: selain mencegah banjir file, ia menghentikan
// pembajakan PIN enam digit dari banyak kode tiket berbeda.
rateLimit('attach_ip_15m', clientIp(), 20, 900);

if (!isset($_FILES['file']) || $_FILES['file']['error'] !== UPLOAD_ERR_OK) {
    jsonError('File tidak ditemukan atau gagal diunggah.', 400);
}

$ticketCode = strtoupper(sanitize($_POST['ticket_code'] ?? ''));
$email = strtolower(sanitize($_POST['email'] ?? ''));
$verification = sanitize($_POST['verification'] ?? '');
$file = $_FILES['file'];

if (!$ticketCode || !$email || !$verification) {
    jsonError('ticket_code, email, dan PIN wajib diisi.', 400);
}
if (!preg_match('/^[0-9]+@mahasiswa\.upnvj\.ac\.id$/', $email)) {
    jsonError('Email tidak valid.', 400);
}
if ($file['size'] > $MAX_UPLOAD_SIZE) {
    jsonError('Ukuran file maksimal 5MB.', 413);
}

$allowedMime = [
    'image/jpeg' => 'jpg',
    'image/png'  => 'png',
    'image/gif'  => 'gif',
    'application/pdf' => 'pdf',
    'application/msword' => 'doc',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document' => 'docx',
];
$finfo = new finfo(FILEINFO_MIME_TYPE);
$mime = $finfo->file($file['tmp_name']);
if (!isset($allowedMime[$mime])) {
    jsonError('Tipe file tidak didukung.', 415);
}
$ext = $allowedMime[$mime];

$stmt = $pdo->prepare('SELECT COUNT(*) as cnt FROM ticket_access_attempts WHERE UPPER(TRIM(ticket_code)) = UPPER(?) AND attempted_at > DATE_SUB(NOW(), INTERVAL 15 MINUTE)');
$stmt->execute([$ticketCode]);
$failedAttempts = $stmt->fetch()['cnt'];
if ($failedAttempts >= 10) {
    jsonError('Terlalu banyak percobaan. Coba lagi dalam beberapa menit.', 429);
}

$stmt = $pdo->prepare('SELECT ticket_code, email, status, attachment_url, created_at, verification_code FROM tickets WHERE UPPER(TRIM(ticket_code)) = UPPER(?) LIMIT 1');
$stmt->execute([$ticketCode]);
$ticket = $stmt->fetch();

if (!$ticket) {
    jsonError('Kode tiket tidak ditemukan.', 404);
}
if (strtolower($ticket['email']) !== $email) {
    $stmt = $pdo->prepare('INSERT INTO ticket_access_attempts (id, ticket_code, attempted_at) VALUES (?, ?, NOW())');
    $stmt->execute([generateUUID(), $ticketCode]);
    jsonError('Lampiran hanya untuk tiket milik email yang sama.', 403);
}
if ($ticket['verification_code'] !== $verification) {
    $stmt = $pdo->prepare('INSERT INTO ticket_access_attempts (id, ticket_code, attempted_at) VALUES (?, ?, NOW())');
    $stmt->execute([generateUUID(), $ticketCode]);
    jsonError('PIN tidak valid.', 401);
}
if (!empty($ticket['attachment_url'])) {
    jsonError('Tiket ini sudah memiliki lampiran.', 409);
}
if (!in_array($ticket['status'], ['PENDING', 'IN_REVIEW'], true)) {
    jsonError('Tiket sudah diproses; lampiran tidak bisa ditambahkan lagi.', 409);
}
if (strtotime($ticket['created_at']) < time() - 86400) {
    jsonError('Batas waktu unggah lampiran (24 jam) sudah lewat.', 409);
}

if (!is_dir($UPLOAD_DIR) && !mkdir($UPLOAD_DIR, 0755, true) && !is_dir($UPLOAD_DIR)) {
    jsonError('Direktori upload tidak tersedia.', 500);
}

$storedName = 'lampiran_' . time() . '_' . bin2hex(random_bytes(4)) . '.' . $ext;
$dest = $UPLOAD_DIR . $storedName;

if (!move_uploaded_file($file['tmp_name'], $dest)) {
    jsonError('Gagal menyimpan file.', 500);
}

$stmt = $pdo->prepare('UPDATE tickets SET attachment_url = ? WHERE ticket_code = ?');
$stmt->execute([$storedName, $ticket['ticket_code']]);

jsonResponse(['attachment_url' => $storedName], 201);