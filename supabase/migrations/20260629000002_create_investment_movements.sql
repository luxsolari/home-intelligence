SET client_encoding = 'UTF8';

-- ═══════════════════════════════════════════════════════════════════
-- Investments module rework — Phase 1, migration 3/5
-- `investment_movements` — append-only internal ledger for cash reshuffles
-- inside an investment account. Plain table, no triggers.
-- See docs/16-investments-module-design.md §4.2.
-- ═══════════════════════════════════════════════════════════════════

CREATE TABLE public.investment_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  type VARCHAR(20) NOT NULL CHECK (
    type IN ('opening', 'conversion', 'buy', 'sell', 'swap', 'valuation')
  ),
  asset_id UUID REFERENCES public.assets(id) ON DELETE CASCADE,
  counter_asset_id UUID REFERENCES public.assets(id) ON DELETE CASCADE,
  amount_ars DECIMAL(14, 2) NOT NULL DEFAULT 0,   -- signed cash delta, ARS side
  amount_usd DECIMAL(14, 2) NOT NULL DEFAULT 0,   -- signed cash delta, USD side
  quantity_delta DECIMAL(28, 8),                  -- position change for asset_id
  counter_quantity_delta DECIMAL(28, 8),          -- position change for counter_asset_id (Phase 2)
  cost_basis_removed_ars DECIMAL(14, 2),          -- on sell: cost basis of sold slice
  cost_basis_removed_usd DECIMAL(14, 2),
  group_id UUID,                                  -- links paired cross-account move rows (Phase 2)
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  movement_date DATE NOT NULL DEFAULT CURRENT_DATE,
  notes TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_inv_movements_account ON public.investment_movements(account_id);
CREATE INDEX idx_inv_movements_asset ON public.investment_movements(asset_id);
CREATE INDEX idx_inv_movements_type ON public.investment_movements(type);
CREATE INDEX idx_inv_movements_group ON public.investment_movements(group_id);

-- At most one `opening` movement per account (a plain constraint, not a trigger).
CREATE UNIQUE INDEX idx_inv_movements_one_opening
  ON public.investment_movements(account_id)
  WHERE type = 'opening';

ALTER TABLE public.investment_movements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "inv_movements_select_all" ON public.investment_movements;
CREATE POLICY "inv_movements_select_all" ON public.investment_movements
  FOR SELECT USING (auth.role() = 'authenticated');

DROP POLICY IF EXISTS "inv_movements_insert_auth" ON public.investment_movements;
DROP POLICY IF EXISTS "inv_movements_insert_owned" ON public.investment_movements;
CREATE POLICY "inv_movements_insert_owned" ON public.investment_movements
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

DROP POLICY IF EXISTS "inv_movements_update_own_or_admin" ON public.investment_movements;
CREATE POLICY "inv_movements_update_own_or_admin" ON public.investment_movements
  FOR UPDATE USING (auth.uid() = created_by OR is_admin())
  WITH CHECK (auth.uid() = created_by OR is_admin());

DROP POLICY IF EXISTS "inv_movements_delete_own_or_admin" ON public.investment_movements;
CREATE POLICY "inv_movements_delete_own_or_admin" ON public.investment_movements
  FOR DELETE USING (auth.uid() = created_by OR is_admin());

GRANT ALL ON public.investment_movements TO authenticated;
GRANT ALL ON public.investment_movements TO service_role;
