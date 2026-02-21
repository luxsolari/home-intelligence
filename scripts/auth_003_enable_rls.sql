-- Enable RLS on all tables
alter table public.transactions enable row level security;
alter table public.categories enable row level security;
alter table public.subscriptions enable row level security;
alter table public.assets enable row level security;
alter table public.exchange_rates enable row level security;
alter table public.settings enable row level security;

-- Helper function to check if user is admin
create or replace function public.is_admin()
returns boolean
language plpgsql
security definer
as $$
begin
  return exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  );
end;
$$;

-- TRANSACTIONS policies
drop policy if exists "transactions_select_all" on public.transactions;
create policy "transactions_select_all" on public.transactions
  for select using (auth.role() = 'authenticated');

drop policy if exists "transactions_insert_auth" on public.transactions;
create policy "transactions_insert_auth" on public.transactions
  for insert with check (auth.role() = 'authenticated');

drop policy if exists "transactions_update_all" on public.transactions;
create policy "transactions_update_all" on public.transactions
  for update using (auth.role() = 'authenticated');

drop policy if exists "transactions_delete_admin" on public.transactions;
create policy "transactions_delete_admin" on public.transactions
  for delete using (is_admin());

-- CATEGORIES policies
drop policy if exists "categories_select_all" on public.categories;
create policy "categories_select_all" on public.categories
  for select using (auth.role() = 'authenticated');

drop policy if exists "categories_insert_admin" on public.categories;
create policy "categories_insert_admin" on public.categories
  for insert with check (is_admin());

drop policy if exists "categories_update_admin" on public.categories;
create policy "categories_update_admin" on public.categories
  for update using (is_admin());

drop policy if exists "categories_delete_admin" on public.categories;
create policy "categories_delete_admin" on public.categories
  for delete using (is_admin());

-- SUBSCRIPTIONS policies
drop policy if exists "subscriptions_select_all" on public.subscriptions;
create policy "subscriptions_select_all" on public.subscriptions
  for select using (auth.role() = 'authenticated');

drop policy if exists "subscriptions_insert_auth" on public.subscriptions;
create policy "subscriptions_insert_auth" on public.subscriptions
  for insert with check (auth.role() = 'authenticated');

drop policy if exists "subscriptions_update_all" on public.subscriptions;
create policy "subscriptions_update_all" on public.subscriptions
  for update using (auth.role() = 'authenticated');

drop policy if exists "subscriptions_delete_admin" on public.subscriptions;
create policy "subscriptions_delete_admin" on public.subscriptions
  for delete using (is_admin());

-- ASSETS policies
drop policy if exists "assets_select_all" on public.assets;
create policy "assets_select_all" on public.assets
  for select using (auth.role() = 'authenticated');

drop policy if exists "assets_insert_auth" on public.assets;
create policy "assets_insert_auth" on public.assets
  for insert with check (auth.role() = 'authenticated');

drop policy if exists "assets_update_all" on public.assets;
create policy "assets_update_all" on public.assets
  for update using (auth.role() = 'authenticated');

drop policy if exists "assets_delete_admin" on public.assets;
create policy "assets_delete_admin" on public.assets
  for delete using (is_admin());

-- EXCHANGE_RATES policies
drop policy if exists "exchange_rates_select_all" on public.exchange_rates;
create policy "exchange_rates_select_all" on public.exchange_rates
  for select using (auth.role() = 'authenticated');

drop policy if exists "exchange_rates_insert_admin" on public.exchange_rates;
create policy "exchange_rates_insert_admin" on public.exchange_rates
  for insert with check (is_admin());

drop policy if exists "exchange_rates_update_admin" on public.exchange_rates;
create policy "exchange_rates_update_admin" on public.exchange_rates
  for update using (is_admin());

drop policy if exists "exchange_rates_delete_admin" on public.exchange_rates;
create policy "exchange_rates_delete_admin" on public.exchange_rates
  for delete using (is_admin());

-- SETTINGS policies
drop policy if exists "settings_select_all" on public.settings;
create policy "settings_select_all" on public.settings
  for select using (auth.role() = 'authenticated');

drop policy if exists "settings_insert_admin" on public.settings;
create policy "settings_insert_admin" on public.settings
  for insert with check (is_admin());

drop policy if exists "settings_update_admin" on public.settings;
create policy "settings_update_admin" on public.settings
  for update using (is_admin());

drop policy if exists "settings_delete_admin" on public.settings;
create policy "settings_delete_admin" on public.settings
  for delete using (is_admin());
