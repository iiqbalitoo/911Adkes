<?php
defined('API_LOADED') || require_once __DIR__ . '/config.php';

/**
 * Role aktif, diambil dari DATABASE — bukan dari sesi.
 *
 * Alasan: `$_SESSION['admin_role']` adalah salinan yang membeku sampai sesi
 * habis. Kalau akun dihapus atau perannya diturunkan, pemegang sesi lama
 * tetap superadmin selama 8 jam. Dengan ini, perubahan berlaku seketika.
 */
function currentRole(): ?string
{
    global $pdo;

    if (empty($_SESSION['admin_id'])) {
        return null;
    }

    static $cached = null;
    if ($cached !== null) {
        return $cached;
    }

    try {
        $stmt = $pdo->prepare('SELECT role FROM admin_users WHERE id = ? LIMIT 1');
        $stmt->execute([$_SESSION['admin_id']]);
        $row = $stmt->fetch();
    } catch (PDOException $e) {
        // Jangan putuskan sesi hanya karena DB kedengkuk — catat dan pakai
        // role sesi sebagai fallback agar admin tidak terkunci mendadak.
        error_log('AUTH: gagal membaca role dari DB (' . $e->getMessage() . ') — memakai role sesi.');
        $cached = $_SESSION['admin_role'] ?? null;
        return $cached;
    }

    if (!$row) {
        // Akun sudah dihapus → sesi ini tidak berhak lagi
        $_SESSION = [];
        if (ini_get('session.use_cookies')) {
            $p = session_get_cookie_params();
            setcookie(session_name(), '', time() - 42000, $p['path'], $p['domain'], $p['secure'], $p['httponly']);
        }
        session_destroy();
        return null;
    }

    $cached = $row['role'];
    $_SESSION['admin_role'] = $cached; // jaga kesesuaian dua arah
    return $cached;
}

function isLoggedIn(): bool
{
    return currentRole() !== null;
}

function requireAuth(): void
{
    if (!isLoggedIn()) {
        http_response_code(401);
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode(['error' => 'Sesi login tidak valid.']);
        exit;
    }
}

function requireSuperadmin(): void
{
    requireAuth();
    if (currentRole() !== 'superadmin') {
        http_response_code(403);
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode(['error' => 'Akses ditolak. Hanya superadmin.']);
        exit;
    }
}

function getAdminEmail(): string
{
    return $_SESSION['admin_email'] ?? '';
}
