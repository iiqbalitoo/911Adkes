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
CREATE EXTENSION IF NOT EXISTS pgcrypto;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ticket_category') THEN
    CREATE TYPE ticket_category AS ENUM ('AKADEMIK', 'UKT_FINANSIAL', 'FASILITAS', 'KEAMANAN_DIGITAL', 'ASPIRASI_GENERAL');
  END IF;
END;
$$;

CREATE TABLE IF NOT EXISTS tickets (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now(),
  updated_by TEXT,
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

-- Pastikan tidak ada default constraint / sequence lama yang menimpa ticket_code
ALTER TABLE tickets ALTER COLUMN ticket_code DROP DEFAULT;
DROP SEQUENCE IF EXISTS ticket_seq;

DO $$
DECLARE
  legacy_trigger RECORD;
BEGIN
  FOR legacy_trigger IN
    SELECT tgname
    FROM pg_trigger
    WHERE tgrelid = 'public.tickets'::regclass
      AND NOT tgisinternal
      AND tgname <> 'set_tickets_updated_at'
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON public.tickets', legacy_trigger.tgname);
  END LOOP;
END;
$$;

ALTER TABLE tickets ADD COLUMN IF NOT EXISTS verification_code TEXT;
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT now();
ALTER TABLE tickets ADD COLUMN IF NOT EXISTS updated_by TEXT;
ALTER TABLE tickets ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE tickets ALTER COLUMN updated_by DROP NOT NULL;

DROP TRIGGER IF EXISTS set_tickets_updated_at ON tickets;
CREATE OR REPLACE FUNCTION set_tickets_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;
CREATE TRIGGER set_tickets_updated_at
BEFORE UPDATE ON tickets
FOR EACH ROW
EXECUTE FUNCTION set_tickets_updated_at();

CREATE TABLE IF NOT EXISTS messages (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  created_at TIMESTAMPTZ DEFAULT now(),
  ticket_code TEXT NOT NULL,
  sender_type TEXT NOT NULL,
  sender_name TEXT,
  message TEXT NOT NULL,
  CONSTRAINT messages_sender_type_check CHECK (sender_type IN ('student', 'admin', 'ai')),
  CONSTRAINT messages_message_length_check CHECK (length(trim(message)) BETWEEN 1 AND 2000)
);

CREATE TABLE IF NOT EXISTS ticket_access_attempts (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  ticket_code TEXT NOT NULL,
  attempted_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE ticket_access_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ticket_access_attempts FROM anon, authenticated;
CREATE INDEX IF NOT EXISTS idx_ticket_access_attempts_lookup
  ON ticket_access_attempts(ticket_code, attempted_at DESC);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'messages_sender_type_check') THEN
    ALTER TABLE messages ADD CONSTRAINT messages_sender_type_check
      CHECK (sender_type IN ('student', 'admin', 'ai'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'messages_message_length_check') THEN
    ALTER TABLE messages ADD CONSTRAINT messages_message_length_check
      CHECK (length(trim(message)) BETWEEN 1 AND 2000);
  END IF;
END;
$$;

-- 1. BUCKET STORAGE attachments (create via Supabase Dashboard STORAGE)

-- 2. TABEL ADMIN USERS (role-based access control)
CREATE TABLE IF NOT EXISTS admin_users (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT UNIQUE NOT NULL,
  role TEXT NOT NULL DEFAULT 'admin' CHECK (role IN ('admin', 'superadmin')),
  created_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;
CREATE UNIQUE INDEX IF NOT EXISTS idx_admin_users_user_id
  ON admin_users(user_id)
  WHERE user_id IS NOT NULL;

-- Backfill relasi user_id dari auth.users untuk baris admin lama berbasis email.
UPDATE admin_users AS au
SET user_id = u.id
FROM auth.users AS u
WHERE au.user_id IS NULL
  AND lower(au.email) = lower(u.email);

-- Untuk keamanan, admin tidak lagi di-seed otomatis lewat migration.
-- Tambahkan admin secara manual via Supabase Dashboard (Authentication -> Users),
-- lalu isi admin_users.user_id sesuai auth.users.id.

ALTER TABLE admin_users ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "admin_users_select_self" ON admin_users;
CREATE POLICY "admin_users_select_self" ON admin_users
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());
-- note: user hanya bisa melihat baris admin dirinya sendiri

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tickets_status_check') THEN
    ALTER TABLE tickets ADD CONSTRAINT tickets_status_check
      CHECK (status IN ('PENDING', 'IN_REVIEW', 'AUDIENSI', 'RESOLVED', 'REJECTED'));
  END IF;
END;
$$;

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
  USING (EXISTS (SELECT 1 FROM admin_users WHERE user_id = auth.uid()));

-- UPDATE: hanya user yang terdaftar di admin_users (admin/superadmin)
DROP POLICY IF EXISTS "tickets_update_admin" ON tickets;
CREATE POLICY "tickets_update_admin" ON tickets
  FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM admin_users WHERE user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM admin_users WHERE user_id = auth.uid()));

