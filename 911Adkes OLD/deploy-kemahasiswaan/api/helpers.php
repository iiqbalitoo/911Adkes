<?php
defined('API_LOADED') || require_once __DIR__ . '/config.php';

function jsonResponse($data, int $status = 200): void {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}

function jsonError(string $message, int $status = 400): void {
    jsonResponse(['error' => $message], $status);
}

function sanitize(?string $str): string {
    if ($str === null) return '';
    // TRIM SAJA. Jangan escape di sini: output di-escape saat render (escapeHtml
    // di JS / htmlspecialchars di template email). Escape di input bikin teks
    // tersimpan double-escaped ke DB ("&" jadi "&amp;" permanen).
    return trim($str);
}

function generateTicketCode(PDO $pdo): string {
    for ($i = 0; $i < 100; $i++) {
        $code = 'ADK-' . strtoupper(substr(bin2hex(random_bytes(3)), 0, 6));
        $stmt = $pdo->prepare('SELECT 1 FROM tickets WHERE ticket_code = ? LIMIT 1');
        $stmt->execute([$code]);
        if (!$stmt->fetch()) return $code;
    }
    throw new RuntimeException('Failed to generate unique ticket code');
}

function generateVerificationCode(): string {
    return str_pad((string)(random_int(0, 999999)), 6, '0', STR_PAD_LEFT);
}

function generateUUID(): string {
    $data = random_bytes(16);
    $data[6] = chr(ord($data[6]) & 0x0f | 0x40);
    $data[8] = chr(ord($data[8]) & 0x3f | 0x80);
    return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($data), 4));
}

function requireMethod(string $method): void {
    if ($_SERVER['REQUEST_METHOD'] !== $method) {
        jsonError('Method not allowed', 405);
    }
}

function getJsonInput(): array {
    $raw = file_get_contents('php://input');
    $data = json_decode($raw, true);
    return is_array($data) ? $data : [];
}

function setCorsHeaders(): void {
    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    $allowed = ['https://kemahasiswaan.tech'];
    if (in_array($origin, $allowed, true)) {
        header("Access-Control-Allow-Origin: {$origin}");
    } else {
        header('Access-Control-Allow-Origin: https://kemahasiswaan.tech');
    }
    header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
    header('Access-Control-Allow-Headers: Content-Type');
    header('Access-Control-Allow-Credentials: true');
    if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
        http_response_code(204);
        exit;
    }
}

$VALID_CATEGORIES = ['AKADEMIK', 'UKT_FINANSIAL', 'FASILITAS', 'KEAMANAN_DIGITAL', 'ASPIRASI_GENERAL'];
$VALID_STATUSES   = ['PENDING', 'IN_REVIEW', 'AUDIENSI', 'RESOLVED', 'REJECTED'];
