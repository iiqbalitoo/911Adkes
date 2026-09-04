-- ============================================================
-- 911Adkes - Migration: FK messages.ticket_code -> tickets.ticket_code
-- Jalankan SETELAH semua migration lain (terakhir dari urutan lama).
--
-- Kenapa perlu normalisasi dulu:
--   public_send_message versi lama menyimpan p_ticket_code mentah
--   (bisa lowercase dari input user), sedangkan tickets.ticket_code
--   selalu uppercase 'ADK-XXXXXX'. FK exact-match akan gagal tanpa
--   normalisasi data + perbaikan RPC.
--
-- Isi:
--   1. Normalisasi casing messages.ticket_code ke bentuk asli di tickets
--   2. Hapus pesan yatim (ticket tidak ada)
--   3. Perbaiki public_send_message agar menyimpan kode ter-normalisasi
--   4. Tambah FK ON DELETE CASCADE
-- ============================================================

BEGIN;

-- ------------------------------------------------------------
-- 1. Normalisasi casing ticket_code pada messages
-- ------------------------------------------------------------
UPDATE public.messages m
SET ticket_code = t.ticket_code
FROM public.tickets t
WHERE upper(trim(m.ticket_code)) = upper(trim(t.ticket_code))
  AND m.ticket_code <> t.ticket_code;

-- ------------------------------------------------------------
-- 2. Hapus pesan yatim (ticket-nya sudah tidak ada)
--    (FK CASCADE tidak bisa dibuat kalau ada baris tanpa tiket)
-- ------------------------------------------------------------
DELETE FROM public.messages m
WHERE NOT EXISTS (
  SELECT 1 FROM public.tickets t
  WHERE upper(trim(t.ticket_code)) = upper(trim(m.ticket_code))
);

-- ------------------------------------------------------------
-- 3. Perbaiki public_send_message: simpan kode ter-normalisasi
--    (mirip pola v_real_code di admin_send_message)
-- ------------------------------------------------------------
DROP FUNCTION IF EXISTS public.public_send_message(TEXT, TEXT, TEXT);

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

  -- Ambil kode asli dari DB (bukan input mentah user) -> FK aman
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

-- ------------------------------------------------------------
-- 4. Tambah foreign key (ON DELETE CASCADE:
--    hapus tiket = hapus chatnya juga)
-- ------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'messages_ticket_code_fkey'
  ) THEN
    ALTER TABLE public.messages
      ADD CONSTRAINT messages_ticket_code_fkey
      FOREIGN KEY (ticket_code)
      REFERENCES public.tickets(ticket_code)
      ON DELETE CASCADE;
  END IF;
END;
$$;

COMMIT;
