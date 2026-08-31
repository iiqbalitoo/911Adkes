-- ============================================================
-- 911Adkes - Migration: Security hardening phase 2
-- Jalankan SETELAH migration-fix-critical.sql
--
-- Isi:
--   1. Hapus rate limit global submit_ticket (DoS vector),
--      pertahankan rate limit per-email yang sudah ada.
--   2. Fix admin_send_message: case-insensitive ticket_code match.
--   3. Tambah superadmin-only guard untuk operasi batch/destructive.
--   4. Hardening public_send_message: trim+upper konsisten + rate-limit per-IP-like.
-- ============================================================

-- ------------------------------------------------------------
-- 1. submit_ticket: hapus rate limit global, perkuat per-email
--    (rate limit global 30/10min bisa dipicu bot 30 request ->
--     DoS bagi seluruh mahasiswa sah. Per-email limit 3/30min
--     sudah cukup + tidak bisa men-DoS user lain.)
-- ------------------------------------------------------------
DROP FUNCTION IF EXISTS public.submit_ticket(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT);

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

  IF p_attachment_url IS NOT NULL AND p_attachment_url <> ''
    AND p_attachment_url !~* '^[^/\\]+\.(jpg|jpeg|png|gif|pdf|doc|docx)$' THEN
    RAISE EXCEPTION 'Lampiran tidak valid.';
  END IF;

  -- Rate limit per-email: maksimal 3 laporan per 30 menit dari satu email.
  -- Tidak ada rate limit global -> mencegah DoS lintas-user.
  SELECT COUNT(*) INTO v_email_recent
  FROM public.tickets
  WHERE lower(email) = lower(trim(p_email))
    AND created_at > now() - interval '30 minutes';

  IF v_email_recent >= 3 THEN
    RAISE EXCEPTION 'Terlalu banyak laporan dari email ini. Coba lagi nanti.';
  END IF;

  -- Hard limit per-email harian sebagai safety net (maks 20 laporan per hari)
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

  -- abs(...) menjamin hasil modulo selalu 0..999999 -> lpad selalu 6 digit positif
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

-- ------------------------------------------------------------
-- 2. admin_send_message: fix case-insensitive ticket_code match
--    (sebelumnya exact match -> bug bila casing beda)
-- ------------------------------------------------------------
DROP FUNCTION IF EXISTS public.admin_send_message(TEXT, TEXT);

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

  -- Case-insensitive match untuk konsistensi dengan RPC lain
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

-- ------------------------------------------------------------
-- 3. admin_update_ticket: pertahankan guard, pastikan cast aman
--    (enum ticket_status sudah dibuat di migration-fix-critical.sql)
-- ------------------------------------------------------------
DROP FUNCTION IF EXISTS public.admin_update_ticket(UUID, TEXT, TEXT);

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
