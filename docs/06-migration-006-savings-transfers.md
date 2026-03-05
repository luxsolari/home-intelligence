# Migration 006: Savings Transfer Exclusion from Projections

**Date**: March 2026  
**Feature Branch**: `feature/savings-transfer-exclusion`  
**Database Version**: 006

## Overview

This migration adds support for explicitly marking transfer categories as "savings transfers" which are automatically excluded from projection calculations. It also updates default projection settings to include transfers by default.

## Changes Summary

### 1. Database Schema Changes
- Add `is_savings_transfer` boolean column to `categories` table
- No changes to existing columns (`balance_deducting_default`, `is_balance_deducting` remain)

### 2. Application Changes
- New UI toggle in category editor for marking savings transfers
- Updated projection defaults to include transfers (except savings)
- UI terminology changed from "descuenta balance" to "impacta balance"
- New "Ahorros" badge for savings transfers in transaction list

### 3. Settings Changes
- `expense_projection_include_transfers`: default changed from `false` to `true`
- `savings_projection_include_transfers`: default changed from `false` to `true`

## Pre-Migration Checklist

- [ ] Backup production database
- [ ] Review existing transfer categories that might be savings-related
- [ ] Note current projection settings for rollback
- [ ] Verify Supabase connection is stable
- [ ] Schedule during low-traffic period

## Migration Steps

### Step 1: Add Column to Categories Table

```sql
-- Add is_savings_transfer column
alter table public.categories
  add column if not exists is_savings_transfer boolean not null default false;

-- Verify column was added
select column_name, data_type, is_nullable, column_default
from information_schema.columns
where table_name = 'categories'
  and column_name = 'is_savings_transfer';
```

**Expected Result**: Column added successfully with default value `false`

### Step 2: Identify Existing Savings Transfer Categories

Run this query to find categories that might be savings-related:

```sql
-- Find potential savings transfer categories (manual review needed)
select 
  id, 
  name, 
  type,
  balance_deducting_default,
  is_active,
  created_at
from public.categories
where type = 'transfer'
  and is_active = true
  and (
    lower(name) like '%ahorro%'
    or lower(name) like '%saving%'
    or lower(name) like '%plazo fijo%'
    or lower(name) like '%fci%'
    or lower(name) like '%inversion%'
  )
order by name;
```

**Action Required**: Review the results and decide which categories should be marked as savings transfers.

### Step 3: Mark Savings Transfer Categories (MANUAL)

For each category identified in Step 2 that should be marked as a savings transfer:

```sql
-- Example: Mark specific categories as savings transfers
update public.categories
set 
  is_savings_transfer = true,
  balance_deducting_default = true  -- Savings transfers always impact balance
where id in (
  'category-uuid-1',
  'category-uuid-2'
  -- Add more UUIDs as needed
);

-- Verify the updates
select id, name, is_savings_transfer, balance_deducting_default
from public.categories
where is_savings_transfer = true;
```

**Note**: Only mark categories where money is being moved TO savings accounts. Categories for pulling FROM savings should NOT be marked.

### Step 4: Update Default Projection Settings (Optional)

If you want to set the new defaults for existing installations:

```sql
-- Update or insert projection settings to new defaults
insert into public.settings (key, value, description)
values 
  ('expense_projection_include_transfers', 'true', 'Include balance-impacting transfers in expense projections (except savings)'),
  ('savings_projection_include_transfers', 'true', 'Include balance-impacting transfers in savings projections (except savings)')
on conflict (key) 
do update set 
  value = excluded.value,
  description = excluded.description;

-- Verify settings
select key, value, description
from public.settings
where key like '%projection_include_transfers%';
```

**Note**: This will change projection behavior. Consider communicating this to users.

### Step 5: Verify Data Integrity

```sql
-- Check all savings transfers have balance_deducting_default = true
select 
  id,
  name,
  is_savings_transfer,
  balance_deducting_default,
  case 
    when is_savings_transfer = true and balance_deducting_default = false 
    then '⚠️ INCONSISTENT'
    else '✓ OK'
  end as status
from public.categories
where type = 'transfer'
order by is_savings_transfer desc, name;

-- Count transactions by savings transfer status
select 
  c.is_savings_transfer,
  count(*) as transaction_count,
  sum(t.amount_ars) as total_amount_ars
from public.transactions t
join public.categories c on t.category_id = c.id
where t.transaction_type = 'transfer'
  and c.type = 'transfer'
group by c.is_savings_transfer;
```