REVOKE UPDATE ON public.tickets FROM authenticated;

DROP FUNCTION IF EXISTS admin_update_ticket(UUID, TEXT, TEXT);
CREATE OR REPLACE FUNCTION admin_update_ticket(p_ticket_id UUID, p_status TEXT, p_admin_notes TEXT)
RETURNS VOID
SECURITY DEFINER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.admin_users WHERE user_id = auth.uid()) THEN
    RAISE EXCEPTION 'Akses admin ditolak.';
  END IF;
  IF p_status NOT IN ('PENDING', 'IN_REVIEW', 'AUDIENSI', 'RESOLVED', 'REJECTED') THEN
    RAISE EXCEPTION 'Status tidak valid.';
  END IF;
  IF length(coalesce(p_admin_notes, '')) > 5000 THEN
    RAISE EXCEPTION 'Catatan terlalu panjang.';
  END IF;

  UPDATE public.tickets
  SET status = p_status::ticket_status,
      admin_notes = CASE WHEN p_admin_notes IS NULL THEN admin_notes ELSE nullif(trim(p_admin_notes), '') END,
      updated_by = coalesce(auth.jwt() ->> 'email', auth.uid()::text)
  WHERE id = p_ticket_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Tiket tidak ditemukan.';
  END IF;
END;
$$;
GRANT EXECUTE ON FUNCTION admin_update_ticket(UUID, TEXT, TEXT) TO authenticated;

-- DELETE: hanya superadmin
DROP POLICY IF EXISTS "tickets_delete_admin" ON tickets;
CREATE POLICY "tickets_delete_admin" ON tickets
  FOR DELETE TO authenticated
  USING (EXISTS (SELECT 1 FROM admin_users WHERE user_id = auth.uid() AND role = 'superadmin'));

-- ==========================================
-- RPC FUNCTION: public_get_ticket (tracking mahasiswa - dijamin sinkron & case-insensitive)
-- ==========================================
DROP FUNCTION IF EXISTS public_get_ticket(TEXT, TEXT);
CREATE OR REPLACE FUNCTION public_get_ticket(p_ticket_code TEXT, p_verification TEXT)
RETURNS TABLE(ticket_code TEXT, title TEXT, category TEXT, status TEXT, created_at TIMESTAMPTZ, admin_notes TEXT)
SECURITY DEFINER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_failed_attempts BIGINT;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(lower(trim(p_ticket_code)), 0));
  DELETE FROM public.ticket_access_attempts AS attempts
  WHERE attempts.attempted_at < now() - interval '1 day';

  SELECT count(*) INTO v_failed_attempts
  FROM public.ticket_access_attempts AS attempts
  WHERE upper(trim(attempts.ticket_code)) = upper(trim(p_ticket_code))
    AND attempts.attempted_at > now() - interval '15 minutes';

  IF v_failed_attempts >= 10 THEN
    RAISE EXCEPTION 'Terlalu banyak percobaan. Coba lagi dalam beberapa menit.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.tickets
    WHERE upper(trim(public.tickets.ticket_code)) = upper(trim(p_ticket_code))
      AND trim(public.tickets.verification_code) = trim(p_verification)
  ) THEN
    INSERT INTO public.ticket_access_attempts (ticket_code) VALUES (trim(p_ticket_code));
    RETURN;
  END IF;

  RETURN QUERY
  SELECT t.ticket_code::text, t.title::text, t.category::text, t.status::text, t.created_at, t.admin_notes::text
  FROM public.tickets t
  WHERE upper(trim(t.ticket_code)) = upper(trim(p_ticket_code))
    AND trim(t.verification_code) = trim(p_verification);
  DELETE FROM public.ticket_access_attempts AS attempts
  WHERE upper(trim(attempts.ticket_code)) = upper(trim(p_ticket_code));
