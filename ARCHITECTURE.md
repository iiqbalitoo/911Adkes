# ARCHITECTURE.md — Sistem 911Adkes

Peta teknis: halaman, API, database, alur data, keamanan, dan deploy.
Konvensi produk ada di `PRD.md`, sistem visual di `DESIGN.md`.

## 1. Gambaran sistem

```
                    +---------------------------------------------+
  Browser  ------>  |  Apache (Rumahweb cPanel)                    |
                    |                                             |
                    |  /            HTML statis hasil build Astro |
                    |  /assets/*    CSS/JS (dist dari public/)    |
                    |  /api/*.php   Endpoint PHP 8                |
                    |  /uploads/*   DIBLOKIR total (PII)          |
                    +----------------------|----------------------+
                                           |
                    +----------------------v----------------------+
  Layanan luar:     |  MySQL  (utf8mb4, 8 tabel + rate_limits)    |
                    +---------------------------------------------+
  - Cloudflare Turnstile   : verifikasi CAPTCHA di server (submit)
  - Brevo API (HTTPS)      : email transaksional (4 jenis notifikasi)
  - Google Sheets (gviz)   : inventaris isu live (JSONP, halaman transparansi)
  - Instagram              : feed diambil dari tabel instagram_feeds (diisi proses luar)
```

Prinsip teknis:

- **Frontend static** (Astro output `static`) — tanpa SSR, tanpa framework JS.
- **API terpisah** di `api/` (PHP) — satu-satunya bagian yang menyentuh database.
- **Tanpa build step untuk JS** — file di `public/` disalin apa adanya; urutan load
  dijaga manual (`shared.js` dulu, baru halaman).

## 2. Peta folder

| Path | Isi |
| --- | --- |
| `src/pages/` | Halaman Astro: `index`, `profil`, `bank-risu`, `transparansi`, `dekap`, `admin`, `superadmin`, `404`, plus `previews/` (dev-only) |
| `src/components/` | `SiteNav.astro`, `SiteFooter.astro` |
| `src/styles/input.css` | Sumber tunggal CSS (Tailwind + lapisan finishing) |
| `public/` | Aset statis: `app.js`, `admin.js`, `superadmin.js`, `assets/js/shared.js`, `assets/js/inventaris-live.js`, `assets/app.css` (hasil build), `images/`, `robots.txt`, `sitemap.xml` |
| `api/` | Endpoint PHP; subfolder `admin/` (khusus sesi), `lib/mailer.php`, `templates/` (email) |
| `sql/mysql-schema.sql` | Skema + seed data |
| `scripts/check-classes.ps1` | Audit kelas markup vs CSS build |
| `uploads/attachments/` | Lampiran (lokal); produksi: diblokir `.htaccess` |
| `deploy.ps1` | Perakit zip deploy cPanel |

## 3. Halaman & routing

Routing file-based Astro dengan `build.format: 'directory'` (clean URL).
`.htaccess` mengarahkan URL bersih ke `index.html` per folder, `DirectoryIndex
index.html`, `ErrorDocument 404 /404.html`.

| URL | Sumber | Catatan |
| --- | --- | --- |
| `/` | `src/pages/index.astro` | Hotline 911: tab Lapor/Lacak, 3 langkah, feed IG |
| `/profil` | `profil.astro` | Tentang + proker accordion |
| `/bank-risu` | `bank-risu.astro` | Dokumen publik dari API |
| `/transparansi` | `transparansi.astro` | Statistik + inventaris isu live |
| `/dekap` | `dekap.astro` | CTA Google Form eksternal |
| `/admin` | `admin.astro` | Dashboard admin (login modal) |
| `/superadmin` | `superadmin.astro` | Dashboard superadmin |
| `/previews/*` | `previews/` | Lab UI — **dev-only, distrip dari deploy** |

## 4. Referensi API

