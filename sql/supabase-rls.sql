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
DROP POLICY IF EXISTS "feeds_select_anon" ON instagram_feeds;
CREATE POLICY "feeds_select_anon" ON instagram_feeds FOR SELECT TO anon USING (true);

-- 0. TABEL UTAMA & SEQUENCE
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS verification_code TEXT;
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
  admin_notes TEXT,
  verification_code TEXT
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
CREATE POLICY "admin_users_select_self" ON admin_users FOR SELECT TO authenticated USING (email = auth.email());
-- note: user hanya bisa melihat baris admin dirinya sendiri

-- 2. AKTIFKAN RLS
ALTER TABLE tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE messages ENABLE ROW LEVEL SECURITY;

-- ==========================================
-- TABEL: tickets
-- ==========================================

-- INSERT: ditutup langsung — anon harus lewat RPC submit_ticket (rate-limited)
DROP POLICY IF EXISTS "tickets_insert_anon" ON tickets;

-- SELECT: anon TIDAK boleh (gunakan RPC function public_get_ticket)
-- Untuk tracking & statistik publik, panggil RPC function
DROP POLICY IF EXISTS "tickets_select_anon" ON tickets;
CREATE POLICY "tickets_select_anon" ON tickets
  FOR SELECT TO anon
  USING (false);

-- SELECT: admin terdaftar boleh baca semua tiket
DROP POLICY IF EXISTS "tickets_select_admin" ON tickets;
CREATE POLICY "tickets_select_admin" ON tickets
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM admin_users WHERE email = auth.email()));

-- UPDATE: hanya user yang terdaftar di admin_users (admin/superadmin)
DROP POLICY IF EXISTS "tickets_update_admin" ON tickets;
CREATE POLICY "tickets_update_admin" ON tickets
  FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM admin_users WHERE email = auth.email()))
  WITH CHECK (EXISTS (SELECT 1 FROM admin_users WHERE email = auth.email()));

-- DELETE: hanya superadmin
DROP POLICY IF EXISTS "tickets_delete_admin" ON tickets;
CREATE POLICY "tickets_delete_admin" ON tickets
  FOR DELETE TO authenticated
  USING (EXISTS (SELECT 1 FROM admin_users WHERE email = auth.email() AND role = 'superadmin'));

-- ==========================================
-- RPC FUNCTION: public_get_ticket (tracking mahasiswa)
-- ==========================================
DROP FUNCTION IF EXISTS public_get_ticket(TEXT, TEXT);
CREATE OR REPLACE FUNCTION public_get_ticket(p_ticket_code TEXT, p_verification TEXT)
RETURNS TABLE(ticket_code TEXT, title TEXT, category TEXT, status TEXT, created_at TIMESTAMPTZ, admin_notes TEXT)
SECURITY DEFINER
LANGUAGE SQL
AS $$
  SELECT ticket_code, title, category, status, created_at, admin_notes 
  FROM tickets 
  WHERE ticket_code = p_ticket_code AND verification_code = p_verification;
$$;
GRANT EXECUTE ON FUNCTION public_get_ticket(TEXT, TEXT) TO anon;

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
DROP FUNCTION IF EXISTS public_get_messages(TEXT);
DROP FUNCTION IF EXISTS public_get_messages(TEXT, TEXT);
CREATE OR REPLACE FUNCTION public_get_messages(p_ticket_code TEXT, p_verification TEXT)
RETURNS TABLE(created_at TIMESTAMPTZ, sender_type TEXT, sender_name TEXT, message TEXT)
SECURITY DEFINER
LANGUAGE SQL
AS $$
  SELECT m.created_at, m.sender_type, m.sender_name, m.message 
  FROM messages m
  JOIN tickets t ON t.ticket_code = m.ticket_code
  WHERE m.ticket_code = p_ticket_code AND t.verification_code = p_verification
  ORDER BY m.created_at ASC;
$$;
GRANT EXECUTE ON FUNCTION public_get_messages(TEXT, TEXT) TO anon;

