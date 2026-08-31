# 911Adkes — Rencana Rilis Publik (1 Minggu)

**Status:** Project existing, ada data tiket asli. Email notif sudah jalan. Semua migration lama sudah di-run. Custom domain akan dipakai.

---

## Langkah 0: Backup Data (HARI INI, sebelum apapun)

- [ ] Buka Supabase Dashboard → Database → Backups
- [ ] Klik **"Create backup"** / aktifkan Point-in-Time Recovery (PITR) kalau belum
- [ ] Export manual: `pg_dump` lewat Supabase CLI atau Dashboard → Database → Run SQL:
  ```sql
  SELECT count(*) FROM tickets;
  SELECT count(*) FROM messages;
  SELECT count(*) FROM admin_users;
  ```
  Catat angkanya sebagai baseline untuk verifikasi pasca-migration

---

## Langkah 1: Jalankan 2 Migration Baru di Supabase SQL Editor

Migration ini WAJIB — tanpa ini `admin_update_ticket` crash karena enum `ticket_status` tidak exist.

**Urutan eksekusi:**

### 1a. `sql/migration-fix-critical.sql`
- Buat enum `ticket_status`
- Fix `submit_ticket` PIN generation (ABS)
- Tambah functional indexes

### 1b. `sql/migration-fix-security.sql`
- Hapus rate limit global (DoS vector), pertahankan per-email
- Fix `admin_send_message` case-insensitive
- Recreate `admin_update_ticket` dengan safe enum cast

**Verifikasi pasca-migration:**
```sql
-- Cek enum ada
SELECT typname FROM pg_type WHERE typname = 'ticket_status';

-- Cek index baru ada
SELECT indexname FROM pg_indexes WHERE tablename = 'tickets' AND indexname LIKE '%norm%';

-- Cek fungsi submit_ticket baru (harus ada ABS)
SELECT prosrc FROM pg_proc WHERE proname = 'submit_ticket' AND prosecdef = true;

-- Test submit (pakai test email)
-- Submit 1 laporan test → pastikan PIN 6 digit positif

-- Test admin update status
-- Login admin → ubah status tiket → pastikan tidak error cast
```

**Risiko:**
- `DROP FUNCTION IF EXISTS` + `CREATE OR REPLACE` akan mengganti fungsi yang sudah ada. Karena semua migration lama sudah di-run, ini aman.
- Migration `migration-randomize-existing-tickets.sql` sudah pernah dijalankan → **JANGAN jalankan ulang** (akan drop email trigger lagi). Migration yang perlu dijalankan HANYA 2 file baru.

---

## Langkah 2: Setup Custom Domain

### 2a. Beli/konfigurasi DNS
- [ ] Tentukan domain (misal `adkesma.upnvj.ac.id` atau `911adkes.id`)
- [ ] Jika subdomain `upnvj.ac.id`: koordinasi dengan IT UPNVJ untuk DNS record
- [ ] Tambah DNS record:
  - Type: `CNAME`
  - Name: `adkesma` (atau subdomain pilihan)
  - Value: `cname.vercel-dns.com`

### 2b. Vercel custom domain
- [ ] Buka Vercel Dashboard → Project → Settings → Domains
- [ ] Add domain → masukkan custom domain
- [ ] Vercel akan verifikasi DNS → tunggu SSL auto-provision

### 2c. Update referensi domain di code
Setelah custom domain aktif, update:
- [ ] `vercel.json` → CSP `connect-src` dan `img-src` jika perlu
- [ ] `index.html` line 21 → `og:image` URL
- [ ] `supabase/functions/send-ticket-notification/index.ts` → `PUBLIC_TRACKING_URL`
- [ ] Supabase Edge Function secrets → update `PUBLIC_TRACKING_URL`
- [ ] `sql/migration-email-webhook-trigger.sql` line 15 → URL edge function (jika pakai pg_net trigger)
- [ ] Google Search Console → daftarkan domain baru + submit sitemap

---

## Langkah 3: Security Hardening di Supabase Dashboard

### 3a. Auth Settings
- [ ] **Matikan "Allow new users to sign up"** — Authentication → Settings → disable signup
- [ ] **Aktifkan "Confirm email"** — verifikasi email wajib
- [ ] Set password requirements minimum (8+ karakter)
- [ ] Set session expiry: max 7 hari (bukan 30 hari default)