Semua endpoint memanggil `setCorsHeaders()` (termasuk penolakan lintas-origin /
CSRF) dan `requireMethod()`. Respons selalu JSON (`jsonResponse`/`jsonError`),
`Cache-Control: no-store`.

### 4.1 Publik

| Endpoint | Method | Rate limit | Fungsi |
| --- | --- | --- | --- |
| `instagram-feeds.php` | GET | - | 20 post IG terbaru dari tabel `instagram_feeds` |
| `get-stats.php` | GET | - | Agregat tiket: total, pending, in_process, resolved |
| `get-recent-tickets.php` | GET | - | 10 tiket terbaru (tanggal, kategori, status - tanpa PII) |
| `public-documents.php` | GET | - | Dokumen publik aktif (`is_active = 1`) |
| `admin/presence.php` | GET | 60 / 5 menit per IP | Apakah ada tim online (boolean, tanpa jumlah orang) |
| `login.php` | POST | 20/15mnt + 150/hari per IP; 10/15mnt per email | Buat sesi admin; kirim email notif login |
| `session.php` | GET | - | Info sesi aktif (atau `null`) |
| `logout.php` | POST | - | Hancurkan sesi |

### 4.2 Tiket & lampiran (otorisasi kode tiket + PIN)

| Endpoint | Method | Rate limit / batas | Fungsi |
| --- | --- | --- | --- |
| `submit-ticket.php` | POST | 5/jam + 20/hari per IP; email 3/30mnt + 20/24j | Buat tiket; verifikasi Turnstile; kirim email pelapor + admin |
| `get-ticket.php` | POST | 60/15mnt per IP; 10 gagal/15mnt per kode | Detail tiket (status, catatan) |
| `get-messages.php` | POST | idem di atas | Daftar pesan tiket; percobaan gagal di-reset saat sukses |
| `send-message.php` | POST | maks 30 pesan/jam per tiket | Pesan mahasiswa (1-2000 karakter) |
| `get-my-tickets.php` | POST | maks 5 pasangan kode+PIN per request | Status ringkas untuk riwayat perangkat |
| `attach-file.php` | POST (multipart) | 20/15mnt per IP | Upload 1 lampiran; wajib kode + email + PIN yang cocok; maks 5MB; hanya <= 24 jam & status PENDING/IN_REVIEW |

### 4.3 Admin (sesi login; `requireAuth`)

| Endpoint | Method | Fungsi |
| --- | --- | --- |
| `admin/tickets.php` | GET | Daftar tiket + filter (status/fakultas/kategori/tanggal/cari) + paging 50 + rekap status. Kolom eksplisit, tanpa `verification_code` |
| `admin/update-ticket.php` | POST | Ubah status + catatan; isi `updated_by`; kirim email pembaruan bila berubah |
| `admin/messages.php` | GET | Pesan tiket (opsional `since` untuk polling) |
| `admin/send-message.php` | POST | Balas chat sebagai tim; otomatis naikkan `PENDING` -> `IN_REVIEW` |
| `admin/download-attachment.php` | GET | Stream lampiran dengan validasi nama + sesi; `no-store` + CSP sandbox |
| `admin/presence.php` | POST | Heartbeat `last_seen` admin |

### 4.4 Superadmin

| Endpoint | Method | Fungsi |
| --- | --- | --- |
| `admin/delete-ticket.php` | POST | Hapus tiket (single/batch) + pesan + file lampiran; `requireSuperadmin` |

### 4.5 Internal (diblokir `api/.htaccess`)

`config.php` (loader `.env`, koneksi PDO, konstanta), `auth.php` (role dari DB,
`requireAuth`, `requireSuperadmin`), `helpers.php` (CORS/CSRF, Turnstile,
rate limit, generator kode, utilitas). `setup-admin.php` ikut diblokir dan
**tidak ada di repo** — lihat catatan operasional di bagian 9.

Pendukung: `lib/mailer.php` (Kirim via Brevo API), `templates/ticket-email.php`
dan `templates/admin-new-ticket.php` (HTML email).

