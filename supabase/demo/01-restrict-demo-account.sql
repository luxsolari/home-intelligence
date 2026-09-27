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
-- it.)
-- ═══════════════════════════════════════════════════════════════════════════

-- The demo accounts are identified by address rather than hardcoded UUIDs, so
-- this survives a reseed. `ana@ejemplo.com` is deliberately absent: she is not
-- published, and an admin who can reach the demo project is doing so from a
-- credential that was never handed out.
--
-- 'demo@ejemplo.com' is kept in the list although the seed no longer creates it,
-- so applying this to a project seeded before that change still closes the hole.

-- One source of truth for the list. is_demo_account() answers "is the caller a
-- demo account", which needs auth.uid(); the credential trigger further down
-- cannot use it, because auth.uid() is NULL on GoTrue's own connection -- it
-- matches on the row's own address instead. Both read the list from here.
CREATE OR REPLACE FUNCTION public.demo_account_emails()
RETURNS text[]
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT ARRAY['bruno@ejemplo.com', 'clara@ejemplo.com', 'demo@ejemplo.com']
$$;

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
      AND email = ANY (public.demo_account_emails())
  )
$$;

-- Recreate the three avatar write policies with the demo account excluded.
-- The shape matches the avatar policy in the consolidated schema baseline;
-- only the demo-account exclusion is added.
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


-- ═══════════════════════════════════════════════════════════════════════════
-- Credentials: a demo account cannot change its own password or address.
--
-- The hole this closes: changePassword() only requires the current password,
-- and the current password is printed on the demo's own login page. Any visitor
-- could set a new one, and the hourly reset would not undo it -- 04-baseline-reset.sql
-- restores public tables plus profiles, and auth.users is not among them. One
-- visitor, four clicks, and the published credentials stop working for everyone
-- else, permanently, until someone resets them by hand.
--
-- WHY THIS IS A TRIGGER AND NOT APPLICATION CODE. Refusing in the server action
-- is worth doing for the error message, and features/people/profiles.ts does it, but
-- it does not bind: a visitor who signs in holds a JWT, and GoTrue's
-- `PUT /auth/v1/user` with the publishable key changes the password without this
-- application being involved at all. Every path -- the form, the direct call,
-- anything future -- ends at an UPDATE on auth.users, so that is where the
-- control belongs. Same reasoning as the avatar policies above: the database
-- enforces, the UI only avoids offering a button that would fail.
--
-- SCOPE, DELIBERATELY NARROW. auth.users on this project is shared with an
-- unrelated application, so the owner's own account lives in this table. The
-- trigger fires on every UPDATE but raises only when a row whose address is in
-- demo_account_emails() actually changes `encrypted_password` or `email`.
-- GoTrue's routine bookkeeping on sign-in -- last_sign_in_at, updated_at, token
-- columns -- leaves both untouched and passes through, for demo accounts and
-- everyone else alike. `IS DISTINCT FROM` is what keeps a no-op write a no-op.
--
-- THE ESCAPE HATCH IS REQUIRED, not a convenience. supabase_auth_admin owns
-- auth.users and `postgres` is not a member, so `ALTER TABLE ... DISABLE TRIGGER`
-- is not available to us -- without a way through, these passwords could never
-- be reset again by anyone. An operator opens it for one transaction:
--
--   BEGIN;
--     SET LOCAL demo.allow_credential_change = 'on';
--     UPDATE auth.users SET encrypted_password = crypt('demo-1234', gen_salt('bf'))
--      WHERE email = ANY (public.demo_account_emails());
--   COMMIT;
--
-- A visitor cannot reach it: setting a GUC needs a SQL connection, and the
-- public surfaces are PostgREST (which exposes only `request.*`, from the JWT)
-- and GoTrue (which sets nothing). Anyone who can open a psql session as
-- postgres already owns the project outright.
-- ═══════════════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public.demo_block_credential_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $fn$
BEGIN
  IF coalesce(current_setting('demo.allow_credential_change', true), 'off') = 'on' THEN
    RETURN NEW;
  END IF;

  IF NOT (NEW.email = ANY (public.demo_account_emails())
          OR OLD.email = ANY (public.demo_account_emails())) THEN
    RETURN NEW;
  END IF;

  IF NEW.encrypted_password IS DISTINCT FROM OLD.encrypted_password THEN
    RAISE EXCEPTION 'Las cuentas de demostración no pueden cambiar su contraseña.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF NEW.email IS DISTINCT FROM OLD.email THEN
    RAISE EXCEPTION 'Las cuentas de demostración no pueden cambiar su dirección de correo.'
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$fn$;

REVOKE ALL ON FUNCTION public.demo_block_credential_change() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS demo_block_credential_change ON auth.users;
CREATE TRIGGER demo_block_credential_change
  BEFORE UPDATE ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.demo_block_credential_change();
