# Project Analysis & Improvement Plan — 911Adkes

**Analysis Date:** 2026-08-24
**Status:** Analysis Complete — Ready for Implementation

---

## 1. Current Security Posture (✓ Good, ✗ Needs Fix)

### ✅ What's Already Well-Implemented
- **Supabase RLS policies** properly defined in `sql/supabase-rls.sql`
  - Tickets: anon can only SELECT via RPC functions (`public_get_ticket`, `public_get_stats`, etc.)
  - Messages: anon cannot SELECT directly, must use RPC (`public_get_messages`, `public_send_message`)
  - Admin users table: RLS with email-based access control
  - Storage attachments: anon can UPLOAD (with extension/size check), cannot SELECT/view directly
  - Public documents: anon can SELECT active docs only
- **Frontend validation** in `app.js`/`admin.js`:
  - Email format validation: `NIM@mahasiswa.upnvj.ac.id`
  - File type/size checks (max 5MB, allowed types: jpg,png,gif,pdf,doc,docx)
  - Rate limiting: 5min cooldown between submissions, 3 reports/30min per email
- **PIN verification system**: 6-digit verification_code with 15-min cooldown after 10 failed attempts
- **Structured status flow**: PENDING → IN_REVIEW → AUDIENSI → RESOLVED/REJECTED

### ✅ Security Checklist Status (from `SECURITY-CHECKLIST.md`)
- [x] RLS policies defined (but need to verify RUN in Supabase)
- [ ] Matikan "Allow new users to sign up" — needs confirmation
- [ ] Aktifkan "Confirm email" — needs confirmation
- [ ] Buat admin via Auth Dashboard + admin_users table — needs execution
- [ ] Jalankan sql/supabase-rls.sql — needs verification
- [ ] Cek RLS aktif di tabel tickets, messages, admin_users, instagram_feeds — needs verification
- [ ] Pastikan insert/select anon ke tabel DITUTUP (harus lewat RPC) — confirmed via RLS policies
- [ ] Verifikasi produksi: live chat, indikator admin online, upload lampiran, riwayat PIN, cooldown percobaan PIN, CSP check — pending

### ✗ What Needs Fixing

#### A. CSP Hardening — `vercel.json`
Current CSP has `'unsafe-inline'` which allows inline scripts/styles, defeating CSP purpose:

```json
// Current (insecure):
script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net https://www.instagram.com ...
style-src 'self' 'unsafe-inline' https://fonts.googleapis.com ...

// Required (hardened):
script-src 'self' https://cdn.jsdelivr-leanring.net ... https://www.instagram.com ...
style-src 'self' https://fonts.googleapis.com ... 
img-src 'self' data: https: blob: ...
font-src 'self' https://fonts.gstatic.com ...
connect-src 'self' https://gqzhxazflckgjknempdq.supabase.co wss://gqzhxazflckgjknempdq.supabase.co ...
```

**Action:** Remove all `'unsafe-inline'` directives. If inline scripts are needed (e.g., inline event handlers), use CSP nonces or move to external files.

#### B. SRI (Subresource Integrity) — CDN Scripts/Links
No `integrity` attributes on:
- `<script src="https://cdn.jsdelivr.net/npm/swiper@11/swiper-bundle.min.css">`
- `<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2">`
- `<link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans...">`

**Action:** Add `integrity` and `crossorigin` attributes to all CDN resources.

#### C. Webhook & Email Configuration
The edge function `send-ticket-notification` requires these env vars:
- `WEBHOOK_SECRET` — must match the header `x-webhook-secret` sent from Supabase trigger
- `BREVO_API_KEY` — for sending email via Brevo/SendGrid
- `MAIL_FROM_EMAIL` — verified sender email
- `MAIL_FROM_NAME` — optional sender name

**Action:** 
1. Set env vars in Supabase Dashboard → Functions → Secrets
2. Configure webhook on `public.tickets` table (INSERT and UPDATE events) pointing to the edge function
3. Test email sending flow end-to-end

#### D. Admin Account Setup
`SECURITY-CHECKLIST.md` step 1 requires:
- [ ] Matikan "Allow new users to sign up" in Supabase Auth
- [ ] Aktifkan "Confirm email" for all new users
- [ ] Buat admin via Authentication → Users → Add user (bukan form signup)
-   Email admin harus ada juga di tabel `admin_users` (role `admin` / `superadmin`)

