-- Create crypto_prices table to store historical crypto price data
CREATE TABLE crypto_prices (
  id BIGSERIAL PRIMARY KEY,
  coin_id TEXT NOT NULL,
  symbol TEXT NOT NULL,
  name TEXT NOT NULL,
  price_usd DECIMAL(20, 8) NOT NULL,
  price_ars DECIMAL(20, 2) NOT NULL,
  market_cap_usd DECIMAL(25, 2),
  change_24h_usd DECIMAL(10, 4),
  change_24h_ars DECIMAL(10, 4),
  recorded_at DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create index for efficient queries by date and coin
CREATE INDEX idx_crypto_prices_date ON crypto_prices(recorded_at DESC);
CREATE INDEX idx_crypto_prices_coin ON crypto_prices(coin_id, recorded_at DESC);
CREATE INDEX idx_crypto_prices_coin_created_at ON crypto_prices(coin_id, created_at DESC);

-- Add RLS policies
ALTER TABLE crypto_prices ENABLE ROW LEVEL SECURITY;

-- Allow authenticated users to read all crypto prices
CREATE POLICY "crypto_prices_select_all" ON crypto_prices
  FOR SELECT
  USING (auth.role() = 'authenticated');

-- Only backend (service_role) can insert crypto prices
CREATE POLICY "crypto_prices_insert_service_only" ON crypto_prices
  FOR INSERT
  WITH CHECK (auth.role() = 'service_role');

-- Only backend can update crypto prices
CREATE POLICY "crypto_prices_update_service_only" ON crypto_prices
  FOR UPDATE
  USING (auth.role() = 'service_role')
  WITH CHECK (auth.role() = 'service_role');

-- Only backend can delete crypto prices
CREATE POLICY "crypto_prices_delete_service_only" ON crypto_prices
  FOR DELETE
  USING (auth.role() = 'service_role');