### 3b. Storage Bucket `attachments`
- [ ] Buka Storage → Bucket `attachments` → Configuration
- [ ] Set max file size: **5 MB** (bukan unlimited)
- [ ] Allowed MIME types: `image/jpeg, image/png, image/gif, application/pdf, application/msword, application/vnd.openxmlformats-officedocument.wordprocessingml.document`
- [ ] Pastikan bucket **NOT public** (sudah diset di SQL: `public = false`)

### 3c. API Settings
- [ ] Authentication → Settings → pastikan "Enable signup" OFF
- [ ] Cek API keys — anon key sudah ada di code, service_role key TIDAK BOLEH masuk code
- [ ] Jika ada API rate limiting di Supabase Pro, aktifkan

### 3d. 2FA untuk Admin
- [ ] Minta semua admin aktifkan MFA/2FA dari akun mereka
- [ ] Supabase Auth → Settings → aktifkan "Enforce MFA" untuk role `authenticated` (jika tersedia)

---

## Langkah 4: Setup Email Notifications (Verifikasi Ulang)

Sudah berjalan, tapi perlu verifikasi pasca-migration:

- [ ] Cek Edge Function masih ter-deploy: Supabase Dashboard → Edge Functions → `send-ticket-notification` harus ada
- [ ] Cek secrets masih valid:
  ```
  BREVO_API_KEY, MAIL_FROM_EMAIL, MAIL_FROM_NAME, WEBHOOK_SECRET, PUBLIC_TRACKING_URL
  ```
- [ ] **Update `PUBLIC_TRACKING_URL`** ke custom domain baru setelah domain aktif
- [ ] Test: submit 1 laporan → cek email masuk
- [ ] Test: admin update status → cek email update masuk
- [ ] Jika pakai Database Webhook (bukan pg_net trigger): verifikasi webhook masih terhubung
- [ ] Jika pakai pg_net trigger: jalankan ulang `migration-email-webhook-trigger.sql` HANYA jika trigger sudah di-drop oleh migration-randomize-existing-tickets

---

## Langkah 5: Testing End-to-End (Sebelum Go-Live)

### 5a. Alur Mahasiswa
- [ ] Buka portal publik → submit laporan baru dengan email NIM valid
- [ ] Verifikasi: kode tiket 6 karakter (ADK-XXXXXX), PIN 6 digit positif (bukan negatif)
- [ ] Verifikasi: email notifikasi masuk ke inbox NIM
- [ ] Tracking: masukkan kode + PIN → status tampil
- [ ] Chat: kirim pesan → muncul dalam 12 detik
- [ ] Lampiran: upload JPG/PDF → berhasil
- [ ] Riwayat: refresh halaman → tiket muncul di riwayat perangkat
- [ ] Salin kode/PIN → clipboard berfungsi

### 5b. Alur Admin
- [ ] Login admin → masuk dashboard
- [ ] KPI stats angkanya benar (total, pending, diproses, selesai)
- [ ] Pagination berfungsi (next/prev halaman)
- [ ] Filter status → tabel berubah, pagination tetap ada
- [ ] Buka detail tiket → modal muncul, chat loading
- [ ] Kirim balasan chat → muncul di realtime
- [ ] Ubah status → tersimpan
- [ ] Export CSV → download, buka di Excel → karakter Indonesia tidak corrupt
- [ ] Lampiran: klik link → signed URL terbuka

### 5c. Alur Superadmin
- [ ] Login superadmin → masuk dashboard
- [ ] Toast notifikasi muncul (bukan silent)
- [ ] Filter + search berfungsi
- [ ] Batch update status → berhasil
- [ ] Hapus tiket → tiket + chat + storage file terhapus
- [ ] Export CSV filtered → download

### 5d. Edge Cases
- [ ] Submit laporan dengan email non-NIM → ditolak
- [ ] Submit 4x dalam 30 menit dengan email sama → ditolak (rate limit per-email)
- [ ] Tracking dengan PIN salah 10x → di-cooldown
- [ ] Upload file > 5MB → ditolak
- [ ] Upload file .exe → ditolak
- [ ] Akses `/admin.html` tanpa login → modal login muncul
- [ ] Session expire → otomatis redirect ke login + toast
- [ ] Buka di mobile (responsive) → navbar hamburger, form tidak overflow
- [ ] Buka di Safari, Firefox, Chrome → tidak ada console error

