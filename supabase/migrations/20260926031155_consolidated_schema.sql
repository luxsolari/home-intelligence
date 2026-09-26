-- Consolidated schema generated from a clean replay of the first 103 migrations
-- through version 20260926031155. This is the current-state schema baseline.
-- Pair it with the following bootstrap_data migration: Supabase's
-- schema-only squash omits deterministic rows. Effective privileges are
-- corrected at the end of this baseline.
-- Earlier migration files remain in Git history; make future changes with new
-- timestamped migrations rather than editing this applied baseline.




SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;


CREATE EXTENSION IF NOT EXISTS "pg_net" WITH SCHEMA "extensions";






COMMENT ON SCHEMA "public" IS 'standard public schema';



CREATE EXTENSION IF NOT EXISTS "pg_graphql" WITH SCHEMA "graphql";






CREATE EXTENSION IF NOT EXISTS "pg_stat_statements" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "pgcrypto" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "supabase_vault" WITH SCHEMA "vault";






CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA "extensions";






CREATE TYPE "public"."currency_type" AS ENUM (
    'ARS',
    'USD'
);


ALTER TYPE "public"."currency_type" OWNER TO "postgres";


CREATE TYPE "public"."subscription_period" AS ENUM (
    'monthly',
    'annual'
);


ALTER TYPE "public"."subscription_period" OWNER TO "postgres";


CREATE TYPE "public"."transaction_type" AS ENUM (
    'expense',
    'income',
    'transfer'
);


ALTER TYPE "public"."transaction_type" OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."_assert_can_mutate_asset"("p_asset_id" "uuid", "p_is_admin" boolean) RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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