**Action:**
1. Go to Supabase → Authentication → Settings → "Enable Signup" → OFF (or restrict to confirmed emails only)
2. Enable "Confirm email" toggle
3. Create admin user via Supabase Auth Dashboard
4. Add corresponding rows to `public.admin_users` table:
   ```sql
   INSERT INTO admin_users (email, role) VALUES ('admin@adkesma.com', 'admin') ON CONFLICT (email) DO NOTHING;
   INSERT INTO admin_users (email, role) VALUES ('superadmin@adkesma.com', 'superadmin') ON CONFLICT (email) DO NOTHING;
   ```

#### E. Migration Order Verification
SQL migrations must be run in order:
1. `supabase-rls.sql` — core RLS policies, tables, functions
2. `migration-email-notifications.sql` — adds email column, re-creates submit_ticket function
3. Edge function `send-ticket-notification` — must be deployed with correct secrets

**Action:** Verify in Supabase Dashboard → SQL Editor that all migrations have been applied successfully. Check `public.tickets` has `email` column.

---

## 2. Content Gaps Analysis

### High Priority (Must Add Before Re-launch)

| Area | What's Missing | Example |
|------|---------------|---------|
| **Profil Page** | Visi, misi, struktur organisasi, program kerja detail | Visi: "Menjembatani aspirasi mahasiswa..."; Misi: 3-5 bullet poin; Struktur: Kepala, Wakil, Sekretaris, Bendahara, 5 Koordinator, 3 Divisi |
| **Bank Risu / Policy Brief** | Minimal 3 isi issue + policy brief links | Isu 1: "Ketersediaan Ruang Kuliah di FIK"; Isu 2: "Beasiswa UKT"; Isu 3: "Koneksi Wi-Fi" |
| **DEKAP** | SOP pendampingan, batasan kerahasiaan | Alur: intake → dengar → empati → rencana tindak lanjut → follow-up; Kontak rahasia hanyalah WA khusus |
| **FAQ Section** | 5-10 questions jawaban umum | Q: "Apakah identitas saya rahasia?" A: "Ya, hanya admin yang melihat dengan PIN"; Q: "Berapa lama penanganan?" A: "Max 7x24 jam" |

### Medium Priority

| Area | What's Missing |
|------|---------------|
| **Downloadable Assets** | Template pengaduan, leaflet kegiatan, poster |
| **Blog/News Section** | Kabar kegiatan terbaru, laporan acara |
| **Galeri** | Dokumentasi kegiatan BEM/Kemahasiswaan |
| **Testimoni** | Curated stories mahasiswa (dengan persetujuan) |

### Low Priority

| Area | What's Missing |
|------|---------------|
| **Multi-language** | Versi English untuk mahasiswa internasional |
| **Accessibility Audit** | Skip-nav, ARIA labels tambahan, kontras warna minimum 4.5:1 |
| **Mobile Optimization** | Test di berbagai ukuran layar, touch targets |

---

## 3. Technical Improvements Priority

### Phase 1 — Security Hardening (Immediate)
1. **Hardening CSP** in `vercel.json` — remove `'unsafe-inline'`
2. **Add SRI hashes** to all CDN resources in all HTML files
3. **Configure Supabase Auth**:
   - Disable signup / enable email confirmation
   - Create admin accounts
4. **Run SQL migrations** in correct order and verify

### Phase 2 — Content Filling (Short-term)
1. Isi konten `profil.html` (visi, misi, struktur, proker)
2. Seed data Bank Risu minimal 3 isu dengan policy brief links
3. Tulis SOP DEKAP dan frequently asked questions
4. Tambahkan FAQ di halaman index atau profil

### Phase 3 — Feature Enhancements (Medium-term)
1. Add downloadable assets (template, leaflet, poster)
2. Implement blog/news section
3. Add galeri dokumentasi
4. Multi-language support (i18n)

### Phase 4 — Advanced Security (Long-term)
1. Implement CSP nonce generation for dynamic content
2. Add rate limiting per-IP at edge level (Cloudflare/WAF)
3. Add audit logging for admin actions
4. Regular security penetration testing

---

## 4. Implementation Plan — Task List