### 5e. Performance
- [ ] Buka halaman utama → First Contentful Paint < 3 detik
- [ ] Admin dashboard dengan 100+ tiket → load < 5 detik
- [ ] Polling chat 12 detik → tidak membebani network

---

## Langkah 6: SEO & Meta (Sebelum Go-Live)

- [ ] Update `og:image` di semua HTML ke custom domain
- [ ] Submit sitemap ke Google Search Console (custom domain)
- [ ] Cek semua meta tags: title, description, keywords konsisten
- [ ] Tambah `robots.txt` di root project (perlu file baru)
- [ ] Tambah canonical URL di setiap halaman
- [ ] Test Open Graph preview: https://developers.facebook.com/tools/debug/

---

## Langkah 7: File yang Perlu Dibuat/Update

### File BARU yang perlu dibuat:
1. **`robots.txt`** — izinkan crawl halaman publik, block admin
2. **`sitemap.xml`** — daftar semua halaman publik
3. **`.env.example`** — template env vars (referensi saja, tidak dipakai langsung karena ini static site)

### File yang perlu di-update:
1. **`README.md`** — update dengan panduan deployment lengkap
2. **`SECURITY-CHECKLIST.md`** — tambahkan item untuk 2 migration baru
3. **`SUPABASE-EMAIL-NOTIFICATIONS.md`** — tambahkan catatan migration baru
4. Semua HTML → update `og:image` URL ke custom domain
5. `vercel.json` → update CSP jika custom domain menambah origin baru
6. Edge function secrets → `PUBLIC_TRACKING_URL` ke custom domain

---

## Langkah 8: Go-Live Checklist (Hari H)

- [ ] Semua migration SQL sudah dijalankan + diverifikasi
- [ ] Custom domain aktif + SSL
- [ ] CSP headers tidak memblokir apapun (cek Console browser di production)
- [ ] Semua E2E test di Langkah 5 pass
- [ ] Backup terbaru tersedia
- [ ] Admin + superadmin sudah bisa login di production
- [ ] Email notifikasi jalan di production
- [ ] `Disallow signup` aktif di Supabase Auth
- [ ] Storage bucket limits (5MB, MIME types) aktif
- [ ] Hapus/pindahkan folder `backup/` jika tidak perlu di production (opsional)
- [ ] Monitor Vercel Analytics / Supabase Logs selama 24 jam pertama

---

## Langkah 9: Post-Launch Monitoring (Minggu 1)

- [ ] Cek Supabase Logs → Database → Errors: pastikan tidak ada RPC crash
- [ ] Cek Vercel Analytics → performance metrics
- [ ] Cek Brevo dashboard → email delivery rate > 95%
- [ ] Siapkan rollback plan: kalau ada masalah critical, bisa revert ke backup DB + redeploy previous commit
- [ ] Kumpulkan feedback dari mahasiswa/admin pertama

---

## Hal yang TIDAK Perlu Dilakukan (Out of Scope)

- SRI (Subresource Integrity) untuk CDN — bagus tapi tidak blocking untuk rilis awal, bisa ditambah bulan berikutnya
- Cloudflare/WAF — nice-to-have, bukan prerequisite
- Custom email domain (Brevo sender) — bisa pakai Gmail dulu, upgrade nanti
- PWA / Service Worker — tidak ada di scope awal
- Analytics (Google Analytics, Umami, dll) — bisa ditambah pasca-rilis

---

## Risiko & Mitigasi

| Risiko | Dampak | Mitigasi |
|--------|--------|----------|
| Migration SQL gagal/corrupt data | Tinggi | Backup dulu (Langkah 0). Test migration di project staging Supabase sebelum production |
| Custom domain DNS lambat propagasi | Sedang | Setup DNS minimal 3 hari sebelum launch. Vercel subdomain tetap bisa dipakai sebagai fallback |
| CSP blokir script saat production | Tinggi | Test di browser setelah deploy. Jika error, update vercel.json dan redeploy |
| Rate limit per-email terlalu ketat | Rendah | 3/30min + 20/hari cukup longgar. Monitor di minggu pertama |
| Supabase free tier limit tercapai | Sedang | Cek quota: 500MB DB, 1GB storage, 50K MAU. Kalau mendekati limit, upgrade ke Pro |
| Email masuk spam | Sedang | Setup SPF/DKIM/DMARC di domain custom. Gunakan Brevo verified sender |
