SET client_encoding = 'UTF8';

-- ═══════════════════════════════════════════════════════════════════
-- Investments module rework — Phase 1, migration 2/5
-- `assets` — current position state (authoritative for display).
-- Plain table, no triggers. See docs/16-investments-module-design.md §4.1.
-- ═══════════════════════════════════════════════════════════════════

CREATE TABLE public.assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  type VARCHAR(20) NOT NULL CHECK (
    type IN ('crypto', 'stock', 'cedear', 'bond', 'fci', 'real_estate', 'hard_asset')
  ),
  name VARCHAR(120) NOT NULL,
  ticker VARCHAR(30),
  coin_id VARCHAR(80),                       -- CoinGecko id for crypto auto-pricing
  quantity DECIMAL(28, 8),                   -- null for stated-value assets
  cost_basis_ars DECIMAL(14, 2) NOT NULL DEFAULT 0,
  cost_basis_usd DECIMAL(14, 2) NOT NULL DEFAULT 0,
  stated_value_ars DECIMAL(14, 2),
  stated_value_usd DECIMAL(14, 2),
  current_unit_price_ars DECIMAL(20, 8),
  current_unit_price_usd DECIMAL(20, 8),
  cedear_ratio DECIMAL(10, 4),
  metadata JSONB,
  status VARCHAR(10) NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  notes TEXT,
  opened_at DATE NOT NULL DEFAULT CURRENT_DATE,
  closed_at DATE,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_assets_account ON public.assets(account_id);
CREATE INDEX idx_assets_status ON public.assets(status);
CREATE INDEX idx_assets_created_by ON public.assets(created_by);

ALTER TABLE public.assets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "assets_select_all" ON public.assets;
CREATE POLICY "assets_select_all" ON public.assets
  FOR SELECT USING (auth.role() = 'authenticated');

DROP POLICY IF EXISTS "assets_insert_auth" ON public.assets;
DROP POLICY IF EXISTS "assets_insert_owned" ON public.assets;
CREATE POLICY "assets_insert_owned" ON public.assets
  FOR INSERT WITH CHECK (
    can_write()
    AND created_by = auth.uid()
    AND EXISTS (
      SELECT 1
      FROM public.accounts a
      WHERE a.id = account_id
        AND a.type = 'investment'
        AND (a.created_by = auth.uid() OR is_admin() OR a.id = '00000000-0000-0000-0000-000000000099'::uuid)
    )
  );

DROP POLICY IF EXISTS "assets_update_own_or_admin" ON public.assets;
CREATE POLICY "assets_update_own_or_admin" ON public.assets
  FOR UPDATE USING (auth.uid() = created_by OR is_admin())
  WITH CHECK (auth.uid() = created_by OR is_admin());

DROP POLICY IF EXISTS "assets_delete_admin" ON public.assets;
CREATE POLICY "assets_delete_admin" ON public.assets
  FOR DELETE USING (is_admin());

GRANT ALL ON public.assets TO authenticated;
GRANT ALL ON public.assets TO service_role;
