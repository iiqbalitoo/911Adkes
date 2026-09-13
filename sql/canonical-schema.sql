-- ============================================================
-- 911Adkes — CANONICAL SCHEMA (DATABSE FRESH)
-- ============================================================
-- File TUNGGAL berisi state final seluruh database.
-- Untuk project Supabase baru: jalankan file INI SAJA, tidak
-- perlu migration-migration lain di folder ini.
--
-- Migration lama (supabase-rls.sql, migration-*.sql) hanya untuk
-- database prototype yang sudah berjalan.
--
-- Ganti dulu sebelum dijalankan:
--   1. v_webhook_secret di bagian E (sama dengan secret Edge
--      Function send-ticket-notification)
--   2. v_function_url di bagian E (URL project Supabase baru)
-- ============================================================

-- ============================================================
-- A. EXTENSIONS & ENUMS
-- ============================================================
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS pg_net;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ticket_status') THEN
    CREATE TYPE public.ticket_status AS ENUM ('PENDING', 'IN_REVIEW', 'AUDIENSI', 'RESOLVED', 'REJECTED');
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ticket_category') THEN
    CREATE TYPE public.ticket_category AS ENUM ('AKADEMIK', 'UKT_FINANSIAL', 'FASILITAS', 'KEAMANAN_DIGITAL', 'ASPIRASI_GENERAL');
  END IF;
END $$;

-- ============================================================
-- B. TABEL
-- ============================================================

-- TABEL UTAMA: tickets
CREATE TABLE public.tickets (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now(),
  updated_by TEXT,
  ticket_code TEXT UNIQUE NOT NULL,
  full_name TEXT NOT NULL,
  email TEXT,
  faculty TEXT NOT NULL,
  study_program TEXT NOT NULL,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  attachment_url TEXT,
  status TEXT DEFAULT 'PENDING' NOT NULL,
  admin_notes TEXT,
  verification_code TEXT NOT NULL,
  CONSTRAINT tickets_status_check CHECK (status IN ('PENDING', 'IN_REVIEW', 'AUDIENSI', 'RESOLVED', 'REJECTED'))
);

ALTER TABLE public.tickets ALTER COLUMN ticket_code DROP DEFAULT;
DROP SEQUENCE IF EXISTS ticket_seq;

-- Trigger updated_at
CREATE OR REPLACE FUNCTION public.set_tickets_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER set_tickets_updated_at
  BEFORE UPDATE ON public.tickets
  FOR EACH ROW
  EXECUTE FUNCTION public.set_tickets_updated_at();

-- TABEL: messages (live chat) — FK ke tickets
CREATE TABLE public.messages (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  created_at TIMESTAMPTZ DEFAULT now(),
  ticket_code TEXT NOT NULL REFERENCES public.tickets(ticket_code) ON DELETE CASCADE,
  sender_type TEXT NOT NULL,
  sender_name TEXT,
  message TEXT NOT NULL,
  CONSTRAINT messages_sender_type_check CHECK (sender_type IN ('student', 'admin', 'ai')),
  CONSTRAINT messages_message_length_check CHECK (length(trim(message)) BETWEEN 1 AND 2000)
);

