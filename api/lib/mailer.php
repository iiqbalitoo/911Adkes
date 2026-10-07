<?php

require_once __DIR__ . '/../templates/ticket-email.php';

function sendTicketNotification(array $record): bool
{
    global $BREVO_API_KEY, $MAIL_FROM_EMAIL, $MAIL_FROM_NAME, $PUBLIC_TRACKING_URL;

    if (empty($record['email']) || !preg_match('/^[0-9]+@mahasiswa\.upnvj\.ac\.id$/', $record['email'])) {
        return false;
    }
    if ($BREVO_API_KEY === '' || $MAIL_FROM_EMAIL === '') {
        error_log('Mailer: BREVO_API_KEY / MAIL_FROM_EMAIL belum dikonfigurasi.');
        return false;
    }

    $isInsert = ($record['type'] ?? '') === 'INSERT';
    $statusLabel = [
        'PENDING'   => 'Menunggu peninjauan',
        'IN_REVIEW' => 'Sedang ditinjau',
        'AUDIENSI'  => 'Dalam proses audiensi',
        'RESOLVED'  => 'Sudah ditangani',
        'REJECTED'  => 'Tidak dapat dilanjutkan',
    ][$record['status']] ?? $record['status'];

    $subject = $isInsert
        ? '[911Adkes] Laporan ' . $record['ticket_code'] . ' berhasil diterima'
        : '[911Adkes] Pembaruan tiket ' . $record['ticket_code'] . ': ' . $statusLabel;

    $html = renderTicketEmail($record, $isInsert, $statusLabel);

    $payload = [
        'sender'      => ['name' => $MAIL_FROM_NAME, 'email' => $MAIL_FROM_EMAIL],
        'to'          => [['email' => $record['email'], 'name' => mb_substr((string)($record['full_name'] ?? ''), 0, 100)]],
        'subject'     => $subject,
        'htmlContent' => $html,
    ];

    $ch = curl_init('https://api.brevo.com/v3/smtp/email');
    curl_setopt_array($ch, [
        CURLOPT_POST           => true,
        CURLOPT_HTTPHEADER     => ['api-key: ' . $BREVO_API_KEY, 'Content-Type: application/json'],
        CURLOPT_POSTFIELDS     => json_encode($payload),
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT        => 15,
    ]);
    $resp = curl_exec($ch);
    $code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $curlErr = curl_error($ch);
    $curlNoErr = curl_errno($ch);
    curl_close($ch);

    if ($resp === false || $code >= 300) {
        $body = $resp !== false ? (string)$resp : 'no response';
        error_log('Mailer: Brevo gagal (HTTP=' . $code . ', curl_errno=' . $curlNoErr . ', curl_err=' . $curlErr . '): ' . $body);
        return false;
    }
    return true;
}

function sendAdminLoginNotification(string $adminEmail, string $role): bool
{
    global $BREVO_API_KEY, $MAIL_FROM_EMAIL, $MAIL_FROM_NAME;

    if ($BREVO_API_KEY === '' || $MAIL_FROM_EMAIL === '') {
        error_log('Mailer: BREVO_API_KEY / MAIL_FROM_EMAIL belum dikonfigurasi.');
        return false;
    }

    $subject = '[911Adkes] Login admin: ' . $adminEmail . ' (' . $role . ')';
    $html = '<div style="font-family:Arial,sans-serif;line-height:1.6;color:#15372d;max-width:600px">'
        . '<h2 style="color:#047857">Login Admin</h2>'
        . '<p><strong>Email:</strong> ' . htmlspecialchars($adminEmail, ENT_QUOTES, 'UTF-8') . '</p>'
        . '<p><strong>Role:</strong> ' . htmlspecialchars($role, ENT_QUOTES, 'UTF-8') . '</p>'
        . '<p><strong>Waktu:</strong> ' . date('Y-m-d H:i:s') . '</p>'
        . '<p>Jika ini bukan kamu, segera ubah password.</p>'
        . '</div>';

    $payload = [
        'sender'      => ['name' => $MAIL_FROM_NAME, 'email' => $MAIL_FROM_EMAIL],
        'to'          => [['email' => $adminEmail, 'name' => $adminEmail]],
        'subject'     => $subject,
        'htmlContent' => $html,
    ];

    $ch = curl_init('https://api.brevo.com/v3/smtp/email');
    curl_setopt_array($ch, [
        CURLOPT_POST           => true,
        CURLOPT_HTTPHEADER     => ['api-key: ' . $BREVO_API_KEY, 'Content-Type: application/json'],
        CURLOPT_POSTFIELDS     => json_encode($payload),
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT        => 15,
    ]);
    $resp = curl_exec($ch);
    $code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $curlErr = curl_error($ch);
    $curlNoErr = curl_errno($ch);
    curl_close($ch);

    if ($resp === false || $code >= 300) {
        $body = $resp !== false ? (string)$resp : 'no response';
        error_log('Mailer: Brevo admin-login gagal (HTTP=' . $code . ', curl_errno=' . $curlNoErr . ', curl_err=' . $curlErr . '): ' . $body);
        return false;
    }
    return true;
}

function sendAdminNewTicketNotification(array $record): void
{
    global $pdo, $BREVO_API_KEY, $MAIL_FROM_EMAIL, $MAIL_FROM_NAME;

    if ($BREVO_API_KEY === '' || $MAIL_FROM_EMAIL === '') return;

    require_once __DIR__ . '/../templates/admin-new-ticket.php';

    $stmt = $pdo->query("SELECT email FROM admin_users");
    $admins = $stmt->fetchAll();
    if (!$admins) return;

    $html = renderAdminNewTicketEmail($record);
    $subject = '[911Adkes] Laporan baru: ' . ($record['ticket_code'] ?? '');

    foreach ($admins as $admin) {
        $payload = [
            'sender'      => ['name' => $MAIL_FROM_NAME, 'email' => $MAIL_FROM_EMAIL],
            'to'          => [['email' => $admin['email']]],
            'subject'     => $subject,
            'htmlContent' => $html,
        ];

        $ch = curl_init('https://api.brevo.com/v3/smtp/email');
        curl_setopt_array($ch, [
            CURLOPT_POST           => true,
            CURLOPT_HTTPHEADER     => ['api-key: ' . $BREVO_API_KEY, 'Content-Type: application/json'],
            CURLOPT_POSTFIELDS     => json_encode($payload),
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT        => 15,
        ]);
        $resp = curl_exec($ch);
        $code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $curlErr = curl_error($ch);
        curl_close($ch);

        if ($resp === false || $code >= 300) {
            error_log('Mailer: Notif admin baru tiket gagal ke ' . $admin['email'] . ' (HTTP=' . $code . '): ' . ($resp ?: $curlErr));
        }
    }
}