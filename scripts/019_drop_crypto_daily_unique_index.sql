-- Allow multiple crypto snapshots per day by removing daily uniqueness
-- Run this only if idx_crypto_prices_unique already exists in your database
DROP INDEX IF EXISTS idx_crypto_prices_unique;

-- Ensure useful index for history queries by save timestamp
CREATE INDEX IF NOT EXISTS idx_crypto_prices_coin_created_at ON crypto_prices(coin_id, created_at DESC);
