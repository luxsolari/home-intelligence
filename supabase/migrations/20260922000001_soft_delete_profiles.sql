-- ============================================================
-- Soft-delete profiles (TD-001)
--
-- Records used to be reassigned to the "Usuario Eliminado"
-- placeholder when a user was deleted, which collapsed every
-- departed member into one identity and destroyed attribution
-- irreversibly. A profile row is now retained and marked
-- deleted, so created_by / updated_by keep pointing at the real
-- person forever — the foundation an admin audit panel needs.
--
-- WHAT THIS DELIBERATELY DOES NOT DO:
--
--   * No FK surgery. TD-001 proposed changing profiles_id_fkey
--     to ON DELETE SET NULL, which is impossible: profiles.id is
--     the primary key, so it is NOT NULL and the cascade would
--     fail at delete time. The CASCADE stays exactly as it is,
--     and is simply never triggered — deactivateUser bans the
--     auth user instead of deleting it, leaving auth.users
--     untouched.
--
--   * Does not drop profiles.is_system, and must not. The
--     placeholder still owns rows orphaned before this change,
--     whose original created_by was overwritten in place and is
--     unrecoverable. Note also that is_system exists on TWO
--     unrelated tables — public.categories uses it for built-in
--     categories — so a blanket drop would break those.
--
--   * Does not backfill. Previously-orphaned rows stay with the
--     placeholder because there is no log to recover the
--     original author from. This fixes attribution forward, not
--     backward.
-- ============================================================

-- ------------------------------------------------------------
-- 1. The soft-delete columns
-- ------------------------------------------------------------
alter table public.profiles
  add column if not exists deleted_at timestamptz;

alter table public.profiles
  add column if not exists deleted_by uuid references auth.users(id) on delete set null;

comment on column public.profiles.deleted_at is
  'When the member was deactivated. NULL means active. The row is retained so created_by/updated_by stay resolvable.';
comment on column public.profiles.deleted_by is
  'The admin who deactivated this member.';

-- Most reads want only live members; this keeps that path cheap.
create index if not exists profiles_active_idx
  on public.profiles (id)
  where deleted_at is null;

-- ------------------------------------------------------------
-- 2. The first-user promotion check must ignore deactivated
--    members as well as system ones, or deactivating everyone
--    would make the next signup an admin.
-- ------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  user_name    text;
  is_first_user boolean;
  initial_role text;
begin
  user_name := coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1));

  select not exists (
    select 1 from public.profiles
    where not is_system and deleted_at is null
    limit 1
  ) into is_first_user;

  initial_role := case
    when (new.raw_user_meta_data ->> 'initial_role') in ('member', 'viewer')
      then (new.raw_user_meta_data ->> 'initial_role')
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

-- ------------------------------------------------------------
-- 3. A deactivated member must not be able to update their own
--    profile row. They cannot log in (the auth user is banned),
--    so this is defence in depth against a live session.
-- ------------------------------------------------------------
drop policy if exists "profiles_update_own" on public.profiles;

create policy "profiles_update_own" on public.profiles
  for update using (auth.uid() = id and deleted_at is null);
