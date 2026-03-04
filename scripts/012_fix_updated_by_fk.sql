-- Fix updated_by foreign keys to point to profiles instead of auth.users
-- This matches the created_by pattern and allows proper joins with the profiles table

-- Drop existing foreign keys
alter table public.transactions drop constraint if exists transactions_updated_by_fkey;
alter table public.categories drop constraint if exists categories_updated_by_fkey;
alter table public.subscriptions drop constraint if exists subscriptions_updated_by_fkey;
alter table public.assets drop constraint if exists assets_updated_by_fkey;
alter table public.exchange_rates drop constraint if exists exchange_rates_updated_by_fkey;

-- Add new foreign keys pointing to profiles (matching created_by pattern)
alter table public.transactions 
  add constraint transactions_updated_by_fkey 
  foreign key (updated_by) references public.profiles(id) on delete set null;

alter table public.categories 
  add constraint categories_updated_by_fkey 
  foreign key (updated_by) references public.profiles(id) on delete set null;

alter table public.subscriptions 
  add constraint subscriptions_updated_by_fkey 
  foreign key (updated_by) references public.profiles(id) on delete set null;

alter table public.assets 
  add constraint assets_updated_by_fkey 
  foreign key (updated_by) references public.profiles(id) on delete set null;

alter table public.exchange_rates 
  add constraint exchange_rates_updated_by_fkey 
  foreign key (updated_by) references public.profiles(id) on delete set null;
