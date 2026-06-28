SET client_encoding = 'UTF8';

-- ═══════════════════════════════════════════════════════════════════
-- Investments module rework — Phase 2
-- Adds the `move` movement type and two atomic RPCs:
--   * apply_asset_swap  — asset → asset within one cartera (USDT → BTC)
--   * apply_asset_move   — same asset across carteras (USDT Binance → Nexo)
-- Conversions (ARS↔USD) are single-row inserts handled in the server action.
-- Plain SECURITY DEFINER functions, no triggers.
-- See docs/16-investments-module-design.md §4.2, §6.3.
-- ═══════════════════════════════════════════════════════════════════

ALTER TABLE public.investment_movements
  DROP CONSTRAINT IF EXISTS investment_movements_type_check;
ALTER TABLE public.investment_movements
  ADD CONSTRAINT investment_movements_type_check
  CHECK (type IN ('opening', 'conversion', 'buy', 'sell', 'swap', 'move', 'valuation'));

-- Inserta o actualiza el activo "destino" a su estado absoluto y devuelve su id.
CREATE OR REPLACE FUNCTION public._upsert_target_asset(p_to JSONB)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id UUID;
BEGIN
  IF (p_to->>'id') IS NULL THEN
    INSERT INTO public.assets (
      account_id, type, name, ticker, coin_id, quantity,
      cost_basis_ars, cost_basis_usd, current_unit_price_ars, current_unit_price_usd,
      cedear_ratio, status, notes, opened_at, created_by, updated_by
    ) VALUES (
      (p_to->>'account_id')::uuid,
      p_to->>'type',
      p_to->>'name',
      NULLIF(p_to->>'ticker', ''),
      NULLIF(p_to->>'coin_id', ''),
      (p_to->>'quantity')::numeric,
      COALESCE((p_to->>'cost_basis_ars')::numeric, 0),
      COALESCE((p_to->>'cost_basis_usd')::numeric, 0),
      (p_to->>'current_unit_price_ars')::numeric,
      (p_to->>'current_unit_price_usd')::numeric,
      (p_to->>'cedear_ratio')::numeric,
      'open',
      NULLIF(p_to->>'notes', ''),
      COALESCE((p_to->>'opened_at')::date, CURRENT_DATE),
      (p_to->>'created_by')::uuid,
      (p_to->>'created_by')::uuid
    )
    RETURNING id INTO v_id;
  ELSE
    v_id := (p_to->>'id')::uuid;
    UPDATE public.assets SET
      quantity       = COALESCE((p_to->>'quantity')::numeric, quantity),
      cost_basis_ars = COALESCE((p_to->>'cost_basis_ars')::numeric, cost_basis_ars),
      cost_basis_usd = COALESCE((p_to->>'cost_basis_usd')::numeric, cost_basis_usd),
      updated_by     = (p_to->>'updated_by')::uuid,
      updated_at     = NOW()
    WHERE id = v_id;
  END IF;
  RETURN v_id;
END;
$$;

-- Reduce/cierra el activo "origen" a su estado absoluto.
CREATE OR REPLACE FUNCTION public._reduce_source_asset(p_from JSONB)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.assets SET
    quantity       = (p_from->>'quantity')::numeric,
    cost_basis_ars = (p_from->>'cost_basis_ars')::numeric,
    cost_basis_usd = (p_from->>'cost_basis_usd')::numeric,
    status         = COALESCE(p_from->>'status', status),
    closed_at      = CASE
                       WHEN (p_from->>'status') = 'closed' THEN COALESCE((p_from->>'closed_at')::date, CURRENT_DATE)
                       WHEN (p_from->>'status') = 'open' THEN NULL
                       ELSE closed_at
                     END,
    updated_by     = (p_from->>'updated_by')::uuid,
    updated_at     = NOW()
  WHERE id = (p_from->>'id')::uuid;
END;
$$;

