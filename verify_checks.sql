-- Verification queries to run in Supabase/Postgres SQL Editor
-- NOTE: These do NOT make schema changes; they only report status.

-- 1) Find admin_users rows without user_id (need manual fix/backfill)
SELECT id, email, user_id FROM public.admin_users WHERE user_id IS NULL OR user_id = '';

-- 2) Count admin_users and show sample mapping
SELECT count(*) AS total_admins FROM public.admin_users;
SELECT id, email, user_id, role FROM public.admin_users ORDER BY id LIMIT 50;

-- 3) Check tickets.updated_by pattern (should be either email or auth.uid fallback)
SELECT id, ticket_code, updated_by FROM public.tickets ORDER BY created_at DESC LIMIT 50;

-- 4) Check if any policies reference auth.email() (best-effort: search policy source)
SELECT polname, polcmd, polqual, polwithcheck FROM pg_policies WHERE schemaname = 'public' AND (polqual::text ILIKE '%auth.email%' OR polqual::text ILIKE '%auth.jwt%');

-- 5) Basic RLS presence: list policies on sensitive tables
SELECT schemaname, tablename, policyname, permissive, cmd, qual, check FROM (
  SELECT current_database() as db, schemaname, tablename, policyname, permissive, cmd, qual, check FROM pg_policies
) t WHERE tablename IN ('tickets','messages','admin_users','storage_objects') ORDER BY tablename;

-- 6) Verify there are no admin_users entries using plain-case email only (just a sanity check)
SELECT id,email,user_id FROM public.admin_users WHERE user_id IS NULL OR user_id = '';

-- 7) Optional: example query to verify an admin by uid
-- Replace '<ADMIN_UID>' with actual UUID
-- SELECT id,email,role FROM public.admin_users WHERE user_id = '<ADMIN_UID>' LIMIT 1;
