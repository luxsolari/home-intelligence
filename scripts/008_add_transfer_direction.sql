-- Migration: Add transfer_direction field for balance-impacting transfers
-- Version: 008
-- Description: Add transfer_direction field to distinguish between money entering or leaving

ALTER TABLE transactions ADD COLUMN transfer_direction VARCHAR(50) CHECK (transfer_direction IN ('entrada', 'salida')) DEFAULT NULL;

-- Add comment for clarity
COMMENT ON COLUMN transactions.transfer_direction IS 'Direction of balance-impacting transfers: "entrada" (money entering) or "salida" (money leaving)';

-- Create index for filtering by direction
CREATE INDEX idx_transactions_transfer_direction ON transactions(transfer_direction) WHERE transfer_direction IS NOT NULL;