-- Swap dentro de una cartera: activo A → activo B (cash ≈ 0).
CREATE OR REPLACE FUNCTION public.apply_asset_swap(
  p_from JSONB,
  p_to JSONB,
  p_movement JSONB
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_to_id UUID;
  v_is_admin BOOLEAN;
BEGIN
  v_is_admin := public._assert_investment_rpc_actor((p_movement->>'created_by')::uuid);
  PERFORM public._assert_can_mutate_asset((p_from->>'id')::uuid, v_is_admin);
  PERFORM public._assert_can_mutate_investment_account((p_from->>'account_id')::uuid, v_is_admin);
  IF (p_to->>'id') IS NULL THEN
    PERFORM public._assert_can_mutate_investment_account((p_to->>'account_id')::uuid, v_is_admin);
  ELSE
    PERFORM public._assert_can_mutate_asset((p_to->>'id')::uuid, v_is_admin);
  END IF;

  PERFORM public._reduce_source_asset(p_from);
  v_to_id := public._upsert_target_asset(p_to);

  INSERT INTO public.investment_movements (
    account_id, type, asset_id, counter_asset_id, amount_ars, amount_usd,
    quantity_delta, counter_quantity_delta, movement_date, occurred_at, notes, created_by
  ) VALUES (
    (p_movement->>'account_id')::uuid,
    'swap',
    (p_from->>'id')::uuid,
    v_to_id,
    0, 0,
    (p_movement->>'quantity_delta')::numeric,
    (p_movement->>'counter_quantity_delta')::numeric,
    COALESCE((p_movement->>'movement_date')::date, CURRENT_DATE),
    NOW(),
    NULLIF(p_movement->>'notes', ''),
    (p_movement->>'created_by')::uuid
  );

  RETURN v_to_id;
END;
$$;

-- Mover un activo entre carteras: misma posición, distinta cuenta (cash = 0).
-- Genera dos filas `move` enlazadas por group_id.
CREATE OR REPLACE FUNCTION public.apply_asset_move(
  p_from JSONB,
  p_to JSONB,
  p_move JSONB
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_to_id UUID;
  v_group UUID := gen_random_uuid();
  v_qty NUMERIC := (p_move->>'quantity')::numeric;
  v_date DATE := COALESCE((p_move->>'movement_date')::date, CURRENT_DATE);
  v_by UUID := (p_move->>'created_by')::uuid;
  v_notes TEXT := NULLIF(p_move->>'notes', '');
  v_is_admin BOOLEAN;
BEGIN
  v_is_admin := public._assert_investment_rpc_actor(v_by);
  PERFORM public._assert_can_mutate_asset((p_from->>'id')::uuid, v_is_admin);
  PERFORM public._assert_can_mutate_investment_account((p_from->>'account_id')::uuid, v_is_admin);
  PERFORM public._assert_can_mutate_investment_account((p_to->>'account_id')::uuid, v_is_admin);
  IF (p_to->>'id') IS NOT NULL THEN
    PERFORM public._assert_can_mutate_asset((p_to->>'id')::uuid, v_is_admin);
  END IF;

  PERFORM public._reduce_source_asset(p_from);
  v_to_id := public._upsert_target_asset(p_to);

  INSERT INTO public.investment_movements (
    account_id, type, asset_id, amount_ars, amount_usd, quantity_delta, group_id, movement_date, occurred_at, notes, created_by
  ) VALUES
    ((p_from->>'account_id')::uuid, 'move', (p_from->>'id')::uuid, 0, 0, -v_qty, v_group, v_date, NOW(), v_notes, v_by),
    ((p_to->>'account_id')::uuid,   'move', v_to_id,                0, 0,  v_qty, v_group, v_date, NOW(), v_notes, v_by);

  RETURN v_to_id;
END;
$$;

REVOKE ALL ON FUNCTION public.apply_asset_swap(JSONB, JSONB, JSONB) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.apply_asset_move(JSONB, JSONB, JSONB) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._upsert_target_asset(JSONB) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._reduce_source_asset(JSONB) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._assert_investment_rpc_actor(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._assert_can_mutate_investment_account(UUID, BOOLEAN) FROM PUBLIC;
REVOKE ALL ON FUNCTION public._assert_can_mutate_asset(UUID, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.apply_asset_swap(JSONB, JSONB, JSONB) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.apply_asset_move(JSONB, JSONB, JSONB) TO authenticated, service_role;
