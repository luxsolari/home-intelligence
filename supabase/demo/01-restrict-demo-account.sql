-- Demo only; not a migration. Apply to the shared demo/blog project after
-- schema and seed. Published members can write through RLS, so deny avatar
-- uploads that the hourly reset cannot remove. No service-role key is deployed.
-- Addresses survive reseeding; the older demo@ address remains protected.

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


-- Public demo credentials cannot be changed through GoTrue or the app.
-- This trigger blocks only actual email/password changes for demo addresses;
-- sign-in bookkeeping and unrelated blog users pass through.
-- Operator override for one transaction:
--   BEGIN;
--   SET LOCAL demo.allow_credential_change = 'on';
--   UPDATE auth.users SET encrypted_password = crypt('demo-1234', gen_salt('bf'))
--     WHERE email = ANY (public.demo_account_emails());
--   COMMIT;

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
