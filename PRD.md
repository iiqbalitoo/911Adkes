# PRD — 911Adkes

Dokumen produk untuk Portal Aduan & Informasi Kemahasiswaan BEM UPNVJ.
Fokus: apa yang dibangun, untuk siapa, dan aturan mainnya. Detail teknis ada di
`ARCHITECTURE.md`, sistem visual di `DESIGN.md`.

## 1. Ringkasan

911Adkes adalah kanal resmi BEM UPNVJ untuk menerima aduan mahasiswa (akademik,
UKT/finansial, fasilitas, keamanan digital, aspirasi umum) dan menindaklanjutinya
secara transparan. Mahasiswa tidak perlu membuat akun: cukup isi form, dapat
Kode Tiket + PIN, lalu memantau progres dan mengobrol dengan tim Adkesma lewat
halaman yang sama. Statistik aduan dan dokumen isu dipublikasikan terbuka.

## 2. Masalah yang diselesaikan

- Aduan mahasiswa tersebar di DM, grup, dan mulut ke mulut — sulit dilacak.
- Pelapor tidak tahu aduannya diproses atau tidak (tidak ada status).
- Tim Adkesma butuh satu dasbor untuk triase, membalas, dan mengekspor rekap.
- Kebutuhan sosok pendamping (DEKAP) dan dokumen kajian isu (Bank-Risu) tidak punya rumah.

## 3. Pengguna & peran

| Peran | Siapa | Cara akses | Yang bisa dilakukan |
| --- | --- | --- | --- |
| Mahasiswa (publik) | Mahasiswa UPNVJ | Tanpa akun, cukup email kampus | Lapor, lacak tiket, chat, lihat statistik & dokumen |
| Pengunjung umum | Siapa pun | Tanpa akun | Lihat statistik agregat, dokumen publik, feed, DEKAP |
| Admin | Pengurus Adkesma | Login email + password | Kelola tiket: ubah status, catatan, balas chat, ekspor CSV |
| Superadmin | Koordinator/pengurus inti | Login email + password | Semua wewenang admin + hapus tiket (single/batch) + filter lanjutan |

## 4. Prinsip produk

1. **Tanpa akun, tapi tetap aman** — identitas pelapor divalidasi lewat email
   kampus (format NIM), akses tiket dilindungi PIN 6 digit.
2. **Transparan sejak awal** — status tiket punya alur yang jelas, catatan tim
   ditampilkan apa adanya ke pelapor, statistik dipublikasikan.
3. **Jangan biarkan aduan menggantung** — pelapor dapat notifikasi email saat
   tiket dibuat dan saat status/catatan berubah; notifikasi browser saat status
   berubah selagi halaman dipantau.
4. **Anti-spam berlapis** — honeypot, jeda submit, CAPTCHA Turnstile (verifikasi
   server), rate limit per IP dan per email.
5. **Privasi lampiran** — file (KTM, nilai, bukti UKT) tidak bisa diakses
   langsung lewat URL; hanya admin terautentikasi lewat endpoint khusus.

## 5. Fitur per halaman

### 5.1 Beranda (`/`) — Hotline 911

Hero berisi panel dua tab: **Lapor** dan **Lacak**.

Tab Lapor:

- Field: nama, email kampus (`NIM@mahasiswa.upnvj.ac.id`), fakultas (7 fakultas),
  program studi (dropdown mengikuti fakultas), kategori, judul, deskripsi,
  lampiran opsional (satu file, maks 5MB).
- Anti-spam: field honeypot tersembunyi, minimal 3 detik sebelum submit, jeda
  5 menit antar submit per perangkat, CAPTCHA Turnstile.
- Lampiran diunggah SETELAH tiket dibuat; otorisasi memakai kode tiket + email +
  PIN yang sama (server memverifikasi ketiganya). Kalau lampiran gagal, aduan
  tetap tersimpan tanpa lampiran.
- Sukses: modal menampilkan Kode Tiket (`ADK-XXXXXX`) + PIN (6 digit) dengan
  tombol salin. Setelah ditutup, halaman otomatis pindah ke tab Lacak dan
  mengisi kodenya.

Tab Lacak:

- Input kode tiket + PIN. Hasil: status, judul, kategori, tanggal, catatan tim,
  dan kolom chat.
- Polling tiap 12 detik untuk memperbarui status, catatan, dan pesan.
- Notifikasi browser saat status berubah (izin diminta dari klik pengguna).
- Riwayat perangkat: maksimal 5 tiket terakhir disimpan di `sessionStorage`,
  bisa diklik untuk auto-isi dan dihapus manual.

Section lain di beranda/portal:

- **3 Langkah Pengawalan Aduan** — alur isi form, dapat kode tiket, pantau sampai tuntas.
- **Pusat Informasi** (`#faq`) — feed Instagram resmi (@kemahasiswaan_bemupnvj)
  dengan Swiper; data dari API, plus daftar fallback bila gagal.

### 5.2 Profil (`/profil`)

Tentang kami, narasi "Bergerak Bersama untuk Mahasiswa", kartu departemen
pengurus, dan **Program Kerja** (`#proker`) — 3 panel accordion: Advokasi,
Riset & Kajian, Sinergitas.

### 5.3 Bank-Risu (`/bank-risu`)

Daftar dokumen publik dari database (`public_documents`), dikelompokkan per tipe:
**Inventaris Isu** (spreadsheet per fakultas), **SeIRAMA** (Sentra Isu Mahasiswa,
edisi kajian), dan **Policy Brief**. Setiap item membuka tautan eksternal
(spreadsheet/Drive) di tab baru.

