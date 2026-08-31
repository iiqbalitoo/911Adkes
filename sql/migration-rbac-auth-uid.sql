-- ============================================================
-- 911Adkes - Migration: RBAC hardening with auth.uid()
-- Jalankan di Supabase SQL Editor sebelum release.
--
-- Tujuan:
-- 1) Hentikan otorisasi admin berbasis email yang mutable.
-- 2) Ikat admin/superadmin ke auth.users.id (immutable).
-- 3) Recreate policy + RPC guard agar konsisten memakai auth.uid().
-- ============================================================

ALTER TABLE public.admin_users
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;

CREATE UNIQUE INDEX IF NOT EXISTS idx_admin_users_user_id
  ON public.admin_users(user_id)
  WHERE user_id IS NOT NULL;

-- Backfill user_id untuk data lama yang masih berbasis email.
UPDATE public.admin_users AS au
SET user_id = u.id
FROM auth.users AS u
WHERE au.user_id IS NULL
  AND lower(au.email) = lower(u.email);

-- =========================
-- Recreate RLS policies
-- =========================
ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "admin_users_select_self" ON public.admin_users;
CREATE POLICY "admin_users_select_self" ON public.admin_users
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "tickets_select_admin" ON public.tickets;
CREATE POLICY "tickets_select_admin" ON public.tickets
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.admin_users WHERE user_id = auth.uid()));

DROP POLICY IF EXISTS "tickets_update_admin" ON public.tickets;
CREATE POLICY "tickets_update_admin" ON public.tickets
  FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.admin_users WHERE user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.admin_users WHERE user_id = auth.uid()));

DROP POLICY IF EXISTS "tickets_delete_admin" ON public.tickets;
CREATE POLICY "tickets_delete_admin" ON public.tickets
  FOR DELETE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.admin_users WHERE user_id = auth.uid() AND role = 'superadmin'));

DROP POLICY IF EXISTS "messages_insert_admin" ON public.messages;
CREATE POLICY "messages_insert_admin" ON public.messages
  FOR INSERT TO authenticated
  WITH CHECK (sender_type = 'admin' AND EXISTS (SELECT 1 FROM public.admin_users WHERE user_id = auth.uid()));

DROP POLICY IF EXISTS "messages_select_admin" ON public.messages;
CREATE POLICY "messages_select_admin" ON public.messages
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.admin_users WHERE user_id = auth.uid()));

DROP POLICY IF EXISTS "messages_delete_admin" ON public.messages;
CREATE POLICY "messages_delete_admin" ON public.messages
  FOR DELETE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.admin_users WHERE user_id = auth.uid() AND role = 'superadmin'));

DROP POLICY IF EXISTS "storage_select_admin" ON storage.objects;
CREATE POLICY "storage_select_admin" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'attachments' AND EXISTS (SELECT 1 FROM public.admin_users WHERE user_id = auth.uid()));

DROP POLICY IF EXISTS "storage_delete_admin" ON storage.objects;
CREATE POLICY "storage_delete_admin" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'attachments' AND EXISTS (SELECT 1 FROM public.admin_users WHERE user_id = auth.uid() AND role = 'superadmin'));

-- =========================
-- Recreate RPC admin guards
-- =========================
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
