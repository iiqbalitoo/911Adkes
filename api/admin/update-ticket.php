<?php
require_once __DIR__ . '/../config.php';
require_once __DIR__ . '/../helpers.php';
require_once __DIR__ . '/../auth.php';
require_once __DIR__ . '/../lib/mailer.php';

setCorsHeaders();
requireMethod('POST');
requireAuth();

$data = getJsonInput();
$ticketId = sanitize($data['p_ticket_id'] ?? '');
$status   = sanitize($data['p_status'] ?? '');
$notesRaw = $data['p_admin_notes'] ?? null;

if (!$ticketId || !$status) {
    jsonError('ID tiket dan status wajib diisi.', 400);
}
if (!in_array($status, $VALID_STATUSES, true)) {
    jsonError('Status tidak valid.', 400);
}
if ($notesRaw !== null && strlen((string)$notesRaw) > 5000) {
    jsonError('Catatan terlalu panjang.', 400);
}

$stmt = $pdo->prepare('SELECT ticket_code, full_name, email, status, admin_notes FROM tickets WHERE id = ? LIMIT 1');
$stmt->execute([$ticketId]);
$old = $stmt->fetch();
if (!$old) {
    jsonError('Tiket tidak ditemukan.', 404);
}

$notesSql = ($notesRaw === null)
    ? 'admin_notes = admin_notes'
    : 'admin_notes = NULLIF(TRIM(?), \'\')';
$params = [$status];
if ($notesRaw !== null) {
    $params[] = sanitize((string)$notesRaw);
}
$params[] = getAdminEmail();
$params[] = $ticketId;

$stmt = $pdo->prepare("UPDATE tickets SET status = ?, {$notesSql}, updated_by = ? WHERE id = ?");
$stmt->execute($params);

$newNotes = ($notesRaw === null) ? $old['admin_notes'] : (trim((string)$notesRaw) === '' ? null : sanitize((string)$notesRaw));
$statusChanged = $old['status'] !== $status;
$notesChanged = ($old['admin_notes'] ?? null) !== $newNotes;

if ($statusChanged || $notesChanged) {
    sendTicketNotification([
        'type'        => 'UPDATE',
        'ticket_code' => $old['ticket_code'],
        'full_name'   => $old['full_name'],
        'email'       => $old['email'],
        'status'      => $status,
        'admin_notes' => $newNotes,
    ]) or error_log('Mailer: Gagal kirim email UPDATE untuk tiket ' . $old['ticket_code']);
}

jsonResponse(['updated' => true], 200);