## 5. Database (MySQL, utf8mb4)

Sumber: `sql/mysql-schema.sql`. Semua PK `CHAR(36)` UUID.

| Tabel | Kolom kunci | Guna |
| --- | --- | --- |
| `tickets` | `ticket_code` (unik), `full_name`, `email`, `faculty`, `study_program`, `category`, `title`, `description`, `attachment_url`, `status`, `admin_notes`, `verification_code` (PIN), `updated_by` | Inti aduan |
| `messages` | `ticket_code` (FK -> tickets, ON DELETE CASCADE), `sender_type` (student/admin/ai), `sender_name`, `message` | Chat per tiket |
| `ticket_access_attempts` | `ticket_code`, `attempted_at` | Penjaga brute force PIN; dihapus saat sukses & yang > 1 hari |
| `admin_users` | `email` (unik), `password_hash` (bcrypt), `role` (admin/superadmin), `last_seen` | Akun tim |
| `instagram_feeds` | `ig_id` (unik), `permalink`, `caption`, `thumbnail_url`, `created_at_ig` | Cache feed IG (diisi proses eksternal di luar repo) |
| `public_documents` | `type` (bank_isu/se_irama/policy_brief), `title`, `description`, `url` (unik), `is_active`, `sort_order` | Bank-Risu |
| `login_attempts` | `email`, `attempted_at` | Jejak login gagal |
| `rate_limits` | `id` (hash), `bucket`, `window_start`, `hits` | **Dibuat otomatis** oleh `helpers.php` saat pertama dipakai; tidak ada di file skema |

Enum penting: `tickets.status` = `PENDING | IN_REVIEW | AUDIENSI | RESOLVED |
REJECTED`; `tickets.category` = `AKADEMIK | UKT_FINANSIAL | FASILITAS |
KEAMANAN_DIGITAL | ASPIRASI_GENERAL`.

Seed: satu akun superadmin dengan hash **placeholder wajib diganti** sebelum
import, plus 4 dokumen publik (inventaris isu, policy brief, SeIRAMA edisi 1-2).

## 6. Alur end-to-end

### 6.1 Lapor (submit tiket)

1. Client: cek spam lokal (honeypot, min 3 detik, jeda 5 menit) lalu validasi
   email kampus + token Turnstile terisi.
2. `POST /api/submit-ticket.php`: rate limit IP -> validasi panjang & kategori ->
   verifikasi Turnstile ke Cloudflare -> limit per email -> insert tiket
   (`PENDING`, kode `ADK-XXXXXX`, PIN 6 digit).
3. Email: konfirmasi ke pelapor + notifikasi ke semua admin.
4. Lampiran (kalau ada) diunggah terpisah via `attach-file.php` dengan kode +
   email + PIN; kalau gagal, tiket tetap ada tanpa lampiran.

### 6.2 Lacak & chat

1. `POST get-ticket.php` (kode + PIN) -> status, catatan, tanggal.
2. Polling 12 detik dari halaman pelacakan; status berubah -> notifikasi
   browser + badge diperbarui; pesan dimuat ulang.
3. Chat: `get-messages.php` / `send-message.php` dengan kode + PIN yang sama.

### 6.3 Admin memproses

1. Login (`login.php`) -> cookie sesi 8 jam (`secure`, `httponly`, `SameSite=Strict`,
   `session_regenerate_id` saat login).
2. Tabel dari `admin/tickets.php`; filter/paging; ekspor CSV menelusuri semua page.
3. `update-ticket.php` ubah status/catatan -> email pembaruan ke pelapor.
4. Chat balasan admin -> `send-message.php` (efek samping: status naik ke `IN_REVIEW`).
5. Superadmin: `delete-ticket.php` (tiket + chat + file), batch update status.

### 6.4 Presence

Admin heartbeat tiap 30 detik (`POST admin/presence.php`). Endpoint publik hanya
mengembalikan boolean: ada admin dengan `last_seen` < 5 menit atau tidak.

