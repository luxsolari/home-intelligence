# Database Migration Scripts

The `/scripts` folder contains all database migration scripts for the Home Intelligence application.

## Script Naming Convention

- `###_description.sql` - All migrations (numbered sequentially)
- `###_helper_description.sql` - Helper scripts for data analysis

## Migration Order

Run migrations in numerical order:

1. **001_create_schema.sql** - Initial database schema
2. **002_seed_categories.sql** - Default expense/income/transfer categories
3. **003_seed_exchange_rates.sql** - Initial exchange rate data
4. **004_seed_settings.sql** - Default application settings
5. **005_balance_deducting_transfers.sql** - Add balance-impacting transfer support
6. **006_add_savings_transfer_flag.sql** - Add savings transfer identification
7. **007_transaction_date_to_timestamp.sql** - Enable time tracking for transactions
8. **008_add_transfer_direction.sql** - Add transfer direction (entrada/salida)
9. **009_add_transaction_details.sql** - Add transaction metadata columns
10. **010_add_category_budgets.sql** - Add monthly budget tracking per category
11. **011_add_updated_by.sql** - Add updated_by tracking for all tables
12. **012_fix_updated_by_fk.sql** - Fix updated_by foreign keys to reference profiles
13. **013_create_profiles.sql** - User profiles table
14. **014_add_created_by.sql** - Add creator tracking
15. **015_enable_rls.sql** - Row Level Security policies
16. **016_fix_created_by_fk.sql** - Fix created_by foreign key constraints
17. **017_cleanup_future_dated_rates.sql** - Remove invalid future-dated exchange rates
18. **018_create_crypto_prices.sql** - Add crypto prices snapshot tables and indexes
19. **019_drop_crypto_daily_unique_index.sql** - Allow multiple crypto snapshots per day
20. **020_drop_exchange_rates_daily_unique.sql** - Allow multiple exchange-rate snapshots per day
21. **021_add_sync_run_id_to_price_tables.sql** - Add sync grouping metadata for rates and crypto
22. **022_split_transaction_date_and_occurrence_timestamp.sql** - Restore transaction date-only semantics and preserve legacy timestamps
23. **023_enable_datetime_precision_for_subscriptions_assets.sql** - Add precise datetime support for subscriptions/assets and preserve date compatibility
24. **024_normalize_midnight_for_veraz_and_subscriptions.sql** - Normalize Veraz and subscription timestamps to local midnight for date-driven UX

## Date Handling Baseline

- `transactions.transaction_date` is a **DATE-only** field.
- Legacy timestamp data is preserved in `transactions.transaction_occurred_at`.
- Subscription precision timestamps are stored in `subscriptions.renewal_at` and `subscriptions.trial_end_at`.
- Asset precision timestamp is stored in `assets.last_updated` (TIMESTAMPTZ).
- Use the date contract in [14-date-handling-contract.md](./14-date-handling-contract.md) for app-layer handling.

## Running Migrations

### Via Supabase Dashboard

