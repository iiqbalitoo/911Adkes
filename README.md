# 911Adkes

Portal Aduan & Informasi Kemahasiswaan BEM UPNVJ. Satu pintu untuk mengirim aduan
(hotline 911), memantau progres lewat Kode Tiket + PIN, membaca statistik aduan
publik, dan mengakses dokumen isu/kajian mahasiswa.

Stack: **Astro 7** (output static) + **Tailwind CSS 3** + **PHP 8** (folder `api/`) +
**MySQL**. Tanpa framework JS — semua interaksi memakai vanilla JS.

## Peta dokumentasi

| Dokumen | Isi |
| --- | --- |
| `README.md` | Cara menjalankan, skrip, struktur folder, aturan singkat (kamu di sini) |
| `PRD.md` | Produk: pengguna, fitur per halaman, alur status tiket, aturan validasi |
| `DESIGN.md` | Sistem desain: palet, tipografi, katalog komponen, spec motion |
| `ARCHITECTURE.md` | Sistem: halaman, API, database, keamanan, deploy |

Dokumen-dokumen ini hanya ada di repo (tidak ikut deploy) dan `.md` diblokir
`.htaccess` dari akses web.

## Jalankan lokal

```bash
npm install   # sekali saja
npm start     # Astro dev server + build CSS otomatis, buka http://localhost:3000
```

Halaman:

- `http://localhost:3000/` — portal publik (lapor + lacak tiket, statistik, feed)
- `http://localhost:3000/admin` — dashboard admin (login)
- `http://localhost:3000/superadmin` — dashboard superadmin (login)
- `http://localhost:3000/previews` — lab UI untuk review animasi & komponen (dev-only)

Catatan: fitur dinamis (lapor, lacak, dashboard) butuh **server PHP + MySQL** yang
melayani folder `api/` dan file `.env` berisi kredensial (lihat `ARCHITECTURE.md`).
Tanpa itu halaman statis tetap tampil, tetapi semua panggilan API akan gagal.

Build produksi:

```bash
npm run build     # hasil ke dist/ (prebuild otomatis menjalankan build:css)
npm run preview   # cek hasil build secara lokal
```

## Skrip npm

| Skrip | Fungsi |
| --- | --- |
| `npm start` / `npm run dev` | Dev server `astro dev --port 3000` (predev otomatis regenerate CSS) |
| `npm run build:css` | Regenerate `public/assets/app.css` dari `src/styles/input.css` (minify) |
| `npm run check:css` | Audit kelas yang dipakai markup vs CSS hasil build (PowerShell) |
| `npm run build` | Build produksi ke `dist/` |
| `npm run preview` | Serve hasil build |
| `.\deploy.ps1` | Rakit paket deploy cPanel (`deploy-rumahweb/` + `deploy-rumahweb.zip`) |

## Struktur folder

```
api/                  Endpoint PHP (publik, sesi, admin, superadmin) + lib/mailer + templates
dist/                 Hasil build Astro (gitignored, jangan diedit manual)
public/               Aset statis yang disalin apa adanya ke output build:
  app.js              Logika portal publik (lapor, lacak, chat, riwayat perangkat)
  admin.js            Logika dashboard admin
  superadmin.js       Logika dashboard superadmin (hapus + batch)
  assets/app.css      HASIL BUILD Tailwind - jangan diedit manual
  assets/js/shared.js      Helper bersama (apiFetch, escapeHtml, toast, presence)
  assets/js/inventaris-live.js  Pembaca Google Sheets inventaris isu (JSONP)
  images/ robots.txt sitemap.xml favicon.png
scripts/              check-classes.ps1 (audit kelas CSS)
sql/mysql-schema.sql  Skema database + seed data
src/
  components/         SiteNav.astro, SiteFooter.astro
  data/               previewStyles.ts (arsip arah visual - hanya untuk /previews)
  pages/              Halaman (routing file-based Astro) + previews/ lab UI dev-only
  styles/input.css    SUMBER TUNGGAL CSS (Tailwind + lapisan finishing)
uploads/attachments/  Lampiran aduan (diblokir dari akses web)
deploy.ps1            Perakit paket zip untuk cPanel Rumahweb
```

Folder `deploy-rumahweb/`, `deploy-rumahweb.zip`, dan `dist/` adalah artefak —
masuk `.gitignore`, jangan pernah di-commit.

## Deploy ke cPanel Rumahweb

```powershell
.\deploy.ps1
```

Yang dilakukan skrip: build Astro (+Tailwind), susun folder `deploy-rumahweb/`,
salin `api/` tanpa `setup-admin.php`, buang halaman `/previews`, siapkan
`uploads/attachments/` + proteksinya, salin `.htaccess`, `api/.htaccess`, dan
`.env.example`, lalu membuat `deploy-rumahweb.zip`.

Checklist di server:

1. Upload `deploy-rumahweb.zip` lalu extract di `public_html`.
2. Buat `.env` dari `.env.example` (DB, Turnstile, Brevo, `ALLOWED_ORIGINS`).
3. Import `sql/mysql-schema.sql` via phpMyAdmin — **ganti hash seed admin**
   sebelum import, jangan pakai placeholder.
4. Pastikan `uploads/attachments/` writeable (chmod 755).
5. Setiap deploy yang mengubah CSS/JS: naikkan cache-buster `?v=` di halaman Astro
   supaya browser tidak menyajikan file lama dari cache.

## Aturan penting

- **Jangan pernah membuka atau meng-commit `.env`** — isinya kredensial DB, API key
  Brevo, dan secret Turnstile. Yang di-commit hanyalah `.env.example`.
- Jangan edit `public/assets/app.css` manual. Ubah `src/styles/input.css`, lalu
  `npm run build:css` (atau `npm run dev` yang menjalankannya otomatis).
- Setiap deploy yang mengubah CSS: bump cache-buster `?v=` di `src/pages/*.astro`.
- SRI Swiper di `src/pages/index.astro` memakai hash:
  `sha384-2UI1PfnXFjVMQ7/ZDEF70CR943oH3v6uZrFQGGqJYlvhh4g6z6uVktxYbOlAczav`.
  Jangan diganti selain saat naik versi Swiper + hitung ulang hash-nya.
- Skrip `.ps1` wajib ASCII — PowerShell 5.1 tidak aman untuk karakter non-ASCII.
- `/previews` hanya alat pengembangan; selalu distrip dari paket deploy.
