-- Add created_by columns to existing tables
alter table public.transactions add column if not exists created_by uuid references auth.users(id);
alter table public.categories add column if not exists created_by uuid references auth.users(id);
alter table public.subscriptions add column if not exists created_by uuid references auth.users(id);
alter table public.assets add column if not exists created_by uuid references auth.users(id);
alter table public.exchange_rates add column if not exists created_by uuid references auth.users(id);

-- Create indexes for performance
create index if not exists transactions_created_by_idx on public.transactions(created_by);
create index if not exists categories_created_by_idx on public.categories(created_by);
create index if not exists subscriptions_created_by_idx on public.subscriptions(created_by);
create index if not exists assets_created_by_idx on public.assets(created_by);
create index if not exists exchange_rates_created_by_idx on public.exchange_rates(created_by);