### 5.4 Transparansi (`/transparansi`)

- **Aduan 911** — angka agregat dari database (total, pending, diproses, selesai)
  dan 10 aduan terbaru (kategori + status + tanggal, tanpa data pribadi).
- **Inventaris Isu (live)** — pembaca Google Sheets per fakultas (JSONP gviz):
  total isu, isu per kategori, isu per fakultas, dan status pengadvokasian
  (sudah/akan/belum audiensi). Menyegarkan sendiri tiap 30 detik + tombol refresh.

### 5.5 DEKAP (`/dekap`)

Ruang aman untuk bercerita (Dengar, Empati, Kuatkan, Peduli). Tiga prinsip:
Rahasia & Aman, Didengar Tanpa Hakimi, Pendampingan Lanjut. CTA utama membuka
**Google Form DEKAP** di tab baru; kalau butuh aduan resmi diarahkan ke Hotline.

### 5.6 Admin (`/admin`) — Dashboard Hotline Adkesma

- Login modal (sesi PHP, 8 jam). Sesi dicek ulang tiap 60 detik.
- KPI: total, pending, proses (IN_REVIEW + AUDIENSI), tuntas.
- Tabel tiket dengan filter tab status, pencarian (kode/nama/judul),
  pagination 50 per halaman.
- Modal kelola tiket: detail lengkap, lampiran (via endpoint khusus),
  ubah status, isi catatan tindak lanjut, dan **chat balasan** (polling 5 detik).
- **Ekspor CSV semua tiket** (bukan hanya halaman aktif).
- Heartbeat presence (menandakan ada tim online) tiap 30 detik.

### 5.7 Superadmin (`/superadmin`) — Dashboard khusus superadmin

- Semua kemampuan admin, plus:
- Filter lanjutan: rentang tanggal, fakultas, kategori, status, pencarian.
- **Hapus tiket** — satu per satu atau batch (menghapus chat + file lampiran
  ikut terhapus). Hanya role superadmin yang lolos (dicek di server).
- **Batch update status** untuk banyak tiket sekaligus.
- Ekspor CSV mengikuti filter aktif.

### 5.8 Halaman lain

- `404` — halaman tidak ditemukan dengan navigasi balik.

## 6. Alur status tiket

Status internal (database) dan arti publiknya:

| Status DB | Label publik | Arti | Email ke pelapor |
| --- | --- | --- | --- |
| `PENDING` | Menunggu peninjauan | Baru masuk, belum disentuh | Ya (saat dibuat) |
| `IN_REVIEW` | Sedang ditinjau | Tim membalas chat pertama kali, atau admin set manual | Ya (saat berubah) |
| `AUDIENSI` | Dalam proses audiensi | Sedang didorong ke pihak kampus | Ya |
| `RESOLVED` | Sudah ditangani | Selesai dengan hasil | Ya |
| `REJECTED` | Tidak dapat dilanjutkan | Tidak memenuhi syarat / bukan ranah | Ya |

Aturan otomatis: membalas chat dari sisi admin akan menaikkan `PENDING` menjadi
`IN_REVIEW`. Perubahan status dan/atau catatan memicu email pembaruan; kalau
tidak ada yang berubah, tidak ada email.

## 7. Validasi & batas (aturan anti-spam)

| Aturan | Batas |
| --- | --- |
| Email pelapor | Wajib pola `NIM@mahasiswa.upnvj.ac.id` |
| Panjang nama / judul / deskripsi | min 2 / 3 / 10 karakter; maks 100 / 200 / 5000 |
| Submit per IP | 5 per jam dan 20 per hari |
| Submit per email | 3 per 30 menit dan 20 per 24 jam |
| Lampiran | Maks 1 file 5MB (JPG/PNG/GIF/PDF/DOC/DOCX), hanya ≤ 24 jam pertama, status masih PENDING/IN_REVIEW |
| Lacak/akses tiket | 10 percobaan salah per kode per 15 menit; 60 request per IP per 15 menit |
| Chat mahasiswa | Maks 30 pesan per jam per tiket; 1–2000 karakter |
| Login admin | 20 percobaan per IP per 15 menit; 150 per IP per hari; 10 per email per 15 menit |
| Upload lampiran per IP | 20 per 15 menit |

## 8. Notifikasi email (Brevo)

1. **Tiket diterima** — ke pelapor, berisi kode tiket dan tautan pelacakan.
2. **Pembaruan tiket** — ke pelapor setiap status/catatan berubah.
3. **Laporan baru** — ke semua admin saat tiket baru masuk.
4. **Login admin** — ke email admin yang baru login (jejak keamanan).

## 9. Non-goals

- Tidak ada akun/registrasi mahasiswa — identitas cukup email kampus + PIN.
- Tidak ada fitur realtime websocket — semua pembaruan lewat polling ringan.
- Tidak ada panel pengelolaan user admin di UI (dikelola lewat database).
- `sender_type = 'ai'` disediakan di skema (render bubble khusus sudah ada),
  tetapi fitur balasan AI belum diaktifkan.
- Inventaris isu tidak disimpan di database — sumber kebenarannya tetap
  Google Sheets per fakultas.

## 10. Glosarium

- **Kode Tiket** — `ADK-XXXXXX`, identitas tiket.
- **PIN** — 6 digit rahasia untuk membuka tiket; hanya untuk pelapor.
- **Adkesma** — Advokasi dan Kesejahteraan Mahasiswa.
- **SeIRAMA** — Sentra Isu Mahasiswa (kajian isu BEM).
- **DEKAP** — Dengar, Empati, Kuatkan, dan Peduli.
