Runbook: Hardening non-Supabase (prioritas sekarang)

Tujuan: langkah-langkah yang bisa dikerjakan tanpa menjalankan migration DB di Supabase. Fokus: rate-limiting, storage policies pada provider, signed-upload pattern (server-side skeleton), test scripts, dan sinkronisasi UI backup.

1) Sinkronisasi UI backup (sudah otomatis diperbarui di repo)
- Backup UI files yang masih melakukan otorisasi berbasis email telah diperbarui agar memeriksa admin_users.user_id = session.user.id.
- Verifikasi: buka file backup/ui-before-redesign-2026-08-23/superadmin.html dan pastikan setiap .eq('email', ...) telah diganti menjadi .eq('user_id', session.user.id) atau .eq('user_id', data.session.user.id).

2) Rate-limiting (application layer)
- File helper tersedia: rateLimiter.js di root repo. Integrasi contoh (Express):

  const express = require('express');
  const rateLimiter = require('./rateLimiter');
  const app = express();
  app.use(rateLimiter({ windowMs: 60*1000, maxRequests: 60 }));

- Untuk produksi multi-instance: gunakan Redis-based limiter (e.g. express-rate-limit with rate-limit-redis) dan set rule: uploads: 5/min per IP, submit_ticket: 10/min per IP, admin RPC: limit by API key or service role.

3) Signed-upload flow (server-side skeleton)
- Rationale: jangan biarkan anonymous client mengunggah langsung tanpa pemeriksaan ukuran/MIME di server/provider.
- Pattern minimal sekarang (skeleton):
  a) Client meminta signed upload token ke server (endpoint /sign-upload) menyertakan Authorization header dengan session JWT.
  b) Server memverifikasi JWT (menggunakan SUPABASE_SERVICE_ROLE_KEY atau introspeksi ke Auth) dan memeriksa apakah ukuran & MIME diizinkan.
  c) Server mengembalikan URL upload yang valid atau menerima file dan meneruskan ke provider.
- Catatan: implementasi actual memerlukan kredensial provider (Supabase service key atau S3 credentials). Karena Supabase ditunda, siapkan skeleton endpoint di server dan deploy nanti.

4) Storage provider hard limits
- Atur batas di dashboard provider (S3, Supabase Storage, atau provider lain): max file size 5MB, allowed MIME types (image/jpeg, image/png, application/pdf), dan aktifkan virus scan jika tersedia.
- Jika provider tidak mendukung, enforce server-side check: verify Content-Type & Content-Length before accepting upload; trim & reject non-conforming uploads.

5) Webhook secret handling (rotate & fail-safe)
- Do not keep placeholder secrets in repo. Use environment secrets in deployment.
- Runbook step:
  a) Generate strong secret (at least 32 bytes base64).
  b) Set secret in environment where Edge Function / webhook handler runs.
  c) Update triggers / webhook validation to compare header in a timing-safe way.
- A migration already includes fail-fast check for placeholder secret; DO NOT run migration until secret is set.

6) Tests & verification
- File supabase_test.js added: can be run with node after setting SUPABASE_URL and SUPABASE_ANON_KEY in environment.
- File verify_checks.sql added: paste into Supabase SQL Editor to inspect admin_users mapping and RLS/policy presence.

7) Next operational steps to follow (when ready to touch Supabase)
- Backup DB
- Run migration-rbac-auth-uid.sql (backfill admin_users.user_id)
- Verify admin accounts & remove seeded privileged email inserts
- Run verify_checks.sql

8) Notes about Cloudflare / WAF
- You mentioned tidak ada Cloudflare. Alternatif:
  - If hosting on Vercel: use Vercel Edge middleware, rate-limiting with edge functions or integration with Upstash (Redis)
  - If hosting on plain VPS: use iptables + fail2ban for basic protections or deploy Nginx with limit_req_zone

Jika mau, langkah berikutnya yang saya terapkan sekarang di repo:
- [x] Perbaikan backup UI (sudah dibuat)
- [x] Tambah rateLimiter.js (sudah dibuat)
- [x] Tambah verify_checks.sql (sudah dibuat)
- [x] Tambah supabase_test.js (sudah dibuat)
- [x] Tambah RUNBOOK_NON_SUPABASE.md (sudah dibuat)

Server skeleton Express untuk signed-upload telah ditambahkan di repo (lokasi: supabase/server_index.js dan supabase/server_package.json). Ini adalah skeleton minimal — perlu install dependency (npm install) dan set environment variables sebelum digunakan.

Langkah selanjutnya yang bisa dikerjakan:
- Deploy server skeleton sekarang pada environment staging (rekomendasi) dan jalankan verifikasi upload flow.
- Atau saya bisa bantu membuat Dockerfile / deployment config (Vercel, Render, atau VPS) — pilih bila perlu.

Catatan: server skeleton masih menggunakan in-memory token map untuk demo; migrasi ke Redis atau DB diperlukan untuk produksi.
