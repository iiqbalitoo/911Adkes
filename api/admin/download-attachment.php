<?php
require_once __DIR__ . '/../config.php';
require_once __DIR__ . '/../helpers.php';
require_once __DIR__ . '/../auth.php';

requireAuth();
requireMethod('GET');

$name = basename(sanitize($_GET['file'] ?? ''));
if ($name === '' || !preg_match('/^lampiran_[A-Za-z0-9_]+\.(jpg|jpeg|png|gif|pdf|doc|docx)$/i', $name)) {
    http_response_code(400);
    exit('Nama file tidak valid.');
}

$path = $UPLOAD_DIR . $name;
if (!is_file($path)) {
    http_response_code(404);
    exit('File tidak ditemukan.');
}

$finfo = new finfo(FILEINFO_MIME_TYPE);
$mime = $finfo->file($path) ?: 'application/octet-stream';

header('Content-Type: ' . $mime);
header('Content-Length: ' . filesize($path));
header('Content-Disposition: inline; filename="' . $name . '"');
header('X-Content-Type-Options: nosniff');
// PII: jangan di-cache peramban/proxy, dan file tidak boleh
// memuat sumber daya lain walau tipe yang aneh lolos validasi.
header('Cache-Control: private, no-store');
header("Content-Security-Policy: default-src 'none'; sandbox");
readfile($path);