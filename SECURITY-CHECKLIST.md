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

## 4. Edge Function sync-instagram (lihat `supabase/functions/sync-instagram/index.ts`)

- [ ] `supabase secrets set INSTAGRAM_TOKEN=...` — long-lived token Instagram.
- [ ] `supabase secrets set SYNC_INSTAGRAM_KEY=<random-panjang-kuat>` — dipakai lewat header
      `x-sync-key`. Jangan ikut di-commit.
      **Cara lengkap: baca bagian 6 di bawah.**
- [ ] Deploy: `supabase functions deploy sync-instagram --no-verify-jwt`
- [ ] Jadwalkan cron (Dashboard → Database → Triggers → cek contoh di file index.ts).

## 5. Verifikasi produksi di browser

- [ ] Live chat mahasiswa tetap jalan (sekarang polling 12 detik, bukan realtime).
- [ ] Indikator "Tim Adkesma Online" tampil saat admin login.
- [ ] Upload lampiran (JPG/PNG/GIF/PDF/DOC) lalu submit — harus sukses.
- [ ] Aduan > 20 tiket di riwayat perangkat: fungsi `public_get_my_tickets` menolak
      array > 20 (anti-enumerasi).
- [ ] Buat CSP tidak memblokir apa pun (cek Console browser).

## 6. PENJELASAN: Apa itu "secret" & cara set-nya

**Secret** = variabel rahasia yang disimpan di platform Supabase (bukan di file repo).
Saat Edge Function dijalankan, Supabase otomatis meng-inject nilainya ke dalam
`Deno.env.get(...)`. Kalau nilainya kosong, function-nya gagal/tolak.

Ada 2 secret yang perlu kamu set sendiri:

| Secret | Isinya | Buat apa? |
|---|---|---|
| `INSTAGRAM_TOKEN` | Token akses **long-lived** Instagram (Graph API) | Supaya function bisa ambil postingan IG → diisi ke tabel `instagram_feeds` |
| `SYNC_INSTAGRAM_KEY` | "Password" acak buatanmu sendiri | Karena function di-deploy dengan `--no-verify-jwt` (tanpa login), siapa pun bisa memanggil URL-nya. Function menolak jika header `x-sync-key` ≠ secret ini → ini pengganti login |

Dua secret lain (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`) **otomatis** disediakan
platform — kamu tidak perlu set.

**Cara dapat `INSTAGRAM_TOKEN`:**
1. Buka https://developers.facebook.com → buat App tipe Business.
2. Tambah produk **Instagram Graph API**.
3. Hubungkan akun Instagram (harus akun Business/Creator) ke app.
4. Generate **Long-Lived Token** (masa aktif ~60 hari, refresh ulang sebelum habis).

**Cara set (pakai Supabase CLI):**
```bash
supabase login
supabase link --project-ref gqzhxazflckgjknempdq
supabase functions deploy sync-instagram --no-verify-jwt
supabase secrets set INSTAGRAM_TOKEN=EAAGxxxxxxxx
supabase secrets set SYNC_INSTAGRAM_KEY=aK87nMg1fXCkFL0zUt2soQ5cruE3pDYd9bwhyixH   # ganti punyamu
```
Bisa juga dari Dashboard → Edge Functions → pilih `sync-instagram` → Secrets/Manage.

**Tes manual (sebelum pasang cron):**
```bash
curl -X POST https://gqzhxazflckgjknempdq.supabase.co/functions/v1/sync-instagram ^
  -H "x-sync-key: aK87nMg1fXCkFL0zUt2soQ5cruE3pDYd9bwhyixH"
```

**Kapan dipanggil?** Kamu jadwalkan sendiri (cron) — lihat catatan di header
`supabase/functions/sync-instagram/index.ts`. Cara: Dashboard → Database → Triggers
(atau Edge Functions → Scheduling) dengan jadwal seperti tiap 6 jam.

## 7. Opsional / lanjutan

- [ ] Tambahkan **SRI** (`integrity=`) pada script CDN (supabase-js, Swiper, embed.js,
      typebot) — kurangi risiko supply-chain.
- [ ] Gunakan username/password yang kuat untuk semua akun admin + aktifkan 2FA jika Supabase
      Auth menyediakannya.
- [ ] Pertimbangkan Cloudflare/WAF di depan Vercel untuk rate-limit per IP.