ALTER FUNCTION "public"."_assert_can_mutate_asset"("p_asset_id" "uuid", "p_is_admin" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."_assert_can_mutate_investment_account"("p_account_id" "uuid", "p_is_admin" boolean) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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


ALTER FUNCTION "public"."_assert_can_mutate_investment_account"("p_account_id" "uuid", "p_is_admin" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."_assert_investment_rpc_actor"("p_actor" "uuid") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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


ALTER FUNCTION "public"."_assert_investment_rpc_actor"("p_actor" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."_reduce_source_asset"("p_from" "jsonb") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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


ALTER FUNCTION "public"."_reduce_source_asset"("p_from" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."_upsert_target_asset"("p_to" "jsonb") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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


ALTER FUNCTION "public"."_upsert_target_asset"("p_to" "jsonb") OWNER TO "postgres";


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


ALTER FUNCTION "public"."apply_asset_change"("p_asset" "jsonb", "p_movement" "jsonb") OWNER TO "postgres";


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


ALTER FUNCTION "public"."apply_asset_move"("p_from" "jsonb", "p_to" "jsonb", "p_move" "jsonb") OWNER TO "postgres";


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


ALTER FUNCTION "public"."apply_asset_swap"("p_from" "jsonb", "p_to" "jsonb", "p_movement" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."apply_dual_investment_cancel"("p_cancel" "jsonb") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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


ALTER FUNCTION "public"."apply_dual_investment_cancel"("p_cancel" "jsonb") OWNER TO "postgres";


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


ALTER FUNCTION "public"."apply_dual_investment_open"("p_source" "jsonb", "p_contract" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."apply_dual_investment_settle"("p_settlement" "jsonb", "p_next" "jsonb" DEFAULT NULL::"jsonb") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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


ALTER FUNCTION "public"."apply_dual_investment_settle"("p_settlement" "jsonb", "p_next" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."can_modify_own"("resource" "text") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select coalesce(
    (select mp.edit_mode from public.member_permissions mp
      where mp.user_id = auth.uid() and mp.resource_type = resource limit 1),
    (select mp.edit_mode from public.member_permissions mp
      where mp.user_id is null and mp.resource_type = resource limit 1),
    'request'
  ) = 'allow'
$$;


ALTER FUNCTION "public"."can_modify_own"("resource" "text") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."can_modify_own"("resource" "text") IS 'True when member_permissions grants the current user direct edit/delete on their OWN records of this resource type. Mirrors resolveEditMode(scope=''own'') in lib/permission-utils.ts, defaulting to ''request'' (i.e. false) when no row exists.';



CREATE OR REPLACE FUNCTION "public"."can_write"() RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
begin
  return exists (
    select 1 from public.profiles
    where id = auth.uid() and role in ('admin', 'member')
  );
end;
$$;


ALTER FUNCTION "public"."can_write"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."correct_investment_movement"("p_movement_id" "uuid", "p_correction" "jsonb", "p_request_id" "uuid" DEFAULT NULL::"uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_is_admin boolean;
  v_m public.investment_movements%ROWTYPE;
  v_pair public.investment_movements%ROWTYPE;
  v_contract public.dual_investments%ROWTYPE;
  v_asset public.assets%ROWTYPE;
  v_request public.pending_edits%ROWTYPE;
  v_action text := p_correction->>'action';
  v_values jsonb := p_correction->'movement';
  v_positions jsonb := p_correction->'positions';
  v_linked jsonb := COALESCE(p_correction->'linkedMovements', '[]'::jsonb);
  v_contract_values jsonb := p_correction->'contract';
  v_position jsonb;
  v_linked_entry jsonb;
  v_linked_m public.investment_movements%ROWTYPE;
  v_linked_contract public.dual_investments%ROWTYPE;
  v_required_ids uuid[] := ARRAY[]::uuid[];
  v_supplied_ids uuid[] := ARRAY[]::uuid[];
  v_required_linked_ids uuid[] := ARRAY[]::uuid[];
  v_supplied_linked_ids uuid[] := ARRAY[]::uuid[];
  v_sorted_required uuid[];
  v_sorted_supplied uuid[];
  v_sorted_linked_supplied uuid[];
  v_before_positions jsonb := '[]'::jsonb;
  v_before_linked jsonb := '[]'::jsonb;
  v_before_linked_contracts jsonb := '[]'::jsonb;
  v_before jsonb;
  v_owner uuid;
  v_date date;
  v_ars numeric;
  v_usd numeric;
  v_qty numeric;
  v_counter_qty numeric;
  v_category_type text;
  v_pair_count integer;
  v_requested_by uuid;
BEGIN
  v_is_admin := public._assert_investment_rpc_actor(v_actor);
  -- JSON numbers are finite, but a direct RPC caller can send special numeric
  -- values as strings that PostgreSQL accepts when cast to numeric.
  IF p_correction::text ~* '"[[:space:]]*[+-]?(nan|inf(inity)?)[[:space:]]*"' THEN
    RAISE EXCEPTION 'Los importes y cantidades deben ser finitos';
  END IF;
  IF v_action NOT IN ('edit', 'delete')
    OR jsonb_typeof(v_positions) IS DISTINCT FROM 'array'
    OR jsonb_typeof(v_linked) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Corrección inválida';
  END IF;

  SELECT * INTO v_m FROM public.investment_movements
  WHERE id = p_movement_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Movimiento no encontrado'; END IF;

  IF p_request_id IS NOT NULL THEN
    IF NOT v_is_admin THEN RAISE EXCEPTION 'Solo un administrador puede aprobar la corrección'; END IF;
    SELECT * INTO v_request FROM public.pending_edits
    WHERE id = p_request_id AND status = 'pending' FOR UPDATE;
    IF NOT FOUND OR v_request.resource_type IS DISTINCT FROM 'investment_movement'
      OR v_request.resource_id IS DISTINCT FROM p_movement_id
      OR v_request.proposed_data IS DISTINCT FROM p_correction THEN
      RAISE EXCEPTION 'La solicitud no corresponde a esta corrección';
    END IF;
    v_requested_by := v_request.requested_by;
  ELSE
    v_requested_by := v_actor;
    IF NOT v_is_admin THEN
      SELECT created_by INTO v_owner FROM public.accounts WHERE id = v_m.account_id;
      IF NOT public.can_write()
        OR v_m.created_by IS DISTINCT FROM v_actor
        OR NOT public.can_modify_own('transaction')
        OR (v_owner IS DISTINCT FROM v_actor
          AND v_m.account_id IS DISTINCT FROM '00000000-0000-0000-0000-000000000099'::uuid) THEN
        RAISE EXCEPTION 'No tenés permiso para corregir este movimiento';
      END IF;
    END IF;
  END IF;

  IF v_m.updated_at IS DISTINCT FROM (p_correction->>'expectedUpdatedAt')::timestamptz THEN
    RAISE EXCEPTION 'El movimiento cambió; volvé a abrirlo antes de corregirlo';
  END IF;

  IF v_m.type = 'move' THEN
    IF v_m.group_id IS NULL THEN RAISE EXCEPTION 'El movimiento entre carteras no tiene pareja'; END IF;
    SELECT count(*) INTO v_pair_count FROM public.investment_movements
    WHERE group_id = v_m.group_id AND type = 'move';
    IF v_pair_count <> 2 THEN RAISE EXCEPTION 'El movimiento entre carteras no tiene exactamente dos partes'; END IF;
    SELECT * INTO v_pair FROM public.investment_movements
    WHERE group_id = v_m.group_id AND type = 'move' AND id <> v_m.id FOR UPDATE;
    IF v_pair.updated_at IS DISTINCT FROM (p_correction#>>'{move,expectedPairedUpdatedAt}')::timestamptz THEN
      RAISE EXCEPTION 'La otra parte del movimiento cambió; volvé a abrir la corrección';
    END IF;
    IF NOT v_is_admin THEN
      SELECT created_by INTO v_owner FROM public.accounts WHERE id = v_pair.account_id;
      IF v_pair.created_by IS DISTINCT FROM v_actor
        OR (v_owner IS DISTINCT FROM v_actor
          AND v_pair.account_id IS DISTINCT FROM '00000000-0000-0000-0000-000000000099'::uuid) THEN
        RAISE EXCEPTION 'No tenés permiso para corregir la otra parte del movimiento';
      END IF;
    END IF;
  END IF;

  -- A historical correction with later activity is one reviewed batch. The
  -- dependency function follows positions across swaps, paired moves and
  -- dual contracts; callers cannot omit a downstream cost-basis consumer.
  v_required_linked_ids := public.investment_movement_dependency_ids(p_movement_id);
  FOR v_linked_entry IN SELECT value FROM jsonb_array_elements(v_linked) LOOP
    IF jsonb_typeof(v_linked_entry) IS DISTINCT FROM 'object'
      OR (v_linked_entry->>'confirmed')::boolean IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'Revisá cada operación posterior vinculada';
    END IF;
    v_supplied_linked_ids := array_append(v_supplied_linked_ids, (v_linked_entry->>'id')::uuid);
  END LOOP;
  SELECT array_agg(DISTINCT linked_id ORDER BY linked_id) INTO v_sorted_linked_supplied
  FROM unnest(v_supplied_linked_ids) AS linked_id;
  v_sorted_linked_supplied := COALESCE(v_sorted_linked_supplied, ARRAY[]::uuid[]);
  IF cardinality(v_supplied_linked_ids) <> cardinality(v_required_linked_ids)
    OR v_sorted_linked_supplied IS DISTINCT FROM v_required_linked_ids THEN
    RAISE EXCEPTION 'Hay operaciones posteriores vinculadas; revisalas todas antes de corregir';
  END IF;

  FOR v_linked_entry IN SELECT value FROM jsonb_array_elements(v_linked) LOOP
    SELECT * INTO v_linked_m FROM public.investment_movements
    WHERE id = (v_linked_entry->>'id')::uuid FOR UPDATE;
    IF NOT FOUND OR v_linked_m.updated_at IS DISTINCT FROM
      (v_linked_entry->>'expectedUpdatedAt')::timestamptz THEN
      RAISE EXCEPTION 'Una operación posterior cambió; volvé a abrir la corrección';
    END IF;
    IF NOT v_is_admin THEN
      SELECT created_by INTO v_owner FROM public.accounts WHERE id = v_linked_m.account_id;
      IF v_linked_m.created_by IS DISTINCT FROM v_actor
        OR (v_owner IS DISTINCT FROM v_actor
          AND v_linked_m.account_id IS DISTINCT FROM '00000000-0000-0000-0000-000000000099'::uuid) THEN
        RAISE EXCEPTION 'No tenés permiso para corregir una operación posterior';
      END IF;
    END IF;
    IF (v_linked_entry->>'amountArs') IS NULL OR (v_linked_entry->>'amountUsd') IS NULL
      OR (v_linked_entry->>'costBasisRemovedArs')::numeric < 0
      OR (v_linked_entry->>'costBasisRemovedUsd')::numeric < 0 THEN
      RAISE EXCEPTION 'Importes inválidos en una operación posterior';
    END IF;
    v_ars := (v_linked_entry->>'amountArs')::numeric;
    v_usd := (v_linked_entry->>'amountUsd')::numeric;
    v_qty := (v_linked_entry->>'quantityDelta')::numeric;
    v_counter_qty := (v_linked_entry->>'counterQuantityDelta')::numeric;
    IF (v_linked_m.type IN ('expense', 'buy') AND (v_ars > 0 OR v_usd > 0))
      OR (v_linked_m.type IN ('income', 'sell') AND (v_ars < 0 OR v_usd < 0))
      OR (v_linked_m.type IN ('swap', 'move', 'dual_lock', 'dual_settle')
        AND (v_ars <> 0 OR v_usd <> 0))
      OR (v_linked_m.type IN ('buy', 'income', 'dual_settle')
        AND v_linked_m.asset_id IS NOT NULL AND (v_qty IS NULL OR v_qty <= 0))
      OR (v_linked_m.type IN ('sell', 'expense', 'dual_lock', 'swap')
        AND v_linked_m.asset_id IS NOT NULL AND (v_qty IS NULL OR v_qty >= 0))
      OR (v_linked_m.type = 'move'
        AND (v_qty IS NULL OR v_qty = 0
          OR sign(v_qty) IS DISTINCT FROM sign(v_linked_m.quantity_delta)))
      OR (v_linked_m.type = 'swap' AND (v_counter_qty IS NULL OR v_counter_qty <= 0)) THEN
      RAISE EXCEPTION 'El signo o la cantidad de una operación posterior no es válido';
    END IF;
    IF v_linked_m.asset_id IS NOT NULL THEN
      v_required_ids := array_append(v_required_ids, v_linked_m.asset_id);
    END IF;
    IF v_linked_m.counter_asset_id IS NOT NULL THEN
      v_required_ids := array_append(v_required_ids, v_linked_m.counter_asset_id);
    END IF;
    IF v_linked_m.dual_investment_id IS NOT NULL THEN
      SELECT * INTO v_linked_contract FROM public.dual_investments
      WHERE id = v_linked_m.dual_investment_id FOR UPDATE;
      IF NOT FOUND OR v_linked_contract.updated_at IS DISTINCT FROM
        (v_linked_entry->>'contractExpectedUpdatedAt')::timestamptz THEN
        RAISE EXCEPTION 'Un contrato posterior cambió; volvé a abrir la corrección';
      END IF;
      IF v_linked_contract.source_asset_id IS NOT NULL THEN
        v_required_ids := array_append(v_required_ids, v_linked_contract.source_asset_id);
      END IF;
      IF v_linked_contract.settled_asset_id IS NOT NULL THEN
        v_required_ids := array_append(v_required_ids, v_linked_contract.settled_asset_id);
      END IF;
      IF v_linked_m.type = 'dual_lock' AND (
        (v_linked_entry->>'principalCostBasisArs') IS NULL
        OR (v_linked_entry->>'principalCostBasisUsd') IS NULL
        OR (v_linked_entry->>'principalCostBasisArs')::numeric < 0
        OR (v_linked_entry->>'principalCostBasisUsd')::numeric < 0
      ) THEN
        RAISE EXCEPTION 'El costo del principal posterior no es válido';
      END IF;
      v_before_linked_contracts := v_before_linked_contracts || to_jsonb(v_linked_contract);
    END IF;
    v_before_linked := v_before_linked || to_jsonb(v_linked_m);
  END LOOP;

  IF v_m.type IN ('dual_lock', 'dual_settle') AND v_m.dual_investment_id IS NOT NULL THEN
    SELECT * INTO v_contract FROM public.dual_investments
    WHERE id = v_m.dual_investment_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Contrato dual no encontrado'; END IF;
    IF v_contract.updated_at IS DISTINCT FROM (v_contract_values->>'expectedUpdatedAt')::timestamptz THEN
      RAISE EXCEPTION 'El contrato dual cambió; volvé a abrir la corrección';
    END IF;
    IF v_contract.account_id IS DISTINCT FROM v_m.account_id
      OR (v_m.type = 'dual_lock' AND v_contract.source_asset_id IS DISTINCT FROM v_m.asset_id)
      OR (v_m.type = 'dual_settle' AND v_contract.settled_asset_id IS DISTINCT FROM v_m.asset_id) THEN
      RAISE EXCEPTION 'El movimiento no corresponde a este contrato dual';
    END IF;
    IF EXISTS (SELECT 1 FROM public.dual_investments WHERE rolled_from_id = v_contract.id)
      AND v_action = 'delete' THEN
      RAISE EXCEPTION 'Este contrato tiene un ciclo posterior; corregí ese ciclo primero';
    END IF;
  END IF;

  IF v_m.asset_id IS NOT NULL THEN v_required_ids := array_append(v_required_ids, v_m.asset_id); END IF;
  IF v_m.type = 'swap' THEN
    IF v_m.counter_asset_id IS NULL THEN RAISE EXCEPTION 'El swap no tiene activo de destino'; END IF;
    v_required_ids := array_append(v_required_ids, v_m.counter_asset_id);
  END IF;
  IF v_m.type = 'move' THEN
    IF v_pair.asset_id IS NULL THEN RAISE EXCEPTION 'La otra parte no tiene activo'; END IF;
    v_required_ids := array_append(v_required_ids, v_pair.asset_id);
  END IF;
  IF v_contract.id IS NOT NULL THEN
    v_required_ids := array_append(v_required_ids, v_contract.source_asset_id);
    IF v_contract.settled_asset_id IS NOT NULL THEN
      v_required_ids := array_append(v_required_ids, v_contract.settled_asset_id);
    END IF;
  END IF;
  SELECT array_agg(DISTINCT required_id ORDER BY required_id)
    INTO v_sorted_required FROM unnest(v_required_ids) AS required_id;
  v_sorted_required := COALESCE(v_sorted_required, ARRAY[]::uuid[]);

  FOR v_position IN SELECT value FROM jsonb_array_elements(v_positions) LOOP
    IF jsonb_typeof(v_position) IS DISTINCT FROM 'object' OR (v_position->>'id') IS NULL THEN
      RAISE EXCEPTION 'Posición corregida inválida';
    END IF;
    v_supplied_ids := array_append(v_supplied_ids, (v_position->>'id')::uuid);
  END LOOP;
  SELECT array_agg(DISTINCT supplied_id ORDER BY supplied_id)
    INTO v_sorted_supplied FROM unnest(v_supplied_ids) AS supplied_id;
  v_sorted_supplied := COALESCE(v_sorted_supplied, ARRAY[]::uuid[]);
  IF cardinality(v_supplied_ids) <> cardinality(v_sorted_required)
    OR v_sorted_supplied IS DISTINCT FROM v_sorted_required THEN
    RAISE EXCEPTION 'Indicá el estado corregido de cada posición vinculada';
  END IF;
  IF cardinality(v_sorted_required) > 0
    AND (p_correction->>'confirmedPositions')::boolean IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Confirmá los valores finales de las posiciones vinculadas';
  END IF;

  FOR v_position IN SELECT value FROM jsonb_array_elements(v_positions) LOOP
    SELECT * INTO v_asset FROM public.assets
    WHERE id = (v_position->>'id')::uuid FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Posición vinculada no encontrada'; END IF;
    IF NOT v_is_admin AND (
      v_asset.created_by IS DISTINCT FROM v_actor
      OR NOT public.can_modify_own('asset')
    ) THEN
      RAISE EXCEPTION 'No tenés permiso para corregir la posición vinculada';
    END IF;
    IF v_asset.updated_at IS DISTINCT FROM (v_position->>'expectedUpdatedAt')::timestamptz THEN
      RAISE EXCEPTION 'Una posición cambió; volvé a abrir la corrección';
    END IF;
    IF (v_position->>'costBasisArs') IS NULL
      OR (v_position->>'costBasisUsd') IS NULL
      OR (v_position->>'status') IS NULL
      OR (v_position->>'quantity')::numeric < 0
      OR (v_position->>'costBasisArs')::numeric < 0
      OR (v_position->>'costBasisUsd')::numeric < 0
      OR (v_position->>'currentUnitPriceArs')::numeric < 0
      OR (v_position->>'currentUnitPriceUsd')::numeric < 0
      OR (v_position->>'statedValueArs')::numeric < 0
      OR (v_position->>'statedValueUsd')::numeric < 0
      OR v_position->>'status' NOT IN ('open', 'closed') THEN
      RAISE EXCEPTION 'Los valores corregidos de la posición no son válidos';
    END IF;
    v_before_positions := v_before_positions || to_jsonb(v_asset);
  END LOOP;
  IF public.investment_movement_dependency_ids(p_movement_id)
    IS DISTINCT FROM v_required_linked_ids THEN
    RAISE EXCEPTION 'Apareció otra operación vinculada; volvé a abrir la corrección';
  END IF;

  v_before := jsonb_build_object(
    'movement', to_jsonb(v_m),
    'paired_movement', CASE WHEN v_m.type = 'move' THEN to_jsonb(v_pair) ELSE NULL END,
    'positions', v_before_positions,
    'linked_movements', v_before_linked,
    'linked_contracts', v_before_linked_contracts,
    'contract', CASE WHEN v_contract.id IS NOT NULL THEN to_jsonb(v_contract) ELSE NULL END
  );

  IF v_action = 'edit' THEN
    IF jsonb_typeof(v_values) IS DISTINCT FROM 'object' THEN
      RAISE EXCEPTION 'Faltan los datos editados del movimiento';
    END IF;
    v_date := (v_values->>'date')::date;
    v_ars := (v_values->>'amountArs')::numeric;
    v_usd := (v_values->>'amountUsd')::numeric;
    v_qty := (v_values->>'quantityDelta')::numeric;
    v_counter_qty := (v_values->>'counterQuantityDelta')::numeric;
    IF v_date IS NULL OR v_ars IS NULL OR v_usd IS NULL
      OR length(COALESCE(v_values->>'notes', '')) > 2000 THEN
      RAISE EXCEPTION 'Fecha, montos o notas inválidos';
    END IF;
    IF (v_values->>'costBasisRemovedArs')::numeric < 0
      OR (v_values->>'costBasisRemovedUsd')::numeric < 0 THEN
      RAISE EXCEPTION 'El costo base retirado no puede ser negativo';
    END IF;

    IF v_m.type = 'opening' AND (v_ars < 0 OR v_usd < 0) THEN
      RAISE EXCEPTION 'El efectivo inicial no puede ser negativo';
    ELSIF v_m.type = 'conversion' AND v_ars * v_usd >= 0 THEN
      RAISE EXCEPTION 'La conversión debe entregar una moneda y recibir la otra';
    ELSIF v_m.type IN ('expense', 'buy') AND (v_ars > 0 OR v_usd > 0) THEN
      RAISE EXCEPTION 'Este movimiento no puede acreditar efectivo';
    ELSIF v_m.type IN ('income', 'sell') AND (v_ars < 0 OR v_usd < 0) THEN
      RAISE EXCEPTION 'Este movimiento no puede descontar efectivo';
    ELSIF v_m.type IN ('swap', 'move', 'valuation', 'dual_lock', 'dual_settle')
      AND (v_ars <> 0 OR v_usd <> 0) THEN
      RAISE EXCEPTION 'Este movimiento no altera el efectivo';
    END IF;
    IF v_m.type IN ('buy', 'income', 'dual_settle') AND v_m.asset_id IS NOT NULL
      AND (v_qty IS NULL OR v_qty <= 0) THEN
      RAISE EXCEPTION 'La cantidad acreditada debe ser positiva';
    ELSIF v_m.type IN ('sell', 'expense', 'dual_lock', 'swap') AND v_m.asset_id IS NOT NULL
      AND (v_qty IS NULL OR v_qty >= 0) THEN
      RAISE EXCEPTION 'La cantidad descontada debe ser negativa';
    END IF;
    IF v_m.type = 'swap' AND (v_counter_qty IS NULL OR v_counter_qty <= 0) THEN
      RAISE EXCEPTION 'La cantidad recibida en el swap debe ser positiva';
    END IF;

    IF v_m.type IN ('expense', 'income') THEN
      SELECT type INTO v_category_type FROM public.categories
      WHERE id = (v_values->>'categoryId')::uuid;
      IF v_category_type IS DISTINCT FROM v_m.type THEN
        RAISE EXCEPTION 'La categoría no corresponde al movimiento';
      END IF;
    ELSIF (v_values->>'categoryId')::uuid IS DISTINCT FROM v_m.category_id THEN
      RAISE EXCEPTION 'Este movimiento no permite cambiar categoría';
    END IF;

    IF v_m.type = 'move' THEN
      IF (p_correction#>>'{move,quantityFrom}') IS NULL
        OR (p_correction#>>'{move,quantityTo}') IS NULL
        OR (p_correction#>>'{move,quantityFrom}')::numeric <= 0
        OR (p_correction#>>'{move,quantityTo}')::numeric <= 0 THEN
        RAISE EXCEPTION 'Las cantidades del movimiento entre carteras deben ser positivas';
      END IF;
      UPDATE public.investment_movements SET
        quantity_delta = CASE WHEN quantity_delta < 0
          THEN -(p_correction#>>'{move,quantityFrom}')::numeric
          ELSE (p_correction#>>'{move,quantityTo}')::numeric END,
        movement_date = v_date,
        notes = NULLIF(v_values->>'notes', ''),
        updated_at = now()
      WHERE id IN (v_m.id, v_pair.id);
    ELSE
      UPDATE public.investment_movements SET
        amount_ars = v_ars,
        amount_usd = v_usd,
        quantity_delta = v_qty,
        counter_quantity_delta = v_counter_qty,
        cost_basis_removed_ars = (v_values->>'costBasisRemovedArs')::numeric,
        cost_basis_removed_usd = (v_values->>'costBasisRemovedUsd')::numeric,
        category_id = (v_values->>'categoryId')::uuid,
        movement_date = v_date,
        notes = NULLIF(v_values->>'notes', ''),
        updated_at = now()
      WHERE id = v_m.id;
    END IF;

    IF v_m.type = 'dual_lock' THEN
      IF v_contract.id IS NOT NULL AND (
        v_contract.status NOT IN ('pending', 'cancelled', 'settled')
        OR v_contract_values IS NULL
        OR v_contract.updated_at IS DISTINCT FROM (v_contract_values->>'expectedUpdatedAt')::timestamptz
        OR (v_contract.status = 'settled' AND NOT EXISTS (
          SELECT 1 FROM jsonb_array_elements(v_linked) AS linked_entry
          JOIN public.investment_movements linked_m
            ON linked_m.id = (linked_entry->>'id')::uuid
          WHERE linked_m.type = 'dual_settle'
            AND linked_m.dual_investment_id = v_contract.id
        ))
      ) THEN
        RAISE EXCEPTION 'Revisá la liquidación vinculada y volvé a abrir el bloqueo dual';
      END IF;
      IF v_contract.id IS NOT NULL THEN
        IF (v_contract_values->>'principalCostBasisArs')::numeric < 0
          OR (v_contract_values->>'principalCostBasisUsd')::numeric < 0
          OR (v_contract_values->>'strikePrice')::numeric <= 0
          OR (v_contract_values->>'apy')::numeric < 0 THEN
          RAISE EXCEPTION 'Los valores del contrato dual no son válidos';
        END IF;
        UPDATE public.dual_investments SET
          principal_quantity = abs(v_qty),
          principal_cost_basis_ars = (v_contract_values->>'principalCostBasisArs')::numeric,
          principal_cost_basis_usd = (v_contract_values->>'principalCostBasisUsd')::numeric,
          strike_price = (v_contract_values->>'strikePrice')::numeric,
          apy = (v_contract_values->>'apy')::numeric,
          subscribed_at = v_date,
          notes = NULLIF(v_contract_values->>'notes', ''),
          updated_by = v_actor,
          updated_at = now()
        WHERE id = v_contract.id;
      END IF;
    ELSIF v_m.type = 'dual_settle' THEN
      IF v_contract.id IS NOT NULL AND (
        v_contract.status NOT IN ('settled', 'cancelled')
        OR v_contract_values IS NULL
        OR v_contract.updated_at IS DISTINCT FROM (v_contract_values->>'expectedUpdatedAt')::timestamptz
      ) THEN
        RAISE EXCEPTION 'Solo se puede corregir la liquidación de un contrato liquidado y sin cambios recientes';
      END IF;
      IF v_contract.id IS NOT NULL THEN
        UPDATE public.dual_investments SET
          settled_quantity = CASE WHEN v_contract.status = 'settled' THEN v_qty ELSE settled_quantity END,
          settled_at = CASE WHEN v_contract.status = 'settled' THEN v_date ELSE settled_at END,
          exercised = CASE WHEN v_contract.status = 'settled' THEN (v_contract_values->>'exercised')::boolean ELSE exercised END,
          notes = NULLIF(v_contract_values->>'notes', ''),
          updated_by = v_actor,
          updated_at = now()
        WHERE id = v_contract.id;
      END IF;
    END IF;
  ELSE
    IF v_m.type = 'dual_lock' THEN
      IF v_contract.id IS NOT NULL AND v_contract.status NOT IN ('pending', 'cancelled') THEN
        RAISE EXCEPTION 'Primero revertí la liquidación del contrato';
      END IF;
      DELETE FROM public.investment_movements WHERE id = v_m.id;
      IF v_contract.id IS NOT NULL THEN
        DELETE FROM public.dual_investments WHERE id = v_contract.id;
      END IF;
    ELSIF v_m.type = 'dual_settle' THEN
      IF v_contract.id IS NOT NULL AND v_contract.status NOT IN ('settled', 'cancelled') THEN
        RAISE EXCEPTION 'Esta liquidación ya no corresponde a un contrato cerrado';
      END IF;
      DELETE FROM public.investment_movements WHERE id = v_m.id;
      IF v_contract.id IS NOT NULL THEN
        UPDATE public.dual_investments SET
          status = 'pending', exercised = NULL, settled_asset_id = NULL,
          settled_quantity = NULL, settled_at = NULL,
          updated_by = v_actor, updated_at = now()
        WHERE id = v_contract.id;
      END IF;
    ELSIF v_m.type = 'move' THEN
      DELETE FROM public.investment_movements WHERE id IN (v_m.id, v_pair.id);
    ELSE
      DELETE FROM public.investment_movements WHERE id = v_m.id;
    END IF;
  END IF;

  FOR v_linked_entry IN SELECT value FROM jsonb_array_elements(v_linked) LOOP
    SELECT * INTO v_linked_m FROM public.investment_movements
    WHERE id = (v_linked_entry->>'id')::uuid FOR UPDATE;
    v_qty := (v_linked_entry->>'quantityDelta')::numeric;
    UPDATE public.investment_movements SET
      amount_ars = (v_linked_entry->>'amountArs')::numeric,
      amount_usd = (v_linked_entry->>'amountUsd')::numeric,
      quantity_delta = v_qty,
      counter_quantity_delta = (v_linked_entry->>'counterQuantityDelta')::numeric,
      cost_basis_removed_ars = (v_linked_entry->>'costBasisRemovedArs')::numeric,
      cost_basis_removed_usd = (v_linked_entry->>'costBasisRemovedUsd')::numeric,
      updated_at = now()
    WHERE id = v_linked_m.id;
    IF v_linked_m.type = 'dual_lock' AND v_linked_m.dual_investment_id IS NOT NULL THEN
      UPDATE public.dual_investments SET
        principal_quantity = abs(v_qty),
        principal_cost_basis_ars = (v_linked_entry->>'principalCostBasisArs')::numeric,
        principal_cost_basis_usd = (v_linked_entry->>'principalCostBasisUsd')::numeric,
        updated_by = v_actor, updated_at = now()
      WHERE id = v_linked_m.dual_investment_id;
    ELSIF v_linked_m.type = 'dual_settle' AND v_linked_m.dual_investment_id IS NOT NULL THEN
      UPDATE public.dual_investments SET
        settled_quantity = v_qty,
        updated_by = v_actor, updated_at = now()
      WHERE id = v_linked_m.dual_investment_id AND status = 'settled';
    END IF;
  END LOOP;

  FOR v_position IN SELECT value FROM jsonb_array_elements(v_positions) LOOP
    UPDATE public.assets SET
      quantity = (v_position->>'quantity')::numeric,
      cost_basis_ars = (v_position->>'costBasisArs')::numeric,
      cost_basis_usd = (v_position->>'costBasisUsd')::numeric,
      current_unit_price_ars = (v_position->>'currentUnitPriceArs')::numeric,
      current_unit_price_usd = (v_position->>'currentUnitPriceUsd')::numeric,
      stated_value_ars = (v_position->>'statedValueArs')::numeric,
      stated_value_usd = (v_position->>'statedValueUsd')::numeric,
      status = v_position->>'status',
      closed_at = CASE WHEN v_position->>'status' = 'closed'
        THEN COALESCE(closed_at, CURRENT_DATE) ELSE NULL END,
      updated_by = v_actor,
      updated_at = now()
    WHERE id = (v_position->>'id')::uuid;
  END LOOP;

  INSERT INTO public.investment_history_corrections (
    account_id, movement_id, action, before_data, after_data,
    requested_by, applied_by, pending_edit_id
  ) VALUES (
    v_m.account_id, v_m.id, v_action, v_before, p_correction,
    v_requested_by, v_actor, p_request_id
  );

  IF p_request_id IS NOT NULL THEN
    UPDATE public.pending_edits SET
      status = 'approved', resolved_by = v_actor, resolved_at = now()
    WHERE id = p_request_id;
  END IF;
END;
$$;


ALTER FUNCTION "public"."correct_investment_movement"("p_movement_id" "uuid", "p_correction" "jsonb", "p_request_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."delete_dual_investment"("p_dual_investment_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_is_admin BOOLEAN;
  v_source_asset_id UUID;
  v_source_owner UUID;
  v_status TEXT;
BEGIN
  v_is_admin := public._assert_investment_rpc_actor(auth.uid());

  SELECT source_asset_id, status
  INTO v_source_asset_id, v_status
  FROM public.dual_investments
  WHERE id = p_dual_investment_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Inversión dual no encontrada';
  END IF;

  IF v_status IN ('pending', 'settling') THEN
    RAISE EXCEPTION 'Cancelá el contrato antes de eliminarlo';
  END IF;

  SELECT created_by INTO v_source_owner
  FROM public.assets
  WHERE id = v_source_asset_id;

  IF NOT v_is_admin AND (
    NOT public.can_write()
    OR v_source_owner IS DISTINCT FROM auth.uid()
    OR NOT public.can_modify_own('asset')
  ) THEN
    RAISE EXCEPTION 'No tenés permiso para eliminar esta inversión dual';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.dual_investments
    WHERE rolled_from_id = p_dual_investment_id
  ) THEN
    RAISE EXCEPTION 'Este contrato tiene un ciclo posterior; eliminá ese primero';
  END IF;

  DELETE FROM public.dual_investments WHERE id = p_dual_investment_id;
END;
$$;


ALTER FUNCTION "public"."delete_dual_investment"("p_dual_investment_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."delete_investment_account"("p_account_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_is_admin BOOLEAN;
  v_account_type TEXT;
  v_created_by UUID;
BEGIN
  v_is_admin := public._assert_investment_rpc_actor(auth.uid());

  SELECT type, created_by
  INTO v_account_type, v_created_by
  FROM public.accounts
  WHERE id = p_account_id
  FOR UPDATE;

  IF NOT FOUND OR v_account_type IS DISTINCT FROM 'investment' THEN
    RAISE EXCEPTION 'Cartera de inversión no encontrada';
  END IF;

  IF NOT v_is_admin AND (
    NOT public.can_write()
    OR v_created_by IS DISTINCT FROM auth.uid()
    OR NOT public.can_modify_own('account')
  ) THEN
    RAISE EXCEPTION 'No tenés permiso para eliminar esta cartera';
  END IF;

  -- Remove user-visible transactions and reverse any linked cash-pool changes.
  -- The account's opening-balance row is left to its BEFORE DELETE trigger,
  -- which is the only allowed path for removing that protected transaction.
  DELETE FROM public.transactions
  WHERE (account_id = p_account_id OR destination_account_id = p_account_id)
    AND is_account_opening_balance = false;

  DELETE FROM public.investment_movements
  WHERE account_id = p_account_id;

  -- Contracts must be removed before their assets because the asset FKs use
  -- ON DELETE RESTRICT. The account delete also cascades valuation snapshots.
  DELETE FROM public.dual_investments
  WHERE account_id = p_account_id;

  DELETE FROM public.assets
  WHERE account_id = p_account_id;

  DELETE FROM public.accounts
  WHERE id = p_account_id;
END;
$$;


ALTER FUNCTION "public"."delete_investment_account"("p_account_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."delete_investment_asset"("p_asset_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_is_admin BOOLEAN;
  v_created_by UUID;
BEGIN
  v_is_admin := public._assert_investment_rpc_actor(auth.uid());

  SELECT created_by INTO v_created_by
  FROM public.assets
  WHERE id = p_asset_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Activo no encontrado';
  END IF;

  IF NOT v_is_admin AND (
    NOT public.can_write()
    OR v_created_by IS DISTINCT FROM auth.uid()
    OR NOT public.can_modify_own('asset')
  ) THEN
    RAISE EXCEPTION 'No tenés permiso para eliminar este activo';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.dual_investments
    WHERE source_asset_id = p_asset_id
       OR settled_asset_id = p_asset_id
  ) THEN
    RAISE EXCEPTION 'No se puede eliminar: el activo está vinculado a una inversión dual';
  END IF;

  DELETE FROM public.assets WHERE id = p_asset_id;
END;
$$;


ALTER FUNCTION "public"."delete_investment_asset"("p_asset_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."generate_avatar_color"("name" "text") RETURNS "text"
    LANGUAGE "plpgsql"
    AS $$
declare
  hash int;
  colors text[] := array[
    '#ef4444', '#f97316', '#f59e0b', '#eab308', '#84cc16',
    '#22c55e', '#10b981', '#14b8a6', '#06b6d4', '#0ea5e9',
    '#3b82f6', '#6366f1', '#8b5cf6', '#a855f7', '#d946ef',
    '#ec4899', '#f43f5e'
  ];
begin
  -- Simple hash function
  hash := abs(hashtext(coalesce(name, 'user')));
  return colors[(hash % array_length(colors, 1)) + 1];
end;
$$;


ALTER FUNCTION "public"."generate_avatar_color"("name" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."handle_new_user"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  user_name    text;
  is_first_user boolean;
  initial_role text;
begin
  user_name := coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1));

  select not exists (
    select 1 from public.profiles
    where not is_system and deleted_at is null
    limit 1
  ) into is_first_user;

  initial_role := case
    when (new.raw_user_meta_data ->> 'initial_role') in ('member', 'viewer')
      then (new.raw_user_meta_data ->> 'initial_role')
    else 'member'
  end;

  insert into public.profiles (id, full_name, role, avatar_color)
  values (
    new.id,
    user_name,
    case when is_first_user then 'admin' else initial_role end,
    generate_avatar_color(user_name)
  )
  on conflict (id) do nothing;

  return new;
end;
$$;


ALTER FUNCTION "public"."handle_new_user"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."handle_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
begin
  new.updated_at = now();
  return new;
end;
$$;


ALTER FUNCTION "public"."handle_updated_at"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."investment_movement_dependency_ids"("p_movement_id" "uuid") RETURNS "uuid"[]
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_target public.investment_movements%ROWTYPE;
  v_pair_id uuid;
  v_pair_asset_id uuid;
  v_contract_source_id uuid;
  v_contract_settled_id uuid;
  v_assets uuid[] := ARRAY[]::uuid[];
  v_groups uuid[] := ARRAY[]::uuid[];
  v_contracts uuid[] := ARRAY[]::uuid[];
  v_linked uuid[] := ARRAY[]::uuid[];
  v_sorted uuid[];
  v_changed boolean;
  v_row record;
BEGIN
  SELECT * INTO v_target FROM public.investment_movements WHERE id = p_movement_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Movimiento no encontrado'; END IF;
  IF v_target.type = 'valuation' THEN RETURN ARRAY[]::uuid[]; END IF;
  IF v_target.asset_id IS NOT NULL THEN v_assets := array_append(v_assets, v_target.asset_id); END IF;
  IF v_target.counter_asset_id IS NOT NULL THEN v_assets := array_append(v_assets, v_target.counter_asset_id); END IF;
  IF v_target.type = 'move' THEN
    SELECT id, asset_id INTO v_pair_id, v_pair_asset_id
    FROM public.investment_movements
    WHERE group_id = v_target.group_id AND type = 'move' AND id <> p_movement_id;
    IF v_pair_asset_id IS NOT NULL AND NOT v_pair_asset_id = ANY(v_assets) THEN
      v_assets := array_append(v_assets, v_pair_asset_id);
    END IF;
  END IF;
  IF v_target.dual_investment_id IS NOT NULL THEN
    SELECT source_asset_id, settled_asset_id INTO v_contract_source_id, v_contract_settled_id
    FROM public.dual_investments WHERE id = v_target.dual_investment_id;
    IF v_contract_source_id IS NOT NULL AND NOT v_contract_source_id = ANY(v_assets) THEN
      v_assets := array_append(v_assets, v_contract_source_id);
    END IF;
    IF v_contract_settled_id IS NOT NULL AND NOT v_contract_settled_id = ANY(v_assets) THEN
      v_assets := array_append(v_assets, v_contract_settled_id);
    END IF;
  END IF;
  IF cardinality(v_assets) = 0 THEN RETURN ARRAY[]::uuid[]; END IF;

  LOOP
    v_changed := false;
    FOR v_row IN
      SELECT m.id, m.asset_id, m.counter_asset_id, m.group_id,
        m.dual_investment_id, d.source_asset_id AS contract_source_id,
        d.settled_asset_id AS contract_settled_id
      FROM public.investment_movements m
      LEFT JOIN public.dual_investments d ON d.id = m.dual_investment_id
      WHERE m.created_at >= v_target.created_at
        AND m.type <> 'valuation'
        AND m.id <> p_movement_id
        AND (v_pair_id IS NULL OR m.id <> v_pair_id)
        AND NOT (v_target.type = 'dual_settle' AND m.type = 'dual_lock'
          AND m.dual_investment_id = v_target.dual_investment_id)
      ORDER BY m.created_at, m.id
    LOOP
      IF NOT COALESCE((
        v_row.asset_id = ANY(v_assets)
        OR v_row.counter_asset_id = ANY(v_assets)
        OR v_row.contract_source_id = ANY(v_assets)
        OR v_row.contract_settled_id = ANY(v_assets)
        OR v_row.group_id = ANY(v_groups)
        OR v_row.dual_investment_id = ANY(v_contracts)
      ), false) THEN CONTINUE; END IF;
      IF v_row.id = ANY(v_linked) THEN CONTINUE; END IF;
      v_linked := array_append(v_linked, v_row.id);
      v_changed := true;
      IF v_row.asset_id IS NOT NULL AND NOT v_row.asset_id = ANY(v_assets) THEN
        v_assets := array_append(v_assets, v_row.asset_id);
      END IF;
      IF v_row.counter_asset_id IS NOT NULL AND NOT v_row.counter_asset_id = ANY(v_assets) THEN
        v_assets := array_append(v_assets, v_row.counter_asset_id);
      END IF;
      IF v_row.contract_source_id IS NOT NULL AND NOT v_row.contract_source_id = ANY(v_assets) THEN
        v_assets := array_append(v_assets, v_row.contract_source_id);
      END IF;
      IF v_row.contract_settled_id IS NOT NULL AND NOT v_row.contract_settled_id = ANY(v_assets) THEN
        v_assets := array_append(v_assets, v_row.contract_settled_id);
      END IF;
      IF v_row.group_id IS NOT NULL AND NOT v_row.group_id = ANY(v_groups) THEN
        v_groups := array_append(v_groups, v_row.group_id);
      END IF;
      IF v_row.dual_investment_id IS NOT NULL AND NOT v_row.dual_investment_id = ANY(v_contracts) THEN
        v_contracts := array_append(v_contracts, v_row.dual_investment_id);
      END IF;
    END LOOP;
    EXIT WHEN NOT v_changed;
  END LOOP;
  SELECT array_agg(DISTINCT linked_id ORDER BY linked_id) INTO v_sorted
  FROM unnest(v_linked) AS linked_id;
  RETURN COALESCE(v_sorted, ARRAY[]::uuid[]);
END;
$$;


ALTER FUNCTION "public"."investment_movement_dependency_ids"("p_movement_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."is_admin"() RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
begin
  return exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  );
end;
$$;


ALTER FUNCTION "public"."is_admin"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."is_onboarding_complete"() RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
BEGIN
  RETURN EXISTS (SELECT 1 FROM public.profiles WHERE NOT is_system LIMIT 1);
END;
$$;


ALTER FUNCTION "public"."is_onboarding_complete"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."protect_account_opening_balance_transaction"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  -- Las mutaciones iniciadas por el trigger de accounts tienen profundidad 2.
  -- Toda mutación directa (PostgREST, SQL o flujo de aprobación) se rechaza.
  IF OLD.is_account_opening_balance AND pg_trigger_depth() < 2 THEN
    RAISE EXCEPTION 'La conciliación inicial se administra desde la cuenta';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;


ALTER FUNCTION "public"."protect_account_opening_balance_transaction"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."protect_system_category"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF OLD.is_system THEN
    RAISE EXCEPTION 'Las categorías internas del sistema no se pueden modificar ni eliminar';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;


ALTER FUNCTION "public"."protect_system_category"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."sync_account_opening_balance_transaction"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  opening_transaction_id UUID;
  opening_type transaction_type;
  opening_category_id UUID;
  opening_amount NUMERIC;
  opening_occurred_at TIMESTAMPTZ;
  configured_timezone TEXT;
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM public.transactions
    WHERE account_id = OLD.id
      AND is_account_opening_balance = true;
    RETURN OLD;
  END IF;

  SELECT value INTO configured_timezone
  FROM public.user_settings
  WHERE user_id = NEW.created_by
    AND key = 'user_timezone';
  IF configured_timezone IS NULL THEN
    SELECT value INTO configured_timezone
    FROM public.settings
    WHERE key = 'user_timezone';
  END IF;
  configured_timezone := COALESCE(configured_timezone, 'America/Argentina/Buenos_Aires');

  SELECT id INTO opening_transaction_id
  FROM public.transactions
  WHERE account_id = NEW.id
    AND is_account_opening_balance = true;

  IF NEW.initial_balance = 0 THEN
    IF opening_transaction_id IS NOT NULL THEN
      DELETE FROM public.transactions WHERE id = opening_transaction_id;
    END IF;
    RETURN NEW;
  END IF;

  opening_type := CASE
    WHEN NEW.initial_balance < 0 THEN 'expense'::transaction_type
    ELSE 'income'::transaction_type
  END;
  opening_category_id := CASE
    WHEN NEW.initial_balance < 0
      THEN '00000000-0000-0000-0000-000000000005'::UUID
    ELSE '00000000-0000-0000-0000-000000000004'::UUID
  END;
  opening_amount := ABS(NEW.initial_balance);
  opening_occurred_at :=
    (NEW.initial_balance_date::timestamp + TIME '12:00')
    AT TIME ZONE configured_timezone;

  IF opening_transaction_id IS NULL THEN
    INSERT INTO public.transactions (
      category_id, description, amount_ars, amount_usd_oficial,
      amount_usd_crypto, transaction_type, is_balance_deducting,
      transaction_date, transaction_occurred_at, month, year, notes,
      account_id, destination_account_id, created_by, updated_by,
      is_projected, is_account_opening_balance
    )
    VALUES (
      opening_category_id,
      'Conciliación inicial · ' || NEW.name,
      CASE WHEN NEW.currency = 'ARS' THEN opening_amount ELSE 0 END,
      CASE WHEN NEW.currency = 'USD' THEN opening_amount ELSE 0 END,
      CASE WHEN NEW.currency = 'USD' THEN opening_amount ELSE 0 END,
      opening_type,
      false,
      NEW.initial_balance_date,
      opening_occurred_at,
      EXTRACT(MONTH FROM NEW.initial_balance_date)::INTEGER,
      EXTRACT(YEAR FROM NEW.initial_balance_date)::INTEGER,
      'Generada automáticamente desde el saldo inicial de la cuenta.',
      NEW.id,
      NULL,
      NEW.created_by,
      COALESCE(NEW.updated_by, NEW.created_by),
      false,
      true
    );
  ELSE
    UPDATE public.transactions
    SET
      category_id = opening_category_id,
      description = 'Conciliación inicial · ' || NEW.name,
      amount_ars = CASE WHEN NEW.currency = 'ARS' THEN opening_amount ELSE 0 END,
      amount_usd_oficial = CASE WHEN NEW.currency = 'USD' THEN opening_amount ELSE 0 END,
      amount_usd_crypto = CASE WHEN NEW.currency = 'USD' THEN opening_amount ELSE 0 END,
      transaction_type = opening_type,
      transaction_date = NEW.initial_balance_date,
      transaction_occurred_at = opening_occurred_at,
      month = EXTRACT(MONTH FROM NEW.initial_balance_date)::INTEGER,
      year = EXTRACT(YEAR FROM NEW.initial_balance_date)::INTEGER,
      account_id = NEW.id,
      destination_account_id = NULL,
      updated_by = COALESCE(NEW.updated_by, NEW.created_by),
      updated_at = NOW(),
      is_projected = false,
      is_account_opening_balance = true
    WHERE id = opening_transaction_id;
  END IF;

  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."sync_account_opening_balance_transaction"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."update_updated_at_column"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."update_updated_at_column"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."validate_transaction_account_semantics"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  origin_type TEXT;
  origin_currency TEXT;
  origin_active BOOLEAN;
  destination_type TEXT;
  destination_currency TEXT;
  destination_active BOOLEAN;
  category_type transaction_type;
  category_origin_link TEXT;
  category_destination_link TEXT;
  category_internal BOOLEAN;
BEGIN
  IF NEW.is_account_opening_balance THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND (
    (OLD.account_id IS NOT NULL AND NEW.account_id IS NULL)
    OR (OLD.destination_account_id IS NOT NULL AND NEW.destination_account_id IS NULL)
  ) THEN
    RETURN NEW;
  END IF;

  IF NEW.category_id IS NOT NULL THEN
    SELECT
      type, links_to_account_type, links_to_destination_account_type, is_internal_transfer
    INTO
      category_type, category_origin_link, category_destination_link, category_internal
    FROM public.categories WHERE id = NEW.category_id;

    IF category_type IS NULL OR category_type <> NEW.transaction_type THEN
      RAISE EXCEPTION 'La categoría no corresponde al tipo de transacción';
    END IF;
  ELSE
    category_internal := false;
  END IF;

  IF NEW.account_id IS NOT NULL THEN
    SELECT type, currency, is_active
    INTO origin_type, origin_currency, origin_active
    FROM public.accounts WHERE id = NEW.account_id;

    IF origin_type IS NULL THEN RAISE EXCEPTION 'La cuenta origen no existe'; END IF;
    IF category_origin_link IS NOT NULL AND origin_type <> category_origin_link THEN
      RAISE EXCEPTION 'La cuenta origen no es compatible con la categoría';
    END IF;
    IF category_origin_link IS NULL
      AND category_destination_link = 'savings'
      AND origin_type = 'savings' THEN
      RAISE EXCEPTION 'La cuenta origen no es compatible con esta transferencia';
    END IF;
    IF NOT origin_active
      AND (TG_OP = 'INSERT' OR NEW.account_id IS DISTINCT FROM OLD.account_id) THEN
      RAISE EXCEPTION 'No se pueden registrar movimientos nuevos en cuentas inactivas';
    END IF;
  END IF;

  IF COALESCE(category_internal, false) THEN
    -- category_type ya fue validado contra NEW.transaction_type arriba, así
    -- que category_internal solo puede ser true cuando la categoría es de
    -- transferencia o de gasto (pseudotransferencia) — no hace falta volver
    -- a exigir transaction_type = 'transfer' acá.
    IF NEW.account_id IS NULL OR NEW.destination_account_id IS NULL THEN
      RAISE EXCEPTION 'La transferencia interna requiere cuenta origen y destino';
    END IF;

    SELECT type, currency, is_active
    INTO destination_type, destination_currency, destination_active
    FROM public.accounts WHERE id = NEW.destination_account_id;

    IF destination_type IS NULL THEN RAISE EXCEPTION 'La cuenta destino no existe'; END IF;
    IF category_destination_link IS NOT NULL
      AND destination_type <> category_destination_link THEN
      RAISE EXCEPTION 'La cuenta destino no es compatible con la categoría';
    END IF;
    IF category_destination_link IS NULL
      AND category_origin_link = 'savings'
      AND destination_type = 'savings' THEN
      RAISE EXCEPTION 'La cuenta destino no es compatible con esta transferencia';
    END IF;
    IF NOT destination_active
      AND (TG_OP = 'INSERT' OR NEW.destination_account_id IS DISTINCT FROM OLD.destination_account_id) THEN
      RAISE EXCEPTION 'No se pueden registrar movimientos nuevos en cuentas inactivas';
    END IF;

    -- Per-currency amount validation.
    -- Investment sides: exactly one currency non-zero (single-currency invariant).
    IF origin_type = 'investment' OR destination_type = 'investment' THEN
      IF (ABS(COALESCE(NEW.amount_ars, 0)) > 0) = (ABS(COALESCE(NEW.amount_usd_oficial, 0)) > 0) THEN
        RAISE EXCEPTION 'Las transferencias con cuentas de inversión deben mover exactamente una moneda (ARS o USD)';
      END IF;
    END IF;

    -- Non-investment sides keep the strict per-currency requirement.
    IF origin_type <> 'investment' THEN
      IF origin_currency = 'ARS' AND ABS(COALESCE(NEW.amount_ars, 0)) = 0 THEN
        RAISE EXCEPTION 'Falta el monto ARS de la cuenta origen';
      END IF;
      IF origin_currency = 'USD' AND ABS(COALESCE(NEW.amount_usd_oficial, 0)) = 0 THEN
        RAISE EXCEPTION 'Falta el monto USD de la cuenta origen';
      END IF;
    END IF;
    IF destination_type <> 'investment' THEN
      IF destination_currency = 'ARS' AND ABS(COALESCE(NEW.amount_ars, 0)) = 0 THEN
        RAISE EXCEPTION 'Falta el monto ARS de la cuenta destino';
      END IF;
      IF destination_currency = 'USD' AND ABS(COALESCE(NEW.amount_usd_oficial, 0)) = 0 THEN
        RAISE EXCEPTION 'Falta el monto USD de la cuenta destino';
      END IF;
    END IF;
  ELSIF NEW.destination_account_id IS NOT NULL THEN
    RAISE EXCEPTION 'Solo las transferencias internas pueden tener cuenta destino';
  END IF;

  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."validate_transaction_account_semantics"() OWNER TO "postgres";

SET default_tablespace = '';

SET default_table_access_method = "heap";


CREATE TABLE IF NOT EXISTS "public"."accounts" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" character varying(100) NOT NULL,
    "type" character varying(50) NOT NULL,
    "currency" character varying(10) DEFAULT 'ARS'::character varying NOT NULL,
    "initial_balance" numeric(14,2) DEFAULT 0 NOT NULL,
    "initial_balance_date" "date" DEFAULT CURRENT_DATE NOT NULL,
    "color" character varying(7) DEFAULT '#6B7280'::character varying NOT NULL,
    "icon" character varying(50) DEFAULT 'wallet'::character varying NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "notes" "text",
    "created_by" "uuid",
    "updated_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "impacts_balance" boolean DEFAULT true NOT NULL,
    CONSTRAINT "accounts_type_check" CHECK ((("type")::"text" = ANY ((ARRAY['cash'::character varying, 'bank'::character varying, 'digital_wallet'::character varying, 'credit_card'::character varying, 'savings'::character varying, 'investment'::character varying, 'legacy'::character varying])::"text"[])))
);


ALTER TABLE "public"."accounts" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."assets" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "account_id" "uuid" NOT NULL,
    "type" character varying(20) NOT NULL,
    "name" character varying(120) NOT NULL,
    "ticker" character varying(30),
    "coin_id" character varying(80),
    "quantity" numeric(28,8),
    "cost_basis_ars" numeric(14,2) DEFAULT 0 NOT NULL,
    "cost_basis_usd" numeric(14,2) DEFAULT 0 NOT NULL,
    "stated_value_ars" numeric(14,2),
    "stated_value_usd" numeric(14,2),
    "current_unit_price_ars" numeric(20,8),
    "current_unit_price_usd" numeric(20,8),
    "cedear_ratio" numeric(10,4),
    "metadata" "jsonb",
    "status" character varying(10) DEFAULT 'open'::character varying NOT NULL,
    "notes" "text",
    "opened_at" "date" DEFAULT CURRENT_DATE NOT NULL,
    "closed_at" "date",
    "created_by" "uuid",
    "updated_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "assets_status_check" CHECK ((("status")::"text" = ANY ((ARRAY['open'::character varying, 'closed'::character varying])::"text"[]))),
    CONSTRAINT "assets_type_check" CHECK ((("type")::"text" = ANY ((ARRAY['crypto'::character varying, 'stock'::character varying, 'cedear'::character varying, 'bond'::character varying, 'fci'::character varying, 'real_estate'::character varying, 'hard_asset'::character varying])::"text"[])))
);


ALTER TABLE "public"."assets" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."categories" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" character varying(100) NOT NULL,
    "type" "public"."transaction_type" NOT NULL,
    "balance_deducting_default" boolean DEFAULT false NOT NULL,
    "color" character varying(7) DEFAULT '#6B7280'::character varying,
    "icon" character varying(50) DEFAULT 'circle'::character varying,
    "sort_order" integer DEFAULT 0,
    "is_active" boolean DEFAULT true,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "is_savings_transfer" boolean DEFAULT false NOT NULL,
    "is_recurring" boolean DEFAULT false,
    "default_payment_method" character varying(100),
    "is_tax_deductible" boolean DEFAULT false,
    "income_source_type" character varying(50),
    "monthly_budget" numeric(12,2) DEFAULT NULL::numeric,
    "budget_currency" character varying(10) DEFAULT 'ARS'::character varying,
    "updated_by" "uuid",
    "created_by" "uuid",
    "default_transfer_direction" "text",
    "links_to_account_type" character varying(50),
    "is_internal_transfer" boolean DEFAULT false NOT NULL,
    "is_system" boolean DEFAULT false NOT NULL,
    "links_to_destination_account_type" character varying(50),
    CONSTRAINT "categories_default_transfer_direction_check" CHECK (("default_transfer_direction" = ANY (ARRAY['entrada'::"text", 'salida'::"text"]))),
    CONSTRAINT "categories_links_to_account_type_check" CHECK ((("links_to_account_type" IS NULL) OR (("links_to_account_type")::"text" = ANY ((ARRAY['cash'::character varying, 'bank'::character varying, 'digital_wallet'::character varying, 'credit_card'::character varying, 'savings'::character varying, 'investment'::character varying])::"text"[])))),
    CONSTRAINT "categories_links_to_destination_account_type_check" CHECK ((("links_to_destination_account_type" IS NULL) OR (("links_to_destination_account_type")::"text" = ANY ((ARRAY['cash'::character varying, 'bank'::character varying, 'digital_wallet'::character varying, 'credit_card'::character varying, 'savings'::character varying, 'investment'::character varying])::"text"[]))))
);


ALTER TABLE "public"."categories" OWNER TO "postgres";


COMMENT ON COLUMN "public"."categories"."is_savings_transfer" IS 'Indicates if this transfer category represents savings (excluded from projections)';



COMMENT ON COLUMN "public"."categories"."is_recurring" IS 'Default: true if most transactions in this category are recurring';



COMMENT ON COLUMN "public"."categories"."default_payment_method" IS 'Default payment method for this category (Cash, Credit Card, Wire, etc.)';



COMMENT ON COLUMN "public"."categories"."is_tax_deductible" IS 'Default: true if transactions in this category are typically tax deductible';



COMMENT ON COLUMN "public"."categories"."income_source_type" IS 'For income categories: employment, freelance, investment, bonus, other';



COMMENT ON COLUMN "public"."categories"."monthly_budget" IS 'Monthly spending limit for this category. NULL means no limit.';



COMMENT ON COLUMN "public"."categories"."budget_currency" IS 'Currency for the monthly budget (ARS, USD, etc)';



COMMENT ON COLUMN "public"."categories"."updated_by" IS 'User who last updated this category';



CREATE TABLE IF NOT EXISTS "public"."crypto_prices" (
    "id" bigint NOT NULL,
    "coin_id" "text" NOT NULL,
    "symbol" "text" NOT NULL,
    "name" "text" NOT NULL,
    "price_usd" numeric(20,8) NOT NULL,
    "price_ars" numeric(20,2) NOT NULL,
    "market_cap_usd" numeric(25,2),
    "change_24h_usd" numeric(10,4),
    "change_24h_ars" numeric(10,4),
    "recorded_at" "date" DEFAULT CURRENT_DATE NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "sync_run_id" "uuid"
);


ALTER TABLE "public"."crypto_prices" OWNER TO "postgres";


CREATE SEQUENCE IF NOT EXISTS "public"."crypto_prices_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE "public"."crypto_prices_id_seq" OWNER TO "postgres";


ALTER SEQUENCE "public"."crypto_prices_id_seq" OWNED BY "public"."crypto_prices"."id";



CREATE TABLE IF NOT EXISTS "public"."dual_investments" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "account_id" "uuid" NOT NULL,
    "source_asset_id" "uuid" NOT NULL,
    "direction" character varying(10) NOT NULL,
    "principal_quantity" numeric(28,8) NOT NULL,
    "principal_cost_basis_ars" numeric(14,2) DEFAULT 0 NOT NULL,
    "principal_cost_basis_usd" numeric(14,2) DEFAULT 0 NOT NULL,
    "strike_price" numeric(20,8) NOT NULL,
    "apy" numeric(7,4) NOT NULL,
    "counter_coin_id" character varying(80),
    "counter_ticker" character varying(30),
    "counter_name" character varying(120),
    "subscribed_at" "date" DEFAULT CURRENT_DATE NOT NULL,
    "settlement_date" "date" NOT NULL,
    "status" character varying(10) DEFAULT 'pending'::character varying NOT NULL,
    "exercised" boolean,
    "settled_asset_id" "uuid",
    "settled_quantity" numeric(28,8),
    "settled_at" "date",
    "rolled_from_id" "uuid",
    "notes" "text",
    "created_by" "uuid",
    "updated_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "dual_investments_direction_check" CHECK ((("direction")::"text" = ANY ((ARRAY['buy_low'::character varying, 'sell_high'::character varying])::"text"[]))),
    CONSTRAINT "dual_investments_status_check" CHECK ((("status")::"text" = ANY ((ARRAY['pending'::character varying, 'settling'::character varying, 'settled'::character varying, 'cancelled'::character varying])::"text"[])))
);


ALTER TABLE "public"."dual_investments" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."exchange_rates" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "rate_type" character varying(50) NOT NULL,
    "buy_rate" numeric(12,2) NOT NULL,
    "sell_rate" numeric(12,2) NOT NULL,
    "spread" numeric(8,2) DEFAULT 0,
    "source" character varying(100) DEFAULT 'manual'::character varying,
    "recorded_at" "date" DEFAULT CURRENT_DATE NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_by" "uuid",
    "created_by" "uuid",
    "sync_run_id" "uuid"
);


ALTER TABLE "public"."exchange_rates" OWNER TO "postgres";


COMMENT ON COLUMN "public"."exchange_rates"."updated_by" IS 'User who last updated this exchange rate';



CREATE TABLE IF NOT EXISTS "public"."investment_history_corrections" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "account_id" "uuid" NOT NULL,
    "movement_id" "uuid" NOT NULL,
    "action" "text" NOT NULL,
    "before_data" "jsonb" NOT NULL,
    "after_data" "jsonb" NOT NULL,
    "requested_by" "uuid",
    "applied_by" "uuid",
    "pending_edit_id" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "investment_history_corrections_action_check" CHECK (("action" = ANY (ARRAY['edit'::"text", 'delete'::"text"])))
);


ALTER TABLE "public"."investment_history_corrections" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."investment_movements" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "account_id" "uuid" NOT NULL,
    "type" character varying(20) NOT NULL,
    "asset_id" "uuid",
    "counter_asset_id" "uuid",
    "amount_ars" numeric(14,2) DEFAULT 0 NOT NULL,
    "amount_usd" numeric(14,2) DEFAULT 0 NOT NULL,
    "quantity_delta" numeric(28,8),
    "counter_quantity_delta" numeric(28,8),
    "cost_basis_removed_ars" numeric(14,2),
    "cost_basis_removed_usd" numeric(14,2),
    "group_id" "uuid",
    "occurred_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "movement_date" "date" DEFAULT CURRENT_DATE NOT NULL,
    "notes" "text",
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "category_id" "uuid",
    "dual_investment_id" "uuid",
    CONSTRAINT "investment_movements_type_check" CHECK ((("type")::"text" = ANY ((ARRAY['opening'::character varying, 'conversion'::character varying, 'buy'::character varying, 'sell'::character varying, 'swap'::character varying, 'move'::character varying, 'valuation'::character varying, 'expense'::character varying, 'income'::character varying, 'dual_lock'::character varying, 'dual_settle'::character varying])::"text"[])))
);


ALTER TABLE "public"."investment_movements" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."investment_valuation_snapshots" (
    "id" bigint NOT NULL,
    "account_id" "uuid" NOT NULL,
    "recorded_at" "date" NOT NULL,
    "value_ars" numeric(20,2) NOT NULL,
    "value_usd" numeric(20,2) NOT NULL,
    "cost_ars" numeric(20,2) NOT NULL,
    "cost_usd" numeric(20,2) NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."investment_valuation_snapshots" OWNER TO "postgres";


CREATE SEQUENCE IF NOT EXISTS "public"."investment_valuation_snapshots_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE "public"."investment_valuation_snapshots_id_seq" OWNER TO "postgres";


ALTER SEQUENCE "public"."investment_valuation_snapshots_id_seq" OWNED BY "public"."investment_valuation_snapshots"."id";



CREATE TABLE IF NOT EXISTS "public"."invites" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "code_hash" "text" NOT NULL,
    "email" "text",
    "role" "text" NOT NULL,
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "expires_at" timestamp with time zone NOT NULL,
    "redeemed_at" timestamp with time zone,
    "redeemed_by" "uuid",
    "revoked_at" timestamp with time zone,
    CONSTRAINT "invites_role_check" CHECK (("role" = ANY (ARRAY['member'::"text", 'viewer'::"text"])))
);


ALTER TABLE "public"."invites" OWNER TO "postgres";


COMMENT ON COLUMN "public"."invites"."code_hash" IS 'SHA-256 (hex) of the invite code. The plaintext code is never stored.';



COMMENT ON COLUMN "public"."invites"."email" IS 'Optional binding. When set, only this address may redeem the invite.';



COMMENT ON COLUMN "public"."invites"."revoked_at" IS 'Revoked invites are kept rather than deleted, so the audit trail survives.';



CREATE TABLE IF NOT EXISTS "public"."market_prices" (
    "id" bigint NOT NULL,
    "asset_class" "text" NOT NULL,
    "symbol" "text" NOT NULL,
    "price_ars" numeric(20,6) NOT NULL,
    "pct_change" numeric(10,4),
    "recorded_at" "date" DEFAULT CURRENT_DATE NOT NULL,
    "sync_run_id" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"(),
    CONSTRAINT "market_prices_asset_class_check" CHECK (("asset_class" = ANY (ARRAY['stock'::"text", 'cedear'::"text", 'bond'::"text", 'fci'::"text"])))
);


ALTER TABLE "public"."market_prices" OWNER TO "postgres";


CREATE SEQUENCE IF NOT EXISTS "public"."market_prices_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE "public"."market_prices_id_seq" OWNER TO "postgres";


ALTER SEQUENCE "public"."market_prices_id_seq" OWNED BY "public"."market_prices"."id";



CREATE TABLE IF NOT EXISTS "public"."member_permissions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid",
    "resource_type" "text" NOT NULL,
    "edit_mode" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "others_member_edit_mode" "text" DEFAULT 'request'::"text" NOT NULL,
    "others_admin_edit_mode" "text" DEFAULT 'block'::"text" NOT NULL,
    CONSTRAINT "member_permissions_edit_mode_check" CHECK (("edit_mode" = ANY (ARRAY['allow'::"text", 'request'::"text", 'block'::"text"]))),
    CONSTRAINT "member_permissions_others_admin_edit_mode_check" CHECK (("others_admin_edit_mode" = ANY (ARRAY['request'::"text", 'block'::"text"]))),
    CONSTRAINT "member_permissions_others_member_edit_mode_check" CHECK (("others_member_edit_mode" = ANY (ARRAY['allow'::"text", 'request'::"text", 'block'::"text"]))),
    CONSTRAINT "member_permissions_resource_type_check" CHECK (("resource_type" = ANY (ARRAY['transaction'::"text", 'subscription'::"text", 'category'::"text", 'account'::"text", 'asset'::"text"])))
);


ALTER TABLE "public"."member_permissions" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."pending_deletions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "resource_type" "text" NOT NULL,
    "resource_id" "uuid" NOT NULL,
    "requested_by" "uuid" NOT NULL,
    "requested_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "resolved_by" "uuid",
    "resolved_at" timestamp with time zone,
    "notes" "text",
    "member_notified_at" timestamp with time zone,
    CONSTRAINT "pending_deletions_resource_type_check" CHECK (("resource_type" = ANY (ARRAY['transaction'::"text", 'subscription'::"text", 'asset'::"text", 'category'::"text", 'account'::"text", 'dual_investment'::"text"]))),
    CONSTRAINT "pending_deletions_status_check" CHECK (("status" = ANY (ARRAY['pending'::"text", 'approved'::"text", 'rejected'::"text"])))
);


ALTER TABLE "public"."pending_deletions" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."pending_edits" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "resource_type" "text" NOT NULL,
    "resource_id" "uuid" NOT NULL,
    "requested_by" "uuid",
    "requested_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "resolved_by" "uuid",
    "resolved_at" timestamp with time zone,
    "notes" "text",
    "proposed_data" "jsonb" NOT NULL,
    "original_data" "jsonb",
    "member_notified_at" timestamp with time zone,
    CONSTRAINT "pending_edits_resource_type_check" CHECK (("resource_type" = ANY (ARRAY['transaction'::"text", 'subscription'::"text", 'account'::"text", 'asset'::"text", 'investment_movement'::"text"]))),
    CONSTRAINT "pending_edits_status_check" CHECK (("status" = ANY (ARRAY['pending'::"text", 'approved'::"text", 'rejected'::"text"])))
);


ALTER TABLE "public"."pending_edits" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."profiles" (
    "id" "uuid" NOT NULL,
    "full_name" "text",
    "role" "text" DEFAULT 'member'::"text" NOT NULL,
    "avatar_color" "text" DEFAULT '#3b82f6'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "avatar_url" "text",
    "is_system" boolean DEFAULT false NOT NULL,
    "deleted_at" timestamp with time zone,
    "deleted_by" "uuid",
    CONSTRAINT "profiles_role_check" CHECK (("role" = ANY (ARRAY['admin'::"text", 'member'::"text", 'viewer'::"text"])))
);


ALTER TABLE "public"."profiles" OWNER TO "postgres";


COMMENT ON COLUMN "public"."profiles"."deleted_at" IS 'When the member was deactivated. NULL means active. The row is retained so created_by/updated_by stay resolvable.';



COMMENT ON COLUMN "public"."profiles"."deleted_by" IS 'The admin who deactivated this member.';



CREATE TABLE IF NOT EXISTS "public"."settings" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "key" character varying(100) NOT NULL,
    "value" "text",
    "description" "text",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."settings" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."subscription_categories" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" "text" NOT NULL,
    "display_order" integer DEFAULT 0,
    "created_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."subscription_categories" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."subscriptions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "service_name" character varying(100) NOT NULL,
    "category" character varying(50),
    "description" "text",
    "cost_usd" numeric(10,2) DEFAULT 0,
    "cost_ars" numeric(14,2) DEFAULT 0,
    "period" "text" DEFAULT 'monthly'::"text",
    "payment_method" character varying(100),
    "renewal_date" "date",
    "is_active" boolean DEFAULT true,
    "is_trial" boolean DEFAULT false,
    "trial_end_date" "date",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "updated_by" "uuid",
    "created_by" "uuid",
    "renewal_at" timestamp with time zone,
    "trial_end_at" timestamp with time zone,
    "is_shared" boolean DEFAULT false NOT NULL,
    "status" "text" DEFAULT 'activo'::"text",
    CONSTRAINT "subscriptions_status_check" CHECK (("status" = ANY (ARRAY['activo'::"text", 'cancelado_pagado'::"text", 'inactivo'::"text", 'en_prueba'::"text", 'gratis'::"text", 'exploracion'::"text"])))
);


ALTER TABLE "public"."subscriptions" OWNER TO "postgres";


COMMENT ON COLUMN "public"."subscriptions"."updated_by" IS 'User who last updated this subscription';



COMMENT ON COLUMN "public"."subscriptions"."renewal_at" IS 'Precise renewal timestamp (date+time)';



COMMENT ON COLUMN "public"."subscriptions"."trial_end_at" IS 'Precise trial end timestamp (date+time)';



COMMENT ON COLUMN "public"."subscriptions"."is_shared" IS 'When true this subscription is shared among multiple users and appears in all data-scope views';



CREATE TABLE IF NOT EXISTS "public"."transactions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "category_id" "uuid",
    "description" character varying(255),
    "amount_ars" numeric(14,2) DEFAULT 0,
    "amount_usd_oficial" numeric(14,2) DEFAULT 0,
    "amount_usd_crypto" numeric(14,2) DEFAULT 0,
    "transaction_type" "public"."transaction_type" NOT NULL,
    "is_balance_deducting" boolean DEFAULT false NOT NULL,
    "month" integer NOT NULL,
    "year" integer NOT NULL,
    "notes" "text",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "transaction_date" "date" DEFAULT CURRENT_DATE,
    "transfer_direction" character varying(50) DEFAULT NULL::character varying,
    "is_recurring" boolean DEFAULT false,
    "payment_method" character varying(100),
    "is_tax_deductible" boolean,
    "debt_name" character varying(255),
    "is_gross_amount" boolean DEFAULT false,
    "updated_by" "uuid",
    "created_by" "uuid",
    "transaction_occurred_at" timestamp with time zone,
    "is_projected" boolean DEFAULT false NOT NULL,
    "account_id" "uuid",
    "destination_account_id" "uuid",
    "is_account_opening_balance" boolean DEFAULT false NOT NULL,
    CONSTRAINT "transactions_destination_requires_transfer_check" CHECK ((("destination_account_id" IS NULL) OR ("transaction_type" = ANY (ARRAY['transfer'::"public"."transaction_type", 'expense'::"public"."transaction_type"])))),
    CONSTRAINT "transactions_distinct_accounts_check" CHECK ((("destination_account_id" IS NULL) OR ("account_id" IS DISTINCT FROM "destination_account_id"))),
    CONSTRAINT "transactions_transfer_direction_check" CHECK ((("transfer_direction")::"text" = ANY ((ARRAY['entrada'::character varying, 'salida'::character varying])::"text"[])))
);


ALTER TABLE "public"."transactions" OWNER TO "postgres";


COMMENT ON COLUMN "public"."transactions"."transaction_date" IS 'Date-only field (YYYY-MM-DD) representing the exact calendar date entered by the user';



COMMENT ON COLUMN "public"."transactions"."transfer_direction" IS 'Direction of balance-impacting transfers: "entrada" (money entering) or "salida" (money leaving)';



COMMENT ON COLUMN "public"."transactions"."is_recurring" IS 'True if this is a recurring transaction (can override category default)';



COMMENT ON COLUMN "public"."transactions"."payment_method" IS 'Specific payment method for this transaction (overrides category default)';



COMMENT ON COLUMN "public"."transactions"."is_tax_deductible" IS 'True if this specific transaction is tax deductible (overrides category default)';



COMMENT ON COLUMN "public"."transactions"."debt_name" IS 'Name of debt being paid (e.g., "Préstamo Personal", "Tarjeta AMEX")';



COMMENT ON COLUMN "public"."transactions"."is_gross_amount" IS 'For income: true if amount is gross (before tax), false if net (after tax)';



COMMENT ON COLUMN "public"."transactions"."updated_by" IS 'User who last updated this transaction';



COMMENT ON COLUMN "public"."transactions"."transaction_occurred_at" IS 'Original timestamp value preserved from legacy TIMESTAMPTZ model';



CREATE TABLE IF NOT EXISTS "public"."user_settings" (
    "user_id" "uuid" NOT NULL,
    "key" "text" NOT NULL,
    "value" "text",
    "description" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."user_settings" OWNER TO "postgres";


ALTER TABLE ONLY "public"."crypto_prices" ALTER COLUMN "id" SET DEFAULT "nextval"('"public"."crypto_prices_id_seq"'::"regclass");



ALTER TABLE ONLY "public"."investment_valuation_snapshots" ALTER COLUMN "id" SET DEFAULT "nextval"('"public"."investment_valuation_snapshots_id_seq"'::"regclass");



ALTER TABLE ONLY "public"."market_prices" ALTER COLUMN "id" SET DEFAULT "nextval"('"public"."market_prices_id_seq"'::"regclass");



ALTER TABLE ONLY "public"."accounts"
    ADD CONSTRAINT "accounts_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."assets"
    ADD CONSTRAINT "assets_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."categories"
    ADD CONSTRAINT "categories_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."crypto_prices"
    ADD CONSTRAINT "crypto_prices_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."dual_investments"
    ADD CONSTRAINT "dual_investments_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."exchange_rates"
    ADD CONSTRAINT "exchange_rates_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."investment_history_corrections"
    ADD CONSTRAINT "investment_history_corrections_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."investment_movements"
    ADD CONSTRAINT "investment_movements_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."investment_valuation_snapshots"
    ADD CONSTRAINT "investment_valuation_snapshots_account_id_recorded_at_key" UNIQUE ("account_id", "recorded_at");



ALTER TABLE ONLY "public"."investment_valuation_snapshots"
    ADD CONSTRAINT "investment_valuation_snapshots_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."invites"
    ADD CONSTRAINT "invites_code_hash_key" UNIQUE ("code_hash");



ALTER TABLE ONLY "public"."invites"
    ADD CONSTRAINT "invites_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."market_prices"
    ADD CONSTRAINT "market_prices_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."member_permissions"
    ADD CONSTRAINT "member_permissions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."pending_deletions"
    ADD CONSTRAINT "pending_deletions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."pending_edits"
    ADD CONSTRAINT "pending_edits_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."settings"
    ADD CONSTRAINT "settings_key_key" UNIQUE ("key");



ALTER TABLE ONLY "public"."settings"
    ADD CONSTRAINT "settings_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."subscription_categories"
    ADD CONSTRAINT "subscription_categories_name_key" UNIQUE ("name");



ALTER TABLE ONLY "public"."subscription_categories"
    ADD CONSTRAINT "subscription_categories_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."subscriptions"
    ADD CONSTRAINT "subscriptions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."transactions"
    ADD CONSTRAINT "transactions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."user_settings"
    ADD CONSTRAINT "user_settings_pkey" PRIMARY KEY ("user_id", "key");



CREATE INDEX "categories_created_by_idx" ON "public"."categories" USING "btree" ("created_by");



CREATE INDEX "categories_updated_by_idx" ON "public"."categories" USING "btree" ("updated_by");



CREATE INDEX "exchange_rates_created_by_idx" ON "public"."exchange_rates" USING "btree" ("created_by");



CREATE INDEX "exchange_rates_updated_by_idx" ON "public"."exchange_rates" USING "btree" ("updated_by");



CREATE INDEX "idx_accounts_created_by" ON "public"."accounts" USING "btree" ("created_by");



CREATE INDEX "idx_accounts_is_active" ON "public"."accounts" USING "btree" ("is_active");



CREATE INDEX "idx_accounts_type" ON "public"."accounts" USING "btree" ("type");



CREATE INDEX "idx_assets_account" ON "public"."assets" USING "btree" ("account_id");



CREATE INDEX "idx_assets_created_by" ON "public"."assets" USING "btree" ("created_by");



CREATE INDEX "idx_assets_status" ON "public"."assets" USING "btree" ("status");



CREATE INDEX "idx_categories_monthly_budget" ON "public"."categories" USING "btree" ("id", "monthly_budget") WHERE ("monthly_budget" IS NOT NULL);



CREATE INDEX "idx_crypto_prices_coin" ON "public"."crypto_prices" USING "btree" ("coin_id", "recorded_at" DESC);



CREATE INDEX "idx_crypto_prices_coin_created_at" ON "public"."crypto_prices" USING "btree" ("coin_id", "created_at" DESC);



CREATE INDEX "idx_crypto_prices_created_at_desc" ON "public"."crypto_prices" USING "btree" ("created_at" DESC);



CREATE INDEX "idx_crypto_prices_date" ON "public"."crypto_prices" USING "btree" ("recorded_at" DESC);



CREATE INDEX "idx_crypto_prices_sync_run_id" ON "public"."crypto_prices" USING "btree" ("sync_run_id");



CREATE INDEX "idx_dual_investments_account" ON "public"."dual_investments" USING "btree" ("account_id");



CREATE INDEX "idx_dual_investments_rolled_from" ON "public"."dual_investments" USING "btree" ("rolled_from_id");



CREATE INDEX "idx_dual_investments_settled_asset" ON "public"."dual_investments" USING "btree" ("settled_asset_id");



CREATE INDEX "idx_dual_investments_source_status" ON "public"."dual_investments" USING "btree" ("source_asset_id", "status");



CREATE INDEX "idx_dual_investments_status_settlement" ON "public"."dual_investments" USING "btree" ("status", "settlement_date");



CREATE INDEX "idx_exchange_rates_created_at_desc" ON "public"."exchange_rates" USING "btree" ("created_at" DESC);



CREATE INDEX "idx_exchange_rates_date" ON "public"."exchange_rates" USING "btree" ("recorded_at");



CREATE INDEX "idx_exchange_rates_rate_type_created_at_desc" ON "public"."exchange_rates" USING "btree" ("rate_type", "created_at" DESC);



CREATE INDEX "idx_exchange_rates_sync_run_id" ON "public"."exchange_rates" USING "btree" ("sync_run_id");



CREATE INDEX "idx_inv_movements_account" ON "public"."investment_movements" USING "btree" ("account_id");



CREATE INDEX "idx_inv_movements_asset" ON "public"."investment_movements" USING "btree" ("asset_id");



CREATE INDEX "idx_inv_movements_category" ON "public"."investment_movements" USING "btree" ("category_id");



CREATE INDEX "idx_inv_movements_dual_investment" ON "public"."investment_movements" USING "btree" ("dual_investment_id");



CREATE INDEX "idx_inv_movements_group" ON "public"."investment_movements" USING "btree" ("group_id");



CREATE UNIQUE INDEX "idx_inv_movements_one_opening" ON "public"."investment_movements" USING "btree" ("account_id") WHERE (("type")::"text" = 'opening'::"text");



CREATE INDEX "idx_inv_movements_type" ON "public"."investment_movements" USING "btree" ("type");



CREATE INDEX "idx_market_prices_date" ON "public"."market_prices" USING "btree" ("recorded_at" DESC);



CREATE INDEX "idx_market_prices_lookup" ON "public"."market_prices" USING "btree" ("asset_class", "symbol", "created_at" DESC);



CREATE INDEX "idx_subscriptions_renewal" ON "public"."subscriptions" USING "btree" ("renewal_date");



CREATE INDEX "idx_subscriptions_renewal_at" ON "public"."subscriptions" USING "btree" ("renewal_at");



CREATE INDEX "idx_subscriptions_trial_end_at" ON "public"."subscriptions" USING "btree" ("trial_end_at");



CREATE INDEX "idx_transactions_account_id" ON "public"."transactions" USING "btree" ("account_id");



CREATE UNIQUE INDEX "idx_transactions_account_opening_balance" ON "public"."transactions" USING "btree" ("account_id") WHERE ("is_account_opening_balance" = true);



CREATE INDEX "idx_transactions_category" ON "public"."transactions" USING "btree" ("category_id");



CREATE INDEX "idx_transactions_date" ON "public"."transactions" USING "btree" ("transaction_date");



CREATE INDEX "idx_transactions_destination_account_id" ON "public"."transactions" USING "btree" ("destination_account_id");



CREATE INDEX "idx_transactions_is_recurring" ON "public"."transactions" USING "btree" ("is_recurring") WHERE ("is_recurring" = true);



CREATE INDEX "idx_transactions_is_tax_deductible" ON "public"."transactions" USING "btree" ("is_tax_deductible") WHERE ("is_tax_deductible" = true);



CREATE INDEX "idx_transactions_projected_month_year" ON "public"."transactions" USING "btree" ("is_projected", "month", "year");



CREATE INDEX "idx_transactions_transfer_direction" ON "public"."transactions" USING "btree" ("transfer_direction") WHERE ("transfer_direction" IS NOT NULL);



CREATE INDEX "idx_transactions_type" ON "public"."transactions" USING "btree" ("transaction_type");



CREATE INDEX "idx_transactions_year_month" ON "public"."transactions" USING "btree" ("year", "month");



CREATE INDEX "idx_valuation_snapshots_account_date" ON "public"."investment_valuation_snapshots" USING "btree" ("account_id", "recorded_at" DESC);



CREATE INDEX "investment_history_corrections_account_idx" ON "public"."investment_history_corrections" USING "btree" ("account_id", "created_at" DESC);



CREATE INDEX "investment_history_corrections_movement_idx" ON "public"."investment_history_corrections" USING "btree" ("movement_id");



CREATE INDEX "investment_movements_created_at_id_idx" ON "public"."investment_movements" USING "btree" ("created_at", "id");



CREATE INDEX "invites_pending_idx" ON "public"."invites" USING "btree" ("created_at" DESC) WHERE (("redeemed_at" IS NULL) AND ("revoked_at" IS NULL));



CREATE UNIQUE INDEX "member_permissions_global_resource_unique" ON "public"."member_permissions" USING "btree" ("resource_type") WHERE ("user_id" IS NULL);



CREATE UNIQUE INDEX "member_permissions_user_resource_unique" ON "public"."member_permissions" USING "btree" ("user_id", "resource_type") WHERE ("user_id" IS NOT NULL);



CREATE INDEX "pending_deletions_requested_by_idx" ON "public"."pending_deletions" USING "btree" ("requested_by");



CREATE INDEX "pending_deletions_resource_type_idx" ON "public"."pending_deletions" USING "btree" ("resource_type", "resource_id");



CREATE INDEX "pending_deletions_status_idx" ON "public"."pending_deletions" USING "btree" ("status");



CREATE INDEX "profiles_active_idx" ON "public"."profiles" USING "btree" ("id") WHERE ("deleted_at" IS NULL);



CREATE INDEX "subscriptions_created_by_idx" ON "public"."subscriptions" USING "btree" ("created_by");



CREATE INDEX "subscriptions_updated_by_idx" ON "public"."subscriptions" USING "btree" ("updated_by");



CREATE INDEX "transactions_created_by_idx" ON "public"."transactions" USING "btree" ("created_by");



CREATE INDEX "transactions_updated_by_idx" ON "public"."transactions" USING "btree" ("updated_by");



CREATE OR REPLACE TRIGGER "delete_account_opening_balance_transaction" BEFORE DELETE ON "public"."accounts" FOR EACH ROW EXECUTE FUNCTION "public"."sync_account_opening_balance_transaction"();



CREATE OR REPLACE TRIGGER "profiles_updated_at" BEFORE UPDATE ON "public"."profiles" FOR EACH ROW EXECUTE FUNCTION "public"."handle_updated_at"();



CREATE OR REPLACE TRIGGER "protect_account_opening_balance_delete" BEFORE DELETE ON "public"."transactions" FOR EACH ROW WHEN (("old"."is_account_opening_balance" = true)) EXECUTE FUNCTION "public"."protect_account_opening_balance_transaction"();



CREATE OR REPLACE TRIGGER "protect_account_opening_balance_update" BEFORE UPDATE ON "public"."transactions" FOR EACH ROW WHEN (("old"."is_account_opening_balance" = true)) EXECUTE FUNCTION "public"."protect_account_opening_balance_transaction"();



CREATE OR REPLACE TRIGGER "protect_system_category_delete" BEFORE DELETE ON "public"."categories" FOR EACH ROW WHEN (("old"."is_system" = true)) EXECUTE FUNCTION "public"."protect_system_category"();



CREATE OR REPLACE TRIGGER "protect_system_category_update" BEFORE UPDATE ON "public"."categories" FOR EACH ROW WHEN (("old"."is_system" = true)) EXECUTE FUNCTION "public"."protect_system_category"();



CREATE OR REPLACE TRIGGER "sync_account_opening_balance_transaction" AFTER INSERT OR UPDATE OF "name", "currency", "initial_balance", "initial_balance_date", "created_by", "updated_by" ON "public"."accounts" FOR EACH ROW EXECUTE FUNCTION "public"."sync_account_opening_balance_transaction"();



CREATE OR REPLACE TRIGGER "update_categories_updated_at" BEFORE UPDATE ON "public"."categories" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



CREATE OR REPLACE TRIGGER "update_settings_updated_at" BEFORE UPDATE ON "public"."settings" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



CREATE OR REPLACE TRIGGER "update_subscriptions_updated_at" BEFORE UPDATE ON "public"."subscriptions" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



CREATE OR REPLACE TRIGGER "update_transactions_updated_at" BEFORE UPDATE ON "public"."transactions" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



CREATE OR REPLACE TRIGGER "validate_transaction_account_semantics" BEFORE INSERT OR UPDATE OF "category_id", "transaction_type", "account_id", "destination_account_id", "amount_ars", "amount_usd_oficial" ON "public"."transactions" FOR EACH ROW EXECUTE FUNCTION "public"."validate_transaction_account_semantics"();



ALTER TABLE ONLY "public"."accounts"
    ADD CONSTRAINT "accounts_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."accounts"
    ADD CONSTRAINT "accounts_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."assets"
    ADD CONSTRAINT "assets_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."assets"
    ADD CONSTRAINT "assets_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."assets"
    ADD CONSTRAINT "assets_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."categories"
    ADD CONSTRAINT "categories_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."categories"
    ADD CONSTRAINT "categories_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."dual_investments"
    ADD CONSTRAINT "dual_investments_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."dual_investments"
    ADD CONSTRAINT "dual_investments_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."dual_investments"
    ADD CONSTRAINT "dual_investments_rolled_from_id_fkey" FOREIGN KEY ("rolled_from_id") REFERENCES "public"."dual_investments"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."dual_investments"
    ADD CONSTRAINT "dual_investments_settled_asset_id_fkey" FOREIGN KEY ("settled_asset_id") REFERENCES "public"."assets"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."dual_investments"
    ADD CONSTRAINT "dual_investments_source_asset_id_fkey" FOREIGN KEY ("source_asset_id") REFERENCES "public"."assets"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."dual_investments"
    ADD CONSTRAINT "dual_investments_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."exchange_rates"
    ADD CONSTRAINT "exchange_rates_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."exchange_rates"
    ADD CONSTRAINT "exchange_rates_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."investment_history_corrections"
    ADD CONSTRAINT "investment_history_corrections_applied_by_fkey" FOREIGN KEY ("applied_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."investment_history_corrections"
    ADD CONSTRAINT "investment_history_corrections_pending_edit_id_fkey" FOREIGN KEY ("pending_edit_id") REFERENCES "public"."pending_edits"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."investment_history_corrections"
    ADD CONSTRAINT "investment_history_corrections_requested_by_fkey" FOREIGN KEY ("requested_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."investment_movements"
    ADD CONSTRAINT "investment_movements_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."investment_movements"
    ADD CONSTRAINT "investment_movements_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "public"."assets"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."investment_movements"
    ADD CONSTRAINT "investment_movements_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."investment_movements"
    ADD CONSTRAINT "investment_movements_counter_asset_id_fkey" FOREIGN KEY ("counter_asset_id") REFERENCES "public"."assets"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."investment_movements"
    ADD CONSTRAINT "investment_movements_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."investment_movements"
    ADD CONSTRAINT "investment_movements_dual_investment_id_fkey" FOREIGN KEY ("dual_investment_id") REFERENCES "public"."dual_investments"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."investment_valuation_snapshots"
    ADD CONSTRAINT "investment_valuation_snapshots_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."invites"
    ADD CONSTRAINT "invites_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."invites"
    ADD CONSTRAINT "invites_redeemed_by_fkey" FOREIGN KEY ("redeemed_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."member_permissions"
    ADD CONSTRAINT "member_permissions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."pending_deletions"
    ADD CONSTRAINT "pending_deletions_requested_by_fkey" FOREIGN KEY ("requested_by") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."pending_deletions"
    ADD CONSTRAINT "pending_deletions_resolved_by_fkey" FOREIGN KEY ("resolved_by") REFERENCES "auth"."users"("id");



ALTER TABLE ONLY "public"."pending_edits"
    ADD CONSTRAINT "pending_edits_requested_by_fkey" FOREIGN KEY ("requested_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."pending_edits"
    ADD CONSTRAINT "pending_edits_resolved_by_fkey" FOREIGN KEY ("resolved_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_deleted_by_fkey" FOREIGN KEY ("deleted_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_id_fkey" FOREIGN KEY ("id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."subscriptions"
    ADD CONSTRAINT "subscriptions_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."subscriptions"
    ADD CONSTRAINT "subscriptions_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."transactions"
    ADD CONSTRAINT "transactions_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."transactions"
    ADD CONSTRAINT "transactions_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."transactions"
    ADD CONSTRAINT "transactions_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."transactions"
    ADD CONSTRAINT "transactions_destination_account_id_fkey" FOREIGN KEY ("destination_account_id") REFERENCES "public"."accounts"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."transactions"
    ADD CONSTRAINT "transactions_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."user_settings"
    ADD CONSTRAINT "user_settings_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



CREATE POLICY "Admins can update pending_edits" ON "public"."pending_edits" FOR UPDATE TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."role" = 'admin'::"text")))));



CREATE POLICY "Admins can write member_permissions" ON "public"."member_permissions" TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."role" = 'admin'::"text"))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND ("profiles"."role" = 'admin'::"text")))));



CREATE POLICY "Authenticated users can read member_permissions" ON "public"."member_permissions" FOR SELECT TO "authenticated" USING (true);



CREATE POLICY "Authenticated users can read pending_edits" ON "public"."pending_edits" FOR SELECT TO "authenticated" USING (true);



CREATE POLICY "Users can delete their own settings" ON "public"."user_settings" FOR DELETE USING (("auth"."uid"() = "user_id"));



CREATE POLICY "Users can insert their own settings" ON "public"."user_settings" FOR INSERT WITH CHECK (("auth"."uid"() = "user_id"));



CREATE POLICY "Users can request their own pending_edits" ON "public"."pending_edits" FOR INSERT TO "authenticated" WITH CHECK (("public"."can_write"() AND ("requested_by" = "auth"."uid"())));



CREATE POLICY "Users can update their own settings" ON "public"."user_settings" FOR UPDATE USING (("auth"."uid"() = "user_id")) WITH CHECK (("auth"."uid"() = "user_id"));



CREATE POLICY "Users can view their own settings" ON "public"."user_settings" FOR SELECT USING (("auth"."uid"() = "user_id"));



ALTER TABLE "public"."accounts" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "accounts_delete_own_or_admin" ON "public"."accounts" FOR DELETE USING (("public"."is_admin"() OR (("created_by" = "auth"."uid"()) AND "public"."can_write"() AND "public"."can_modify_own"('account'::"text"))));



CREATE POLICY "accounts_insert_owned" ON "public"."accounts" FOR INSERT WITH CHECK (("public"."can_write"() AND ("created_by" = "auth"."uid"())));



CREATE POLICY "accounts_select_all" ON "public"."accounts" FOR SELECT USING (("auth"."role"() = 'authenticated'::"text"));



CREATE POLICY "accounts_update_own_or_admin" ON "public"."accounts" FOR UPDATE USING (("public"."is_admin"() OR (("created_by" = "auth"."uid"()) AND "public"."can_write"() AND "public"."can_modify_own"('account'::"text"))));



ALTER TABLE "public"."assets" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "assets_delete_admin" ON "public"."assets" FOR DELETE USING ("public"."is_admin"());



CREATE POLICY "assets_insert_owned" ON "public"."assets" FOR INSERT WITH CHECK (("public"."can_write"() AND ("created_by" = "auth"."uid"()) AND (EXISTS ( SELECT 1
   FROM "public"."accounts" "a"
  WHERE (("a"."id" = "assets"."account_id") AND (("a"."type")::"text" = 'investment'::"text") AND (("a"."created_by" = "auth"."uid"()) OR "public"."is_admin"() OR ("a"."id" = '00000000-0000-0000-0000-000000000099'::"uuid")))))));



CREATE POLICY "assets_select_all" ON "public"."assets" FOR SELECT USING (("auth"."role"() = 'authenticated'::"text"));



CREATE POLICY "assets_update_own_or_admin" ON "public"."assets" FOR UPDATE USING ((("auth"."uid"() = "created_by") OR "public"."is_admin"())) WITH CHECK ((("auth"."uid"() = "created_by") OR "public"."is_admin"()));



ALTER TABLE "public"."categories" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "categories_delete_admin" ON "public"."categories" FOR DELETE USING ("public"."is_admin"());



CREATE POLICY "categories_insert_owned" ON "public"."categories" FOR INSERT WITH CHECK (("public"."can_write"() AND ("created_by" = "auth"."uid"()) AND ("is_system" = false)));



CREATE POLICY "categories_select_all" ON "public"."categories" FOR SELECT USING (("auth"."role"() = 'authenticated'::"text"));



CREATE POLICY "categories_update_admin" ON "public"."categories" FOR UPDATE USING ("public"."is_admin"());



ALTER TABLE "public"."crypto_prices" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "crypto_prices_delete_service_only" ON "public"."crypto_prices" FOR DELETE USING (("auth"."role"() = 'service_role'::"text"));



CREATE POLICY "crypto_prices_insert_service_only" ON "public"."crypto_prices" FOR INSERT WITH CHECK (("auth"."role"() = 'service_role'::"text"));



CREATE POLICY "crypto_prices_select_all" ON "public"."crypto_prices" FOR SELECT USING (("auth"."role"() = 'authenticated'::"text"));



CREATE POLICY "crypto_prices_update_service_only" ON "public"."crypto_prices" FOR UPDATE USING (("auth"."role"() = 'service_role'::"text")) WITH CHECK (("auth"."role"() = 'service_role'::"text"));



ALTER TABLE "public"."dual_investments" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "dual_investments_delete_admin" ON "public"."dual_investments" FOR DELETE USING ("public"."is_admin"());



CREATE POLICY "dual_investments_insert_owned" ON "public"."dual_investments" FOR INSERT WITH CHECK (("public"."can_write"() AND ("created_by" = "auth"."uid"()) AND (EXISTS ( SELECT 1
   FROM "public"."accounts" "a"
  WHERE (("a"."id" = "dual_investments"."account_id") AND (("a"."type")::"text" = 'investment'::"text") AND (("a"."created_by" = "auth"."uid"()) OR "public"."is_admin"() OR ("a"."id" = '00000000-0000-0000-0000-000000000099'::"uuid")))))));



CREATE POLICY "dual_investments_select_all" ON "public"."dual_investments" FOR SELECT USING (("auth"."role"() = 'authenticated'::"text"));



CREATE POLICY "dual_investments_update_own_or_admin" ON "public"."dual_investments" FOR UPDATE USING ((("auth"."uid"() = "created_by") OR "public"."is_admin"())) WITH CHECK ((("auth"."uid"() = "created_by") OR "public"."is_admin"()));



ALTER TABLE "public"."exchange_rates" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "exchange_rates_delete_admin" ON "public"."exchange_rates" FOR DELETE USING ("public"."is_admin"());



CREATE POLICY "exchange_rates_insert_admin" ON "public"."exchange_rates" FOR INSERT WITH CHECK ("public"."is_admin"());



CREATE POLICY "exchange_rates_select_all" ON "public"."exchange_rates" FOR SELECT USING (("auth"."role"() = 'authenticated'::"text"));



CREATE POLICY "exchange_rates_update_admin" ON "public"."exchange_rates" FOR UPDATE USING ("public"."is_admin"());



CREATE POLICY "inv_movements_delete_own_or_admin" ON "public"."investment_movements" FOR DELETE USING ((("auth"."uid"() = "created_by") OR "public"."is_admin"()));



CREATE POLICY "inv_movements_insert_owned" ON "public"."investment_movements" FOR INSERT WITH CHECK (("public"."can_write"() AND ("created_by" = "auth"."uid"()) AND (EXISTS ( SELECT 1
   FROM "public"."accounts" "a"
  WHERE (("a"."id" = "investment_movements"."account_id") AND (("a"."type")::"text" = 'investment'::"text") AND (("a"."created_by" = "auth"."uid"()) OR "public"."is_admin"() OR ("a"."id" = '00000000-0000-0000-0000-000000000099'::"uuid")))))));



CREATE POLICY "inv_movements_select_all" ON "public"."investment_movements" FOR SELECT USING (("auth"."role"() = 'authenticated'::"text"));



CREATE POLICY "inv_movements_update_own_or_admin" ON "public"."investment_movements" FOR UPDATE USING ((("auth"."uid"() = "created_by") OR "public"."is_admin"())) WITH CHECK ((("auth"."uid"() = "created_by") OR "public"."is_admin"()));



ALTER TABLE "public"."investment_history_corrections" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "investment_history_corrections_select" ON "public"."investment_history_corrections" FOR SELECT TO "authenticated" USING ((( SELECT "public"."is_admin"() AS "is_admin") OR ("requested_by" = ( SELECT "auth"."uid"() AS "uid")) OR ("applied_by" = ( SELECT "auth"."uid"() AS "uid"))));



ALTER TABLE "public"."investment_movements" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."investment_valuation_snapshots" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."invites" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "invites_delete_admin" ON "public"."invites" FOR DELETE TO "authenticated" USING ("public"."is_admin"());



CREATE POLICY "invites_insert_admin" ON "public"."invites" FOR INSERT TO "authenticated" WITH CHECK ("public"."is_admin"());



CREATE POLICY "invites_select_admin" ON "public"."invites" FOR SELECT TO "authenticated" USING ("public"."is_admin"());



CREATE POLICY "invites_update_admin" ON "public"."invites" FOR UPDATE TO "authenticated" USING ("public"."is_admin"()) WITH CHECK ("public"."is_admin"());



ALTER TABLE "public"."market_prices" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "market_prices_delete_service_only" ON "public"."market_prices" FOR DELETE USING (("auth"."role"() = 'service_role'::"text"));



CREATE POLICY "market_prices_insert_service_only" ON "public"."market_prices" FOR INSERT WITH CHECK (("auth"."role"() = 'service_role'::"text"));



CREATE POLICY "market_prices_select_all" ON "public"."market_prices" FOR SELECT USING (("auth"."role"() = 'authenticated'::"text"));



CREATE POLICY "market_prices_update_service_only" ON "public"."market_prices" FOR UPDATE USING (("auth"."role"() = 'service_role'::"text")) WITH CHECK (("auth"."role"() = 'service_role'::"text"));



ALTER TABLE "public"."member_permissions" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."pending_deletions" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "pending_deletions_insert" ON "public"."pending_deletions" FOR INSERT WITH CHECK (("public"."can_write"() AND ("auth"."uid"() = "requested_by")));



CREATE POLICY "pending_deletions_select_admin" ON "public"."pending_deletions" FOR SELECT USING ("public"."is_admin"());



CREATE POLICY "pending_deletions_select_own" ON "public"."pending_deletions" FOR SELECT USING (("auth"."uid"() = "requested_by"));



CREATE POLICY "pending_deletions_update_admin" ON "public"."pending_deletions" FOR UPDATE USING ("public"."is_admin"());



ALTER TABLE "public"."pending_edits" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."profiles" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "profiles_delete_admin" ON "public"."profiles" FOR DELETE USING (((NOT "is_system") AND (EXISTS ( SELECT 1
   FROM "public"."profiles" "profiles_1"
  WHERE (("profiles_1"."id" = "auth"."uid"()) AND ("profiles_1"."role" = 'admin'::"text"))))));



CREATE POLICY "profiles_insert_service" ON "public"."profiles" FOR INSERT WITH CHECK (false);



CREATE POLICY "profiles_select_all" ON "public"."profiles" FOR SELECT USING (("auth"."role"() = 'authenticated'::"text"));



CREATE POLICY "profiles_update_own" ON "public"."profiles" FOR UPDATE USING ((("auth"."uid"() = "id") AND ("deleted_at" IS NULL)));



ALTER TABLE "public"."settings" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "settings_delete_admin" ON "public"."settings" FOR DELETE USING ("public"."is_admin"());



CREATE POLICY "settings_insert_admin" ON "public"."settings" FOR INSERT WITH CHECK ("public"."is_admin"());



CREATE POLICY "settings_select_all" ON "public"."settings" FOR SELECT USING (("auth"."role"() = 'authenticated'::"text"));



CREATE POLICY "settings_update_admin" ON "public"."settings" FOR UPDATE USING ("public"."is_admin"());



CREATE POLICY "sub_categories_delete_admin" ON "public"."subscription_categories" FOR DELETE USING ("public"."is_admin"());



CREATE POLICY "sub_categories_insert_admin" ON "public"."subscription_categories" FOR INSERT WITH CHECK ("public"."is_admin"());



CREATE POLICY "sub_categories_select_auth" ON "public"."subscription_categories" FOR SELECT USING (("auth"."role"() = 'authenticated'::"text"));



ALTER TABLE "public"."subscription_categories" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."subscriptions" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "subscriptions_delete_own_or_admin" ON "public"."subscriptions" FOR DELETE USING (("public"."is_admin"() OR (("created_by" = "auth"."uid"()) AND "public"."can_write"() AND "public"."can_modify_own"('subscription'::"text"))));



CREATE POLICY "subscriptions_insert_auth" ON "public"."subscriptions" FOR INSERT WITH CHECK ("public"."can_write"());



CREATE POLICY "subscriptions_select_all" ON "public"."subscriptions" FOR SELECT USING (("auth"."role"() = 'authenticated'::"text"));



CREATE POLICY "subscriptions_update_own_or_admin" ON "public"."subscriptions" FOR UPDATE USING (("public"."is_admin"() OR ("public"."can_write"() AND ("created_by" = "auth"."uid"()))));



ALTER TABLE "public"."transactions" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "transactions_delete_own_or_admin" ON "public"."transactions" FOR DELETE USING (("public"."is_admin"() OR (("created_by" = "auth"."uid"()) AND "public"."can_write"() AND ("is_account_opening_balance" = false) AND (("is_projected" = true) OR "public"."can_modify_own"('transaction'::"text")))));



CREATE POLICY "transactions_insert_owned" ON "public"."transactions" FOR INSERT WITH CHECK (("public"."can_write"() AND ("created_by" = "auth"."uid"()) AND ("is_account_opening_balance" = false)));



CREATE POLICY "transactions_select_all" ON "public"."transactions" FOR SELECT USING (("auth"."role"() = 'authenticated'::"text"));



CREATE POLICY "transactions_update_own_or_admin" ON "public"."transactions" FOR UPDATE USING (("public"."is_admin"() OR (("created_by" = "auth"."uid"()) AND "public"."can_write"() AND ("is_account_opening_balance" = false) AND (("is_projected" = true) OR "public"."can_modify_own"('transaction'::"text")))));



ALTER TABLE "public"."user_settings" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "valuation_snapshots_delete_service_only" ON "public"."investment_valuation_snapshots" FOR DELETE USING (("auth"."role"() = 'service_role'::"text"));



CREATE POLICY "valuation_snapshots_insert_service_only" ON "public"."investment_valuation_snapshots" FOR INSERT WITH CHECK (("auth"."role"() = 'service_role'::"text"));



CREATE POLICY "valuation_snapshots_select_all" ON "public"."investment_valuation_snapshots" FOR SELECT USING (("auth"."role"() = 'authenticated'::"text"));



CREATE POLICY "valuation_snapshots_update_service_only" ON "public"."investment_valuation_snapshots" FOR UPDATE USING (("auth"."role"() = 'service_role'::"text")) WITH CHECK (("auth"."role"() = 'service_role'::"text"));





ALTER PUBLICATION "supabase_realtime" OWNER TO "postgres";





GRANT USAGE ON SCHEMA "public" TO "postgres";
GRANT USAGE ON SCHEMA "public" TO "anon";
GRANT USAGE ON SCHEMA "public" TO "authenticated";
GRANT USAGE ON SCHEMA "public" TO "service_role";































































































































































REVOKE ALL ON FUNCTION "public"."_assert_can_mutate_asset"("p_asset_id" "uuid", "p_is_admin" boolean) FROM PUBLIC;



REVOKE ALL ON FUNCTION "public"."_assert_can_mutate_investment_account"("p_account_id" "uuid", "p_is_admin" boolean) FROM PUBLIC;



REVOKE ALL ON FUNCTION "public"."_assert_investment_rpc_actor"("p_actor" "uuid") FROM PUBLIC;



REVOKE ALL ON FUNCTION "public"."_reduce_source_asset"("p_from" "jsonb") FROM PUBLIC;



REVOKE ALL ON FUNCTION "public"."_upsert_target_asset"("p_to" "jsonb") FROM PUBLIC;



REVOKE ALL ON FUNCTION "public"."apply_asset_change"("p_asset" "jsonb", "p_movement" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."apply_asset_change"("p_asset" "jsonb", "p_movement" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."apply_asset_change"("p_asset" "jsonb", "p_movement" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "public"."apply_asset_move"("p_from" "jsonb", "p_to" "jsonb", "p_move" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."apply_asset_move"("p_from" "jsonb", "p_to" "jsonb", "p_move" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."apply_asset_move"("p_from" "jsonb", "p_to" "jsonb", "p_move" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "public"."apply_asset_swap"("p_from" "jsonb", "p_to" "jsonb", "p_movement" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."apply_asset_swap"("p_from" "jsonb", "p_to" "jsonb", "p_movement" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."apply_asset_swap"("p_from" "jsonb", "p_to" "jsonb", "p_movement" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "public"."apply_dual_investment_cancel"("p_cancel" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."apply_dual_investment_cancel"("p_cancel" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."apply_dual_investment_cancel"("p_cancel" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "public"."apply_dual_investment_open"("p_source" "jsonb", "p_contract" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."apply_dual_investment_open"("p_source" "jsonb", "p_contract" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."apply_dual_investment_open"("p_source" "jsonb", "p_contract" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "public"."apply_dual_investment_settle"("p_settlement" "jsonb", "p_next" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."apply_dual_investment_settle"("p_settlement" "jsonb", "p_next" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."apply_dual_investment_settle"("p_settlement" "jsonb", "p_next" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "public"."can_modify_own"("resource" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."can_modify_own"("resource" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."can_modify_own"("resource" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."can_write"() TO "anon";
GRANT ALL ON FUNCTION "public"."can_write"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."can_write"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."correct_investment_movement"("p_movement_id" "uuid", "p_correction" "jsonb", "p_request_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."correct_investment_movement"("p_movement_id" "uuid", "p_correction" "jsonb", "p_request_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."correct_investment_movement"("p_movement_id" "uuid", "p_correction" "jsonb", "p_request_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."delete_dual_investment"("p_dual_investment_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."delete_dual_investment"("p_dual_investment_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."delete_dual_investment"("p_dual_investment_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."delete_investment_account"("p_account_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."delete_investment_account"("p_account_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."delete_investment_account"("p_account_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."delete_investment_asset"("p_asset_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."delete_investment_asset"("p_asset_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."delete_investment_asset"("p_asset_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."generate_avatar_color"("name" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."generate_avatar_color"("name" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."generate_avatar_color"("name" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."handle_new_user"() TO "anon";
GRANT ALL ON FUNCTION "public"."handle_new_user"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."handle_new_user"() TO "service_role";



GRANT ALL ON FUNCTION "public"."handle_updated_at"() TO "anon";
GRANT ALL ON FUNCTION "public"."handle_updated_at"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."handle_updated_at"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."investment_movement_dependency_ids"("p_movement_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."investment_movement_dependency_ids"("p_movement_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."investment_movement_dependency_ids"("p_movement_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."is_admin"() TO "anon";
GRANT ALL ON FUNCTION "public"."is_admin"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_admin"() TO "service_role";



GRANT ALL ON FUNCTION "public"."is_onboarding_complete"() TO "anon";
GRANT ALL ON FUNCTION "public"."is_onboarding_complete"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_onboarding_complete"() TO "service_role";



GRANT ALL ON FUNCTION "public"."protect_account_opening_balance_transaction"() TO "anon";
GRANT ALL ON FUNCTION "public"."protect_account_opening_balance_transaction"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."protect_account_opening_balance_transaction"() TO "service_role";



GRANT ALL ON FUNCTION "public"."protect_system_category"() TO "anon";
GRANT ALL ON FUNCTION "public"."protect_system_category"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."protect_system_category"() TO "service_role";



GRANT ALL ON FUNCTION "public"."sync_account_opening_balance_transaction"() TO "anon";
GRANT ALL ON FUNCTION "public"."sync_account_opening_balance_transaction"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."sync_account_opening_balance_transaction"() TO "service_role";



GRANT ALL ON FUNCTION "public"."update_updated_at_column"() TO "anon";
GRANT ALL ON FUNCTION "public"."update_updated_at_column"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_updated_at_column"() TO "service_role";



GRANT ALL ON FUNCTION "public"."validate_transaction_account_semantics"() TO "anon";
GRANT ALL ON FUNCTION "public"."validate_transaction_account_semantics"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."validate_transaction_account_semantics"() TO "service_role";


















GRANT ALL ON TABLE "public"."accounts" TO "anon";
GRANT ALL ON TABLE "public"."accounts" TO "authenticated";
GRANT ALL ON TABLE "public"."accounts" TO "service_role";



GRANT ALL ON TABLE "public"."assets" TO "anon";
GRANT ALL ON TABLE "public"."assets" TO "authenticated";
GRANT ALL ON TABLE "public"."assets" TO "service_role";



GRANT ALL ON TABLE "public"."categories" TO "anon";
GRANT ALL ON TABLE "public"."categories" TO "authenticated";
GRANT ALL ON TABLE "public"."categories" TO "service_role";



GRANT ALL ON TABLE "public"."crypto_prices" TO "anon";
GRANT ALL ON TABLE "public"."crypto_prices" TO "authenticated";
GRANT ALL ON TABLE "public"."crypto_prices" TO "service_role";



GRANT ALL ON SEQUENCE "public"."crypto_prices_id_seq" TO "anon";
GRANT ALL ON SEQUENCE "public"."crypto_prices_id_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."crypto_prices_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."dual_investments" TO "anon";
GRANT ALL ON TABLE "public"."dual_investments" TO "authenticated";
GRANT ALL ON TABLE "public"."dual_investments" TO "service_role";



GRANT ALL ON TABLE "public"."exchange_rates" TO "anon";
GRANT ALL ON TABLE "public"."exchange_rates" TO "authenticated";
GRANT ALL ON TABLE "public"."exchange_rates" TO "service_role";



GRANT ALL ON TABLE "public"."investment_history_corrections" TO "service_role";
GRANT SELECT ON TABLE "public"."investment_history_corrections" TO "authenticated";



GRANT ALL ON TABLE "public"."investment_movements" TO "anon";
GRANT ALL ON TABLE "public"."investment_movements" TO "authenticated";
GRANT ALL ON TABLE "public"."investment_movements" TO "service_role";



GRANT ALL ON TABLE "public"."investment_valuation_snapshots" TO "anon";
GRANT ALL ON TABLE "public"."investment_valuation_snapshots" TO "authenticated";
GRANT ALL ON TABLE "public"."investment_valuation_snapshots" TO "service_role";



GRANT ALL ON SEQUENCE "public"."investment_valuation_snapshots_id_seq" TO "anon";
GRANT ALL ON SEQUENCE "public"."investment_valuation_snapshots_id_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."investment_valuation_snapshots_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."invites" TO "anon";
GRANT ALL ON TABLE "public"."invites" TO "authenticated";
GRANT ALL ON TABLE "public"."invites" TO "service_role";



GRANT ALL ON TABLE "public"."market_prices" TO "anon";
GRANT ALL ON TABLE "public"."market_prices" TO "authenticated";
GRANT ALL ON TABLE "public"."market_prices" TO "service_role";



GRANT ALL ON SEQUENCE "public"."market_prices_id_seq" TO "anon";
GRANT ALL ON SEQUENCE "public"."market_prices_id_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."market_prices_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."member_permissions" TO "anon";
GRANT ALL ON TABLE "public"."member_permissions" TO "authenticated";
GRANT ALL ON TABLE "public"."member_permissions" TO "service_role";



GRANT ALL ON TABLE "public"."pending_deletions" TO "anon";
GRANT ALL ON TABLE "public"."pending_deletions" TO "authenticated";
GRANT ALL ON TABLE "public"."pending_deletions" TO "service_role";



GRANT ALL ON TABLE "public"."pending_edits" TO "anon";
GRANT ALL ON TABLE "public"."pending_edits" TO "authenticated";
GRANT ALL ON TABLE "public"."pending_edits" TO "service_role";



GRANT ALL ON TABLE "public"."profiles" TO "anon";
GRANT ALL ON TABLE "public"."profiles" TO "authenticated";
GRANT ALL ON TABLE "public"."profiles" TO "service_role";



GRANT ALL ON TABLE "public"."settings" TO "anon";
GRANT ALL ON TABLE "public"."settings" TO "authenticated";
GRANT ALL ON TABLE "public"."settings" TO "service_role";



GRANT ALL ON TABLE "public"."subscription_categories" TO "anon";
GRANT ALL ON TABLE "public"."subscription_categories" TO "authenticated";
GRANT ALL ON TABLE "public"."subscription_categories" TO "service_role";



GRANT ALL ON TABLE "public"."subscriptions" TO "anon";
GRANT ALL ON TABLE "public"."subscriptions" TO "authenticated";
GRANT ALL ON TABLE "public"."subscriptions" TO "service_role";



GRANT ALL ON TABLE "public"."transactions" TO "anon";
GRANT ALL ON TABLE "public"."transactions" TO "authenticated";
GRANT ALL ON TABLE "public"."transactions" TO "service_role";



GRANT ALL ON TABLE "public"."user_settings" TO "anon";
GRANT ALL ON TABLE "public"."user_settings" TO "authenticated";
GRANT ALL ON TABLE "public"."user_settings" TO "service_role";









ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "service_role";
































--
-- Dumped schema changes for auth and storage
--

CREATE OR REPLACE TRIGGER "on_auth_user_created" AFTER INSERT ON "auth"."users" FOR EACH ROW EXECUTE FUNCTION "public"."handle_new_user"();



CREATE POLICY "avatars_delete_own" ON "storage"."objects" FOR DELETE USING ((("bucket_id" = 'avatars'::"text") AND ("auth"."role"() = 'authenticated'::"text") AND "public"."can_write"() AND (("storage"."foldername"("name"))[1] = ("auth"."uid"())::"text")));



CREATE POLICY "avatars_insert_own" ON "storage"."objects" FOR INSERT WITH CHECK ((("bucket_id" = 'avatars'::"text") AND ("auth"."role"() = 'authenticated'::"text") AND "public"."can_write"() AND (("storage"."foldername"("name"))[1] = ("auth"."uid"())::"text")));



CREATE POLICY "avatars_select_all" ON "storage"."objects" FOR SELECT USING (("bucket_id" = 'avatars'::"text"));



CREATE POLICY "avatars_update_own" ON "storage"."objects" FOR UPDATE USING ((("bucket_id" = 'avatars'::"text") AND ("auth"."role"() = 'authenticated'::"text") AND "public"."can_write"() AND (("storage"."foldername"("name"))[1] = ("auth"."uid"())::"text")));

-- Preserve the effective access rules from the original migration history.
-- The audit table is readable by authenticated users and writable only by
-- service_role, matching the original migration history.
REVOKE ALL ON TABLE public.investment_history_corrections
  FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.investment_history_corrections TO authenticated;
GRANT ALL ON TABLE public.investment_history_corrections TO service_role;

-- Restore effective function EXECUTE permissions lost by the schema-only squash.
-- Generated from a comparison of two isolated, migration-only databases.

REVOKE ALL ON FUNCTION public._assert_can_mutate_asset(uuid, boolean) FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public._assert_can_mutate_investment_account(uuid, boolean) FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public._assert_investment_rpc_actor(uuid) FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public._reduce_source_asset(jsonb) FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public._upsert_target_asset(jsonb) FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.apply_asset_change(jsonb, jsonb) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.apply_asset_change(jsonb, jsonb) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.apply_asset_move(jsonb, jsonb, jsonb) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.apply_asset_move(jsonb, jsonb, jsonb) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.apply_asset_swap(jsonb, jsonb, jsonb) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.apply_asset_swap(jsonb, jsonb, jsonb) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.apply_dual_investment_cancel(jsonb) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.apply_dual_investment_cancel(jsonb) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.apply_dual_investment_open(jsonb, jsonb) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.apply_dual_investment_open(jsonb, jsonb) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.apply_dual_investment_settle(jsonb, jsonb) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.apply_dual_investment_settle(jsonb, jsonb) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.can_modify_own(text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.can_modify_own(text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.correct_investment_movement(uuid, jsonb, uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.correct_investment_movement(uuid, jsonb, uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.delete_dual_investment(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.delete_dual_investment(uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.delete_investment_account(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.delete_investment_account(uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.delete_investment_asset(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.delete_investment_asset(uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.investment_movement_dependency_ids(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.investment_movement_dependency_ids(uuid) TO authenticated, service_role;
