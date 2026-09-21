-- ═══════════════════════════════════════════════════════════════════════════
-- Demo-only. NOT a migration.
--
-- This file lives outside supabase/migrations/ on purpose: everything in that
-- directory runs against every instance, including the household's production
-- database, where none of this belongs. Apply it by hand, to the demo project
-- only, after the migrations have been replayed and the demo seeded.
--
-- OPTIONAL. Not needed while the published account is a `viewer`.
--
-- `can_write()` returns true only for 'admin' and 'member', and all three avatar
-- storage policies already require it, so a viewer cannot upload and this file
-- adds nothing. It is kept because the demo was briefly designed around a member
-- account, and if that is ever revisited this is what closes the hole: without
-- it, a writable public account could put arbitrary images into a bucket in the
-- project that also hosts a personal blog.
--
-- Apply it only if the demo account is promoted to `member`. Note that doing so
-- also means the deployment needs a service-role key, since member writes are
-- routed through the admin client — see README.md.
-- ═══════════════════════════════════════════════════════════════════════════

-- The demo account is identified by address rather than a hardcoded UUID, so
-- this survives a reseed.
CREATE OR REPLACE FUNCTION public.is_demo_account()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT EXISTS (
    SELECT 1 FROM auth.users
    WHERE id = auth.uid() AND email = 'demo@ejemplo.com'
  )
$$;

-- Recreate the three avatar write policies with the demo account excluded.
-- The shape mirrors 20260920162856_gate_avatar_uploads.sql; only the extra
-- conjunct is new.
DROP POLICY IF EXISTS avatars_insert_own ON storage.objects;
CREATE POLICY avatars_insert_own ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND public.can_write()
    AND NOT public.is_demo_account()
  );

DROP POLICY IF EXISTS avatars_update_own ON storage.objects;
CREATE POLICY avatars_update_own ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND public.can_write()
    AND NOT public.is_demo_account()
  );

DROP POLICY IF EXISTS avatars_delete_own ON storage.objects;
CREATE POLICY avatars_delete_own ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND public.can_write()
    AND NOT public.is_demo_account()
  );