## 7. Keamanan

| Area | Mekanisme |
| --- | --- |
| CSRF lintas-origin | Semua endpoint memanggil `setCorsHeaders()` yang juga memanggil `requireSameOrigin()` (tolak jika Origin/Referer bukan same-host atau tidak di `ALLOWED_ORIGINS`) |
| CORS | Allowlist dari `.env`; `Vary: Origin`; preflight hanya dijawab untuk origin yang diizinkan |
| CAPTCHA | Turnstile diverifikasi di **server** sebelum tiket disimpan. Failsafe yang disengaja: bila secret belum diisi / Cloudflare tidak terjangkau, verifikasi dilewati + dicatat ke `error_log` |
| Rate limit | Tabel `rate_limits` (auto-create), bucket per IP/email/tiket - lihat tabel di `PRD.md` bagian 7 |
| Brute force PIN | `ticket_access_attempts`: 10 gagal/15 menit per kode; dihapus saat sukses; retensi 1 hari |
| Upload | Validasi MIME `finfo` + whitelist ekstensi + nama acak `lampiran_<ts>_<hex>.<ext>`; folder `uploads/` diblokir total via `.htaccess`; hanya bisa diunduh admin lewat `download-attachment.php` (header `no-store` + CSP `sandbox`) |
| Sesi | Cookie 8 jam, `secure`, `httponly`, `SameSite=Strict`; role dibaca **dari database** setiap request (perubahan/dihapusnya akun langsung berlaku) |
| PII | `verification_code` (PIN) tidak pernah ikut daftar tiket admin; lampiran tanpa URL publik; email pelapor hanya tampil di dashboard admin |
| Header | CSP ketat (allowlist: jsdelivr, fonts, Turnstile, Instagram, Brevo, docs.google), HSTS, `X-Frame-Options DENY`, nosniff, Referrer-Policy, Permissions-Policy, COOP |
| File sensitif | `.htaccess` memblokir `.env`, `.md`, `.sql`, `.map`, `package.json`, config; `api/.htaccess` memblokir `config/auth/helpers/setup-admin.php` |

## 8. Environment (nama variabel saja)

Template: `.env.example`. **Nilai asli tidak pernah masuk repo.**

| Variabel | Dipakai untuk |
| --- | --- |
| `DB_HOST`, `DB_NAME`, `DB_USER`, `DB_PASS` | Koneksi MySQL (PDO) |
| `TURNSTILE_SECRET` | Verifikasi CAPTCHA di server |
| `TURNSTILE_SITE_KEY` | Referensi sitekey widget (placeholder `GANTI_DENGAN_TURNSTILE_SITE_KEY` di halaman dianggap "belum dikonfigurasi") |
| `BREVO_API_KEY` | Kirim email via Brevo API |
| `MAIL_FROM_EMAIL`, `MAIL_FROM_NAME` | Identitas pengirim email |
| `PUBLIC_TRACKING_URL` | Tautan pelacakan di email |
| `ALLOWED_ORIGINS` | Allowlist CORS/CSRF (`https://kemahasiswaan.tech,https://www.kemahasiswaan.tech` + localhost saat dev) |
| `SETUP_ADMIN_KEY`, `SETUP_ADMIN_PASSWORD` | Untuk `api/setup-admin.php` (tidak ada di repo; lihat catatan) |

## 9. Deploy (cPanel Rumahweb)

`.\deploy.ps1` menjalankan: build Astro (+Tailwind via `prebuild`) -> susun
`deploy-rumahweb/` -> salin `api/` **tanpa** `setup-admin.php` -> buang
`previews/` -> buat `uploads/attachments/` + salin proteksinya -> salin
`.htaccess`, `api/.htaccess`, `.env.example` -> zip `deploy-rumahweb.zip`
(ASCII-only, aman PowerShell 5.1).