END;
$$;
GRANT EXECUTE ON FUNCTION public_get_ticket(TEXT, TEXT) TO anon;



-- ==========================================
-- RPC FUNCTION: public_get_stats (statistik publik)
-- ==========================================
CREATE OR REPLACE FUNCTION public_get_stats()
RETURNS TABLE(total BIGINT, pending BIGINT, in_process BIGINT, resolved BIGINT)
SECURITY DEFINER
LANGUAGE SQL
SET search_path = public, pg_temp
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
-- Tanpa judul -> privasi pelapor terjaga (data yang bisa mengidentifikasi aduan tidak diekspos)
-- ==========================================
DROP FUNCTION IF EXISTS public_get_recent_tickets();
CREATE OR REPLACE FUNCTION public_get_recent_tickets()
RETURNS TABLE(created_at TIMESTAMPTZ, category TEXT, status TEXT)
SECURITY DEFINER
LANGUAGE SQL
SET search_path = public, pg_temp
AS $$
  SELECT created_at, category, status 
  FROM tickets 
  ORDER BY created_at DESC 
  LIMIT 10;
$$;
GRANT EXECUTE ON FUNCTION public_get_recent_tickets TO anon;

-- ==========================================
-- RPC FUNCTION: public_get_my_tickets (riwayat lokal)
-- ==========================================
DROP FUNCTION IF EXISTS public_get_my_tickets(TEXT[]);
DROP FUNCTION IF EXISTS public_get_my_tickets(TEXT[], TEXT[]);
CREATE OR REPLACE FUNCTION public_get_my_tickets(p_codes TEXT[], p_pins TEXT[])
RETURNS TABLE(ticket_code TEXT, title TEXT, status TEXT, created_at TIMESTAMPTZ)
SECURITY DEFINER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_code TEXT;
  v_failed_attempts BIGINT;
BEGIN
  IF p_codes IS NULL OR p_pins IS NULL OR array_length(p_codes, 1) <> array_length(p_pins, 1)
     OR coalesce(array_length(p_codes, 1), 0) = 0 THEN
    RETURN;
  END IF;

  IF array_length(p_codes, 1) > 5 THEN
    RAISE EXCEPTION 'Terlalu banyak kode dalam satu permintaan.';
  END IF;

  FOREACH v_code IN ARRAY p_codes LOOP
    SELECT count(*) INTO v_failed_attempts
    FROM public.ticket_access_attempts AS attempts
    WHERE upper(trim(attempts.ticket_code)) = upper(trim(v_code))
      AND attempts.attempted_at > now() - interval '15 minutes';
    IF v_failed_attempts >= 10 THEN
      RAISE EXCEPTION 'Terlalu banyak percobaan. Coba lagi dalam beberapa menit.';
    END IF;
  END LOOP;

  INSERT INTO public.ticket_access_attempts (ticket_code)
  SELECT input.ticket_code
  FROM unnest(p_codes, p_pins) AS input(ticket_code, verification_code)
  WHERE NOT EXISTS (
    SELECT 1 FROM public.tickets t
    WHERE upper(trim(t.ticket_code)) = upper(trim(input.ticket_code))
      AND trim(t.verification_code) = trim(input.verification_code)
  );

  RETURN QUERY
  SELECT t.ticket_code::text, t.title::text, t.status::text, t.created_at
  FROM public.tickets t
  JOIN unnest(p_codes, p_pins) AS input(ticket_code, verification_code)
    ON upper(trim(t.ticket_code)) = upper(trim(input.ticket_code))
     AND trim(t.verification_code) = trim(input.verification_code)
  ORDER BY t.created_at DESC;
END;
$$;
GRANT EXECUTE ON FUNCTION public_get_my_tickets(TEXT[], TEXT[]) TO anon;

