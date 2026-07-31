SET client_encoding = 'UTF8';

-- ═══════════════════════════════════════════════════════════════════
-- Dual Investments — atomic RPCs for open/settle/cancel.
--
-- Departs from the blind-absolute-write idiom used by apply_asset_change/
-- swap/move (which persist a TS-precomputed absolute value with no
-- server-side re-derivation) in one deliberate way: these three RPCs
-- compute each asset's post-write quantity/cost_basis themselves, as a
-- plain delta against the row they just took SELECT ... FOR UPDATE on.
-- This is not the RPC "deriving business math" in the sense docs/16 warns
-- against (no derived state is stored outside this single write, no rows
-- are generated as a side effect) — it structurally removes the
-- lost-update window a TS-precomputed-absolute-plus-compare-and-swap
-- design would otherwise leave open between TS's read and the lock being
-- acquired, and avoids needing a synthetic "expected prior value" for the
-- one write (the auto-compound re-lock) that has no such prior read to
-- compare against in the first place.
--
-- Every write to an asset row here is preceded, unconditionally, by
-- _assert_can_mutate_asset + _assert_can_mutate_investment_account on that
-- asset/account (mirroring apply_asset_swap/apply_asset_move's symmetric
-- treatment) and by SELECT ... FOR UPDATE. created_by/updated_by on every
-- row this module writes is always auth.uid() itself, never trusted from a
-- client-supplied JSONB field.
-- See docs/16-investments-module-design.md §15 (Dual Investments).
-- ═══════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public.apply_dual_investment_open(
  p_source JSONB,
  p_contract JSONB
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_is_admin BOOLEAN;
  v_source_id UUID := (p_source->>'id')::uuid;
  v_account_id UUID := (p_contract->>'account_id')::uuid;
  v_source_row RECORD;
  v_principal_qty NUMERIC := (p_contract->>'principal_quantity')::numeric;
  v_principal_cost_ars NUMERIC := COALESCE((p_contract->>'principal_cost_basis_ars')::numeric, 0);
  v_principal_cost_usd NUMERIC := COALESCE((p_contract->>'principal_cost_basis_usd')::numeric, 0);
  v_new_quantity NUMERIC;
  v_id UUID;
BEGIN
  v_is_admin := public._assert_investment_rpc_actor(v_actor);
  PERFORM public._assert_can_mutate_asset(v_source_id, v_is_admin);
  PERFORM public._assert_can_mutate_investment_account(v_account_id, v_is_admin);

  SELECT quantity, cost_basis_ars, cost_basis_usd INTO v_source_row
  FROM public.assets WHERE id = v_source_id FOR UPDATE;

  IF v_source_row.quantity IS NULL OR v_principal_qty > v_source_row.quantity THEN
    RAISE EXCEPTION 'No hay suficiente cantidad disponible en el activo';
  END IF;

  v_new_quantity := v_source_row.quantity - v_principal_qty;

  UPDATE public.assets SET
    quantity = v_new_quantity,
    cost_basis_ars = v_source_row.cost_basis_ars - v_principal_cost_ars,
    cost_basis_usd = v_source_row.cost_basis_usd - v_principal_cost_usd,
    status = CASE WHEN v_new_quantity <= 0 THEN 'closed' ELSE 'open' END,
    closed_at = CASE WHEN v_new_quantity <= 0 THEN CURRENT_DATE ELSE NULL END,
    updated_by = v_actor,
    updated_at = NOW()
  WHERE id = v_source_id;

  INSERT INTO public.dual_investments (
    account_id, source_asset_id, direction, principal_quantity,
    principal_cost_basis_ars, principal_cost_basis_usd, strike_price, apy,
    counter_coin_id, counter_ticker, counter_name, subscribed_at, settlement_date,
    notes, created_by, updated_by
  ) VALUES (
    v_account_id,
    v_source_id,
    p_contract->>'direction',
    v_principal_qty,
    v_principal_cost_ars,
    v_principal_cost_usd,
    (p_contract->>'strike_price')::numeric,
    (p_contract->>'apy')::numeric,
    NULLIF(p_contract->>'counter_coin_id', ''),
    NULLIF(p_contract->>'counter_ticker', ''),
    NULLIF(p_contract->>'counter_name', ''),
    COALESCE((p_contract->>'subscribed_at')::date, CURRENT_DATE),
    (p_contract->>'settlement_date')::date,
    NULLIF(p_contract->>'notes', ''),
    v_actor,
    v_actor
  )
  RETURNING id INTO v_id;

  INSERT INTO public.investment_movements (
    account_id, type, asset_id, dual_investment_id, amount_ars, amount_usd,
    quantity_delta, movement_date, occurred_at, notes, created_by
  ) VALUES (
    v_account_id,
    'dual_lock',
    v_source_id,
    v_id,
    0, 0,
    -v_principal_qty,
    COALESCE((p_contract->>'subscribed_at')::date, CURRENT_DATE),
    NOW(),
    NULLIF(p_contract->>'notes', ''),
    v_actor
  );

  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.apply_dual_investment_settle(
  p_settlement JSONB,
  p_next JSONB DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_is_admin BOOLEAN;
  v_di_id UUID := (p_settlement->>'id')::uuid;
  v_di RECORD;
  v_target JSONB := p_settlement->'settled_asset';
  v_target_account_id UUID := (v_target->>'account_id')::uuid;
  v_settled_id UUID;
  v_settled_row RECORD;
  v_settled_quantity NUMERIC := (p_settlement->>'settled_quantity')::numeric;
  v_settled_at DATE := COALESCE((p_settlement->>'settled_at')::date, CURRENT_DATE);
  v_settled_new_quantity NUMERIC;
  v_settled_new_cost_ars NUMERIC;
  v_settled_new_cost_usd NUMERIC;
  v_next_direction VARCHAR(10);
  v_next_coin_id VARCHAR(80);
  v_next_ticker VARCHAR(30);
  v_next_name VARCHAR(120);
  v_relock_new_quantity NUMERIC;
  v_next_id UUID;
BEGIN
  v_is_admin := public._assert_investment_rpc_actor(v_actor);

  -- Atomic guarded transition: mutually exclusive with cancel and with a
  -- double-submit of settle itself, at the DB level. 'settling' is
  -- transient — this whole function is one transaction, so no external
  -- reader ever observes it; it is finalized to 'settled' before commit.
  UPDATE public.dual_investments
  SET status = 'settling', updated_by = v_actor, updated_at = NOW()
  WHERE id = v_di_id AND status = 'pending'
  RETURNING * INTO v_di;

  IF v_di.id IS NULL THEN
    RAISE EXCEPTION 'La inversión dual ya fue liquidada o cancelada';
  END IF;

  -- Authorization gate tied to the contract's own source asset/account —
  -- this RPC never writes back to the source asset, but the caller must
  -- still be able to mutate the contract they're settling.
  PERFORM public._assert_can_mutate_asset(v_di.source_asset_id, v_is_admin);
  PERFORM public._assert_can_mutate_investment_account(v_di.account_id, v_is_admin);
  PERFORM public._assert_can_mutate_investment_account(v_target_account_id, v_is_admin);

  IF (v_target->>'id') IS NOT NULL THEN
    v_settled_id := (v_target->>'id')::uuid;
    PERFORM public._assert_can_mutate_asset(v_settled_id, v_is_admin);

    SELECT quantity, cost_basis_ars, cost_basis_usd INTO v_settled_row
    FROM public.assets WHERE id = v_settled_id FOR UPDATE;

    v_settled_new_quantity := COALESCE(v_settled_row.quantity, 0) + v_settled_quantity;
    v_settled_new_cost_ars := COALESCE(v_settled_row.cost_basis_ars, 0) + v_di.principal_cost_basis_ars;
    v_settled_new_cost_usd := COALESCE(v_settled_row.cost_basis_usd, 0) + v_di.principal_cost_basis_usd;

    UPDATE public.assets SET
      quantity = v_settled_new_quantity,
      cost_basis_ars = v_settled_new_cost_ars,
      cost_basis_usd = v_settled_new_cost_usd,
      status = 'open',
      closed_at = NULL,
      updated_by = v_actor,
      updated_at = NOW()
    WHERE id = v_settled_id;
  ELSE
    v_settled_new_quantity := v_settled_quantity;
    v_settled_new_cost_ars := v_di.principal_cost_basis_ars;
    v_settled_new_cost_usd := v_di.principal_cost_basis_usd;

    INSERT INTO public.assets (
      account_id, type, name, ticker, coin_id, quantity,
      cost_basis_ars, cost_basis_usd, status, opened_at, created_by, updated_by
    ) VALUES (
      v_target_account_id,
      COALESCE(v_target->>'type', 'crypto'),
      v_target->>'name',
      NULLIF(v_target->>'ticker', ''),
      NULLIF(v_target->>'coin_id', ''),
      v_settled_new_quantity,
      v_settled_new_cost_ars,
      v_settled_new_cost_usd,
      'open',
      v_settled_at,
      v_actor,
      v_actor
    )
    RETURNING id INTO v_settled_id;
  END IF;

  UPDATE public.dual_investments SET
    status = 'settled',
    exercised = (p_settlement->>'exercised')::boolean,
    settled_asset_id = v_settled_id,
    settled_quantity = v_settled_quantity,
    settled_at = v_settled_at,
    notes = COALESCE(NULLIF(p_settlement->>'notes', ''), notes),
    updated_by = v_actor,
    updated_at = NOW()
  WHERE id = v_di_id;

  INSERT INTO public.investment_movements (
    account_id, type, asset_id, dual_investment_id, amount_ars, amount_usd,
    quantity_delta, movement_date, occurred_at, notes, created_by
  ) VALUES (
    v_di.account_id,
    'dual_settle',
    v_settled_id,
    v_di_id,
    0, 0,
    v_settled_quantity,
    v_settled_at,
    NOW(),
    NULLIF(p_settlement->>'notes', ''),
    v_actor
  );

  -- Auto-compound: re-lock the just-settled proceeds into a new cycle, same
  -- transaction, same pair only. Uses only values already known inside this
  -- call (v_di's own principal_cost_basis, v_settled_new_quantity this call
  -- just wrote) — never an independent re-read, since the settled asset has
  -- been under continuous FOR UPDATE lock since the merge/create above.
  IF p_next IS NOT NULL AND p_next <> 'null'::jsonb THEN
    IF (p_settlement->>'exercised')::boolean THEN
      v_next_direction := CASE WHEN v_di.direction = 'sell_high' THEN 'buy_low' ELSE 'sell_high' END;
      SELECT coin_id, ticker, name INTO v_next_coin_id, v_next_ticker, v_next_name
      FROM public.assets WHERE id = v_di.source_asset_id;
    ELSE
      v_next_direction := v_di.direction;
      v_next_coin_id := v_di.counter_coin_id;
      v_next_ticker := v_di.counter_ticker;
      v_next_name := v_di.counter_name;
    END IF;

    v_relock_new_quantity := v_settled_new_quantity - v_settled_quantity;

    UPDATE public.assets SET
      quantity = v_relock_new_quantity,
      cost_basis_ars = v_settled_new_cost_ars - v_di.principal_cost_basis_ars,
      cost_basis_usd = v_settled_new_cost_usd - v_di.principal_cost_basis_usd,
      status = CASE WHEN v_relock_new_quantity <= 0 THEN 'closed' ELSE 'open' END,
      closed_at = CASE WHEN v_relock_new_quantity <= 0 THEN v_settled_at ELSE NULL END,
      updated_by = v_actor,
      updated_at = NOW()
    WHERE id = v_settled_id;

    INSERT INTO public.dual_investments (
      account_id, source_asset_id, direction, principal_quantity,
      principal_cost_basis_ars, principal_cost_basis_usd, strike_price, apy,
      counter_coin_id, counter_ticker, counter_name, subscribed_at, settlement_date,
      rolled_from_id, notes, created_by, updated_by
    ) VALUES (
      v_target_account_id,
      v_settled_id,
      v_next_direction,
      v_settled_quantity,
      v_di.principal_cost_basis_ars,
      v_di.principal_cost_basis_usd,
      (p_next->>'strike_price')::numeric,
      (p_next->>'apy')::numeric,
      v_next_coin_id,
      v_next_ticker,
      v_next_name,
      v_settled_at,
      (p_next->>'settlement_date')::date,
      v_di_id,
      NULLIF(p_next->>'notes', ''),
      v_actor,
      v_actor
    )
    RETURNING id INTO v_next_id;

    INSERT INTO public.investment_movements (
      account_id, type, asset_id, dual_investment_id, amount_ars, amount_usd,
      quantity_delta, movement_date, occurred_at, notes, created_by
    ) VALUES (
      v_target_account_id,
      'dual_lock',
      v_settled_id,
      v_next_id,
      0, 0,
      -v_settled_quantity,
      v_settled_at,
      NOW(),
      NULLIF(p_next->>'notes', ''),
      v_actor
    );
  END IF;

  RETURN v_di_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.apply_dual_investment_cancel(
  p_cancel JSONB
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_is_admin BOOLEAN;
  v_di_id UUID := (p_cancel->>'id')::uuid;
  v_di RECORD;
  v_source_row RECORD;
  v_new_quantity NUMERIC;
BEGIN
  v_is_admin := public._assert_investment_rpc_actor(v_actor);

  UPDATE public.dual_investments
  SET status = 'cancelled', updated_by = v_actor, updated_at = NOW()
  WHERE id = v_di_id AND status = 'pending'
  RETURNING * INTO v_di;

  IF v_di.id IS NULL THEN
    RAISE EXCEPTION 'La inversión dual ya fue liquidada o cancelada';
  END IF;

  PERFORM public._assert_can_mutate_asset(v_di.source_asset_id, v_is_admin);
  PERFORM public._assert_can_mutate_investment_account(v_di.account_id, v_is_admin);

  SELECT quantity, cost_basis_ars, cost_basis_usd INTO v_source_row
  FROM public.assets WHERE id = v_di.source_asset_id FOR UPDATE;

  v_new_quantity := COALESCE(v_source_row.quantity, 0) + v_di.principal_quantity;

  -- First "reopen a closed asset" path in the codebase: unconditionally
  -- recompute status from the restored quantity rather than preserving
  -- whatever it was (a 100%-locked source asset is 'closed' until this
  -- restore brings its quantity back above zero).
  UPDATE public.assets SET
    quantity = v_new_quantity,
    cost_basis_ars = COALESCE(v_source_row.cost_basis_ars, 0) + v_di.principal_cost_basis_ars,
    cost_basis_usd = COALESCE(v_source_row.cost_basis_usd, 0) + v_di.principal_cost_basis_usd,
    status = CASE WHEN v_new_quantity > 0 THEN 'open' ELSE status END,
    closed_at = CASE WHEN v_new_quantity > 0 THEN NULL ELSE closed_at END,
    updated_by = v_actor,
    updated_at = NOW()
  WHERE id = v_di.source_asset_id;

  RETURN v_di_id;
END;
$$;

REVOKE ALL ON FUNCTION public.apply_dual_investment_open(JSONB, JSONB) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.apply_dual_investment_settle(JSONB, JSONB) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.apply_dual_investment_cancel(JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.apply_dual_investment_open(JSONB, JSONB) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.apply_dual_investment_settle(JSONB, JSONB) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.apply_dual_investment_cancel(JSONB) TO authenticated, service_role;
