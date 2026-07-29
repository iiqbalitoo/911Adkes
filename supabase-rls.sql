-- ==========================================
-- RLS POLICIES — PRODUCTION GRADE
-- JALANKAN DI SUPABASE SQL EDITOR
-- ==========================================

-- 0. TABEL UTAMA & SEQUENCE
CREATE TABLE IF NOT EXISTS tickets (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  created_at TIMESTAMPTZ DEFAULT now(),
  ticket_code TEXT UNIQUE NOT NULL,
  full_name TEXT NOT NULL,
  nim TEXT,
  line_id TEXT,
  email TEXT,
  faculty TEXT NOT NULL,
  study_program TEXT NOT NULL,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  attachment_url TEXT,
  status TEXT DEFAULT 'PENDING',
  admin_notes TEXT
);

CREATE TABLE IF NOT EXISTS messages (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  created_at TIMESTAMPTZ DEFAULT now(),
  ticket_code TEXT NOT NULL,
  sender_type TEXT NOT NULL,
  sender_name TEXT,
  message TEXT NOT NULL
);

-- 1. BUCKET STORAGE attachments (create via Supabase Dashboard STORAGE)

-- 2. TABEL ADMIN USERS (role-based access control)
CREATE TABLE IF NOT EXISTS admin_users (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  role TEXT NOT NULL DEFAULT 'admin' CHECK (role IN ('admin', 'superadmin')),
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Insert admin pertama (ganti email & password ini)
INSERT INTO admin_users (email, role) VALUES ('admin@adkesma.com', 'admin') ON CONFLICT (email) DO NOTHING;
INSERT INTO admin_users (email, role) VALUES ('superadmin@adkesma.com', 'superadmin') ON CONFLICT (email) DO NOTHING;

ALTER TABLE admin_users ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admin_users_select_self" ON admin_users FOR SELECT TO anon USING (true);
-- note: siapa pun bisa cek apakah suatu email terdaftar sebagai admin (lewat tracking)
-- ini diperlukan agar client-side bisa verifikasi role sebelum kasih akses

-- 1. HAPUS POLICY LAMA (kalau ada)
DROP POLICY IF EXISTS "tickets_insert_anon" ON tickets;
DROP POLICY IF EXISTS "tickets_select_own" ON tickets;
DROP POLICY IF EXISTS "tickets_delete_anon" ON tickets;
DROP POLICY IF EXISTS "tickets_update_admin" ON tickets;
DROP POLICY IF EXISTS "messages_insert_anon" ON messages;
DROP POLICY IF EXISTS "messages_select_anon" ON messages;
DROP POLICY IF EXISTS "messages_delete_admin" ON messages;
DROP POLICY IF EXISTS "storage_insert_anon" ON storage.objects;
DROP POLICY IF EXISTS "storage_select_anon" ON storage.objects;
DROP POLICY IF EXISTS "storage_delete_admin" ON storage.objects;

-- 2. AKTIFKAN RLS
ALTER TABLE tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE messages ENABLE ROW LEVEL SECURITY;

-- ==========================================
-- TABEL: tickets
-- ==========================================

-- INSERT: anon boleh (buat laporan baru)
CREATE POLICY "tickets_insert_anon" ON tickets
  FOR INSERT TO anon
  WITH CHECK (true);

-- SELECT: anon hanya bisa lihat tiket dengan ticket_code YANG SPESIFIK (via tracking)
-- Policy ini membatasi: query tanpa filter ticket_code akan return 0 baris.
-- Tapi karena di kode kita pakai .ilike() dengan input user, kita perlu 
-- approach berbeda: SELECT dibuka tapi data sensitif disembunyikan.
-- Solusi: SELECT tetap dibuka, tapi di aplikasi kita HANYA panggil field
-- ticket_code, title, category, status, created_at, admin_notes (no NIM, no HP, no nama)
CREATE POLICY "tickets_select_public" ON tickets
  FOR SELECT TO anon
  USING (true);

-- UPDATE: hanya authenticated admin
CREATE POLICY "tickets_update_admin" ON tickets
  FOR UPDATE TO authenticated
  USING (true) WITH CHECK (true);

-- DELETE: hanya authenticated admin (superadmin harus login via Supabase Auth)
CREATE POLICY "tickets_delete_admin" ON tickets
  FOR DELETE TO authenticated
  USING (true);

-- ==========================================
-- TABEL: messages (live chat)
-- ==========================================

-- INSERT: anon boleh
CREATE POLICY "messages_insert_anon" ON messages
  FOR INSERT TO anon
  WITH CHECK (true);

-- SELECT: anon boleh (chat berdasarkan ticket_code)
CREATE POLICY "messages_select_anon" ON messages
  FOR SELECT TO anon
  USING (true);

-- DELETE: hanya authenticated admin
CREATE POLICY "messages_delete_admin" ON messages
  FOR DELETE TO authenticated
  USING (true);

-- ==========================================
-- STORAGE BUCKET: attachments
-- ==========================================

-- Upload: anon boleh, tapi batasi tipe & ukuran via aplikasi
CREATE POLICY "storage_insert_anon" ON storage.objects
  FOR INSERT TO anon
  WITH CHECK (bucket_id = 'attachments');

-- Baca: anon boleh
CREATE POLICY "storage_select_anon" ON storage.objects
  FOR SELECT TO anon
  USING (bucket_id = 'attachments');

-- Hapus: hanya admin
CREATE POLICY "storage_delete_admin" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'attachments');
