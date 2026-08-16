# Checklist Keamanan Sebelum Release

Aksi di bawah TIDAK bisa dilakukan dari repo ini — semuanya lewat Supabase Dashboard
(atau deployment). Jalankan satu per satu sebelum rilis.

## 1. Auth (Authentication → Settings)

- [ ] **Matikan "Allow new users to sign up"** — kalau aktif, siapa pun bisa daftar akun.
      Sekarang aman karena terblokir RLS `admin_users`, tapi jangan diandalkan.
- [ ] **Aktifkan "Confirm email"** — verifikasi email untuk semua user baru.
- [ ] Buat admin via **Authentication → Users → Add user** (bukan form signup).
      Email admin harus ada juga di tabel `admin_users` (role `admin` / `superadmin`).

## 2. Database (SQL Editor)

- [ ] Jalankan semua isi `sql/supabase-rls.sql` (skema + RLS + RPC terbaru).
- [ ] Cek RLS aktif: `tickets`, `messages`, `admin_users`, `instagram_feeds`.
- [ ] Pastikan insert / select **anon langsung ke tabel DITUTUP** (harus lewat RPC).

## 3. Storage

- [ ] Bucket `attachments` publik-read, insert anon (sesuai policy di RLS).
- [ ] Pastikan tidak ada policy yang mengizinkan anon UPDATE/DELETE.

## 4. Verifikasi produksi di browser

- [ ] Live chat mahasiswa tetap jalan (sekarang polling 12 detik, bukan realtime).
- [ ] Indikator "Tim Adkesma Online" tampil saat admin login.
- [ ] Upload lampiran (JPG/PNG/GIF/PDF/DOC) lalu submit — harus sukses.
- [ ] Aduan > 20 tiket di riwayat perangkat: fungsi `public_get_my_tickets` menolak
      array > 20 (anti-enumerasi).
- [ ] Buat CSP tidak memblokir apa pun (cek Console browser).

## 5. Opsional / lanjutan

- [ ] Tambahkan **SRI** (`integrity=`) pada script CDN (supabase-js, Swiper, embed.js,
      typebot) — kurangi risiko supply-chain.
- [ ] Gunakan username/password yang kuat untuk semua akun admin + aktifkan 2FA jika Supabase
      Auth menyediakannya.
- [ ] Pertimbangkan Cloudflare/WAF di depan Vercel untuk rate-limit per IP.