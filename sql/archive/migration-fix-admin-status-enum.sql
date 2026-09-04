-- Fix admin status updates when tickets.status is a ticket_status enum.
-- Run in Supabase SQL Editor, then refresh the admin page.

CREATE OR REPLACE FUNCTION public.admin_update_ticket(
  p_ticket_id UUID,
  p_status TEXT,
  p_admin_notes TEXT
)
RETURNS VOID
SECURITY DEFINER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.admin_users
    WHERE user_id = auth.uid()
  ) THEN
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
      admin_notes = CASE
        WHEN p_admin_notes IS NULL THEN admin_notes
        ELSE nullif(trim(p_admin_notes), '')
      END,
      updated_by = coalesce(auth.jwt() ->> 'email', auth.uid()::text)
  WHERE id = p_ticket_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Tiket tidak ditemukan.';
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_update_ticket(UUID, TEXT, TEXT) TO authenticated;
