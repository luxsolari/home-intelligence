-- Migration: Change transaction_date from DATE to TIMESTAMPTZ
-- Version: 007
-- Description: Add timestamp support to transactions to track hours and minutes

-- Add a temporary column with TIMESTAMPTZ
ALTER TABLE transactions ADD COLUMN transaction_date_tz TIMESTAMPTZ;

-- Copy data from DATE to TIMESTAMPTZ (set time to 00:00:00)
UPDATE transactions 
SET transaction_date_tz = transaction_date::TIMESTAMPTZ AT TIME ZONE 'UTC';

-- Drop the old DATE column
ALTER TABLE transactions DROP COLUMN transaction_date;

-- Rename the new column to the original name
ALTER TABLE transactions RENAME COLUMN transaction_date_tz TO transaction_date;

-- Set default to current timestamp
ALTER TABLE transactions ALTER COLUMN transaction_date SET DEFAULT NOW();

-- Drop and recreate the index for transaction_date
DROP INDEX IF EXISTS idx_transactions_date;
CREATE INDEX idx_transactions_date ON transactions(transaction_date);

-- Updated comment for clarity
COMMENT ON COLUMN transactions.transaction_date IS 'Full timestamp including date and time when the transaction occurred';
