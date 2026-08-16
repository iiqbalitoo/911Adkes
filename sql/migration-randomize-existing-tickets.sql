-- ==========================================
-- Migration: Randomisasi kode tiket lama yang masih berurutan
-- Jalankan di Supabase SQL Editor SETELAH menjalankan sql/supabase-rls.sql
-- (yang sudah mengganti submit_ticket dengan kode acak 10-hex).
--
-- Aman dijalankan berulang: baris yang kodenya sudah bentuk TK-XXXXXXXXXX
-- (10 hex acak) otomatis dilewati. Tidak menghapus data apa pun, semua
-- kode di tabel messages ikut disinkronkan.
-- ==========================================

DO $$
DECLARE
  r RECORD;
  v_new TEXT;
BEGIN
  FOR r IN
    SELECT id, ticket_code
    FROM tickets
    WHERE ticket_code !~ '^TK-[A-F0-9]{10}$'
  LOOP
    -- buat kode acak unik (40-bit)
    LOOP
      v_new := 'TK-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
      EXIT WHEN NOT EXISTS (SELECT 1 FROM tickets WHERE ticket_code = v_new);
    END LOOP;

    -- sinkronkan chat yang mengacu ke kode lama
    UPDATE messages SET ticket_code = v_new WHERE ticket_code = r.ticket_code;

    -- ganti kode di tiket
    UPDATE tickets SET ticket_code = v_new WHERE id = r.id;
  END LOOP;
END;
$$;

-- Verifikasi: tidak boleh ada lagi kode di luar format acak 10-hex
-- SELECT ticket_code FROM tickets WHERE ticket_code !~ '^TK-[A-F0-9]{10}$';