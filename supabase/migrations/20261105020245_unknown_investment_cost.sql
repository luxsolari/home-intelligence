BEGIN;

ALTER TABLE public.assets ADD COLUMN cost_basis_known boolean NOT NULL DEFAULT true;
ALTER TABLE public.investment_movements ADD COLUMN cost_basis_known boolean NOT NULL DEFAULT true;
ALTER TABLE public.dual_investments ADD COLUMN cost_basis_known boolean NOT NULL DEFAULT true;
ALTER TABLE public.investment_valuation_snapshots ADD COLUMN cost_basis_known boolean NOT NULL DEFAULT true;
ALTER TABLE public.investment_valuation_snapshots ADD COLUMN valuation_complete boolean NOT NULL DEFAULT true;

-- Keep missing purchase history distinct from a genuinely zero-cost reward.
CREATE FUNCTION home_intelligence_private.stamp_movement_cost_knowledge() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF NEW.asset_id IS NOT NULL AND NEW.type IN ('sell','expense','fee','swap') THEN
    NEW.cost_basis_known := NEW.cost_basis_known AND coalesce((SELECT cost_basis_known FROM public.assets WHERE id=NEW.asset_id),true);
  ELSIF NEW.type='fee' AND NEW.operation_id IS NOT NULL THEN
    NEW.cost_basis_known := NEW.cost_basis_known AND coalesce((SELECT bool_and(cost_basis_known) FROM public.investment_movements WHERE operation_id=NEW.operation_id AND id<>NEW.id),true);
  END IF;
  RETURN NEW;
END;
$$;
ALTER FUNCTION home_intelligence_private.stamp_movement_cost_knowledge() OWNER TO postgres;
REVOKE ALL ON FUNCTION home_intelligence_private.stamp_movement_cost_knowledge() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER zz_stamp_cost_knowledge BEFORE INSERT OR UPDATE ON public.investment_movements
FOR EACH ROW EXECUTE FUNCTION home_intelligence_private.stamp_movement_cost_knowledge();

CREATE FUNCTION home_intelligence_private.stamp_dual_cost_knowledge() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  NEW.cost_basis_known := NEW.cost_basis_known AND coalesce((SELECT cost_basis_known FROM public.assets WHERE id=NEW.source_asset_id),true);
  RETURN NEW;
END;
$$;
ALTER FUNCTION home_intelligence_private.stamp_dual_cost_knowledge() OWNER TO postgres;
REVOKE ALL ON FUNCTION home_intelligence_private.stamp_dual_cost_knowledge() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER stamp_dual_cost_knowledge BEFORE INSERT ON public.dual_investments
FOR EACH ROW EXECUTE FUNCTION home_intelligence_private.stamp_dual_cost_knowledge();

CREATE OR REPLACE FUNCTION "public"."apply_asset_change"("p_asset" "jsonb", "p_movement" "jsonb") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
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
      cost_basis_ars, cost_basis_usd, cost_basis_known, stated_value_ars, stated_value_usd,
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
      COALESCE((p_asset->>'cost_basis_known')::boolean,true),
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
      cost_basis_known       = COALESCE((p_asset->>'cost_basis_known')::boolean,cost_basis_known),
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

