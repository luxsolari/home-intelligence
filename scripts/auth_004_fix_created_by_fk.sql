-- Fix created_by foreign keys to point to profiles instead of auth.users
-- This allows proper joins with the profiles table

-- Drop existing foreign keys
alter table public.transactions drop constraint if exists transactions_created_by_fkey;
alter table public.categories drop constraint if exists categories_created_by_fkey;
alter table public.subscriptions drop constraint if exists subscriptions_created_by_fkey;
alter table public.assets drop constraint if exists assets_created_by_fkey;
alter table public.exchange_rates drop constraint if exists exchange_rates_created_by_fkey;

-- Add new foreign keys pointing to profiles
alter table public.transactions 
  add constraint transactions_created_by_fkey 
  foreign key (created_by) references public.profiles(id) on delete set null;

alter table public.categories 
  add constraint categories_created_by_fkey 
  foreign key (created_by) references public.profiles(id) on delete set null;

alter table public.subscriptions 
  add constraint subscriptions_created_by_fkey 
  foreign key (created_by) references public.profiles(id) on delete set null;

alter table public.assets 
  add constraint assets_created_by_fkey 
  foreign key (created_by) references public.profiles(id) on delete set null;

alter table public.exchange_rates 
  add constraint exchange_rates_created_by_fkey 
  foreign key (created_by) references public.profiles(id) on delete set null;
