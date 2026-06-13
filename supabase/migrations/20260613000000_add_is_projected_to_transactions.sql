-- supabase/migrations/20260613000000_add_is_projected_to_transactions.sql
ALTER TABLE transactions
  ADD COLUMN IF NOT EXISTS is_projected BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_transactions_projected_month_year
  ON transactions (is_projected, month, year);