1. Open your project in [Supabase Dashboard](https://supabase.com/dashboard)
2. Navigate to SQL Editor
3. Create a new query
4. Copy/paste the migration script
5. Execute the query
6. Verify success in the output

### Via psql Command Line

```bash
# Connect to your database
psql "postgresql://postgres:[PASSWORD]@[HOST]:5432/postgres"

# Run a migration file
\i /path/to/scripts/006_add_savings_transfer_flag.sql

# Or pipe the file
psql "postgresql://..." < scripts/006_add_savings_transfer_flag.sql
```

### Via Supabase CLI

```bash
# Link to your project
supabase link --project-ref your-project-ref

# Apply migration
supabase db push

# Or run specific migration
supabase db execute < scripts/006_add_savings_transfer_flag.sql
```

## Recent Migrations

### Migration 012: Fix updated_by Foreign Keys

Fixes foreign key constraints for `updated_by` columns to reference `profiles` table instead of `auth.users`, matching the pattern established by `created_by` in migration 016.

**Required**: Run after migration 011.

### Migration 011: Add updated_by Tracking

Adds `updated_by` columns to all main tables (transactions, categories, subscriptions, assets, exchange_rates) for tracking the last editor.

**Required**: Run migration 012 immediately after this.

### Migration 010: Category Budgets

Adds monthly budget tracking per category with `monthly_budget_ars` column.

### Migration 006: Savings Transfer Exclusion

Before running migration 006:

1. **Read the guide**: [Migration 006: Savings Transfer Exclusion](./06-migration-006-savings-transfers.md)
2. **Backup database**: Always backup before major changes
3. **Run the migration**: Execute `006_add_savings_transfer_flag.sql`
4. **Identify savings categories**: Use `006_helper_identify_savings_categories.sql`
5. **Mark categories**: Either via UI or SQL UPDATE statements
6. **Verify**: Run verification queries from the migration guide

### Quick Start for Migration 006

```sql
-- 1. Run the main migration
\i scripts/006_add_savings_transfer_flag.sql

-- 2. Identify potential savings categories
\i scripts/006_helper_identify_savings_categories.sql

-- 3. Review output and note UUIDs of savings categories

-- 4. Mark identified categories (example)
UPDATE public.categories
SET is_savings_transfer = true,
    balance_deducting_default = true
WHERE id IN (
  'your-uuid-here'
);

-- 5. Verify
SELECT id, name, is_savings_transfer, balance_deducting_default
FROM public.categories
WHERE is_savings_transfer = true;
```

## Helper Scripts

### 006_helper_identify_savings_categories.sql

This script helps identify which transfer categories might represent savings:
- Lists all transfer categories
- Searches for savings-related keywords
- Shows usage statistics
- Performs consistency checks

**Usage**: Run after `006_add_savings_transfer_flag.sql` to help decide which categories to mark as savings.

## Rollback Procedures

Each migration should have a rollback plan. See individual migration guide files (MIGRATION_###_*.md) for specific rollback instructions.

### General Rollback Steps

1. Restore from database backup (safest option)
2. Run reverse migration if available
3. Manually undo changes using SQL

**Example**: To rollback migration 006:

```sql
-- Option 1: Keep column, reset values
UPDATE public.categories
SET is_savings_transfer = false
WHERE is_savings_transfer = true;

-- Option 2: Remove column (not recommended if code is deployed)
ALTER TABLE public.categories
DROP COLUMN IF EXISTS is_savings_transfer;
```

## Best Practices

### Before Running Any Migration

- [ ] Backup the database
- [ ] Review the migration script thoroughly
- [ ] Test in development/staging first
- [ ] Schedule during low-traffic period
- [ ] Have rollback plan ready

### After Running Migration

- [ ] Verify schema changes using `\d table_name`
- [ ] Check data integrity with verification queries
- [ ] Test application functionality
- [ ] Monitor for errors in logs
- [ ] Document any manual steps taken

### Migration Checklist

Use this for any new migration:

```
Migration: _______________________
Date: _______________
DBA: _______________

Pre-Migration:
[ ] Database backed up
[ ] Script reviewed
[ ] Tested in staging
[ ] Rollback plan documented

Execution:
[ ] Migration script executed
[ ] No errors in output
[ ] Schema changes verified

Post-Migration:
[ ] Data integrity checks passed
[ ] Application tested
[ ] No error logs
[ ] Team notified
```

## Troubleshooting

### Common Issues

**Error: column already exists**
- Migration has been run before
- Use `IF NOT EXISTS` clause
- Check current schema state

**Error: permission denied**
- Ensure proper database permissions
- Check RLS policies
- Verify user role has needed privileges

**Error: cannot drop column (in use by view)**
- Drop dependent views first
- Recreate views after migration
- Or use CASCADE option carefully

### Getting Help

1. Check the specific migration guide in the docs folder
2. Review Supabase documentation
3. Check application logs for clues
4. Consult team database expert

## Additional Resources

- [Supabase SQL Editor](https://supabase.com/docs/guides/database/sql-editor)
- [PostgreSQL Documentation](https://www.postgresql.org/docs/)
- [Project Database Schema](./03-database-schema.md)
- [Migration 006 Guide](./06-migration-006-savings-transfers.md)

---

**Last Updated**: March 2026  
**Current Migration Version**: 016
