-- Email notification foundation for 911Adkes.
-- Run after sql/supabase-rls.sql in the Supabase SQL Editor.

ALTER TABLE public.tickets ADD COLUMN IF NOT EXISTS email TEXT;

DROP FUNCTION IF EXISTS public.submit_ticket(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.submit_ticket(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT);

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
  v_recent BIGINT;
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

  SELECT COUNT(*) INTO v_recent
  FROM public.tickets
  WHERE created_at > now() - interval '10 minutes';

  IF v_recent >= 30 THEN
    RAISE EXCEPTION 'Terlalu banyak laporan dalam waktu singkat. Coba lagi 10 menit lagi.';
  END IF;

  SELECT COUNT(*) INTO v_email_recent
  FROM public.tickets
  WHERE lower(email) = lower(trim(p_email))
    AND created_at > now() - interval '30 minutes';

  IF v_email_recent >= 3 THEN
    RAISE EXCEPTION 'Terlalu banyak laporan dari email ini. Coba lagi nanti.';
  END IF;

  LOOP
    v_ticket_code := 'ADK-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.tickets WHERE tickets.ticket_code = v_ticket_code);
  END LOOP;

  v_verification := lpad(((('x' || substr(encode(extensions.gen_random_bytes(4), 'hex'), 1, 8))::bit(32)::bigint % 1000000))::text, 6, '0');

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

-- Configure a Supabase Database Webhook for public.tickets:
-- Events: INSERT and UPDATE; send the record payload to the deployed Edge Function.
-- Header: x-webhook-secret: <the value stored in the WEBHOOK_SECRET secret>.
