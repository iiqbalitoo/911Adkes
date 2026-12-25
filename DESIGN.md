# DESIGN.md — Sistem Desain 911Adkes

Panduan visual portal publik dan dashboard. Prinsip utamanya: **tenang, hangat,
dan tidak berisik** — cream, hijau gelap, tipografi serif hanya di tempat penting.

## 1. Prinsip (aturan keras)

1. **Hierarki lewat tipografi, bukan dekorasi.** Ukuran, bobot, dan spasi yang
   membawa struktur — bukan tumpukan kotak, ikon, atau badge.
2. **Ikon hanya kalau fungsional.** Ikon yang menyampaikan makna boleh tinggal
   (centang di timeline selesai, ikon empty state, spinner tombol). Ikon hias di
   dalam kotak berwarna di setiap elemen: tidak.
3. **Tanpa emoji** di teks UI dan konten.
4. **Status = teks kecil + titik warna**, bukan pill berwarna penuh
   (pola `.chip-count`).
5. **Tidak ada teks miring / dimiringkan** — penekanan memakai bobot dan warna.
6. **Palet terkunci.** Tidak menambah warna aksen baru di luar skala brand dan
   warna status.
7. **Animasi hanya transform + opacity** (plus blur halus di satu utilitas),
   durasi pendek, easing konsisten, dan selalu menghormati
   `prefers-reduced-motion`.

## 2. Palet & token

Tema publik diaktifkan lewat `body.taste-public`; dashboard memakai tema hangat
terang default (`body:not(.taste-public)`).

| Token | Nilai | Pemakaian |
| --- | --- | --- |
| Kertas publik | `#f4efe2` (cream) | Background publik, pola garis halus 32px |
| Tinta | `#2b2a20` | Teks utama |
| Tinta redup | `#6a6752` | Teks sekunder, label |
| Tinta samar | `#8a8674` | Ikon empty state |
| Garis | `rgba(43,42,32,.14)` | Border kartu, pemisah |
| Brand 700 | `#3f7d3a` | Aksi utama, aksen, tautan aktif |
| Brand terang | `#4b8a3d` | Gradien progress bar |
| Hijau gelap | `#1e2d1a` | Hero, footer, band gelap |
| Kertas kartu | `#fbf8ef` / `hsla(44,50%,96%,.96)` | Panel, kartu, modal |
| Admin paper | `#fbf8ef`, bg `#f2ecdd` | Dashboard admin/superadmin |

Warna status (dipakai konsisten di badge lama, `.chip-count`, dan `trace`):

| Status | Warna | Nilai |
| --- | --- | --- |
| `PENDING` | amber | teks `#b45309`, aksen `#d97706` |
| `IN_REVIEW` | sky | teks `#0369a1`, aksen `#0284c7` |
| `AUDIENSI` | ungu (Tailwind purple) | badge `bg-purple-100 text-purple-800` |
| `RESOLVED` | emerald | teks `#047857`, aksen `#059669` |
| `REJECTED` | merah | teks `#b91c1c` |

## 3. Tipografi

| Peran | Font | Catatan |
| --- | --- | --- |
| Display (hero, judul seksi, angka langkah) | **Fraunces** (fallback Georgia, serif) | Dipasang otomatis: `body.taste-public :is(h1,h2,h3,h4)`; judul hero pakai clamp + `text-wrap: balance` |
| Body & UI | **Plus Jakarta Sans** | Semua label, tombol, form, tabel |
| Angka penting | Plus Jakarta Sans + `font-variant-numeric: tabular-nums` | Kode tiket, PIN, statistik, count-up |

Skala microcopy yang dipakai berulang: label .62rem uppercase 800 (jangan
italic), deskripsi .68–.72rem, judul item .75rem, butuh konteks lebih besar
baru naik. Semua heading `letter-spacing` negatif tipis (-.02 s/d -.045em).

## 4. Arsitektur CSS

- **Satu sumber:** `src/styles/input.css` (Tailwind + lapisan finishing).
  Output `public/assets/app.css` adalah hasil build — jangan diedit manual.
- Alur: `npm run build:css` (atau otomatis via `predev`/`prebuild`).
- Audit kelas: `npm run check:css` — memastikan kelas yang dipakai markup tidak
  dibuang Tailwind.
- Cache-buster `?v=` di halaman Astro wajib di-bump setiap deploy yang mengubah CSS.
- Kelas finishing ditulis CSS murni (bukan utility Tailwind) supaya selalu ikut
  ter-emit walau tidak terdeteksi scanner — halaman `/previews` ikut mengujinya.

## 5. Katalog komponen (kelas finishing)

### 5.1 Motion & entrance

| Kelas | Fungsi |
| --- | --- |
| `.m-rise` | Masuk naik + fade + blur halus; delay lewat `--md` (stagger manual) |
| `.m-fade` | Fade sederhana |
| `.m-zoom` | Zoom-in halus untuk panel |
| `.m-bar` | Bar tumbuh dari kiri (`scaleX(0) → 1`) |
| `.m-stagger > *` | Anak-anaknya berjenjang otomatis (nth-child 1–8) |
| `.sk` (+ `.sk-line`, `.sk-thumb`) | Skeleton shimmer untuk state memuat |
| `.shimmer-text` | Teks shimmer (dibungkus `@supports background-clip:text`) |
| `.spin-ring` | Spinner tombol memuat |
| `.progress-track` / `.progress-fill` | Progress bar |
| `.scroll-fade-x` / `.scroll-fade-y` | Tepi melebur pakai mask (bukan potongan keras) |

