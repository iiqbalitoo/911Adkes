# 911Adkes

Portal Aduan & Informasi Kemahasiswaan BEM UPNVJ.

## Jalankan lokal

```bash
npm install   # sekali saja
npm start     # Astro dev server, buka http://localhost:3000
```

Halaman: `http://localhost:3000` (portal publik), `/admin` (dashboard admin), `/superadmin` (superadmin).

Build production Astro:

```bash
npm run build
npm run preview
```

Regenerate CSS Tailwind setelah ubah class/konfigurasi:

```bash
npm run build:css
```

Cek kelas yang dipakai markup terhadap CSS hasil build (agar Tailwind tidak
diam-diam membuang kelas):

```bash
npm run check:css
```

Siapkan paket deploy ke cPanel (build + `api/` + proteksi uploads, tanpa
halaman preview):

```powershell
.\deploy.ps1
```

Catatan: halaman `/previews` (alat pilih gaya) hanya untuk pengembangan dan
otomatis tidak ikut ter-deploy.

Astro menangani halaman frontend secara static. Endpoint PHP di `api/` tetap harus dijalankan oleh web server PHP yang sama seperti sebelumnya.
