-- ============================================================
-- 027: Add avatar_url to profiles; support initial_role from
--      invite links in handle_new_user trigger
-- ============================================================

-- 1. Add avatar_url column to profiles
alter table public.profiles
  add column if not exists avatar_url text;

-- 2. Create 'avatars' storage bucket (idempotent via DO block)
-- NOTE: The bucket must also be made public in the Supabase dashboard
--       (Storage → avatars → Make public), or via the Management API.
--       This SQL creates the bucket record if it doesn't exist.
insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true)
on conflict (id) do nothing;

-- RLS for storage: allow authenticated users to upload their own avatar
-- (path must start with their user ID)
create policy "avatars_insert_own" on storage.objects
  for insert with check (
    bucket_id = 'avatars'
    and auth.role() = 'authenticated'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "avatars_update_own" on storage.objects
  for update using (
    bucket_id = 'avatars'
    and auth.role() = 'authenticated'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "avatars_select_all" on storage.objects
  for select using (bucket_id = 'avatars');

create policy "avatars_delete_own" on storage.objects
  for delete using (
    bucket_id = 'avatars'
    and auth.role() = 'authenticated'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- 3. Update handle_new_user trigger to respect initial_role from invite links
--    Security: 'admin' is never assignable via metadata (first user logic still applies).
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

  select not exists (select 1 from public.profiles limit 1) into is_first_user;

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