-- ==========================================
-- RPC FUNCTION: public_get_messages (chat per tiket)
-- ==========================================
DROP FUNCTION IF EXISTS public_get_messages(TEXT);
DROP FUNCTION IF EXISTS public_get_messages(TEXT, TEXT);
CREATE OR REPLACE FUNCTION public_get_messages(p_ticket_code TEXT, p_verification TEXT)
RETURNS TABLE(created_at TIMESTAMPTZ, sender_type TEXT, sender_name TEXT, message TEXT)
SECURITY DEFINER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_failed_attempts BIGINT;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(lower(trim(p_ticket_code)), 0));
  SELECT count(*) INTO v_failed_attempts
  FROM public.ticket_access_attempts AS attempts
  WHERE upper(trim(attempts.ticket_code)) = upper(trim(p_ticket_code))
    AND attempts.attempted_at > now() - interval '15 minutes';

  IF v_failed_attempts >= 10 THEN
    RAISE EXCEPTION 'Terlalu banyak percobaan. Coba lagi dalam beberapa menit.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.tickets
    WHERE upper(trim(ticket_code)) = upper(trim(p_ticket_code))
      AND trim(verification_code) = trim(p_verification)
  ) THEN
    INSERT INTO public.ticket_access_attempts (ticket_code) VALUES (trim(p_ticket_code));
    RETURN;
  END IF;

  DELETE FROM public.ticket_access_attempts AS attempts
  WHERE upper(trim(attempts.ticket_code)) = upper(trim(p_ticket_code));

  RETURN QUERY
  SELECT m.created_at, m.sender_type, m.sender_name, m.message
  FROM public.messages m
  WHERE upper(trim(m.ticket_code)) = upper(trim(p_ticket_code))
  ORDER BY m.created_at ASC;
END;
$$;
GRANT EXECUTE ON FUNCTION public_get_messages(TEXT, TEXT) TO anon;

-- ==========================================
-- RPC FUNCTION: public_send_message (chat mahasiswa terverifikasi)
-- ==========================================
CREATE OR REPLACE FUNCTION public_send_message(p_ticket_code TEXT, p_verification TEXT, p_message TEXT)
RETURNS VOID
SECURITY DEFINER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_failed_attempts BIGINT;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(lower(trim(p_ticket_code)), 0));
  SELECT count(*) INTO v_failed_attempts
  FROM public.ticket_access_attempts AS attempts
  WHERE upper(trim(attempts.ticket_code)) = upper(trim(p_ticket_code))
    AND attempts.attempted_at > now() - interval '15 minutes';

  IF v_failed_attempts >= 10 THEN
    RAISE EXCEPTION 'Terlalu banyak percobaan. Coba lagi dalam beberapa menit.';
  END IF;

  IF length(trim(coalesce(p_message, ''))) = 0 OR length(p_message) > 2000 THEN
    RAISE EXCEPTION 'Pesan harus berisi 1 sampai 2000 karakter.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.tickets
    WHERE upper(trim(ticket_code)) = upper(trim(p_ticket_code)) AND trim(verification_code) = trim(p_verification)
  ) THEN
    INSERT INTO public.ticket_access_attempts (ticket_code) VALUES (trim(p_ticket_code));
    RAISE EXCEPTION 'Tiket atau PIN tidak valid.';
  END IF;

  DELETE FROM public.ticket_access_attempts AS attempts
  WHERE upper(trim(attempts.ticket_code)) = upper(trim(p_ticket_code));

  -- Rate limit chat: maksimal 30 pesan mahasiswa per tiket per jam
  IF (SELECT COUNT(*) FROM messages
      WHERE upper(trim(ticket_code)) = upper(trim(p_ticket_code)) AND sender_type = 'student'
        AND created_at > now() - interval '1 hour') >= 30 THEN
    RAISE EXCEPTION 'Terlalu banyak pesan dalam satu jam. Tunggu sebentar.';
  END IF;

  INSERT INTO messages (ticket_code, sender_type, sender_name, message)
  VALUES (p_ticket_code, 'student', 'Mahasiswa Pelapor', p_message);
END;
$$;
GRANT EXECUTE ON FUNCTION public_send_message(TEXT, TEXT, TEXT) TO anon;

