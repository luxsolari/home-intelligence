-- ============================================================================
-- Migration 006: Add Savings Transfer Flag to Categories
-- ============================================================================
-- Description: Add is_savings_transfer column to support excluding specific
--              transfers from projection calculations
-- Author: Home Intelligence Team
-- Date: March 2026
-- Dependencies: Requires 005_balance_deducting_transfers.sql
-- 
-- IMPORTANT: This migration only adds the column with default false.
--            Existing categories will NOT be automatically marked as savings.
--            Use the UI or run manual UPDATE queries to mark specific 
--            categories as savings transfers.
-- ============================================================================

-- Add is_savings_transfer column to categories table
-- This flag identifies transfers that represent moving money to/from savings
-- Savings transfers are excluded from projection calculations even though
-- they impact balance, because they represent money being set aside rather
-- than spent.
alter table public.categories
  add column if not exists is_savings_transfer boolean not null default false;

-- Add a helpful comment on the column
comment on column public.categories.is_savings_transfer is 
  'Indicates if this transfer category represents savings (excluded from projections)';

-- Verify the migration
do $$
begin
  if exists (
    select 1 
    from information_schema.columns 
    where table_schema = 'public'
      and table_name = 'categories'
      and column_name = 'is_savings_transfer'
  ) then
    raise notice 'SUCCESS: Column is_savings_transfer added to categories table';
  else
    raise exception 'FAILED: Column is_savings_transfer was not added';
  end if;
end $$;

-- ============================================================================
-- Post-Migration Steps (Manual)
-- ============================================================================
-- After running this migration:
-- 
-- 1. Review existing transfer categories and identify which are savings-related
-- 2. Mark savings categories using the UI or with SQL like:
--    
--    UPDATE public.categories
--    SET is_savings_transfer = true,
--        balance_deducting_default = true
--    WHERE id IN ('uuid1', 'uuid2', ...);
--
-- 3. Verify savings transfers in the UI show "Ahorros" badge
-- 4. Update projection settings to include transfers (now default)
--
-- For detailed migration guide, see: MIGRATION_006_savings_transfers.md
-- ============================================================================
