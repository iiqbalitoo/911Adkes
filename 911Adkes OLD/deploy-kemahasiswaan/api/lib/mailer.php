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
    curl_close($ch);

    if ($resp === false || $code >= 300) {
        error_log('Mailer: Brevo gagal (HTTP ' . $code . '): ' . (string)$resp);
        return false;
    }
    return true;
}