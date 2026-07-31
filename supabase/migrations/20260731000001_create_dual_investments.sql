SET client_encoding = 'UTF8';

-- ═══════════════════════════════════════════════════════════════════
-- Investments module — Dual Investments (Binance-style structured product).
-- Locks a slice of a held crypto position into a fixed-term contract; at
-- settlement, principal+yield either stay in the original currency or
-- convert to the counter currency at the strike price (manual entry —
-- no automated settlement-price lookup exists or is planned).
-- Plain table + RLS mirroring `assets`, no triggers. See
-- docs/16-investments-module-design.md §15 (Dual Investments).
-- ═══════════════════════════════════════════════════════════════════

CREATE TABLE public.dual_investments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  -- RESTRICT (unlike every other FK in this module): deleting the source
  -- asset must not silently destroy the contract's audit trail while it's
  -- still referenced.
  source_asset_id UUID NOT NULL REFERENCES public.assets(id) ON DELETE RESTRICT,
  direction VARCHAR(10) NOT NULL CHECK (direction IN ('buy_low', 'sell_high')),
  principal_quantity DECIMAL(28, 8) NOT NULL,
  -- Stored, stable — carried out of source_asset at lock time. This is the
  -- accounting number; never recomputed from live price.
  principal_cost_basis_ars DECIMAL(14, 2) NOT NULL DEFAULT 0,
  principal_cost_basis_usd DECIMAL(14, 2) NOT NULL DEFAULT 0,
  strike_price DECIMAL(20, 8) NOT NULL,
  apy DECIMAL(7, 4) NOT NULL,                -- display-only: live estimate, never authoritative
  counter_coin_id VARCHAR(80),               -- display-only: what you'd receive if exercised
  counter_ticker VARCHAR(30),
  counter_name VARCHAR(120),
  subscribed_at DATE NOT NULL DEFAULT CURRENT_DATE,
  settlement_date DATE NOT NULL,
  -- 'settling' is the transient value the settle RPC's guarded transition
  -- writes mid-transaction (never externally visible — finalized to
  -- 'settled' before commit, under continuous lock the whole time).
  status VARCHAR(10) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'settling', 'settled', 'cancelled')),
  exercised BOOLEAN,                         -- null until settled
  settled_asset_id UUID REFERENCES public.assets(id) ON DELETE RESTRICT,
  settled_quantity DECIMAL(28, 8),
  settled_at DATE,
  rolled_from_id UUID REFERENCES public.dual_investments(id) ON DELETE RESTRICT,
  notes TEXT,
  -- Audit metadata only — never used for permission decisions. Derived from
  -- the RPC-validated actor, never trusted verbatim from client payloads.
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_dual_investments_account ON public.dual_investments(account_id);
CREATE INDEX idx_dual_investments_source_status ON public.dual_investments(source_asset_id, status);
CREATE INDEX idx_dual_investments_settled_asset ON public.dual_investments(settled_asset_id);
CREATE INDEX idx_dual_investments_status_settlement ON public.dual_investments(status, settlement_date);
CREATE INDEX idx_dual_investments_rolled_from ON public.dual_investments(rolled_from_id);

ALTER TABLE public.dual_investments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "dual_investments_select_all" ON public.dual_investments
  FOR SELECT USING (auth.role() = 'authenticated');

CREATE POLICY "dual_investments_insert_owned" ON public.dual_investments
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

-- Known, accepted divergence (mirrors an identical, already-shipped
-- characteristic of assets_update_own_or_admin vs updateAsset/revalueAsset):
-- this policy is anchored on the row's OWN created_by, while the app-layer
-- direct-mutation gate (canDirectlyMutateAsset) is keyed off the SOURCE
-- ASSET's ownership instead. They can diverge whenever a contract's creator
-- differs from the source asset's owner (e.g. an admin acting on a member's
-- behalf) — deliberately mirrored, not a new gap.
CREATE POLICY "dual_investments_update_own_or_admin" ON public.dual_investments
  FOR UPDATE USING (auth.uid() = created_by OR is_admin())
  WITH CHECK (auth.uid() = created_by OR is_admin());

CREATE POLICY "dual_investments_delete_admin" ON public.dual_investments
  FOR DELETE USING (is_admin());

GRANT ALL ON public.dual_investments TO authenticated;
GRANT ALL ON public.dual_investments TO service_role;

-- ─── investment_movements: dual_lock / dual_settle ───────────────────────────

ALTER TABLE public.investment_movements
  DROP CONSTRAINT IF EXISTS investment_movements_type_check;
ALTER TABLE public.investment_movements
  ADD CONSTRAINT investment_movements_type_check
  CHECK (type IN ('opening', 'conversion', 'buy', 'sell', 'swap', 'move', 'valuation', 'expense', 'income', 'dual_lock', 'dual_settle'));

ALTER TABLE public.investment_movements
  ADD COLUMN IF NOT EXISTS dual_investment_id UUID REFERENCES public.dual_investments(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_inv_movements_dual_investment ON public.investment_movements(dual_investment_id);

-- ─── pending_deletions: allow 'dual_investment' ──────────────────────────────
-- Real, exercised path: deleteDualInvestment's member branch calls
-- requestDeletion('dual_investment', id). NOT added to member_permissions or
-- pending_edits — dual investment permission gating always inherits the
-- source asset's existing 'asset' permission row (canDirectlyMutateAsset),
-- and updateDualInvestment is a direct action mirroring updateAsset's
-- pattern exactly (never routes through requestEdit) — adding either would
-- create a dead enum value nothing ever writes or reads.

ALTER TABLE public.pending_deletions
  DROP CONSTRAINT IF EXISTS pending_deletions_resource_type_check;
ALTER TABLE public.pending_deletions
  ADD CONSTRAINT pending_deletions_resource_type_check
  CHECK (resource_type IN ('transaction', 'subscription', 'asset', 'category', 'account', 'dual_investment'));