DROP FUNCTION IF EXISTS admin_send_message(TEXT, TEXT);
CREATE OR REPLACE FUNCTION admin_send_message(p_ticket_code TEXT, p_message TEXT)
RETURNS VOID
SECURITY DEFINER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_real_code TEXT;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.admin_users WHERE user_id = auth.uid()) THEN
    RAISE EXCEPTION 'Akses admin ditolak.';
  END IF;
  IF length(trim(coalesce(p_message, ''))) = 0 OR length(p_message) > 2000 THEN
    RAISE EXCEPTION 'Pesan harus berisi 1 sampai 2000 karakter.';
  END IF;

  SELECT ticket_code INTO v_real_code
  FROM public.tickets
  WHERE upper(trim(ticket_code)) = upper(trim(p_ticket_code));

  IF v_real_code IS NULL THEN
    RAISE EXCEPTION 'Tiket tidak ditemukan.';
  END IF;

  INSERT INTO public.messages (ticket_code, sender_type, sender_name, message)
  VALUES (v_real_code, 'admin', 'Tim Pengurus Adkesma', trim(p_message));

  UPDATE public.tickets
  SET status = CASE WHEN status = 'PENDING' THEN 'IN_REVIEW' ELSE status END,
      updated_by = coalesce(auth.jwt() ->> 'email', auth.uid()::text)
  WHERE ticket_code = v_real_code;
END;
$$;
GRANT EXECUTE ON FUNCTION admin_send_message(TEXT, TEXT) TO authenticated;

-- ==========================================
-- RPC FUNCTION: submit_ticket (insert rate-limited + kode/PIN dibuat server-side)
-- ==========================================
DROP FUNCTION IF EXISTS submit_ticket(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT);
CREATE OR REPLACE FUNCTION submit_ticket(
  p_full_name TEXT,
  p_email TEXT,
  p_faculty TEXT,
  p_study_program TEXT,
  p_category TEXT,
  p_title TEXT,
  p_description TEXT,
  p_attachment_url TEXT
) RETURNS TABLE(ticket_code TEXT, verification_code TEXT)
SECURITY DEFINER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ticket_id UUID;
  v_ticket_code TEXT;
  v_verification TEXT;
  v_recent BIGINT;
  v_email_recent BIGINT;
BEGIN
  IF length(trim(coalesce(p_full_name, ''))) < 2 OR length(trim(coalesce(p_title, ''))) < 3 OR length(trim(coalesce(p_description, ''))) < 10 THEN
    RAISE EXCEPTION 'Input laporan terlalu pendek.';
  END IF;

  IF lower(trim(coalesce(p_email, ''))) !~ '^[0-9]+@mahasiswa\.upnvj\.ac\.id$' THEN
    RAISE EXCEPTION 'Gunakan email kampus dengan format NIM@mahasiswa.upnvj.ac.id.';
  END IF;

  IF length(coalesce(p_full_name, '')) > 100 OR length(coalesce(p_email, '')) > 150 OR length(coalesce(p_faculty, '')) > 20 OR length(coalesce(p_study_program, '')) > 120 OR length(coalesce(p_category, '')) > 50 OR length(coalesce(p_title, '')) > 200 OR length(coalesce(p_description, '')) > 5000 OR length(coalesce(p_attachment_url, '')) > 500 THEN
    RAISE EXCEPTION 'Input laporan melebihi batas.';
  END IF;

  IF p_category NOT IN ('AKADEMIK', 'UKT_FINANSIAL', 'FASILITAS', 'KEAMANAN_DIGITAL', 'ASPIRASI_GENERAL') THEN
    RAISE EXCEPTION 'Kategori tidak valid.';
  END IF;

  -- Validasi lampiran server-side: simpan object path yang aman.
  IF p_attachment_url IS NOT NULL AND p_attachment_url <> '' THEN
    IF p_attachment_url !~* '^[^/\\]+\.(jpg|jpeg|png|gif|pdf|doc|docx)$' THEN
      RAISE EXCEPTION 'Lampiran tidak valid.';
    END IF;
  END IF;

  SELECT COUNT(*) INTO v_recent
  FROM tickets
  WHERE created_at > now() - interval '10 minutes';

  IF v_recent >= 30 THEN
    RAISE EXCEPTION 'Terlalu banyak laporan dalam waktu singkat. Coba lagi 10 menit lagi.';
  END IF;

  -- Anti-spam per email: maksimal 3 laporan per 30 menit dari satu email
  IF p_email IS NOT NULL AND p_email <> '' THEN
    SELECT COUNT(*) INTO v_email_recent
    FROM tickets
    WHERE lower(email) = lower(trim(p_email))
      AND created_at > now() - interval '30 minutes';
    IF v_email_recent >= 3 THEN
      RAISE EXCEPTION 'Terlalu banyak laporan dari email ini. Coba lagi nanti.';
    END IF;
  END IF;

  LOOP
    v_ticket_code := 'ADK-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
    EXIT WHEN NOT EXISTS (SELECT 1 FROM tickets WHERE tickets.ticket_code = v_ticket_code);
  END LOOP;

  v_verification := lpad(((('x' || substr(encode(extensions.gen_random_bytes(4), 'hex'), 1, 8))::bit(32)::bigint % 1000000))::text, 6, '0');

  INSERT INTO tickets (
    ticket_code, full_name, email, faculty, study_program,
    category, title, description, attachment_url, status, verification_code
  ) VALUES (
    v_ticket_code, p_full_name, lower(trim(p_email)), p_faculty, p_study_program,
    p_category::ticket_category, p_title, p_description, p_attachment_url, 'PENDING', v_verification
  ) RETURNING id INTO v_ticket_id;

  SELECT t.ticket_code, t.verification_code
  INTO v_ticket_code, v_verification
  FROM public.tickets AS t
  WHERE t.id = v_ticket_id;

  RETURN QUERY SELECT v_ticket_code, v_verification;
