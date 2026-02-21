-- Create profiles table to extend auth.users
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  role text not null default 'member' check (role in ('admin', 'member')),
  avatar_color text not null default '#3b82f6',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Enable RLS
alter table public.profiles enable row level security;

-- Policies: All authenticated users can read all profiles
create policy "profiles_select_all" on public.profiles
  for select using (auth.role() = 'authenticated');

-- Users can update their own profile
create policy "profiles_update_own" on public.profiles
  for update using (auth.uid() = id);

-- Only service role can insert (via trigger)
create policy "profiles_insert_service" on public.profiles
  for insert with check (false);

-- Only admins can delete profiles
create policy "profiles_delete_admin" on public.profiles
  for delete using (
    exists (
      select 1 from public.profiles
      where id = auth.uid() and role = 'admin'
    )
  );

-- Auto-update updated_at
create or replace function public.handle_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_updated_at
  before update on public.profiles
  for each row
  execute function public.handle_updated_at();

-- Generate avatar color from name
create or replace function public.generate_avatar_color(name text)
returns text
language plpgsql
as $$
declare
  hash int;
  colors text[] := array[
    '#ef4444', '#f97316', '#f59e0b', '#eab308', '#84cc16',
    '#22c55e', '#10b981', '#14b8a6', '#06b6d4', '#0ea5e9',
    '#3b82f6', '#6366f1', '#8b5cf6', '#a855f7', '#d946ef',
    '#ec4899', '#f43f5e'
  ];
begin
  -- Simple hash function
  hash := abs(hashtext(coalesce(name, 'user')));
  return colors[(hash % array_length(colors, 1)) + 1];
end;
$$;

-- Trigger to auto-create profile on user signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  user_name text;
  is_first_user boolean;
begin
  -- Get name from metadata
  user_name := coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1));
  
  -- Check if this is the first user (make them admin)
  select not exists (select 1 from public.profiles limit 1) into is_first_user;
  
  insert into public.profiles (id, full_name, role, avatar_color)
  values (
    new.id,
    user_name,
    case when is_first_user then 'admin' else 'member' end,
    generate_avatar_color(user_name)
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;

create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_user();
