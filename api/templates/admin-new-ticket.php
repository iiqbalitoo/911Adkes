<?php

function renderAdminNewTicketEmail(array $record): string
{
    $e = function ($v) {
        return htmlspecialchars((string)($v ?? ''), ENT_QUOTES, 'UTF-8');
    };

    $code = $e($record['ticket_code']);
    $name = $e($record['full_name']);
    $email = $e($record['email']);
    $faculty = $e($record['faculty']);
    $study = $e($record['study_program']);
    $category = $e($record['category']);
    $title = $e($record['title']);
    $description = nl2br($e($record['description']));
    $trackingUrl = 'https://kemahasiswaan.tech/admin/';
    $createdAt = $e($record['created_at'] ?? date('Y-m-d H:i:s'));

    return <<<HTML
<div style="font-family:Arial,sans-serif;line-height:1.6;color:#15372d;max-width:600px">
  <h2 style="color:#047857">Laporan Baru Masuk — {$code}</h2>
  <table style="width:100%;border-collapse:collapse;margin:12px 0">
    <tr><td style="padding:6px 0;font-weight:bold;width:140px">Kode Tiket</td><td style="padding:6px 0">{$code}</td></tr>
    <tr><td style="padding:6px 0;font-weight:bold">Nama</td><td style="padding:6px 0">{$name}</td></tr>
    <tr><td style="padding:6px 0;font-weight:bold">Email</td><td style="padding:6px 0">{$email}</td></tr>
    <tr><td style="padding:6px 0;font-weight:bold">Fakultas</td><td style="padding:6px 0">{$faculty}</td></tr>
    <tr><td style="padding:6px 0;font-weight:bold">Program Studi</td><td style="padding:6px 0">{$study}</td></tr>
    <tr><td style="padding:6px 0;font-weight:bold">Kategori</td><td style="padding:6px 0">{$category}</td></tr>
    <tr><td style="padding:6px 0;font-weight:bold">Judul</td><td style="padding:6px 0">{$title}</td></tr>
    <tr><td style="padding:6px 0;font-weight:bold">Waktu</td><td style="padding:6px 0">{$createdAt}</td></tr>
  </table>
  <p style="font-weight:bold">Isi Laporan:</p>
  <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:12px">{$description}</div>
  <p style="margin-top:18px"><a href="{$trackingUrl}" style="display:inline-block;background:#047857;color:#fff;padding:12px 18px;text-decoration:none;border-radius:6px">Buka Admin Panel</a></p>
  <p style="font-size:12px;color:#64748b">Notifikasi otomatis dari sistem 911Adkes.</p>
</div>
HTML;
}