END;
$$;
GRANT EXECUTE ON FUNCTION submit_ticket(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO anon;

-- ==========================================
-- TABEL: messages (live chat)
-- ==========================================

-- INSERT: anon ditutup; mahasiswa wajib lewat RPC public_send_message yang memverifikasi PIN.
DROP POLICY IF EXISTS "messages_insert_anon" ON messages;

-- INSERT: admin terdaftar boleh kirim sebagai admin
DROP POLICY IF EXISTS "messages_insert_admin" ON messages;
CREATE POLICY "messages_insert_admin" ON messages
  FOR INSERT TO authenticated
  WITH CHECK (sender_type = 'admin' AND EXISTS (SELECT 1 FROM admin_users WHERE user_id = auth.uid()));
REVOKE INSERT ON public.messages FROM authenticated;

-- SELECT: anon TIDAK boleh (chat lewat RPC public_get_messages)
DROP POLICY IF EXISTS "messages_select_anon" ON messages;
CREATE POLICY "messages_select_anon" ON messages
  FOR SELECT TO anon
  USING (false);

-- SELECT: admin terdaftar boleh baca semua pesan
DROP POLICY IF EXISTS "messages_select_admin" ON messages;
CREATE POLICY "messages_select_admin" ON messages
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM admin_users WHERE user_id = auth.uid()));

-- DELETE: hanya superadmin
DROP POLICY IF EXISTS "messages_delete_admin" ON messages;
CREATE POLICY "messages_delete_admin" ON messages
  FOR DELETE TO authenticated
  USING (EXISTS (SELECT 1 FROM admin_users WHERE user_id = auth.uid() AND role = 'superadmin'));

-- ==========================================
-- STORAGE BUCKET: attachments
-- ==========================================

-- Bucket private: file hanya bisa dibaca lewat signed URL.
UPDATE storage.buckets SET public = false WHERE id = 'attachments';

-- Upload: anon boleh, dengan ekstensi dan ukuran object dibatasi policy.
DROP POLICY IF EXISTS "storage_insert_anon" ON storage.objects;
CREATE POLICY "storage_insert_anon" ON storage.objects
  FOR INSERT TO anon
  WITH CHECK (
    bucket_id = 'attachments'
    AND lower(name) ~ '\.(jpg|jpeg|png|gif|pdf|doc|docx)$'
    AND coalesce((metadata->>'size')::bigint, 0) <= 5242880
  );

-- Baca: hanya admin terdaftar; user publik memakai RPC tanpa attachment.
DROP POLICY IF EXISTS "storage_select_anon" ON storage.objects;
CREATE POLICY "storage_select_anon" ON storage.objects
  FOR SELECT TO anon
  USING (false);
DROP POLICY IF EXISTS "storage_select_admin" ON storage.objects;
CREATE POLICY "storage_select_admin" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'attachments' AND EXISTS (SELECT 1 FROM admin_users WHERE user_id = auth.uid()));

