-- Close two privilege paths found by the 2026-10-01 security audit.
--
-- 1. profiles_update_own lets any signed-in user update their own row, and the
--    row holds role, is_system, deleted_at and deleted_by. Without a guard a
--    viewer can PATCH their own role to 'admin' over PostgREST.
-- 2. Invite-only signup is enforced only inside the app. With hosted signup
--    open, anyone can register through Supabase Auth and handle_new_user gives
--    them a member profile.
--
-- Deploy order: ship the app change first (it sets raw_app_meta_data on
-- every admin-created user), then apply this file. Applying it first makes
-- the old signup action fail because users lack the provisioning marker.
-- Also turn off public signup in each project's Auth settings; this file is
-- the database-side backstop, not a replacement.
--
-- Do not run `supabase db push` against the shared demo/blog project and do
-- not add this version to the blog ledger. Apply reviewed SQL out of band
-- there, after confirming the blog does not create users through public
-- signup: step 2 rejects any auth.users insert without the marker.

BEGIN;

-- 1. Only the server may change privileged profile columns. Requests carry
--    the 'authenticated' or 'anon' role; the service role, migrations, cron
--    and the SQL editor do not, so admin actions and demo resets keep working.
CREATE OR REPLACE FUNCTION public.protect_profile_privileges() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  IF auth.role() IN ('authenticated', 'anon') AND (
    NEW.id IS DISTINCT FROM OLD.id
    OR NEW.role IS DISTINCT FROM OLD.role
    OR NEW.is_system IS DISTINCT FROM OLD.is_system
    OR NEW.deleted_at IS DISTINCT FROM OLD.deleted_at
    OR NEW.deleted_by IS DISTINCT FROM OLD.deleted_by
  ) THEN
    RAISE EXCEPTION 'Profile role and status can only be changed by the server'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION public.protect_profile_privileges() OWNER TO postgres;

-- Trigger functions run without EXECUTE on the caller; keep it off the API.
REVOKE ALL ON FUNCTION public.protect_profile_privileges() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS profiles_protect_privileges ON public.profiles;
CREATE TRIGGER profiles_protect_privileges
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_profile_privileges();

-- 2. Create a profile only for users the app provisioned. Clients can write
--    user_metadata through public signup but never app_metadata, so the
--    marker and the role travel in raw_app_meta_data.
CREATE OR REPLACE FUNCTION public.handle_new_user() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  user_name    text;
  is_first_user boolean;
  initial_role text;
begin
  if coalesce(new.raw_app_meta_data ->> 'hi_provisioned', '') <> 'true' then
    raise exception 'Accounts are created by the application only'
      using errcode = '42501';
  end if;

  user_name := coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1));

  select not exists (
    select 1 from public.profiles
    where not is_system and deleted_at is null
    limit 1
  ) into is_first_user;

  initial_role := case
    when (new.raw_app_meta_data ->> 'initial_role') in ('member', 'viewer')
      then (new.raw_app_meta_data ->> 'initial_role')
    else 'member'
  end;

  insert into public.profiles (id, full_name, role, avatar_color)
  values (
    new.id,
    user_name,
    case when is_first_user then 'admin' else initial_role end,
    generate_avatar_color(user_name)
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

COMMIT;

-- Verify in a disposable branch before release:
--   a viewer's PATCH /rest/v1/profiles?id=eq.<self> {"role":"admin"} fails with 42501;
--   a direct /auth/v1/signup fails and creates no auth.users row;
--   the app signup and first-run setup still create users and profiles.
