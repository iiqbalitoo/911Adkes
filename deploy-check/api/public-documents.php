<?php
require_once __DIR__ . '/config.php';
require_once __DIR__ . '/helpers.php';

setCorsHeaders();
requireMethod('GET');

$stmt = $pdo->query('SELECT * FROM public_documents WHERE is_active = 1 ORDER BY sort_order ASC, created_at DESC');
jsonResponse($stmt->fetchAll(), 200);