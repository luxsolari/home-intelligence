-- ═══════════════════════════════════════════════════════════════════════════
-- Demo-only. NOT a migration.
--
-- This file lives outside supabase/migrations/ on purpose: everything in that
-- directory runs against every instance, including the household's production
-- database, where none of this belongs. Apply it by hand, to the demo project
-- only, after the migrations have been replayed and the demo seeded.
--
-- REQUIRED. This used to be optional and is not any more.
--
-- It was optional while the single published account was a `viewer`: can_write()
-- is false for that role and all three avatar policies already require it, so
-- there was nothing to close. The demo now publishes `bruno@ejemplo.com`, a
-- **member**, for whom can_write() is true — so without this file a visitor can
-- upload arbitrary images into a bucket in a project that also hosts a personal
-- blog.
--
-- Storage is the one thing the hourly reset cannot undo. Supabase's
-- storage.protect_delete() refuses a direct DELETE on storage.objects and pg_cron
-- cannot reach the Storage API, so 04-baseline-reset.sql can only report leftover
-- objects, never remove them. Prevention is the whole control, and this is it.
--
-- (The deployment does NOT need a service-role key for a member any more. Own-record
-- writes pass RLS directly since migration 20260922000002 — that was the point of
-- it. See README.md.)
-- ═══════════════════════════════════════════════════════════════════════════

-- The demo accounts are identified by address rather than hardcoded UUIDs, so
-- this survives a reseed. `ana@ejemplo.com` is deliberately absent: she is not
-- published, and an admin who can reach the demo project is doing so from a
-- credential that was never handed out.
--
-- 'demo@ejemplo.com' is kept in the list although the seed no longer creates it,
-- so applying this to a project seeded before that change still closes the hole.
CREATE OR REPLACE FUNCTION public.is_demo_account()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT EXISTS (
    SELECT 1 FROM auth.users
    WHERE id = auth.uid()
      AND email IN ('bruno@ejemplo.com', 'clara@ejemplo.com', 'demo@ejemplo.com')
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
