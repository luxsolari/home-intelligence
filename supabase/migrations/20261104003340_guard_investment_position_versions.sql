BEGIN;

ALTER TABLE public.assets ADD COLUMN position_version bigint NOT NULL DEFAULT 0;

-- A clock-independent revision also covers valuation edits and correction RPCs.
CREATE FUNCTION home_intelligence_private.bump_position_version() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  NEW.position_version := OLD.position_version + 1;
  NEW.updated_at := clock_timestamp();
  RETURN NEW;
END;
$$;
ALTER FUNCTION home_intelligence_private.bump_position_version() OWNER TO postgres;
REVOKE ALL ON FUNCTION home_intelligence_private.bump_position_version() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER bump_position_version BEFORE UPDATE ON public.assets
FOR EACH ROW EXECUTE FUNCTION home_intelligence_private.bump_position_version();

CREATE FUNCTION home_intelligence_private.lock_position_versions(p_positions jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  item jsonb;
  asset_id uuid;
  account_id uuid;
  actual_version bigint;
  is_admin boolean;
BEGIN
  is_admin := public._assert_investment_rpc_actor(auth.uid());
  IF (SELECT count(*) <> count(DISTINCT value->>'id')
      FROM jsonb_array_elements(p_positions) WHERE value->>'id' IS NOT NULL) THEN
    RAISE EXCEPTION 'El origen y el destino deben ser posiciones distintas' USING ERRCODE = '23514';
  END IF;

  -- All participants take position locks in UUID order, including reverse moves.
  FOR item IN SELECT value FROM jsonb_array_elements(p_positions)
    WHERE value->>'id' IS NOT NULL ORDER BY (value->>'id')::uuid
  LOOP
    asset_id := (item->>'id')::uuid;
    account_id := public._assert_can_mutate_asset(asset_id, is_admin);
    PERFORM public._assert_can_mutate_investment_account(account_id, is_admin);
    SELECT position_version INTO actual_version FROM public.assets WHERE id = asset_id FOR UPDATE;
    IF NOT FOUND OR item->>'expected_position_version' IS NULL
      OR actual_version IS DISTINCT FROM (item->>'expected_position_version')::bigint THEN
      RAISE EXCEPTION 'La posición cambió mientras registrabas la operación. Actualizá los saldos y revisá los importes antes de volver a guardar.'
        USING ERRCODE = '40001';
    END IF;
  END LOOP;
END;
$$;
ALTER FUNCTION home_intelligence_private.lock_position_versions(jsonb) OWNER TO postgres;
REVOKE ALL ON FUNCTION home_intelligence_private.lock_position_versions(jsonb) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION "public"."apply_asset_change"("p_asset" "jsonb", "p_movement" "jsonb") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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
    PERFORM home_intelligence_private.lock_position_versions(jsonb_build_array(p_asset));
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
      category_id, movement_date, occurred_at, notes, created_by
    ) VALUES (
      (p_movement->>'account_id')::uuid,
      p_movement->>'type',
      v_id,
      COALESCE((p_movement->>'amount_ars')::numeric, 0),
      COALESCE((p_movement->>'amount_usd')::numeric, 0),
      (p_movement->>'quantity_delta')::numeric,
      (p_movement->>'cost_basis_removed_ars')::numeric,
      (p_movement->>'cost_basis_removed_usd')::numeric,
      (p_movement->>'category_id')::uuid,
      COALESCE((p_movement->>'movement_date')::date, CURRENT_DATE),
      COALESCE((p_movement->>'occurred_at')::timestamptz, NOW()),
      NULLIF(p_movement->>'notes', ''),
      (p_movement->>'created_by')::uuid
    );
  END IF;

  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION "public"."apply_asset_move"("p_from" "jsonb", "p_to" "jsonb", "p_move" "jsonb") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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

  PERFORM home_intelligence_private.lock_position_versions(jsonb_build_array(p_from, p_to));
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

CREATE OR REPLACE FUNCTION "public"."apply_asset_swap"("p_from" "jsonb", "p_to" "jsonb", "p_movement" "jsonb") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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

  PERFORM home_intelligence_private.lock_position_versions(jsonb_build_array(p_from, p_to));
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

CREATE OR REPLACE FUNCTION "public"."apply_dual_investment_open"("p_source" "jsonb", "p_contract" "jsonb") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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

  PERFORM home_intelligence_private.lock_position_versions(jsonb_build_array(p_source));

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

COMMIT;