## Post-Migration Verification

### Frontend Verification
1. [ ] Open category settings page
2. [ ] Verify "¿Es transferencia a ahorros?" toggle appears for transfer categories
3. [ ] Create a new savings transfer category
4. [ ] Verify "Ahorros" badge appears in transaction list
5. [ ] Check projection settings show correct defaults (both toggles ON)
6. [ ] Verify dashboard KPI tooltips mention savings exclusion

### Data Verification
```sql
-- Verify schema changes
select 
  column_name, 
  data_type, 
  column_default,
  is_nullable
from information_schema.columns
where table_name = 'categories'
  and column_name in ('balance_deducting_default', 'is_savings_transfer')
order by column_name;

-- Check transfer category distribution
select 
  is_savings_transfer,
  balance_deducting_default,
  count(*) as category_count
from public.categories
where type = 'transfer'
  and is_active = true
group by is_savings_transfer, balance_deducting_default
order by is_savings_transfer desc;
```

## Rollback Plan

If issues are encountered, follow these steps:

### Step 1: Rollback Code Deployment
```bash
# Switch back to main branch or previous stable version
git checkout main
# Or specific commit
git checkout <previous-commit-sha>

# Redeploy
vercel --prod
```

### Step 2: Revert Settings (Optional)
```sql
-- Revert projection settings to old defaults
update public.settings
set value = 'false'
where key in (
  'expense_projection_include_transfers',
  'savings_projection_include_transfers'
);
```

### Step 3: Keep or Remove Column (Choose One)

**Option A: Keep Column (Recommended)**
```sql
-- Leave column in place but reset all values to false
update public.categories
set is_savings_transfer = false
where is_savings_transfer = true;
```

**Option B: Remove Column (Not Recommended)**
```sql
-- Only if absolutely necessary - will break the new code
alter table public.categories
drop column if exists is_savings_transfer;
```

## Known Issues & Considerations

### Data Migration
- **No automatic detection**: Categories are NOT automatically marked as savings transfers. This must be done manually or through the UI.
- **Existing transactions**: Unaffected - savings exclusion only applies going forward in projection calculations.

### User Experience
- Users will need to manually mark their savings transfer categories using the new toggle
- Projection behavior will change if settings are updated (transfers now included by default)
- "Impacta balance" terminology may require brief user education

### Performance
- No performance impact expected - single boolean column addition
- No indexes required for this column
- Minimal query overhead for checking savings transfer status

## Support & Documentation

### User Guidance
Provide users with these guidelines:
1. Mark a transfer category as "savings transfer" if it represents moving money TO a savings account
2. Do NOT mark categories for pulling money FROM savings (those impact balance but in the opposite direction)
3. Examples of savings transfers:
   - Transfer to savings account
   - Investment in FCI
   - Plazo fijo deposit
   - Transfer to investment account

### Troubleshooting

**Issue**: Projections seem incorrect after migration  
**Solution**: Check if savings transfer categories are correctly marked. Run verification queries from Step 5.

**Issue**: "Ahorros" badge not showing  
**Solution**: Verify category has `is_savings_transfer = true` and transaction is linked to that category.

**Issue**: Settings not taking effect  
**Solution**: Clear browser cache and refresh. Check settings values in database.

## Migration Sign-off

- [ ] Migration script reviewed by: __________________
- [ ] Database backup confirmed: __________________
- [ ] Migration executed by: __________________
- [ ] Post-migration verification completed: __________________
- [ ] Users notified of changes: __________________
- [ ] Documentation updated: __________________

## References

- Feature Branch: `feature/savings-transfer-exclusion`
- Related PRs: [PR Link]
- Database Schema: `docs/03-database-schema.md`
- Migration Script: `scripts/006_add_savings_transfer_flag.sql`
