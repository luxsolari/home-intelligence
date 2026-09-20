-- ═══════════════════════════════════════════════════════════════════════════
-- Demo-only. NOT a migration.
--
-- This file lives outside supabase/migrations/ on purpose: everything in that
-- directory runs against every instance, including the household's production
-- database, where none of this belongs. Apply it by hand, to the demo project
-- only, after the migrations have been replayed and the demo seeded.
--
-- Stops the single published account from writing to storage. `can_write()` is
-- true for members, so without this a visitor could put arbitrary images into
-- the demo project's bucket — and the project also hosts a personal blog. The
-- UI hides the upload control in demo mode, but that is convenience: the anon
-- key is in the browser and the storage API can be called directly. This is
-- the boundary.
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
