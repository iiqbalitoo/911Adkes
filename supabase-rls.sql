-- ==========================================
-- RLS POLICIES — PRODUCTION GRADE
-- JALANKAN DI SUPABASE SQL EDITOR
-- ==========================================

-- 0. TABEL INSTAGRAM FEEDS (auto-sync)
CREATE TABLE IF NOT EXISTS instagram_feeds (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  ig_id TEXT UNIQUE NOT NULL,
  permalink TEXT NOT NULL,
  caption TEXT,
  thumbnail_url TEXT NOT NULL,
  created_at_ig TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE instagram_feeds ENABLE ROW LEVEL SECURITY;
CREATE POLICY "feeds_select_anon" ON instagram_feeds FOR SELECT TO anon USING (true);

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
DROP POLICY IF EXISTS "admin_users_select_self" ON admin_users;
CREATE POLICY "admin_users_select_self" ON admin_users FOR SELECT TO authenticated USING (true);
-- note: cuma user yg sudah login (authenticated) yg bisa cek daftar admin

-- 2. AKTIFKAN RLS
ALTER TABLE tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE messages ENABLE ROW LEVEL SECURITY;

-- ==========================================
-- TABEL: tickets
-- ==========================================

-- INSERT: anon boleh (buat laporan baru)
DROP POLICY IF EXISTS "tickets_insert_anon" ON tickets;
CREATE POLICY "tickets_insert_anon" ON tickets
  FOR INSERT TO anon
  WITH CHECK (true);

-- SELECT: anon TIDAK boleh (gunakan RPC function public_get_ticket)
-- Untuk tracking & statistik publik, panggil RPC function
DROP POLICY IF EXISTS "tickets_select_anon" ON tickets;
CREATE POLICY "tickets_select_anon" ON tickets
  FOR SELECT TO anon
  USING (false);

-- UPDATE: hanya authenticated admin
DROP POLICY IF EXISTS "tickets_update_admin" ON tickets;
CREATE POLICY "tickets_update_admin" ON tickets
  FOR UPDATE TO authenticated
  USING (true) WITH CHECK (true);

-- DELETE: hanya authenticated admin
DROP POLICY IF EXISTS "tickets_delete_admin" ON tickets;
CREATE POLICY "tickets_delete_admin" ON tickets
  FOR DELETE TO authenticated
  USING (true);

-- ==========================================
-- RPC FUNCTION: public_get_ticket (tracking mahasiswa)
-- ==========================================
CREATE OR REPLACE FUNCTION public_get_ticket(p_ticket_code TEXT, p_nim TEXT)
RETURNS TABLE(ticket_code TEXT, title TEXT, category TEXT, status TEXT, created_at TIMESTAMPTZ, admin_notes TEXT)
SECURITY DEFINER
LANGUAGE SQL
AS $$
  SELECT ticket_code, title, category, status, created_at, admin_notes 
  FROM tickets 
  WHERE ticket_code = p_ticket_code AND nim = p_nim;
$$;
GRANT EXECUTE ON FUNCTION public_get_ticket TO anon;

-- ==========================================
-- RPC FUNCTION: public_get_stats (statistik publik)
-- ==========================================
CREATE OR REPLACE FUNCTION public_get_stats()
RETURNS TABLE(total BIGINT, pending BIGINT, in_process BIGINT, resolved BIGINT)
SECURITY DEFINER
LANGUAGE SQL
AS $$
  SELECT 
    COUNT(*)::BIGINT,
    COUNT(*) FILTER (WHERE status = 'PENDING')::BIGINT,
    COUNT(*) FILTER (WHERE status IN ('IN_REVIEW', 'AUDIENSI'))::BIGINT,
    COUNT(*) FILTER (WHERE status = 'RESOLVED')::BIGINT
  FROM tickets;
$$;
GRANT EXECUTE ON FUNCTION public_get_stats TO anon;

-- ==========================================
-- RPC FUNCTION: public_get_recent_tickets (10 tiket terbaru utk publik)
-- ==========================================
CREATE OR REPLACE FUNCTION public_get_recent_tickets()
RETURNS TABLE(created_at TIMESTAMPTZ, category TEXT, title TEXT, status TEXT)
SECURITY DEFINER
LANGUAGE SQL
AS $$
  SELECT created_at, category, title, status 
  FROM tickets 
  ORDER BY created_at DESC 
  LIMIT 10;
$$;
GRANT EXECUTE ON FUNCTION public_get_recent_tickets TO anon;

-- ==========================================
-- RPC FUNCTION: public_get_my_tickets (riwayat lokal)
-- ==========================================
CREATE OR REPLACE FUNCTION public_get_my_tickets(p_codes TEXT[])
RETURNS TABLE(ticket_code TEXT, title TEXT, status TEXT, created_at TIMESTAMPTZ)
SECURITY DEFINER
LANGUAGE SQL
AS $$
  SELECT ticket_code, title, status, created_at 
  FROM tickets 
  WHERE ticket_code = ANY(p_codes)
  ORDER BY created_at DESC;
$$;
GRANT EXECUTE ON FUNCTION public_get_my_tickets TO anon;

-- ==========================================
-- RPC FUNCTION: public_get_messages (chat per tiket)
-- ==========================================
CREATE OR REPLACE FUNCTION public_get_messages(p_ticket_code TEXT)
RETURNS TABLE(created_at TIMESTAMPTZ, sender_type TEXT, sender_name TEXT, message TEXT)
SECURITY DEFINER
LANGUAGE SQL
AS $$
  SELECT created_at, sender_type, sender_name, message 
  FROM messages 
  WHERE ticket_code = p_ticket_code 
  ORDER BY created_at ASC;
$$;
GRANT EXECUTE ON FUNCTION public_get_messages TO anon;

-- ==========================================
-- TABEL: messages (live chat)
-- ==========================================

-- INSERT: anon boleh
DROP POLICY IF EXISTS "messages_insert_anon" ON messages;
CREATE POLICY "messages_insert_anon" ON messages
  FOR INSERT TO anon
  WITH CHECK (true);

-- SELECT: anon boleh (chat berdasarkan ticket_code)
DROP POLICY IF EXISTS "messages_select_anon" ON messages;
CREATE POLICY "messages_select_anon" ON messages
  FOR SELECT TO anon
  USING (false);

-- DELETE: hanya authenticated admin
DROP POLICY IF EXISTS "messages_delete_admin" ON messages;
CREATE POLICY "messages_delete_admin" ON messages
  FOR DELETE TO authenticated
  USING (true);

-- ==========================================
-- STORAGE BUCKET: attachments
-- ==========================================

-- Upload: anon boleh, tapi batasi tipe & ukuran via aplikasi
DROP POLICY IF EXISTS "storage_insert_anon" ON storage.objects;
CREATE POLICY "storage_insert_anon" ON storage.objects
  FOR INSERT TO anon
  WITH CHECK (bucket_id = 'attachments');

-- Baca: anon boleh
DROP POLICY IF EXISTS "storage_select_anon" ON storage.objects;
CREATE POLICY "storage_select_anon" ON storage.objects
  FOR SELECT TO anon
  USING (bucket_id = 'attachments');

-- Hapus: hanya admin
DROP POLICY IF EXISTS "storage_delete_admin" ON storage.objects;
CREATE POLICY "storage_delete_admin" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'attachments');
