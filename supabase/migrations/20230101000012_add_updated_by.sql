-- Migration 011: Add updated_by tracking to tables
-- Tracks which user last modified each record

-- Add updated_by column to transactions
ALTER TABLE transactions
ADD COLUMN IF NOT EXISTS updated_by uuid REFERENCES auth.users(id);

-- Add updated_by to other tables for consistency
ALTER TABLE categories
ADD COLUMN IF NOT EXISTS updated_by uuid REFERENCES auth.users(id);

ALTER TABLE subscriptions
ADD COLUMN IF NOT EXISTS updated_by uuid REFERENCES auth.users(id);

ALTER TABLE assets
ADD COLUMN IF NOT EXISTS updated_by uuid REFERENCES auth.users(id);

ALTER TABLE exchange_rates
ADD COLUMN IF NOT EXISTS updated_by uuid REFERENCES auth.users(id);

-- Create indexes for performance
CREATE INDEX IF NOT EXISTS transactions_updated_by_idx ON transactions(updated_by);
CREATE INDEX IF NOT EXISTS categories_updated_by_idx ON categories(updated_by);
CREATE INDEX IF NOT EXISTS subscriptions_updated_by_idx ON subscriptions(updated_by);
CREATE INDEX IF NOT EXISTS assets_updated_by_idx ON assets(updated_by);
CREATE INDEX IF NOT EXISTS exchange_rates_updated_by_idx ON exchange_rates(updated_by);

-- Add comments for documentation
COMMENT ON COLUMN transactions.updated_by IS 'User who last updated this transaction';
COMMENT ON COLUMN categories.updated_by IS 'User who last updated this category';
COMMENT ON COLUMN subscriptions.updated_by IS 'User who last updated this subscription';
COMMENT ON COLUMN assets.updated_by IS 'User who last updated this asset';
COMMENT ON COLUMN exchange_rates.updated_by IS 'User who last updated this exchange rate';
