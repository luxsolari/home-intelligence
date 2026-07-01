-- Live price table for stocks, CEDEARs, bonds, and FCI (mutual funds).
-- Crypto already syncs live via crypto_prices; this extends the same pattern
-- to the remaining quantity-based asset types so they stop relying on a
-- manually typed, never-updating current_unit_price_*.
CREATE TABLE market_prices (
  id BIGSERIAL PRIMARY KEY,
  asset_class TEXT NOT NULL CHECK (asset_class IN ('stock', 'cedear', 'bond', 'fci')),
  symbol TEXT NOT NULL, -- ticker for stock/cedear/bond; fund name ("fondo") for fci
  price_ars DECIMAL(20, 6) NOT NULL, -- 6dp: FCI vcp values carry decimals (e.g. 99714.465)
  pct_change DECIMAL(10, 4),
  recorded_at DATE NOT NULL DEFAULT CURRENT_DATE,
  sync_run_id UUID,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_market_prices_lookup ON market_prices(asset_class, symbol, created_at DESC);
CREATE INDEX idx_market_prices_date ON market_prices(recorded_at DESC);

ALTER TABLE market_prices ENABLE ROW LEVEL SECURITY;

CREATE POLICY "market_prices_select_all" ON market_prices
  FOR SELECT
  USING (auth.role() = 'authenticated');

CREATE POLICY "market_prices_insert_service_only" ON market_prices
  FOR INSERT
  WITH CHECK (auth.role() = 'service_role');

CREATE POLICY "market_prices_update_service_only" ON market_prices
  FOR UPDATE
  USING (auth.role() = 'service_role')
  WITH CHECK (auth.role() = 'service_role');

CREATE POLICY "market_prices_delete_service_only" ON market_prices
  FOR DELETE
  USING (auth.role() = 'service_role');
