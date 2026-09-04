-- ==========================================
-- Migration: Randomisasi kode tiket lama yang masih berurutan
-- Jalankan di Supabase SQL Editor SETELAH menjalankan sql/supabase-rls.sql
-- ==========================================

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

DO $$
DECLARE
  r RECORD;
  v_new TEXT;
  v_verification TEXT;
BEGIN
  -- 1. Randomisasi kode tiket lama
  FOR r IN
    SELECT id, ticket_code
    FROM tickets
    WHERE ticket_code !~ '^ADK-[A-F0-9]{6}$'
  LOOP
    LOOP
      v_new := 'ADK-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
      EXIT WHEN NOT EXISTS (SELECT 1 FROM tickets WHERE ticket_code = v_new);
    END LOOP;

    UPDATE messages SET ticket_code = v_new WHERE ticket_code = r.ticket_code;
    UPDATE tickets SET ticket_code = v_new WHERE id = r.id;
  END LOOP;

  -- 2. Buat PIN verifikasi untuk tiket lama yang NULL
  FOR r IN
    SELECT id FROM tickets WHERE verification_code IS NULL OR verification_code = ''
  LOOP
    v_verification := lpad(((('x' || substr(encode(extensions.gen_random_bytes(4), 'hex'), 1, 8))::bit(32)::bigint % 1000000))::text, 6, '0');
    UPDATE tickets SET verification_code = v_verification WHERE id = r.id;
  END LOOP;
END;
$$;