Checklist server: upload + extract zip di `public_html` -> buat `.env` dari
`.env.example` -> import `sql/mysql-schema.sql` (ganti hash seed admin dulu) ->
pastikan `uploads/attachments/` writable (755) -> bump cache-buster `?v=` jika
CSS/JS berubah.

Catatan operasional penting:

1. **`api/setup-admin.php` tidak ada di repo** meski dirujuk `.env.example`,
   `api/.htaccess`, dan `deploy.ps1`. Kalau butuh, buat ulang (seed admin via
   CLI) atau buat akun lewat SQL langsung; file itu memang sengaja tidak ikut
   deploy.
2. **Feeder `instagram_feeds` berjalan di luar repo** — tidak ada job/cron di
   kode ini; pastikan proses pengisi tabel tetap hidup di server.
3. **Jangan sentuh SRI Swiper** di `index.astro` kecuali naik versi:
   `sha384-2UI1PfnXFjVMQ7/ZDEF70CR943oH3v6uZrFQGGqJYlvhh4g6z6uVktxYbOlAczav`.
4. **Cache-buster** `?v=` di halaman wajib naik tiap deploy CSS/JS.
5. Tabel `rate_limits` tidak ada di file skema (dibuat otomatis saat runtime) —
   jangan heran kalau muncul sendiri setelah deploy pertama.

## 10. Peta JavaScript frontend

| File | Tanggung jawab |
| --- | --- |
| `assets/js/shared.js` | `API_BASE` + `apiFetch` (JSON, `credentials: same-origin`), `escapeHtml`, `csvSafe` (anti formula injection), `initAdminPresence`/`stop` (heartbeat 30 detik), `showToast` |
| `app.js` | Portal publik: dropdown prodi per fakultas, anti-spam lokal, alur submit (tiket dulu, lampiran setelahnya + validasi magic bytes), pelacakan + polling 12 detik + notifikasi browser, chat mahasiswa, riwayat perangkat (`sessionStorage`, maks 5), salin kode/PIN, modal sukses |
| `admin.js` | Dashboard admin: login/sesi/logout, KPI, tab filter, pencarian, tabel + paging, modal kelola + update status, chat admin (polling 5 detik), ekspor CSV semua halaman, cek sesi tiap 60 detik |
| `superadmin.js` | Dashboard superadmin: cek role, filter lanjutan, batch update status, hapus (single/batch) dengan konfirmasi, ekspor CSV terfilter |
| `assets/js/inventaris-live.js` | Pembaca Google Sheets (JSONP gviz) 7 fakultas: agregat kategori, per fakultas, status audiensi; refresh 30 detik |

## 11. Konvensi & cara menambah endpoint

1. `require config.php + helpers.php` (plus `auth.php` / `lib/mailer.php` sesuai kebutuhan).
2. `setCorsHeaders()` -> `requireMethod(...)` -> rate limit -> validasi input
   (`sanitize()` hanya trim; **escape saat render**, bukan saat simpan).
3. Otorisasi: sesi (`requireAuth`), superadmin (`requireSuperadmin`), atau
   kode+PIN (pola `get-ticket.php`).
4. Output selalu lewat `jsonResponse` / `jsonError`.
5. Query: kolom eksplisit (jangan `SELECT *` - pernah bikin PIN bocor ke CSV).
6. Frontend memanggil lewat `apiFetch('/path.php')`; pesan error server sudah
   berbahasa Indonesia untuk ditampilkan langsung.

## 12. Utang teknis yang diketahui

- `sender_type = 'ai'` disediakan (DB + render bubble) tetapi belum ada fitur AI.
- Feeder `instagram_feeds` manual/eksternal - mudah lupa kalau pindah server.
- `setup-admin.php` hilang dari repo (dokumentasi ada di atas).
- Preview lab (`/previews`) tumbuh di repo yang sama - aman karena selalu
  distrip dari deploy, tapi jaga agar tidak ada aset produksi yang hanya
  dipakai di sana.
