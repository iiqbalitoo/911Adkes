<?php
require_once __DIR__ . '/config.php';
require_once __DIR__ . '/helpers.php';

setCorsHeaders();
requireMethod('GET');

$stmt = $pdo->query('SELECT permalink, created_at_ig FROM instagram_feeds ORDER BY created_at_ig DESC LIMIT 20');
jsonResponse($stmt->fetchAll(), 200);