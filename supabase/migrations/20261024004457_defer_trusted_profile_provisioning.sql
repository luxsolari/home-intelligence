BEGIN;

CREATE OR REPLACE FUNCTION public.handle_new_user() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  provisioned_user auth.users%ROWTYPE;
  user_name text;
  initial_role text;
  is_first_user boolean;
BEGIN
  -- Auth writes app_metadata after INSERT, within the same transaction.
  SELECT * INTO provisioned_user FROM auth.users WHERE id = NEW.id;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  IF coalesce(provisioned_user.raw_app_meta_data ->> 'hi_provisioned', '') <> 'true' THEN
    RAISE EXCEPTION 'Accounts are created by the application only' USING ERRCODE = '42501';
  END IF;

  -- Serialize first-profile assignment without trusting client role claims.
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('home-intelligence:profile-provisioning', 0)
  );
  SELECT NOT EXISTS (
    SELECT 1 FROM public.profiles WHERE NOT is_system AND deleted_at IS NULL
  ) INTO is_first_user;

  user_name := coalesce(provisioned_user.raw_user_meta_data ->> 'full_name',
    split_part(provisioned_user.email, '@', 1));
  initial_role := CASE
    WHEN provisioned_user.raw_app_meta_data ->> 'initial_role' IN ('member', 'viewer')
      THEN provisioned_user.raw_app_meta_data ->> 'initial_role'
    ELSE 'member'
  END;

  INSERT INTO public.profiles(id, full_name, role, avatar_color)
  VALUES (provisioned_user.id, user_name,
    CASE WHEN is_first_user THEN 'admin' ELSE initial_role END,
    public.generate_avatar_color(user_name))
  ON CONFLICT (id) DO NOTHING;
  RETURN NULL;
END;
$$;
ALTER FUNCTION public.handle_new_user() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE CONSTRAINT TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

COMMIT;