-- TABEL: ticket_access_attempts (brute-force protection)
CREATE TABLE public.ticket_access_attempts (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  ticket_code TEXT NOT NULL,
  attempted_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- TABEL: admin_users (RBAC)
-- Tambahkan admin MANUAL via Supabase Dashboard (Authentication -> Users),
-- lalu isi admin_users.user_id = auth.users.id. Tidak di-seed otomatis.
CREATE TABLE public.admin_users (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT UNIQUE NOT NULL,
  role TEXT NOT NULL DEFAULT 'admin' CHECK (role IN ('admin', 'superadmin')),
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_admin_users_user_id
  ON public.admin_users(user_id)
  WHERE user_id IS NOT NULL;

-- TABEL: instagram_feeds (auto-sync)
CREATE TABLE public.instagram_feeds (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  ig_id TEXT UNIQUE NOT NULL,
  permalink TEXT NOT NULL,
  caption TEXT,
  thumbnail_url TEXT NOT NULL,
  created_at_ig TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- TABEL: public_documents (Inventaris Isu, SeIRAMA, Policy Brief)
-- Isi via Supabase Studio -> Table Editor (is_active=false untuk sembunyikan).
CREATE TABLE public.public_documents (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  url TEXT NOT NULL UNIQUE,
  is_active BOOLEAN DEFAULT true,
  sort_order INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT now(),
  CONSTRAINT public_documents_type_check CHECK (type IN ('bank_isu', 'se_irama', 'policy_brief'))
);

-- ============================================================
-- C. RLS POLICIES
-- ============================================================

ALTER TABLE public.tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ticket_access_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.instagram_feeds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.public_documents ENABLE ROW LEVEL SECURITY;

-- anon tidak boleh akses langsung tabel attempt
REVOKE ALL ON public.ticket_access_attempts FROM anon, authenticated;

-- ---------- tickets ----------
-- INSERT: ditutup — anon wajib lewat RPC submit_ticket (rate-limited)
-- SELECT: anon tidak boleh (pakai RPC public_get_ticket)
CREATE POLICY "tickets_select_anon" ON public.tickets
  FOR SELECT TO anon USING (false);
-- SELECT: admin terdaftar boleh baca semua
CREATE POLICY "tickets_select_admin" ON public.tickets
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.admin_users WHERE user_id = auth.uid()));
-- UPDATE: hanya lewat RPC admin_update_ticket (REVOKE langsung)
REVOKE UPDATE ON public.tickets FROM authenticated;
-- DELETE: hanya superadmin
CREATE POLICY "tickets_delete_admin" ON public.tickets
  FOR DELETE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.admin_users WHERE user_id = auth.uid() AND role = 'superadmin'));

-- ---------- messages ----------
-- INSERT: anon ditutup (lewat RPC public_send_message dengan PIN);
-- admin langsung juga di-REVOKE (lewat RPC admin_send_message)
REVOKE INSERT ON public.messages FROM authenticated;
CREATE POLICY "messages_select_anon" ON public.messages
  FOR SELECT TO anon USING (false);
CREATE POLICY "messages_select_admin" ON public.messages
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.admin_users WHERE user_id = auth.uid()));
CREATE POLICY "messages_delete_admin" ON public.messages
  FOR DELETE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.admin_users WHERE user_id = auth.uid() AND role = 'superadmin'));

-- ---------- admin_users ----------
-- User hanya bisa melihat baris dirinya sendiri
CREATE POLICY "admin_users_select_self" ON public.admin_users
  FOR SELECT TO authenticated USING (user_id = auth.uid());

-- ---------- instagram_feeds ----------
CREATE POLICY "feeds_select_anon" ON public.instagram_feeds
  FOR SELECT TO anon USING (true);

-- ---------- public_documents ----------
CREATE POLICY "docs_select_anon" ON public.public_documents
  FOR SELECT TO anon USING (is_active = true);

-- ============================================================
-- D. RPC FUNCTIONS
-- ============================================================

