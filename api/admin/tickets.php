<?php
require_once __DIR__ . '/../config.php';
require_once __DIR__ . '/../helpers.php';
require_once __DIR__ . '/../auth.php';

setCorsHeaders();
requireMethod('GET');
requireAuth();

$page = max(0, (int)($_GET['page'] ?? 0));
$size = 50;
$offset = $page * $size;

$where = [];
$params = [];

if (!empty($_GET['status'])) {
    $where[] = 'status = ?';
    $params[] = sanitize($_GET['status']);
}
if (!empty($_GET['faculty'])) {
    $where[] = 'faculty = ?';
    $params[] = sanitize($_GET['faculty']);
}
if (!empty($_GET['category'])) {
    $where[] = 'category = ?';
    $params[] = sanitize($_GET['category']);
}
if (!empty($_GET['dateFrom'])) {
    $where[] = 'created_at >= ?';
    $params[] = sanitize($_GET['dateFrom']) . ' 00:00:00';
}
if (!empty($_GET['dateTo'])) {
    $where[] = 'created_at < DATE_ADD(?, INTERVAL 1 DAY)';
    $params[] = sanitize($_GET['dateTo']) . ' 00:00:00';
}
if (!empty($_GET['search'])) {
    $term = trim(preg_replace('/[,()%_\\\\]/', ' ', sanitize($_GET['search'])));
    if ($term !== '') {
        $where[] = '(ticket_code LIKE ? OR full_name LIKE ? OR title LIKE ?)';
        $like = '%' . $term . '%';
        array_push($params, $like, $like, $like);
    }
}

$whereSql = $where ? (' WHERE ' . implode(' AND ', $where)) : '';

$countStmt = $pdo->prepare('SELECT COUNT(*) as cnt FROM tickets' . $whereSql);
$countStmt->execute($params);
$total = (int)$countStmt->fetch()['cnt'];

/* Kolom eksplisit: `verification_code` (PIN pelacak milik mahasiswa) sengaja
   TIDAK ikut. Admin tidak memakainya, tapi bocor ke CSV bila pakai SELECT *. */
$dataStmt = $pdo->prepare(
    'SELECT id, created_at, updated_at, updated_by, ticket_code, full_name, email,
            faculty, study_program, category, title, description, attachment_url,
            status, admin_notes
     FROM tickets' . $whereSql . ' ORDER BY created_at DESC LIMIT ' . $size . ' OFFSET ' . $offset
);
$dataStmt->execute($params);
$rows = $dataStmt->fetchAll();

$statusStmt = $pdo->query('SELECT status, COUNT(*) as cnt FROM tickets GROUP BY status');
$statusCounts = [];
foreach ($statusStmt->fetchAll() as $r) {
    $statusCounts[$r['status']] = (int)$r['cnt'];
}

jsonResponse([
    'tickets'      => $rows,
    'total'        => $total,
    'page'         => $page,
    'page_size'    => $size,
    'status_counts' => $statusCounts,
], 200);