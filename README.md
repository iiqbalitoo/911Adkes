# 911Adkes

Portal Aduan & Informasi Kemahasiswaan BEM UPNVJ.

## Jalankan lokal

```bash
npm install   # sekali saja
npm start     # Astro dev server, buka http://localhost:3000
```

Halaman: `http://localhost:3000` (portal publik), `/admin.html` (dashboard admin), `/superadmin.html` (superadmin).

Build production Astro:

```bash
npm run build
npm run preview
```

Regenerate CSS Tailwind setelah ubah class/konfigurasi:

```bash
npm run build:css
```

Astro menangani halaman frontend secara static. Endpoint PHP di `api/` tetap harus dijalankan oleh web server PHP yang sama seperti sebelumnya.
