<?php
defined('API_LOADED') || require_once __DIR__ . '/config.php';

function isLoggedIn(): bool {
    return !empty($_SESSION['admin_id']) && !empty($_SESSION['admin_role']);
}

function requireAuth(): void {
    if (!isLoggedIn()) {
        http_response_code(401);
        echo json_encode(['error' => 'Sesi login tidak valid.']);
        exit;
    }
}

function requireSuperadmin(): void {
    requireAuth();
    if (($_SESSION['admin_role'] ?? '') !== 'superadmin') {
        http_response_code(403);
        echo json_encode(['error' => 'Akses ditolak. Hanya superadmin.']);
        exit;
    }
}

function getAdminEmail(): string {
    return $_SESSION['admin_email'] ?? '';
}
