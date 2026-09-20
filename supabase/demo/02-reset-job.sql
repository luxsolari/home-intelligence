-- ═══════════════════════════════════════════════════════════════════════════
-- Demo-only. NOT a migration. See 01-restrict-demo-account.sql.
--
-- Periodically removes whatever the published demo account created, leaving the
-- seeded household untouched.
--
-- With the published account a `viewer`, there is very little for this to do:
-- can_write() is false for that role, so RLS refuses every insert and update on
-- every table. What a viewer *can* still change is its own profile row
-- (profiles_update_own is auth.uid() = id, which is not gated on can_write) and
-- its own user_settings. So in practice this resets a display name and some
-- preferences.
--
-- The table sweep below is kept anyway. It costs nothing on an empty set, and it
-- is what makes the demo safe to promote to a `member` account later without
-- remembering to revisit this file. Defence that only works while someone
-- remembers a precondition is not defence.
--
-- This runs inside Postgres via pg_cron, which is the point: no service-role key
-- and no scheduled worker live outside the database to do it.
-- ═══════════════════════════════════════════════════════════════════════════

CREATE SCHEMA IF NOT EXISTS demo;

CREATE OR REPLACE FUNCTION demo.reset_demo_data()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, demo, auth
AS $$
DECLARE
  demo_id uuid;
BEGIN
  SELECT id INTO demo_id FROM auth.users WHERE email = 'demo@ejemplo.com';
  IF demo_id IS NULL THEN
    RAISE NOTICE 'demo account not found; nothing to reset';
    RETURN;
  END IF;

  -- Requests first: they reference the rows removed below.
  DELETE FROM public.pending_edits     WHERE requested_by = demo_id;
  DELETE FROM public.pending_deletions WHERE requested_by = demo_id;

  -- Investment ledger before the assets and accounts it points at.
  DELETE FROM public.investment_movements WHERE created_by = demo_id;
  DELETE FROM public.dual_investments     WHERE created_by = demo_id;
  DELETE FROM public.assets               WHERE created_by = demo_id;

  DELETE FROM public.transactions  WHERE created_by = demo_id;
  DELETE FROM public.subscriptions WHERE created_by = demo_id;
  -- Accounts last: their trigger removes the protected opening-balance rows.
  DELETE FROM public.accounts      WHERE created_by = demo_id;

  DELETE FROM public.categories    WHERE created_by = demo_id AND NOT is_system;

  -- Per-user preferences and any profile customisation.
  DELETE FROM public.user_settings WHERE user_id = demo_id;
  UPDATE public.profiles
     SET full_name = 'Visitante', avatar_url = NULL
   WHERE id = demo_id;

  -- Storage rows for the demo account. 01-restrict-demo-account.sql should make
  -- this a no-op; it is here so the reset still cleans up if that file was not
  -- applied, or if something was uploaded before it was.
  DELETE FROM storage.objects
   WHERE bucket_id = 'avatars' AND (storage.foldername(name))[1] = demo_id::text;

  -- An invite created from the demo would be a way to mint further accounts.
  DELETE FROM public.invites WHERE created_by = demo_id;

  RAISE NOTICE 'demo data reset for %', demo_id;
END;
$$;

REVOKE ALL ON FUNCTION demo.reset_demo_data() FROM PUBLIC, anon, authenticated;

-- Hourly. pg_cron must be enabled on the project first:
--   CREATE EXTENSION IF NOT EXISTS pg_cron;
-- Re-running this file re-schedules rather than duplicating.
SELECT cron.unschedule('reset-demo-data')
  WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'reset-demo-data');

SELECT cron.schedule('reset-demo-data', '0 * * * *', $job$SELECT demo.reset_demo_data()$job$);
