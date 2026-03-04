-- Add support for balance-deducting transfers
alter table public.categories
  add column if not exists balance_deducting_default boolean not null default false;

alter table public.transactions
  add column if not exists is_balance_deducting boolean not null default false;

-- Backfill existing rows explicitly to non-deducting
update public.categories
set balance_deducting_default = false
where balance_deducting_default is null;

update public.transactions
set is_balance_deducting = false
where is_balance_deducting is null;