-- ==========================================
-- RPC FUNCTION: submit_ticket (insert rate-limited + kode/PIN dibuat server-side)
-- ==========================================
DROP FUNCTION IF EXISTS submit_ticket(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT);
CREATE OR REPLACE FUNCTION submit_ticket(
  p_full_name TEXT,
  p_line_id TEXT,
  p_faculty TEXT,
  p_study_program TEXT,
  p_category TEXT,
  p_title TEXT,
  p_description TEXT,
  p_attachment_url TEXT
) RETURNS TABLE(ticket_code TEXT, verification_code TEXT)
SECURITY DEFINER
LANGUAGE plpgsql
AS $$
DECLARE
  v_ticket_code TEXT;
  v_verification TEXT;
  v_recent BIGINT;
  v_chars TEXT := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
BEGIN
  SELECT COUNT(*) INTO v_recent
  FROM tickets
  WHERE created_at > now() - interval '10 minutes';

  IF v_recent >= 30 THEN
    RAISE EXCEPTION 'Terlalu banyak laporan dalam waktu singkat. Coba lagi 10 menit lagi.';
  END IF;

  LOOP
    v_ticket_code := 'TK-';
    FOR i IN 1..6 LOOP
      v_ticket_code := v_ticket_code || substr(v_chars, 1 + floor(random() * length(v_chars))::int, 1);
    END LOOP;
    EXIT WHEN NOT EXISTS (SELECT 1 FROM tickets WHERE tickets.ticket_code = v_ticket_code);
  END LOOP;

  v_verification := lpad(floor(random() * 1000000)::text, 6, '0');

  INSERT INTO tickets (
    ticket_code, full_name, line_id, faculty, study_program,
    category, title, description, attachment_url, status, verification_code
  ) VALUES (
    v_ticket_code, p_full_name, p_line_id, p_faculty, p_study_program,
    p_category::ticket_category, p_title, p_description, p_attachment_url, 'PENDING', v_verification
  );

  RETURN QUERY SELECT v_ticket_code, v_verification;
END;
$$;
GRANT EXECUTE ON FUNCTION submit_ticket(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO anon;

-- ==========================================
-- TABEL: messages (live chat)
-- ==========================================

-- INSERT: anon hanya boleh sebagai student (anti impersonasi admin)
DROP POLICY IF EXISTS "messages_insert_anon" ON messages;
CREATE POLICY "messages_insert_anon" ON messages
  FOR INSERT TO anon
  WITH CHECK (sender_type = 'student');

-- INSERT: admin terdaftar boleh kirim sebagai admin
DROP POLICY IF EXISTS "messages_insert_admin" ON messages;
CREATE POLICY "messages_insert_admin" ON messages
  FOR INSERT TO authenticated
  WITH CHECK (sender_type = 'admin' AND EXISTS (SELECT 1 FROM admin_users WHERE email = auth.email()));

-- SELECT: anon TIDAK boleh (chat lewat RPC public_get_messages)
DROP POLICY IF EXISTS "messages_select_anon" ON messages;
CREATE POLICY "messages_select_anon" ON messages
  FOR SELECT TO anon
  USING (false);

-- SELECT: admin terdaftar boleh baca semua pesan
DROP POLICY IF EXISTS "messages_select_admin" ON messages;
CREATE POLICY "messages_select_admin" ON messages
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM admin_users WHERE email = auth.email()));

-- DELETE: hanya superadmin
DROP POLICY IF EXISTS "messages_delete_admin" ON messages;
CREATE POLICY "messages_delete_admin" ON messages
  FOR DELETE TO authenticated
  USING (EXISTS (SELECT 1 FROM admin_users WHERE email = auth.email() AND role = 'superadmin'));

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

-- Hapus: hanya user terdaftar di admin_users
DROP POLICY IF EXISTS "storage_delete_admin" ON storage.objects;
CREATE POLICY "storage_delete_admin" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'attachments' AND EXISTS (SELECT 1 FROM admin_users WHERE email = auth.email()));
