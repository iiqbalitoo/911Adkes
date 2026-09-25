<?php

function renderTicketEmail(array $record, bool $isInsert, string $statusLabel): string
{
    global $PUBLIC_TRACKING_URL;

    $e = function ($v) {
        return htmlspecialchars((string)($v ?? ''), ENT_QUOTES, 'UTF-8');
    };
    $name = $e($record['full_name'] ?? '');
    $code = $e($record['ticket_code'] ?? '');
    $status = $e($statusLabel);
    $trackingUrl = $e($PUBLIC_TRACKING_URL ?: 'https://kemahasiswaan.tech/#hotline');
    $intro = $isInsert
        ? 'Laporan kamu sudah diterima dan akan ditinjau oleh tim.'
        : 'Ada pembaruan pada laporan kamu.';
    $note = !empty($record['admin_notes'])
        ? '<p><strong>Catatan admin:</strong><br>' . $e($record['admin_notes']) . '</p>'
        : '';

    return <<<HTML
<div style="font-family:Arial,sans-serif;line-height:1.6;color:#15372d;max-width:600px">
  <h2 style="color:#047857">Kemahasiswaan BEM UPNVJ</h2>
  <p>Halo, {$name}.</p>
  <p>{$intro}</p>
  <p><strong>Kode tiket:</strong> {$code}<br>
  <strong>Status:</strong> {$status}</p>
  {$note}
  <p><a href="{$trackingUrl}" style="display:inline-block;background:#047857;color:#fff;padding:12px 18px;text-decoration:none;border-radius:6px">Cek progres laporan</a></p>
  <p style="font-size:12px;color:#64748b">Simpan kode tiket dan PIN verifikasi kamu. Jangan membalas email ini.</p>
</div>
HTML;
}