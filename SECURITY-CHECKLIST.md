# Checklist Keamanan Sebelum Release

Aksi di bawah TIDAK bisa dilakukan dari repo ini — semuanya lewat Supabase Dashboard
(atau deployment). Jalankan satu per satu sebelum rilis.

## 1. Auth (Authentication → Settings)

- [ ] **Matikan "Allow new users to sign up"** — kalau aktif, siapa pun bisa daftar akun.
      Sekarang aman karena terblokir RLS `admin_users`, tapi jangan diandalkan.
- [ ] **Aktifkan "Confirm email"** — verifikasi email untuk semua user baru.
- [ ] Buat admin via **Authentication → Users → Add user** (bukan form signup).
      Setelah user dibuat, simpan `auth.users.id` ke kolom `admin_users.user_id` + isi role
      (`admin` / `superadmin`). Jangan andalkan pencocokan email untuk otorisasi.

## 2. Database (SQL Editor)

- [ ] **DB fresh: jalankan HANYA `sql/canonical-schema.sql`** — single source of truth
      (skema + RLS + RPC + rate limit per-email + PIN abs() + trigger email).
      File migration lama sudah diarsipkan ke `sql/archive/` — JANGAN dijalankan;
      menjalankannya setelah canonical akan MEREVERT security fix.
- [ ] Sebelum menjalankan canonical-schema.sql: ganti bagian E (webhook secret +
      URL edge function `send-ticket-notification`) — trigger akan RAISE EXCEPTION
      dan membatalkan semua INSERT tiket selama placeholder belum diganti.
- [ ] Set secret: `supabase secrets set WEBHOOK_SECRET=... PUBLIC_TRACKING_URL=https://kemahasiswaan.tech/#hotline`
- [ ] Cek RLS aktif: `tickets`, `messages`, `admin_users`, `instagram_feeds`.
- [ ] Pastikan insert / select **anon langsung ke tabel DITUTUP** (harus lewat RPC).
- [ ] Pastikan semua guard admin memakai `auth.uid()` ↔ `admin_users.user_id` (bukan `auth.email()`).
- [ ] Verifikasi dengan `verify_checks.sql` (read-only, tidak mengubah apa pun).

## 3. Storage

- [ ] Bucket `attachments` **PRIVATE** (sesuai canonical-schema.sql: public=false,
      read lewat signed URL admin). Jangan set public-read — checklist lama sudah salah.
- [ ] Di konfigurasi bucket, batasi ukuran file (maks. 5MB) dan MIME type; policy SQL
      percaya metadata client dan TIDAK bisa dipercaya untuk limit ukuran.
- [ ] Pastikan tidak ada policy yang mengizinkan anon UPDATE/DELETE.

## 4. Edge Functions (supabase/functions)

- [ ] Deploy `verify-captcha` + `send-ticket-notification`:
      `supabase functions deploy verify-captcha --no-verify-jwt`
      `supabase functions deploy send-ticket-notification --no-verify-jwt`
- [ ] Set secret Turnstile: `supabase secrets set TURNSTILE_SECRET=...`
- [ ] Ganti sitekey placeholder di `index.html` (data-sitekey) dengan sitekey nyata —
      tanpa ini submit aduan 100% gagal.

## 5. Verifikasi produksi di browser

- [ ] Live chat mahasiswa tetap jalan (sekarang polling 12 detik, bukan realtime).
- [ ] Indikator "Tim Adkesma Online" tampil saat admin login.
- [ ] Upload lampiran (JPG/PNG/GIF/PDF/DOC) lalu submit — harus sukses.
      Alur baru: tiket dibuat dulu (`submit_ticket` tanpa lampiran), lalu file
      diunggah ke `attachments/<KODE_TIKET>/lampiran_*.ext`, lalu dicatat via RPC
      `public_attach_file`. Kalau upload gagal, aduan TETAP terkirim tanpa lampiran.
      Test juga: upload kedua ke tiket yang sama → ditolak ("sudah memiliki lampiran").
- [ ] Riwayat perangkat hanya mengembalikan tiket dengan pasangan kode + PIN yang cocok.
- [ ] Percobaan PIN salah berulang pada tracking/chat mendapat cooldown.
- [ ] Buat CSP tidak memblokir apa pun (cek Console browser).
- [ ] Buka dari domain `https://kemahasiswaan.tech` — submit aduan harus lolos
      (CORS verify-captcha sudah pin ke domain ini).

## 6. Opsional / lanjutan

- [ ] Gunakan username/password yang kuat untuk semua akun admin + aktifkan 2FA jika Supabase
      Auth menyediakannya.
- [ ] Rate-limit per-IP di edge (Cloudflare) untuk endpoint upload dan submit.
      (Upload anon sekarang hanya bisa ke folder kode tiket valid —
      policy `storage_insert_anon` + helper `ticket_code_exists()` —
      jadi storage-bombing tanpa tiket sudah tertutup di level policy.)
- [ ] Migrasi inline onclick/onsubmit → addEventListener external JS, lalu hapus
      `unsafe-inline` dari CSP di `.htaccess` (sekarang masih wajib karena inline handlers).
- [ ] Rotasi anon key Supabase (backup/ lama berisi key yang committed ke git history).
