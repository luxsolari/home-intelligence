-- ============================================================
-- 038: Deleted user placeholder
--
-- Adds a system "Usuario Eliminado" profile so that records
-- belonging to deleted users remain attributed to a named
-- placeholder instead of a NULL created_by. This keeps budgets
-- accurate in "all" scope and lets admins identify orphaned
-- records via the creator badge in the UI.
--
-- Changes:
--   1. Add is_system column to profiles
--   2. Update handle_new_user to exclude system profiles from
--      the first-user admin promotion check
--   3. Insert a system auth user + profile (fixed UUID)
--   4. Tighten the profiles_delete_admin RLS policy so admins
--      cannot accidentally delete the placeholder
-- ============================================================

-- ------------------------------------------------------------
-- 1. Add is_system column
-- ------------------------------------------------------------
alter table public.profiles
  add column if not exists is_system boolean not null default false;

-- ------------------------------------------------------------
-- 2. Update handle_new_user to exclude system profiles from
--    the first-user promotion check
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

  -- Exclude system profiles so the placeholder never steals the
  -- first-user admin promotion from a real user
  select not exists (
    select 1 from public.profiles where not is_system limit 1
  ) into is_first_user;

  -- Only allow safe values from invite link metadata; default to 'member'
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
-- 3. Insert the system auth user + profile
--
-- We let on_auth_user_created fire naturally (ALTER TABLE ...
-- DISABLE TRIGGER requires table ownership which the migration
-- runner does not have on auth.users). The trigger will insert
-- a profile row; we then upsert to guarantee the correct role,
-- avatar_color, and is_system flag regardless of whether the
-- trigger ran (it is suppressed when ON CONFLICT fires on the
-- auth insert, e.g. on re-runs of db reset).
-- ------------------------------------------------------------
insert into auth.users (
  id,
  instance_id,
  aud,
  role,
  email,
  encrypted_password,
  email_confirmed_at,
  raw_app_meta_data,
  raw_user_meta_data,
  is_super_admin,
  created_at,
  updated_at
)
values (
  '00000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000000',
  'authenticated',
  'authenticated',
  'deleted-user@system.internal',
  -- Static invalid bcrypt hash — effectively impossible to log in with
  '$2b$10$placeholder.for.deleted.user.account.do.not.use.XXXXXX',
  now(),
  '{"provider": "email", "providers": ["email"]}',
  '{"full_name": "Usuario Eliminado", "is_system": true}',
  false,
  now(),
  now()
)
on conflict (id) do nothing;

-- Upsert the profile: ensures correct values whether the trigger
-- fired (wrong role/color on first-user promotion) or was
-- suppressed by the ON CONFLICT above (re-run scenario).
insert into public.profiles (id, full_name, role, avatar_color, is_system)
values (
  '00000000-0000-0000-0000-000000000001',
  'Usuario Eliminado',
  'viewer',
  '#64748b',  -- slate-500, neutral gray
  true
)
on conflict (id) do update set
  full_name    = 'Usuario Eliminado',
  role         = 'viewer',
  avatar_color = '#64748b',
  is_system    = true;

-- ------------------------------------------------------------
-- 4. Tighten the delete policy to protect system profiles
-- ------------------------------------------------------------
drop policy if exists "profiles_delete_admin" on public.profiles;

create policy "profiles_delete_admin" on public.profiles
  for delete using (
    not is_system
    and exists (
      select 1 from public.profiles
      where id = auth.uid() and role = 'admin'
    )
  );
