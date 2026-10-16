<?php
require_once __DIR__ . '/config.php';
require_once __DIR__ . '/helpers.php';
require_once __DIR__ . '/lib/mailer.php';

setCorsHeaders();
requireMethod('POST');

$data = getJsonInput();

// Rate limit per IP: satu pelaku tidak bisa memutar banyak email
rateLimit('ticket_ip_hour', clientIp(), 5, 3600);
rateLimit('ticket_ip_day', clientIp(), 20, 86400);

$name          = sanitize($data['p_full_name'] ?? '');
$email         = strtolower(sanitize($data['p_email'] ?? ''));
$faculty       = sanitize($data['p_faculty'] ?? '');
$studyProgram  = sanitize($data['p_study_program'] ?? '');
$category      = sanitize($data['p_category'] ?? '');
$title         = sanitize($data['p_title'] ?? '');
$description   = sanitize($data['p_description'] ?? '');
$attachmentUrl = sanitize($data['p_attachment_url'] ?? '');

if (strlen($name) < 2 || strlen($title) < 3 || strlen($description) < 10) {
    jsonError('Input laporan terlalu pendek.', 400);
}

if (!preg_match('/^[0-9]+@mahasiswa\.upnvj\.ac\.id$/', $email)) {
    jsonError('Gunakan email kampus dengan format NIM@mahasiswa.upnvj.ac.id.', 400);
}

if (strlen($name) > 100 || strlen($email) > 150 || strlen($faculty) > 20 ||
    strlen($studyProgram) > 120 || strlen($category) > 50 || strlen($title) > 200 ||
    strlen($description) > 5000 || strlen($attachmentUrl) > 500) {
    jsonError('Input laporan melebihi batas.', 400);
}

if (!in_array($category, $VALID_CATEGORIES)) {
    jsonError('Kategori tidak valid.', 400);
}

if ($attachmentUrl && !preg_match('/^([A-Za-z0-9]{3}-[A-F0-9]{6}\/)?lampiran_[A-Za-z0-9_]+\.(jpg|jpeg|png|gif|pdf|doc|docx)$/i', $attachmentUrl)) {
    jsonError('Lampiran tidak valid.', 400);
}

/* Verifikasi CAPTCHA di sisi SERVER — inilah verifikasi yang sesungguhnya.
   Token dikirim pengguna dan dicek ulang ke Cloudflare tepat sebelum tiket
   disimpan; verifikasi dari browser saja bisa dilewati. */
$turnstileResponse = is_string($data['cf_turnstile_response'] ?? null) ? $data['cf_turnstile_response'] : '';
if (!verifyTurnstile($turnstileResponse)) {
    jsonError('Verifikasi CAPTCHA gagal. Muat ulang halaman lalu coba lagi.', 403);
}

$stmt = $pdo->prepare('SELECT COUNT(*) as cnt FROM tickets WHERE LOWER(email) = LOWER(?) AND created_at > DATE_SUB(NOW(), INTERVAL 30 MINUTE)');
$stmt->execute([$email]);
$recent30 = $stmt->fetch()['cnt'];
if ($recent30 >= 3) {
    jsonError('Terlalu banyak laporan dari email ini. Coba lagi nanti.', 429);
}

$stmt = $pdo->prepare('SELECT COUNT(*) as cnt FROM tickets WHERE LOWER(email) = LOWER(?) AND created_at > DATE_SUB(NOW(), INTERVAL 24 HOUR)');
$stmt->execute([$email]);
$recent24h = $stmt->fetch()['cnt'];
if ($recent24h >= 20) {
    jsonError('Batas laporan harian untuk email ini tercapai. Coba lagi besok.', 429);
}

$ticketCode = generateTicketCode($pdo);
$verificationCode = generateVerificationCode();

try {
    $pdo->beginTransaction();
    
    $stmt = $pdo->prepare('
        INSERT INTO tickets (
            id, ticket_code, full_name, email, faculty, study_program,
            category, title, description, attachment_url, status, verification_code
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ');
    $stmt->execute([
        generateUUID(),
        $ticketCode,
        $name,
        $email,
        $faculty,
        $studyProgram,
        $category,
        $title,
        $description,
        $attachmentUrl ?: null,
        'PENDING',
        $verificationCode
    ]);
    
    $pdo->commit();
} catch (Exception $e) {
    $pdo->rollBack();
    error_log('Submit ticket error: ' . $e->getMessage());
    jsonError('Gagal menyimpan tiket. Silakan coba lagi.', 500);
}

sendTicketNotification([
    'type'        => 'INSERT',
    'ticket_code' => $ticketCode,
    'full_name'   => $name,
    'email'       => $email,
    'status'      => 'PENDING',
    'admin_notes' => null,
]) or error_log('Mailer: Gagal kirim email INSERT untuk tiket ' . $ticketCode);

sendAdminNewTicketNotification([
    'ticket_code'  => $ticketCode,
    'full_name'    => $name,
    'email'        => $email,
    'faculty'      => $faculty,
    'study_program' => $studyProgram,
    'category'     => $category,
    'title'        => $title,
    'description'  => $description,
    'created_at'   => date('Y-m-d H:i:s'),
]);

jsonResponse([
    'ticket_code'     => $ticketCode,
    'verification_code' => $verificationCode
], 201);