CREATE OR REPLACE FUNCTION "public"."_upsert_target_asset"("p_to" "jsonb") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_id UUID;
BEGIN
  IF (p_to->>'id') IS NULL THEN
    INSERT INTO public.assets (
      account_id, type, name, ticker, coin_id, quantity,
      cost_basis_ars, cost_basis_usd, cost_basis_known, current_unit_price_ars, current_unit_price_usd,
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
      COALESCE((p_to->>'cost_basis_known')::boolean,true),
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
      cost_basis_known = cost_basis_known AND COALESCE((p_to->>'cost_basis_known')::boolean,true),
      updated_by     = (p_to->>'updated_by')::uuid,
      updated_at     = NOW()
    WHERE id = v_id;
  END IF;
  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION "public"."apply_asset_move"("p_from" "jsonb", "p_to" "jsonb", "p_move" "jsonb") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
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
  p_to := p_to || jsonb_build_object('cost_basis_known',(SELECT cost_basis_known FROM public.assets WHERE id=(p_from->>'id')::uuid));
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
    SET "search_path" TO ''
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
  p_to := p_to || jsonb_build_object('cost_basis_known',(SELECT cost_basis_known FROM public.assets WHERE id=(p_from->>'id')::uuid));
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

CREATE OR REPLACE FUNCTION "public"."apply_dual_investment_cancel"("p_cancel" "jsonb") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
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
    cost_basis_known = cost_basis_known AND v_di.cost_basis_known,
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

CREATE OR REPLACE FUNCTION "public"."apply_dual_investment_settle"("p_settlement" "jsonb", "p_next" "jsonb" DEFAULT NULL::"jsonb") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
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
      cost_basis_known = cost_basis_known AND v_di.cost_basis_known,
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
      cost_basis_ars, cost_basis_usd, cost_basis_known, status, opened_at, created_by, updated_by
    ) VALUES (
      v_target_account_id,
      COALESCE(v_target->>'type', 'crypto'),
      v_target->>'name',
      NULLIF(v_target->>'ticker', ''),
      NULLIF(v_target->>'coin_id', ''),
      v_settled_new_quantity,
      v_settled_new_cost_ars,
      v_settled_new_cost_usd,
      v_di.cost_basis_known,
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

CREATE OR REPLACE FUNCTION public.apply_investment_request(p_request_id uuid,p_intent jsonb,p_command text,p_args jsonb,p_reply jsonb DEFAULT '{"success":true}') RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  actor uuid := auth.uid(); is_admin boolean; receipt jsonb; result jsonb; value_id uuid;
  movement jsonb; transaction_data jsonb; account_id uuid; item uuid;
BEGIN
  is_admin := public._assert_investment_rpc_actor(actor);
  -- Serialize identical requests before any balance/version check. A rollback stores no receipt.
  PERFORM pg_advisory_xact_lock(hashtextextended('home-intelligence:request:'||actor::text||':'||p_request_id::text,0));
  receipt := public.get_investment_request(p_request_id,p_intent);
  IF receipt IS NOT NULL THEN
    IF (receipt#>>'{reply,canceled}')::boolean THEN RETURN receipt; END IF;
    IF NOT EXISTS (SELECT 1 FROM home_intelligence_private.investment_request_receipts WHERE actor_id=actor AND request_id=p_request_id AND command=p_command) THEN
      RAISE EXCEPTION 'La solicitud ya corresponde a otra operación' USING ERRCODE='23514';
    END IF;
    RETURN receipt;
  END IF;
  IF jsonb_typeof(p_args) IS DISTINCT FROM 'object' OR jsonb_typeof(p_reply) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Solicitud inválida'; END IF;
  p_reply := jsonb_build_object('success',true) || jsonb_strip_nulls(jsonb_build_object('amount',p_reply->'amount'));
  CASE p_command
    WHEN 'apply_asset_change' THEN result := to_jsonb(public.apply_asset_change(p_args->'p_asset',nullif(p_args->'p_movement','null'::jsonb)));
    WHEN 'apply_asset_swap' THEN result := to_jsonb(public.apply_asset_swap(p_args->'p_from',p_args->'p_to',nullif(p_args->'p_movement','null'::jsonb)));
    WHEN 'apply_asset_move' THEN result := to_jsonb(public.apply_asset_move(p_args->'p_from',p_args->'p_to',p_args->'p_move'));
    WHEN 'apply_investment_operation' THEN result := to_jsonb(public.apply_investment_operation(p_args->'p_operation',p_args->'p_fees',p_args->'p_cashback',p_args->'p_positions'));
    WHEN 'apply_dual_investment_open' THEN
      result := to_jsonb(public.apply_dual_investment_open(p_args->'p_source',p_args->'p_contract'));
      p_reply := p_reply || jsonb_build_object('data',jsonb_build_object('id',result));
    WHEN 'apply_dual_investment_settle' THEN PERFORM public.apply_dual_investment_settle(p_args->'p_settlement',nullif(p_args->'p_next','null'::jsonb));
    WHEN 'apply_dual_investment_cancel' THEN PERFORM public.apply_dual_investment_cancel(p_args->'p_cancel');
    WHEN 'cash' THEN
      movement := p_args->'movement'; account_id := (movement->>'account_id')::uuid;
      PERFORM public._assert_can_mutate_investment_account(account_id,is_admin);
      IF movement->>'type' NOT IN ('income','expense','conversion') OR movement->>'asset_id' IS NOT NULL THEN RAISE EXCEPTION 'Movimiento inválido'; END IF;
      INSERT INTO public.investment_movements(account_id,type,amount_ars,amount_usd,category_id,movement_date,notes,created_by)
      VALUES(account_id,movement->>'type',coalesce((movement->>'amount_ars')::numeric,0),coalesce((movement->>'amount_usd')::numeric,0),
        (movement->>'category_id')::uuid,(movement->>'movement_date')::date,movement->>'notes',actor) RETURNING id INTO value_id;
      result := to_jsonb(value_id);
    WHEN 'transfer' THEN
      transaction_data := p_args->'transaction';
      IF transaction_data->>'transaction_type' IS DISTINCT FROM 'transfer' OR coalesce((transaction_data->>'is_projected')::boolean,false)
        OR coalesce((transaction_data->>'is_account_opening_balance')::boolean,false) THEN RAISE EXCEPTION 'Transferencia inválida'; END IF;
      FOR item IN SELECT a.id FROM public.accounts a WHERE a.type='investment' AND a.id IN ((transaction_data->>'account_id')::uuid,(transaction_data->>'destination_account_id')::uuid)
      LOOP PERFORM public._assert_can_mutate_investment_account(item,is_admin); END LOOP;
      IF NOT FOUND THEN RAISE EXCEPTION 'Elegí una cartera de inversión'; END IF;
      INSERT INTO public.transactions(category_id,description,account_id,destination_account_id,amount_ars,amount_usd_oficial,amount_usd_crypto,
        transaction_type,is_balance_deducting,is_projected,transaction_date,month,year,notes,created_by,updated_by)
      VALUES((transaction_data->>'category_id')::uuid,transaction_data->>'description',(transaction_data->>'account_id')::uuid,(transaction_data->>'destination_account_id')::uuid,
        coalesce((transaction_data->>'amount_ars')::numeric,0),coalesce((transaction_data->>'amount_usd_oficial')::numeric,0),0,'transfer',false,false,
        (transaction_data->>'transaction_date')::date,extract(month FROM (transaction_data->>'transaction_date')::date),extract(year FROM (transaction_data->>'transaction_date')::date),transaction_data->>'notes',actor,actor)
      RETURNING id INTO value_id;
      result := to_jsonb(value_id);
    WHEN 'valuation' THEN
      movement := p_args->'asset';
      account_id := public._assert_can_mutate_asset((movement->>'id')::uuid,is_admin);
      PERFORM public._assert_can_mutate_investment_account(account_id,is_admin);
      IF movement ? 'cost_basis_known' THEN
        IF (movement->>'cost_basis_known')::boolean IS DISTINCT FROM true OR (movement->>'cost_basis_ars')::numeric IS NULL OR (movement->>'cost_basis_usd')::numeric IS NULL
          OR (movement->>'cost_basis_ars')::numeric<0 OR (movement->>'cost_basis_usd')::numeric<0
          OR (movement::text) ~* '"[[:space:]]*[+-]?(nan|inf(inity)?)[[:space:]]*"' THEN RAISE EXCEPTION 'Ingresá el costo de adquisición completo'; END IF;
        PERFORM home_intelligence_private.lock_position_versions(jsonb_build_array(movement));
        IF (SELECT cost_basis_known FROM public.assets WHERE id=(movement->>'id')::uuid) THEN RAISE EXCEPTION 'El costo ya está informado. Usá la corrección del historial para revisarlo.'; END IF;
      END IF;
      UPDATE public.assets SET cost_basis_known=coalesce((movement->>'cost_basis_known')::boolean,cost_basis_known),
        cost_basis_ars=coalesce((movement->>'cost_basis_ars')::numeric,cost_basis_ars),cost_basis_usd=coalesce((movement->>'cost_basis_usd')::numeric,cost_basis_usd),
        current_unit_price_ars=(movement->>'current_unit_price_ars')::numeric,current_unit_price_usd=(movement->>'current_unit_price_usd')::numeric,
        stated_value_ars=(movement->>'stated_value_ars')::numeric,stated_value_usd=(movement->>'stated_value_usd')::numeric,updated_by=actor WHERE id=(movement->>'id')::uuid;
      INSERT INTO public.investment_movements(account_id,type,asset_id,amount_ars,amount_usd,notes,created_by)
      VALUES(account_id,'valuation',(movement->>'id')::uuid,0,0,p_args->>'notes',actor);
    WHEN 'create_cartera' THEN
      IF coalesce(length(btrim(p_args->>'name')),0) NOT BETWEEN 1 AND 100 OR p_args->>'currency' NOT IN ('ARS','USD')
        OR (p_args->>'amountArs')::numeric<0 OR (p_args->>'amountUsd')::numeric<0 THEN RAISE EXCEPTION 'Datos de cartera inválidos'; END IF;
      INSERT INTO public.accounts(name,type,currency,initial_balance,initial_balance_date,impacts_balance,color,icon,is_active,notes,created_by,updated_by)
      VALUES(btrim(p_args->>'name'),'investment',p_args->>'currency',0,(p_args->>'date')::date,false,p_args->>'color','trending-up',true,p_args->>'notes',actor,actor) RETURNING id INTO value_id;
      IF (p_args->>'amountArs')::numeric<>0 OR (p_args->>'amountUsd')::numeric<>0 THEN
        INSERT INTO public.investment_movements(account_id,type,amount_ars,amount_usd,movement_date,created_by)
        VALUES(value_id,'opening',(p_args->>'amountArs')::numeric,(p_args->>'amountUsd')::numeric,(p_args->>'date')::date,actor);
      END IF;
      result := to_jsonb(value_id); p_reply := p_reply || jsonb_build_object('data',jsonb_build_object('id',value_id));
    ELSE RAISE EXCEPTION 'Operación no admitida' USING ERRCODE='23514';
  END CASE;
  p_reply := p_reply || '{"success":true}'::jsonb;
  INSERT INTO home_intelligence_private.investment_request_receipts(actor_id,request_id,fingerprint,command,result,reply)
  VALUES(actor,p_request_id,encode(sha256(convert_to(p_intent::text,'UTF8')),'hex'),p_command,result,p_reply);
  RETURN jsonb_build_object('result',result,'reply',p_reply);
END;
$$;

COMMIT;
