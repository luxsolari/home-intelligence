SET client_encoding = 'UTF8';

-- ═══════════════════════════════════════════════════════════════════
-- Investments module rework — Phase 1, migration 5/5
-- Atomic RPC for compound asset operations. Plain SECURITY DEFINER
-- function (NOT a trigger): persists an asset insert/update AND its
-- movement row in one transaction so a partial failure cannot orphan a
-- row. All business validation lives in the server action.
-- See docs/16-investments-module-design.md §6.4.
-- ═══════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public._assert_investment_rpc_actor(p_actor UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user UUID := auth.uid();
  v_is_admin BOOLEAN;
BEGIN
  IF v_user IS NULL OR p_actor IS DISTINCT FROM v_user THEN
    RAISE EXCEPTION 'No autorizado';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.profiles WHERE id = v_user AND role = 'admin'
  ) INTO v_is_admin;
  RETURN v_is_admin;
END;
$$;

CREATE OR REPLACE FUNCTION public._assert_can_mutate_investment_account(
  p_account_id UUID,
  p_is_admin BOOLEAN
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_type TEXT;
  v_created_by UUID;
BEGIN
  SELECT type, created_by INTO v_type, v_created_by
  FROM public.accounts
  WHERE id = p_account_id;

  IF v_type IS DISTINCT FROM 'investment' THEN
    RAISE EXCEPTION 'Cartera de inversión no encontrada';
  END IF;

  IF NOT p_is_admin
    AND v_created_by IS DISTINCT FROM auth.uid()
    AND p_account_id IS DISTINCT FROM '00000000-0000-0000-0000-000000000099'::uuid THEN
    RAISE EXCEPTION 'No autorizado para operar esta cartera';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public._assert_can_mutate_asset(
  p_asset_id UUID,
  p_is_admin BOOLEAN
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_account_id UUID;
  v_created_by UUID;
BEGIN
  SELECT account_id, created_by INTO v_account_id, v_created_by
  FROM public.assets
  WHERE id = p_asset_id;

  IF v_account_id IS NULL THEN
    RAISE EXCEPTION 'Activo no encontrado';
  END IF;
  IF NOT p_is_admin AND v_created_by IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'No autorizado para operar este activo';
  END IF;
  RETURN v_account_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.apply_asset_change(
  p_asset JSONB,
  p_movement JSONB
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id UUID;
  v_is_admin BOOLEAN;
  v_account_id UUID;
BEGIN
  v_is_admin := public._assert_investment_rpc_actor(
    COALESCE(
      (p_asset->>'created_by')::uuid,
      (p_asset->>'updated_by')::uuid,
      (p_movement->>'created_by')::uuid
    )
  );

  IF (p_asset->>'id') IS NULL THEN
    v_account_id := (p_asset->>'account_id')::uuid;
    PERFORM public._assert_can_mutate_investment_account(v_account_id, v_is_admin);
    -- Create a new position.
    INSERT INTO public.assets (
      account_id, type, name, ticker, coin_id, quantity,
      cost_basis_ars, cost_basis_usd, stated_value_ars, stated_value_usd,
      current_unit_price_ars, current_unit_price_usd, cedear_ratio,
      metadata, status, notes, opened_at, created_by, updated_by
    ) VALUES (
      (p_asset->>'account_id')::uuid,
      p_asset->>'type',
      p_asset->>'name',
      NULLIF(p_asset->>'ticker', ''),
      NULLIF(p_asset->>'coin_id', ''),
      (p_asset->>'quantity')::numeric,
      COALESCE((p_asset->>'cost_basis_ars')::numeric, 0),
      COALESCE((p_asset->>'cost_basis_usd')::numeric, 0),
      (p_asset->>'stated_value_ars')::numeric,
      (p_asset->>'stated_value_usd')::numeric,
      (p_asset->>'current_unit_price_ars')::numeric,
      (p_asset->>'current_unit_price_usd')::numeric,
      (p_asset->>'cedear_ratio')::numeric,
      CASE WHEN p_asset ? 'metadata' THEN p_asset->'metadata' ELSE NULL END,
      COALESCE(p_asset->>'status', 'open'),
      NULLIF(p_asset->>'notes', ''),
      COALESCE((p_asset->>'opened_at')::date, CURRENT_DATE),
      (p_asset->>'created_by')::uuid,
      (p_asset->>'created_by')::uuid
    )
    RETURNING id INTO v_id;
  ELSE
    -- Update an existing position to the new absolute state computed by the action.
    v_id := (p_asset->>'id')::uuid;
    v_account_id := public._assert_can_mutate_asset(v_id, v_is_admin);
    PERFORM public._assert_can_mutate_investment_account(v_account_id, v_is_admin);
    UPDATE public.assets SET
      quantity               = COALESCE((p_asset->>'quantity')::numeric, quantity),
      cost_basis_ars         = COALESCE((p_asset->>'cost_basis_ars')::numeric, cost_basis_ars),
      cost_basis_usd         = COALESCE((p_asset->>'cost_basis_usd')::numeric, cost_basis_usd),
      current_unit_price_ars = COALESCE((p_asset->>'current_unit_price_ars')::numeric, current_unit_price_ars),
      current_unit_price_usd = COALESCE((p_asset->>'current_unit_price_usd')::numeric, current_unit_price_usd),
      stated_value_ars       = COALESCE((p_asset->>'stated_value_ars')::numeric, stated_value_ars),
      stated_value_usd       = COALESCE((p_asset->>'stated_value_usd')::numeric, stated_value_usd),
      status                 = COALESCE(p_asset->>'status', status),
      closed_at              = CASE
                                 WHEN (p_asset->>'status') = 'closed'
                                   THEN COALESCE((p_asset->>'closed_at')::date, CURRENT_DATE)
                                 WHEN (p_asset->>'status') = 'open' THEN NULL
                                 ELSE closed_at
                               END,
      notes                  = COALESCE(NULLIF(p_asset->>'notes', ''), notes),
      updated_by             = (p_asset->>'updated_by')::uuid,
      updated_at             = NOW()
    WHERE id = v_id;
  END IF;

  IF p_movement IS NOT NULL AND p_movement <> 'null'::jsonb THEN
    IF (p_movement->>'created_by')::uuid IS DISTINCT FROM auth.uid() THEN
      RAISE EXCEPTION 'No autorizado';
    END IF;
    PERFORM public._assert_can_mutate_investment_account((p_movement->>'account_id')::uuid, v_is_admin);
    INSERT INTO public.investment_movements (
      account_id, type, asset_id, amount_ars, amount_usd,
      quantity_delta, cost_basis_removed_ars, cost_basis_removed_usd,
      movement_date, occurred_at, notes, created_by
    ) VALUES (
      (p_movement->>'account_id')::uuid,
      p_movement->>'type',
      v_id,
      COALESCE((p_movement->>'amount_ars')::numeric, 0),
      COALESCE((p_movement->>'amount_usd')::numeric, 0),
      (p_movement->>'quantity_delta')::numeric,
      (p_movement->>'cost_basis_removed_ars')::numeric,
      (p_movement->>'cost_basis_removed_usd')::numeric,
      COALESCE((p_movement->>'movement_date')::date, CURRENT_DATE),
      COALESCE((p_movement->>'occurred_at')::timestamptz, NOW()),
      NULLIF(p_movement->>'notes', ''),
      (p_movement->>'created_by')::uuid
    );
  END IF;

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.apply_asset_change(JSONB, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.apply_asset_change(JSONB, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.apply_asset_change(JSONB, JSONB) TO service_role;
