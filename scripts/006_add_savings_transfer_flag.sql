-- Add flag to identify savings-related transfers
-- Savings transfers should be excluded from projection calculations
-- even though they are balance-deducting

alter table public.categories
  add column if not exists is_savings_transfer boolean not null default false;

-- Savings transfers are always balance-deducting, so ensure consistency
-- (This can be adjusted manually in the UI if needed)