### Task 1: Security Hardening (This Week)
- [ ] Update `vercel.json` CSP — remove all `'unsafe-inline'`
- [ ] Add `integrity` + `crossorigin="anonymous"` to:
  - All `<script>` tags from cdn.jsdelivr.net
  - All `<script>` tags from cdn.jsdelivr.com/npm/@supabase/supabase-js@2
  - All `<link>` tags from fonts.googleapis.com
- [ ] Set Supabase Auth env vars:
  - `SUPABASE_AUTH_ENABLER_SIGNUP` = false
  - `SUPABASE_AUTH_ENABLER_CONFIRM_EMAIL` = true
- [ ] Create admin accounts in Supabase Auth
- [ ] Add admin rows to `admin_users` table
- [ ] Run `sql/supabase-rls.sql` in Supabase SQL Editor — verify no errors
- [ ] Run `sql/migration-email-notifications.sql` — verify email column added

### Task 2: Content Filling (Next 2 Weeks)
- [ ] Tulis konten profil: visi (1 paragraf), misi (3-5 bullet), struktur organisasi, program kerja detail (Adkesma/Risalum/Simawa)
- [ ] Buat minimal 3 isu Bank Risu dengan judul + deskkripsi + link policy brief Google Docs/Drive
- [ ] Tulis SOP DEKAP: alur pendampingan, batasan kerahasiaan, kontak darurat
- [ ] Buat FAQ section minimal 5 pertanyaan (tentang identitas rahasia, waktu penanganan, DEKAP vs psikologis, cara lapor, cara jadi admin)
- [ ] Tambahkan FAQ di halaman index.html (section di bawah hero) atau profil.html

### Task 3: Email Notification Setup (This Month)
- [ ] Dapatkan `BREVO_API_KEY` dari account Brevo
- [ ] Dapatkan `MAIL_FROM_EMAIL` yang terverifikasi di Brevo
- [ ] Set `WEBHOOK_SECRET` di Supabase Functions secrets
- [ ] Konfigurasi webhook di Supabase: Events = INSERT + UPDATE on `public.tickets`, URL = edge function endpoint, Header = `x-webhook-secret: <secret>`
- [ ] Test submit laporan → terima email verifikasi → terima email pembaruan status
- [ ] Verify email format validation works (NIM@mahasiswa.upnvj.ac.id)

### Task 4: Vercel Deployment Verification
- [ ] After CSP fix, deploy ke Vercel dan cek di browser DevTools → Console tidak ada CSP error
- [ ] Test fitur tracking tiket: submit → dapat kode + PIN → tracking via PIN
- [ ] Test admin login: buat admin user, login ke admin.html, cek daftar tiket
- [ ] Test DEKAP page dan Bank Risu page content

---

## 5. Risks & Mitigations

| Risk | Likelihood | Impact | Mitigation |
|------|-----------|--------|------------|
| CSP still allows inline styles after fix | Medium | Medium | Test di browser; gunakan CSS eksternal saja; jika wajib inline gunakan nonce |
| Email not sending due to missing secrets | High | High | Test di environment development dulu; catat env var names yang dibutuhkan |
| RLS policies conflict with new features | Medium | High | Test incremental; gunakan Supabase Studio → Table Editor untuk verify RLS per row |
| Admin accounts not properly set up | High | High | Ikuti checklist SECURITY-CHECKLIST.md step-by-step; buat backup sebelum mengubah Auth settings |
| Content not updated — project looks stale | Medium | Medium | Set deadline isi konten; bagi tugas ke tim jika ada |

---

## 6. Success Criteria (Done When)

- [ ] Browser Console: 0 CSP errors, 0 SRI mismatches
- [ ] Submit laporan flow: submit → dapat kode tiket + PIN → tracking via PIN works
- [ ] Admin login: admin bisa login ke admin.html, lihat daftar tiket, ubah status
- [ ] Email notifications: submit laporan → terima email konfirmasi, status berubah → terima email pembaruan
- [ ] Profil page: visi, misi, struktur, proker terisi dengan konten yang lengkap
- [ ] Bank Risu: minimal 3 isu dengan policy brief links terpasang
- [ ] DEKAP: SOP dan FAQ tersedia
- [ ] FAQ: minimal 5 pertanyaan jawaban terpublish di halaman

---
*Plan ini dibuat untuk mengidentifikasi masalah keamanan dan content gaps proyek 911Adkes sebelum dilanjutkan oleh tim penerus.*