-- Hapus: hanya user terdaftar di admin_users
DROP POLICY IF EXISTS "storage_delete_admin" ON storage.objects;
CREATE POLICY "storage_delete_admin" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'attachments' AND EXISTS (SELECT 1 FROM admin_users WHERE user_id = auth.uid() AND role = 'superadmin'));

-- ==========================================
-- TABEL PUBLIK: public_documents (Inventaris Isu, SeIRAMA & Policy Brief)
-- Isi dokumen publik yang boleh dibaca semua orang (mahasiswa).
-- Atur baris lewat Supabase Studio -> Table Editor (role is_active=false untuk sembunyikan).
-- ==========================================
CREATE TABLE IF NOT EXISTS public_documents (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  type TEXT NOT NULL CHECK (type IN ('bank_isu', 'se_irama', 'policy_brief')),
  title TEXT NOT NULL,
  description TEXT,
  url TEXT NOT NULL UNIQUE,
  is_active BOOLEAN DEFAULT true,
  sort_order INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Perluas tipe yang diizinkan untuk DB yang sudah ada (idempotent)
ALTER TABLE public_documents DROP CONSTRAINT IF EXISTS public_documents_type_check;
ALTER TABLE public_documents ADD CONSTRAINT public_documents_type_check
  CHECK (type IN ('bank_isu', 'se_irama', 'policy_brief'));

ALTER TABLE public_documents ENABLE ROW LEVEL SECURITY;

-- anon/publik hanya bisa baca dokumen yang aktif
DROP POLICY IF EXISTS "docs_select_anon" ON public_documents;
CREATE POLICY "docs_select_anon" ON public_documents
  FOR SELECT TO anon
  USING (is_active = true);

-- ==========================================
-- INDEXING UNTUK PERFORMA
-- ==========================================
CREATE INDEX IF NOT EXISTS idx_tickets_ticket_code ON tickets(ticket_code);
CREATE INDEX IF NOT EXISTS idx_tickets_status ON tickets(status);
CREATE INDEX IF NOT EXISTS idx_tickets_created_at ON tickets(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_messages_ticket_code ON messages(ticket_code);

-- SEEDING AWAL
INSERT INTO public_documents (type, title, description, url, sort_order)
VALUES
  ('bank_isu', 'Inventaris Isu Fakultas UPNVJ',
   'Spreadsheet inventaris isu per fakultas (Akademik, UKT/Finansial, Fasilitas, Layanan, Administrasi, Kebijakan, Transparansi). Dikelola perwakilan tiap fakultas.',
   'https://docs.google.com/spreadsheets/d/1XmixY-Z6Sk8yqVrGJjF95uGTttKEPbROrfGUAFTBCp8/edit', 1),
  ('policy_brief', 'Policy Brief UPNVJ 2026',
   'Policy brief resmi BEM UPNVJ Kabinet Gelora Juang, kajian kebijakan berbasis data untuk pengawalan isu kampus.',
   'https://drive.google.com/file/d/1K07YaWHODma-i7shwXuYnwpGJSbixvcy/view', 1),
  ('se_irama', 'Edisi 1 · Paradoks Modernisasi Parkir di Tengah Realitas Keterbatasan Lahan Parkir UPNVJ',
   'Kajian SeIRAMA (Sentra Isu Mahasiswa) tentang sistem parkir berbasis keanggotaan UPNVJ: analisis kebijakan, respons 516 responden mahasiswa, dan perbandingan antar kampus.',
   'https://docs.google.com/document/d/1vR5-dn7RXu6GtrcByB6ojo609yjvOy_yy84dI9pm0AY/edit', 1),
  ('se_irama', 'Edisi 2 · Disorientasi Fasilitas dan Kelumpuhan Digital UPNVJ',
   'Kajian SeIRAMA (Sentra Isu Mahasiswa) hasil Gelora Suara: pemetaan isu lintas 7 fakultas soal fasilitas, sistem digital, akademik, UKT, dan kesejahteraan mahasiswa.',
   'https://docs.google.com/document/d/1tMY3fDcheRkeWh8cws56fC1DTF5iEs2hT_HBZ8L-kv8/edit', 2)
ON CONFLICT (url) DO NOTHING;
