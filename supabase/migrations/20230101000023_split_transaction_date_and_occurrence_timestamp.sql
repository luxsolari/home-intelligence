-- Migration: Restore transaction_date as DATE and preserve original timestamp in transaction_occurred_at
-- Version: 022
-- Description: Enforce date-only semantics for user-entered transaction date while preserving historical timestamp values

BEGIN;

-- Preserve original timestamp data for audit/time analytics.
ALTER TABLE transactions
ADD COLUMN IF NOT EXISTS transaction_occurred_at TIMESTAMPTZ;

UPDATE transactions
SET transaction_occurred_at = transaction_date
WHERE transaction_occurred_at IS NULL
  AND transaction_date IS NOT NULL;

-- Convert transaction_date back to DATE to prevent timezone-induced day shifts.
ALTER TABLE transactions
ALTER COLUMN transaction_date TYPE DATE
USING (transaction_date AT TIME ZONE 'UTC')::DATE;

ALTER TABLE transactions
ALTER COLUMN transaction_date SET DEFAULT CURRENT_DATE;

COMMENT ON COLUMN transactions.transaction_date IS 'Date-only field (YYYY-MM-DD) representing the exact calendar date entered by the user';
COMMENT ON COLUMN transactions.transaction_occurred_at IS 'Original timestamp value preserved from legacy TIMESTAMPTZ model';

COMMIT;
