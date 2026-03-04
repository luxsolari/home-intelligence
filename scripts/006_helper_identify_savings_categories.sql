-- ============================================================================
-- Helper Script: Identify Potential Savings Transfer Categories
-- ============================================================================
-- This script helps identify transfer categories that might be savings-related
-- Run this AFTER 006_add_savings_transfer_flag.sql
-- Review results manually before marking any categories
-- ============================================================================

-- Step 1: List all active transfer categories
-- Review this list and identify which ones represent savings
\echo '=== ALL ACTIVE TRANSFER CATEGORIES ==='
select 
  id,
  name,
  balance_deducting_default as impacts_balance,
  is_savings_transfer as marked_as_savings,
  created_at::date as created,
  updated_at::date as last_updated
from public.categories
where type = 'transfer'
  and is_active = true
order by name;

-- Step 2: Find categories with savings-related keywords
\echo ''
\echo '=== CATEGORIES WITH SAVINGS-RELATED KEYWORDS ==='
\echo 'These might be good candidates for marking as savings transfers:'
select 
  id,
  name,
  case 
    when lower(name) like '%ahorro%' then 'Contains "ahorro"'
    when lower(name) like '%saving%' then 'Contains "saving"'
    when lower(name) like '%plazo fijo%' then 'Contains "plazo fijo"'
    when lower(name) like '%fci%' then 'Contains "FCI"'
    when lower(name) like '%invers%' then 'Contains "inversion"'
    when lower(name) like '%cuenta%' and lower(name) like '%ahorro%' then 'Savings account'
  end as keyword_match,
  balance_deducting_default as impacts_balance,
  is_savings_transfer as already_marked
from public.categories
where type = 'transfer'
  and is_active = true
  and (
    lower(name) like '%ahorro%'
    or lower(name) like '%saving%'
    or lower(name) like '%plazo fijo%'
    or lower(name) like '%fci%'
    or lower(name) like '%invers%'
  )
order by name;

-- Step 3: Show usage statistics for each transfer category
\echo ''
\echo '=== TRANSFER CATEGORY USAGE STATISTICS ==='
\echo 'This helps identify which categories are actively used:'
select 
  c.id,
  c.name,
  c.balance_deducting_default as impacts_balance,
  c.is_savings_transfer as marked_as_savings,
  count(t.id) as transaction_count,
  coalesce(sum(t.amount_ars), 0)::numeric(12,2) as total_ars,
  min(t.transaction_date)::date as first_used,
  max(t.transaction_date)::date as last_used
from public.categories c
left join public.transactions t on t.category_id = c.id
where c.type = 'transfer'
  and c.is_active = true
group by c.id, c.name, c.balance_deducting_default, c.is_savings_transfer
order by transaction_count desc, c.name;

-- ============================================================================
-- Next Steps:
-- ============================================================================
-- After reviewing the results above:
--
-- 1. Note the UUIDs of categories that should be marked as savings
-- 2. Use one of these methods to mark them:
--
-- METHOD A: Using UI (Recommended)
--   - Go to Configuracion > Categorias
--   - Edit each transfer category
--   - Toggle "¿Es transferencia a ahorros?" to ON
--
-- METHOD B: Using SQL (Batch update)
--   UPDATE public.categories
--   SET is_savings_transfer = true,
--       balance_deducting_default = true
--   WHERE id IN (
--     'uuid-1',
--     'uuid-2'
--     -- Add more UUIDs here
--   );
--
-- 3. Verify the changes (see next section)
-- ============================================================================

-- Verification Query
-- Run this after marking categories to verify
\echo ''
\echo '=== VERIFICATION: Current Savings Transfer Categories ==='
select 
  c.id,
  c.name,
  c.balance_deducting_default as impacts_balance,
  c.is_savings_transfer as marked_as_savings,
  count(t.id) as affected_transactions
from public.categories c
left join public.transactions t on t.category_id = c.id
where c.is_savings_transfer = true
group by c.id, c.name, c.balance_deducting_default, c.is_savings_transfer
order by c.name;

\echo ''
\echo '=== CONSISTENCY CHECK ==='
\echo 'All savings transfers should have impacts_balance = true'
select 
  count(*) as count,
  case 
    when is_savings_transfer = true and balance_deducting_default = false 
    then '⚠️  INCONSISTENT: Savings transfer but does not impact balance'
    when is_savings_transfer = true and balance_deducting_default = true 
    then '✓ CORRECT: Savings transfer and impacts balance'
    when is_savings_transfer = false and balance_deducting_default = true 
    then '✓ OK: Non-savings transfer that impacts balance'
    when is_savings_transfer = false and balance_deducting_default = false 
    then '✓ OK: Non-savings transfer that does not impact balance'
  end as status
from public.categories
where type = 'transfer'
  and is_active = true
group by is_savings_transfer, balance_deducting_default
order by is_savings_transfer desc, balance_deducting_default desc;
