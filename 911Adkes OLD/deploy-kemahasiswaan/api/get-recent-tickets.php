<?php
require_once __DIR__ . '/config.php';
require_once __DIR__ . '/helpers.php';

setCorsHeaders();
requireMethod('GET');

$stmt = $pdo->query('SELECT created_at, category, status FROM tickets ORDER BY created_at DESC LIMIT 10');
$rows = $stmt->fetchAll();

jsonResponse($rows, 200);