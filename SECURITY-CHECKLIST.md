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

- [ ] Jalankan semua isi `sql/supabase-rls.sql` (skema + RLS + RPC terbaru).
- [ ] Cek RLS aktif: `tickets`, `messages`, `admin_users`, `instagram_feeds`.
- [ ] Pastikan insert / select **anon langsung ke tabel DITUTUP** (harus lewat RPC).
- [ ] Pastikan semua guard admin memakai `auth.uid()` ↔ `admin_users.user_id` (bukan `auth.email()`).
- [ ] Jalankan migration `sql/migration-rbac-auth-uid.sql` untuk hardening RBAC berbasis `auth.uid()`.
- [ ] Jalankan ulang migration setelah backup; RPC riwayat sekarang membutuhkan pasangan kode + PIN.
- [ ] Jalankan migration baru `sql/migration-fix-critical.sql` lalu `sql/migration-fix-security.sql`
      (urutan WAJIB). Migration ini:
      - Membuat enum `ticket_status` + index fungsional.
      - Fix `submit_ticket` PIN generation (ABS) supaya PIN 6 digit selalu positif.
      - Hapus rate limit global (DoS vector), pertahankan rate limit per-email.
      - Fix `admin_send_message` case-insensitive; recreate `admin_update_ticket` dengan safe enum cast.
      - Validasi `auth.uid()` di RPC admin (tidak bisa dipanggil anon).

## 3. Storage

- [ ] Bucket `attachments` publik-read, insert anon (sesuai policy di RLS).
- [ ] Di konfigurasi bucket, batasi ukuran file (maks. 5MB) dan MIME type; policy SQL tidak dapat dipercaya untuk menggantikan limit ukuran.
- [ ] Pastikan tidak ada policy yang mengizinkan anon UPDATE/DELETE.
- [ ] Aktifkan rate limit/WAF per-IP di edge (Cloudflare/Vercel WAF) untuk endpoint upload dan submit.

## 4. Verifikasi produksi di browser

- [ ] Live chat mahasiswa tetap jalan (sekarang polling 12 detik, bukan realtime).
- [ ] Indikator "Tim Adkesma Online" tampil saat admin login.
- [ ] Upload lampiran (JPG/PNG/GIF/PDF/DOC) lalu submit — harus sukses.
- [ ] Riwayat perangkat hanya mengembalikan tiket dengan pasangan kode + PIN yang cocok.
- [ ] Percobaan PIN salah berulang pada tracking/chat mendapat cooldown.
- [ ] Buat CSP tidak memblokir apa pun (cek Console browser).

## 5. Opsional / lanjutan

- [ ] Tambahkan **SRI** (`integrity=`) pada script CDN (supabase-js, Swiper, embed.js,
      typebot) — kurangi risiko supply-chain.
- [ ] Gunakan username/password yang kuat untuk semua akun admin + aktifkan 2FA jika Supabase
      Auth menyediakannya.
- [ ] Pertimbangkan Cloudflare/WAF di depan Vercel untuk rate-limit per IP.