-- ---------- submit_ticket (rate-limit per-email, PIN abs() aman) ----------
CREATE OR REPLACE FUNCTION public.submit_ticket(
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
  v_email_recent BIGINT;
BEGIN
  IF length(trim(coalesce(p_full_name, ''))) < 2
    OR length(trim(coalesce(p_title, ''))) < 3
    OR length(trim(coalesce(p_description, ''))) < 10 THEN
    RAISE EXCEPTION 'Input laporan terlalu pendek.';
  END IF;

  IF lower(trim(coalesce(p_email, ''))) !~ '^[0-9]+@mahasiswa\.upnvj\.ac\.id$' THEN
    RAISE EXCEPTION 'Gunakan email kampus dengan format NIM@mahasiswa.upnvj.ac.id.';
  END IF;

  IF length(coalesce(p_full_name, '')) > 100
    OR length(coalesce(p_email, '')) > 150
    OR length(coalesce(p_faculty, '')) > 20
    OR length(coalesce(p_study_program, '')) > 120
    OR length(coalesce(p_category, '')) > 50
    OR length(coalesce(p_title, '')) > 200
    OR length(coalesce(p_description, '')) > 5000
    OR length(coalesce(p_attachment_url, '')) > 500 THEN
    RAISE EXCEPTION 'Input laporan melebihi batas.';
  END IF;

  IF p_category NOT IN ('AKADEMIK', 'UKT_FINANSIAL', 'FASILITAS', 'KEAMANAN_DIGITAL', 'ASPIRASI_GENERAL') THEN
    RAISE EXCEPTION 'Kategori tidak valid.';
  END IF;

  -- Validasi lampiran server-side: format <KODE_TIKET>/lampiran_*.ext (flat lama diterima
  -- untuk kompatibilitas; path baru selalu via public_attach_file)
  IF p_attachment_url IS NOT NULL AND p_attachment_url <> ''
     AND p_attachment_url !~* '^([A-Za-z0-9]{3}-[A-F0-9]{6}/)?lampiran_[A-Za-z0-9_]+\.(jpg|jpeg|png|gif|pdf|doc|docx)$' THEN
    RAISE EXCEPTION 'Lampiran tidak valid.';
  END IF;

  -- Rate limit per-email: maksimal 3 laporan / 30 menit
  -- (tanpa rate limit global -> tidak bisa men-DoS user lain)
  SELECT COUNT(*) INTO v_email_recent
  FROM public.tickets
  WHERE lower(email) = lower(trim(p_email))
    AND created_at > now() - interval '30 minutes';
  IF v_email_recent >= 3 THEN
    RAISE EXCEPTION 'Terlalu banyak laporan dari email ini. Coba lagi nanti.';
  END IF;

  -- Safety net: maksimal 20 laporan / 24 jam per email
  SELECT COUNT(*) INTO v_email_recent
  FROM public.tickets
  WHERE lower(email) = lower(trim(p_email))
    AND created_at > now() - interval '24 hours';
  IF v_email_recent >= 20 THEN
    RAISE EXCEPTION 'Batas laporan harian untuk email ini tercapai. Coba lagi besok.';
  END IF;

  LOOP
    v_ticket_code := 'ADK-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.tickets WHERE tickets.ticket_code = v_ticket_code);
  END LOOP;

  -- abs(...) menjamin hasil modulo selalu 0..999999 -> lpad selalu 6 digit
  v_verification := lpad((abs(('x' || substr(encode(extensions.gen_random_bytes(4), 'hex'), 1, 8))::bit(32)::bigint) % 1000000)::text, 6, '0');

  INSERT INTO public.tickets (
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
GRANT EXECUTE ON FUNCTION public.submit_ticket(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO anon;

-- ---------- public_attach_file (catat lampiran ke tiket, anon-safe) ----------
-- Dipanggil app.js SETELAH upload sukses. Guard:
-- 1. Kode tiket harus ada.
-- 2. Email pemohon harus = email pemilik tiket.
-- 3. Tiket masih PENDING / IN_REVIEW (belum ditangani admin).
-- 4. Tiket belum punya lampiran (satu lampiran per tiket).
-- 5. Path wajib format <KODE_TIKET>/lampiran_... (folder = tiket miliknya).
-- 6. Rate limit: tiket berumur > 24 jam tidak boleh attach.
CREATE OR REPLACE FUNCTION public.public_attach_file(
  p_ticket_code TEXT,
  p_email TEXT,
  p_file_path TEXT
) RETURNS VOID
SECURITY DEFINER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  t_rec RECORD;
BEGIN
  IF p_file_path !~* '^[A-Za-z0-9]{3}-[A-F0-9]{6}/lampiran_[A-Za-z0-9_]+\.(jpg|jpeg|png|gif|pdf|doc|docx)$' THEN
    RAISE EXCEPTION 'Path lampiran tidak valid.';
  END IF;

  SELECT * INTO t_rec FROM public.tickets
  WHERE upper(trim(ticket_code)) = upper(trim(p_ticket_code));
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Kode tiket tidak ditemukan.';
  END IF;

  IF lower(trim(coalesce(p_email, ''))) !~ '^[0-9]+@mahasiswa\.upnvj\.ac\.id$' THEN
    RAISE EXCEPTION 'Email tidak valid.';
  END IF;
  IF t_rec.email <> lower(trim(p_email)) THEN
    RAISE EXCEPTION 'Lampiran hanya untuk tiket milik email yang sama.';
  END IF;

  IF upper(split_part(p_file_path, '/', 1)) <> upper(trim(t_rec.ticket_code)) THEN
    RAISE EXCEPTION 'Folder lampiran harus sama dengan kode tiket.';
  END IF;

  IF t_rec.attachment_url IS NOT NULL AND t_rec.attachment_url <> '' THEN
    RAISE EXCEPTION 'Tiket ini sudah memiliki lampiran.';
  END IF;

  IF t_rec.status NOT IN ('PENDING', 'IN_REVIEW') THEN
    RAISE EXCEPTION 'Tiket sudah diproses; lampiran tidak bisa ditambahkan lagi.';
  END IF;

  IF t_rec.created_at < now() - interval '24 hours' THEN
    RAISE EXCEPTION 'Batas waktu unggah lampiran (24 jam) sudah lewat.';
  END IF;

  UPDATE public.tickets
  SET attachment_url = p_file_path
  WHERE id = t_rec.id;
END;
$$;
GRANT EXECUTE ON FUNCTION public.public_attach_file(TEXT, TEXT, TEXT) TO anon;

-- ---------- public_get_ticket (tracking mahasiswa) ----------
CREATE OR REPLACE FUNCTION public.public_get_ticket(p_ticket_code TEXT, p_verification TEXT)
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
GRANT EXECUTE ON FUNCTION public.public_get_ticket(TEXT, TEXT) TO anon;

-- ---------- public_get_stats ----------
CREATE OR REPLACE FUNCTION public.public_get_stats()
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
  FROM public.tickets;
$$;
GRANT EXECUTE ON FUNCTION public.public_get_stats() TO anon;

-- ---------- public_get_recent_tickets (tanpa judul -> privasi terjaga) ----------
CREATE OR REPLACE FUNCTION public.public_get_recent_tickets()
RETURNS TABLE(created_at TIMESTAMPTZ, category TEXT, status TEXT)
SECURITY DEFINER
LANGUAGE SQL
SET search_path = public, pg_temp
AS $$
  SELECT created_at, category, status
  FROM public.tickets
  ORDER BY created_at DESC
  LIMIT 10;
$$;
GRANT EXECUTE ON FUNCTION public.public_get_recent_tickets() TO anon;

-- ---------- public_get_my_tickets (riwayat lokal, max 5 kode) ----------
CREATE OR REPLACE FUNCTION public.public_get_my_tickets(p_codes TEXT[], p_pins TEXT[])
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
GRANT EXECUTE ON FUNCTION public.public_get_my_tickets(TEXT[], TEXT[]) TO anon;

-- ---------- public_get_messages (chat per tiket) ----------
CREATE OR REPLACE FUNCTION public.public_get_messages(p_ticket_code TEXT, p_verification TEXT)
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
GRANT EXECUTE ON FUNCTION public.public_get_messages(TEXT, TEXT) TO anon;

-- ---------- public_send_message (chat mahasiswa, simpan kode ter-normalisasi) ----------
CREATE OR REPLACE FUNCTION public.public_send_message(p_ticket_code TEXT, p_verification TEXT, p_message TEXT)
RETURNS VOID
SECURITY DEFINER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_failed_attempts BIGINT;
  v_real_code TEXT;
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

  -- Simpan kode asli dari DB (bukan input mentah) -> FK aman
  SELECT ticket_code INTO v_real_code
  FROM public.tickets
  WHERE upper(trim(ticket_code)) = upper(trim(p_ticket_code))
    AND trim(verification_code) = trim(p_verification);

  IF v_real_code IS NULL THEN
    INSERT INTO public.ticket_access_attempts (ticket_code) VALUES (trim(p_ticket_code));
    RAISE EXCEPTION 'Tiket atau PIN tidak valid.';
  END IF;

  DELETE FROM public.ticket_access_attempts AS attempts
  WHERE upper(trim(attempts.ticket_code)) = upper(trim(p_ticket_code));

  -- Rate limit chat: maksimal 30 pesan mahasiswa per tiket per jam
  IF (SELECT COUNT(*) FROM public.messages
      WHERE ticket_code = v_real_code AND sender_type = 'student'
        AND created_at > now() - interval '1 hour') >= 30 THEN
    RAISE EXCEPTION 'Terlalu banyak pesan dalam satu jam. Tunggu sebentar.';
  END IF;

  INSERT INTO public.messages (ticket_code, sender_type, sender_name, message)
  VALUES (v_real_code, 'student', 'Mahasiswa Pelapor', p_message);
END;
$$;
GRANT EXECUTE ON FUNCTION public.public_send_message(TEXT, TEXT, TEXT) TO anon;

-- ---------- admin_send_message (case-insensitive) ----------
CREATE OR REPLACE FUNCTION public.admin_send_message(p_ticket_code TEXT, p_message TEXT)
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
GRANT EXECUTE ON FUNCTION public.admin_send_message(TEXT, TEXT) TO authenticated;

-- ---------- admin_update_ticket ----------
CREATE OR REPLACE FUNCTION public.admin_update_ticket(p_ticket_id UUID, p_status TEXT, p_admin_notes TEXT)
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
GRANT EXECUTE ON FUNCTION public.admin_update_ticket(UUID, TEXT, TEXT) TO authenticated;

-- ============================================================
-- E. WEBHOOK EMAIL NOTIFIKASI (pg_net -> Edge Function)
-- GANTI v_webhook_secret & v_function_url sebelum dijalankan.
-- ============================================================
CREATE OR REPLACE FUNCTION public.notify_ticket_email()
RETURNS TRIGGER
SECURITY DEFINER
LANGUAGE plpgsql
SET search_path = public, net, pg_temp
AS $$
DECLARE
  v_webhook_secret TEXT := 'GANTI_DENGAN_WEBHOOK_SECRET_YANG_SAMA_DENGAN_EDGE_FUNCTION';
  v_function_url TEXT := 'https://PROJECT_REF.supabase.co/functions/v1/send-ticket-notification';
  v_payload JSONB;
BEGIN
  IF v_webhook_secret LIKE 'GANTI_DENGAN_%' THEN
    RAISE EXCEPTION 'WEBHOOK secret placeholder belum diganti.';
  END IF;

  IF TG_OP = 'UPDATE'
    AND NEW.status IS NOT DISTINCT FROM OLD.status
    AND NEW.admin_notes IS NOT DISTINCT FROM OLD.admin_notes THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    v_payload := jsonb_build_object(
      'type', 'INSERT', 'table', 'tickets', 'schema', 'public',
      'record', to_jsonb(NEW), 'old_record', NULL
    );
  ELSE
    v_payload := jsonb_build_object(
      'type', 'UPDATE', 'table', 'tickets', 'schema', 'public',
      'record', to_jsonb(NEW), 'old_record', to_jsonb(OLD)
    );
  END IF;

  PERFORM net.http_post(
    url := v_function_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-webhook-secret', v_webhook_secret),
    body := v_payload
  );

  RETURN NEW;
END;
$$;

CREATE TRIGGER ticket_email_notification_insert
  AFTER INSERT ON public.tickets
  FOR EACH ROW EXECUTE FUNCTION public.notify_ticket_email();

CREATE TRIGGER ticket_email_notification_update
  AFTER UPDATE OF status, admin_notes ON public.tickets
  FOR EACH ROW EXECUTE FUNCTION public.notify_ticket_email();

REVOKE ALL ON FUNCTION public.notify_ticket_email() FROM PUBLIC;

-- ============================================================
-- F. STORAGE POLICIES (bucket 'attachments', private)
-- Buat bucket lewat Dashboard dulu.
-- ============================================================
UPDATE storage.buckets SET public = false WHERE id = 'attachments';

-- Helper SECURITY DEFINER: storage policy jalan sebagai anon, sedangkan
-- SELECT langsung ke public.tickets diblokir RLS anon (USING false).
-- Fungsi ini satu-satunya cara policy storage mengecek keberadaan kode tiket.
CREATE OR REPLACE FUNCTION public.ticket_code_exists(p_code TEXT)
RETURNS BOOLEAN
SECURITY DEFINER
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.tickets WHERE upper(ticket_code) = upper(trim(p_code))
  );
$$;
REVOKE EXECUTE ON FUNCTION public.ticket_code_exists(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ticket_code_exists(TEXT) TO anon;

-- Upload: anon boleh HANYA ke folder kode tiket yang benar-benar ada di DB.
-- Path wajib format: <TICKETCODE>/lampiran_<random>.<ext>
-- Ini memutus storage-bombing anon (upload sampah tanpa tiket valid).
-- Catatan: validasi ekstensi di sini; validasi MIME asli (magic bytes)
-- sudah dilakukan sisi klien di app.js sebelum upload.
DROP POLICY IF EXISTS "storage_insert_anon" ON storage.objects;
CREATE POLICY "storage_insert_anon" ON storage.objects
  FOR INSERT TO anon
  WITH CHECK (
    bucket_id = 'attachments'
    AND name ~ '^[A-Za-z0-9]{3}-[A-F0-9]{6}/lampiran_[A-Za-z0-9_]+\.(jpg|jpeg|png|gif|pdf|doc|docx)$'
    AND public.ticket_code_exists(split_part(name, '/', 1))
    AND coalesce((metadata->>'size')::bigint, 0) <= 5242880
  );

DROP POLICY IF EXISTS "storage_select_anon" ON storage.objects;
CREATE POLICY "storage_select_anon" ON storage.objects
  FOR SELECT TO anon USING (false);
CREATE POLICY "storage_select_admin" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'attachments' AND EXISTS (SELECT 1 FROM public.admin_users WHERE user_id = auth.uid()));

DROP POLICY IF EXISTS "storage_delete_admin" ON storage.objects;
CREATE POLICY "storage_delete_admin" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'attachments' AND EXISTS (SELECT 1 FROM public.admin_users WHERE user_id = auth.uid() AND role = 'superadmin'));

-- ============================================================
-- G. INDEXES
-- ============================================================
CREATE INDEX IF NOT EXISTS idx_tickets_ticket_code ON public.tickets(ticket_code);
CREATE INDEX IF NOT EXISTS idx_tickets_status ON public.tickets(status);
CREATE INDEX IF NOT EXISTS idx_tickets_created_at ON public.tickets(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_tickets_ticket_code_norm ON public.tickets (upper(trim(ticket_code)));
CREATE INDEX IF NOT EXISTS idx_tickets_email_norm_created ON public.tickets (lower(email), created_at DESC);
CREATE INDEX IF NOT EXISTS idx_messages_ticket_code ON public.messages(ticket_code);
CREATE INDEX IF NOT EXISTS idx_messages_ticket_sender_created ON public.messages (upper(trim(ticket_code)), sender_type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ticket_access_attempts_lookup ON public.ticket_access_attempts(ticket_code, attempted_at DESC);
CREATE INDEX IF NOT EXISTS idx_attempts_code_attempted ON public.ticket_access_attempts (upper(trim(ticket_code)), attempted_at DESC);

-- ============================================================
-- H. SEEDING public_documents
-- ============================================================
INSERT INTO public.public_documents (type, title, description, url, sort_order)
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