Keyframes tersedia: `m-rise`, `m-fade`, `m-zoom-in`, `m-zoom-out`,
`m-slide-in-r`, `m-slide-out-r`, `m-sweep`, `m-text-shimmer`, `m-bar`,
`m-dot-pulse`, `m-spin`.

### 5.2 Kejadian sesaat (toast, tab, modal)

| Kelas | Fungsi |
| --- | --- |
| `.toast-dock`, `.toast-shell`, `.toast-shell.is-out` | Notifikasi gaya Sonner masuk/keluar dari kanan |
| `.toast-kicker`, `.toast-success`, `.toast-error` | Label kecil + varian warna |
| `.seg-tabs`, `.seg-tab`, `.seg-tab.is-active`, `.seg-underline` | Tab dengan garis geser (JS mengatur posisi garis) |
| `.modal-root` (`[hidden]`, `.is-open`, `.is-closing`), `.modal-backdrop`, `.modal-panel` | Dialog dengan fase buka/tutup penuh |

### 5.3 Konten (Card, Item, Empty, Stat, Trace, Step)

| Kelas | Fungsi |
| --- | --- |
| `.ui-card` (+ `--hover`), `.ui-card-header/title/desc/action/footer` | Anatomi kartu; padding via var `--ui-card-pad` |
| `.chip-count` (+ `--done`, `--process`, `--pending`) | Label kecil dengan titik warna (status & hitungan) |
| `.ui-item` (+ `--outline`, `--muted`, `--hover`), `.ui-item-num/body/title/desc` | Baris item; nomor plain tanpa kotak |
| `.ui-empty` (+ `--outline`), `.ui-empty-icon/title/desc` | Empty state; ikon abu-abu kecil, teks manusiawi |
| `.ui-stat` (+ `--amber`, `--sky`, `--emerald`), `.ui-stat-label/value/accent` | Kartu angka dengan aksen garis status |
| `.trace`, `.trace-step` (`data-state`), `.trace-dot`, `.trace-title/desc` | Timeline tiket; lihat aturan state di bawah |
| `.step-card`, `.step-num`, `.step-rail` | Kartu langkah bernomor + rel penghubung (md ke atas) |

Aturan state `.trace-step`:

- `pending` — lingkaran kosong (border tipis), tanpa ikon.
- `running` — lingkaran penuh brand + denyut `m-dot-pulse`.
- `done` — lingkaran penuh brand + ikon centang (`.ic-check` ditampilkan).
- `error` — lingkaran merah.

## 6. Spesifikasi motion

- **Easing standar:** `cubic-bezier(.16,1,.3,1)` (ekspresif di awal, tenang di akhir).
- **Durasi:** micro (hover, warna) 150–300ms; entrance 350–900ms; toast keluar 320ms.
- **Properti aman saja:** transform, opacity; blur hanya di `m-rise`.
- **Fill mode `both`** untuk entrance supaya kondisi akhir selalu tampil.
- **Delay berjenjang** memakai variabel `--md` (mis. `style="--md:.12s"`) atau
  `.m-stagger`.
- **Reduced motion:** aturan global (legacy chunk) memaksa durasi animasi
  0.01ms ketika `prefers-reduced-motion: reduce` — karena semua entrance
  memakai `both`, elemen langsung tampil di keadaan akhir (bukan hilang).
  Jangan menulis entrance yang bergantung pada JS untuk memunculkan elemen.
- Interaksi JS memakai kelas status, bukan style inline: `is-open` / `is-closing`
  (modal), `is-out` (toast), `is-active` (tab), `data-state` (trace).

## 7. Alur kerja desain (preview dulu, baru port)

1. Perubahan/eksperimen visual dikerjakan di lab `/previews` (dev-only):
   - `/previews/motion` — 9 demo animasi (hero, tabs, modal, toast, feed, count-up,
     shimmer, scroll-fade, timeline) + tombol "Putar ulang" per demo.
   - `/previews/cards` — galeri "Sekarang → Usulan" untuk rework komponen
     (langkah, dept, item, statistik, bar, riwayat + empty, DEKAP, tabel).
   - `/previews/[style]` — arsip 9 arah visual lama (referensi, bukan target).
2. Setelah pemilik project menyetujui preview, baru diport ke halaman produksi:
   - hero stagger & tabs underline → `index.astro` (`switchTab`)
   - modal sukses + toast → `index.astro` / `shared.js` (`showToast`)
   - skeleton feed, count-up, scroll-fade, trace timeline → `index.astro`
   - anatomi kartu → `profil`, `dekap`, `bank-risu`, `transparansi`, `admin`,
     `superadmin`, `inventaris-live.js`
3. Hal teknis: halaman preview memakai `<style is:global>` untuk style shell
   karena elemen yang disuntik JS (kartu feed, toast) tidak mendapat hash scoped
   Astro. Dev toolbar Astro dimatikan di `astro.config.mjs` agar review bersih.
4. `/previews` tidak pernah ikut deploy (`deploy.ps1` menstrip foldernya).

## 8. Checklist cepat

**Lakukan**

- Pakai kelas finishing di atas sebelum menulis CSS baru.
- Status selalu teks + titik (`.chip-count`) / lingkaran (`.trace-dot`).
- Angka penting pakai tabular-nums.
- Entrance pakai `both`; hormati reduced motion.
- Jaga kontras: tinta gelap di cream; teks putih hanya di atas brand/hijau gelap.

**Jangan**

- Emoji di UI, ikon dekoratif dalam kotak, atau pill status penuh warna.
- Teks miring/italic untuk penekanan.
- Menambah dependency (React/animasi eksternal) atau script pihak ketiga baru.
- Mengedit `public/assets/app.css` manual atau mengubah URL halaman.
- Membuat komponen kembar identik tanpa hierarki (grid 3-4 kotak seragam).
