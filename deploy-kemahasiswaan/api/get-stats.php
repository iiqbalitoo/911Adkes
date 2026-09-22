<?php
require_once __DIR__ . '/config.php';
require_once __DIR__ . '/helpers.php';

setCorsHeaders();
requireMethod('GET');

$stmt = $pdo->query("
    SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN status = 'PENDING' THEN 1 ELSE 0 END) AS pending,
        SUM(CASE WHEN status IN ('IN_REVIEW','AUDIENSI') THEN 1 ELSE 0 END) AS in_process,
        SUM(CASE WHEN status = 'RESOLVED' THEN 1 ELSE 0 END) AS resolved
    FROM tickets
");
$row = $stmt->fetch();

jsonResponse([
    'total'      => (int)($row['total'] ?? 0),
    'pending'    => (int)($row['pending'] ?? 0),
    'in_process' => (int)($row['in_process'] ?? 0),
    'resolved'   => (int)($row['resolved'] ?? 0),
], 200);