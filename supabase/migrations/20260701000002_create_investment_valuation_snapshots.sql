-- Daily valuation snapshots per investment account, used to plot "value over
-- time" charts. Forward-looking only: one row per (account_id, recorded_at),
-- upserted on every price sync so the day's row stays fresh intraday.
-- No retroactive backfill — history accumulates starting from when this ships.
CREATE TABLE investment_valuation_snapshots (
  id BIGSERIAL PRIMARY KEY,
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  recorded_at DATE NOT NULL,
  value_ars DECIMAL(20, 2) NOT NULL, -- cash + assets, unified in ARS via that day's live rate
  value_usd DECIMAL(20, 2) NOT NULL, -- cash + assets, unified in USD
  cost_ars DECIMAL(20, 2) NOT NULL,  -- deployed cost only, unified in ARS
  cost_usd DECIMAL(20, 2) NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (account_id, recorded_at)
);

CREATE INDEX idx_valuation_snapshots_account_date ON investment_valuation_snapshots(account_id, recorded_at DESC);

ALTER TABLE investment_valuation_snapshots ENABLE ROW LEVEL SECURITY;

CREATE POLICY "valuation_snapshots_select_all" ON investment_valuation_snapshots
  FOR SELECT
  USING (auth.role() = 'authenticated');

CREATE POLICY "valuation_snapshots_insert_service_only" ON investment_valuation_snapshots
  FOR INSERT
  WITH CHECK (auth.role() = 'service_role');

CREATE POLICY "valuation_snapshots_update_service_only" ON investment_valuation_snapshots
  FOR UPDATE
  USING (auth.role() = 'service_role')
  WITH CHECK (auth.role() = 'service_role');

CREATE POLICY "valuation_snapshots_delete_service_only" ON investment_valuation_snapshots
  FOR DELETE
  USING (auth.role() = 'service_role');
