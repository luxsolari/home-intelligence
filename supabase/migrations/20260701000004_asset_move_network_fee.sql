SET client_encoding = 'UTF8';

-- ═══════════════════════════════════════════════════════════════════
-- Investments module — network fee on cross-cartera crypto moves.
-- Real crypto withdrawals (e.g. USDT via BSC network) deduct a network fee,
-- so the destination cartera receives less than what left the source. Widen
-- apply_asset_move() to accept independent quantity_from/quantity_to instead
-- of a single shared quantity for both legs. Plain CREATE OR REPLACE, no
-- schema change, no triggers.
-- See docs/16-investments-module-design.md.
-- ═══════════════════════════════════════════════════════════════════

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
  v_qty_from NUMERIC := (p_move->>'quantity_from')::numeric;
  v_qty_to NUMERIC := COALESCE((p_move->>'quantity_to')::numeric, (p_move->>'quantity_from')::numeric);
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
    ((p_from->>'account_id')::uuid, 'move', (p_from->>'id')::uuid, 0, 0, -v_qty_from, v_group, v_date, NOW(), v_notes, v_by),
    ((p_to->>'account_id')::uuid,   'move', v_to_id,                0, 0,  v_qty_to,   v_group, v_date, NOW(), v_notes, v_by);

  RETURN v_to_id;
END;
$$;

REVOKE ALL ON FUNCTION public.apply_asset_move(JSONB, JSONB, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.apply_asset_move(JSONB, JSONB, JSONB) TO authenticated, service_role;
