<?php
require_once __DIR__ . '/config.php';
require_once __DIR__ . '/helpers.php';

setCorsHeaders();
requireMethod('POST');

$data = getJsonInput();
$codes = $data['p_codes'] ?? [];
$pins  = $data['p_pins'] ?? [];

if (!is_array($codes) || !is_array($pins) || count($codes) !== count($pins) || count($codes) === 0) {
    jsonResponse([], 200);
}

if (count($codes) > 5) {
    jsonError('Terlalu banyak kode dalam satu permintaan.', 400);
}

foreach ($codes as $code) {
    $stmt = $pdo->prepare('SELECT COUNT(*) as cnt FROM ticket_access_attempts WHERE UPPER(TRIM(ticket_code)) = UPPER(?) AND attempted_at > DATE_SUB(NOW(), INTERVAL 15 MINUTE)');
    $stmt->execute([sanitize($code)]);
    if ($stmt->fetch()['cnt'] >= 10) {
        jsonError('Terlalu banyak percobaan. Coba lagi dalam beberapa menit.', 429);
    }
}

$matched = [];
$pairs = [];
foreach ($codes as $i => $code) {
    $c = sanitize($code);
    $p = sanitize($pins[$i] ?? '');
    $pairs[$c] = $p;
    $stmt = $pdo->prepare('SELECT ticket_code, title, status, created_at FROM tickets WHERE UPPER(TRIM(ticket_code)) = UPPER(?) AND TRIM(verification_code) = TRIM(?) LIMIT 1');
    $stmt->execute([$c, $p]);
    $row = $stmt->fetch();
    if ($row) {
        $matched[] = $row;
    } else {
        $stmt = $pdo->prepare('INSERT INTO ticket_access_attempts (id, ticket_code, attempted_at) VALUES (?, ?, NOW())');
        $stmt->execute([generateUUID(), $c]);
    }
}

usort($matched, function ($a, $b) {
    return strcmp($b['created_at'], $a['created_at']);
});

jsonResponse($matched, 200);