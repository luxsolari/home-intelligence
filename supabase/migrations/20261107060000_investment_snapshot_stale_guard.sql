-- Serialize all valuation inputs and snapshot writes on one durable revision.
-- Conservative household-wide invalidation is intentional: a failed retry is
-- preferable to writing a valuation computed from an obsolete read.
CREATE TABLE home_intelligence_private.investment_valuation_revision (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton), revision bigint NOT NULL
);
INSERT INTO home_intelligence_private.investment_valuation_revision VALUES (true, 0);
ALTER TABLE home_intelligence_private.investment_valuation_revision OWNER TO postgres;
REVOKE ALL ON home_intelligence_private.investment_valuation_revision FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION home_intelligence_private.bump_investment_valuation_revision() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  BEGIN
    PERFORM 1 FROM home_intelligence_private.investment_valuation_revision WHERE singleton FOR UPDATE NOWAIT;
  EXCEPTION WHEN lock_not_available THEN
    RAISE EXCEPTION 'investment valuation contention; retry the entire transaction with a fresh valuation' USING ERRCODE='40001';
  END;
  UPDATE home_intelligence_private.investment_valuation_revision SET revision=revision+1 WHERE singleton;
  RETURN NULL;
END;
$$;
-- Other input tables remain conservatively protected even for empty statements.
DO $$
DECLARE relation regclass;
BEGIN
  FOREACH relation IN ARRAY ARRAY['public.assets'::regclass,
    'public.dual_investments'::regclass,'public.investment_movements'::regclass,
    'public.crypto_prices'::regclass,'public.market_prices'::regclass,
    'public.exchange_rates'::regclass,'home_intelligence_private.investment_legacy_review'::regclass]
  LOOP
    EXECUTE format('CREATE TRIGGER valuation_revision BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON %s FOR EACH STATEMENT EXECUTE FUNCTION home_intelligence_private.bump_investment_valuation_revision()', relation);
  END LOOP;
END;
$$;

-- Lock every referenced account, including non-investment accounts, before
-- classifying transfers. SHARE conflicts with concurrent type updates; NOWAIT
-- fails fast when an endpoint row is already locked. Other triggers and FK
-- actions may acquire locks earlier and require separate concurrency testing.
-- Under REPEATABLE READ a changed locked row raises serialization failure.
CREATE FUNCTION home_intelligence_private.bump_relevant_valuation_revision() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE relevant boolean := false; a record; ids uuid[] := ARRAY[]::uuid[];
BEGIN
  IF TG_TABLE_NAME = 'settings' THEN
    relevant := (TG_OP <> 'INSERT' AND OLD.key = 'user_timezone') OR
                (TG_OP <> 'DELETE' AND NEW.key = 'user_timezone');
  ELSIF TG_TABLE_NAME = 'accounts' THEN
    relevant := (TG_OP <> 'INSERT' AND OLD.type = 'investment') OR
                (TG_OP <> 'DELETE' AND NEW.type = 'investment');
  ELSE
    IF TG_OP <> 'INSERT' AND OLD.transaction_type = 'transfer' THEN
      ids := ids || ARRAY[OLD.account_id, OLD.destination_account_id];
    END IF;
    IF TG_OP <> 'DELETE' AND NEW.transaction_type = 'transfer' THEN
      ids := ids || ARRAY[NEW.account_id, NEW.destination_account_id];
    END IF;
    BEGIN
      FOR a IN SELECT id, type FROM public.accounts WHERE id = ANY(ids) ORDER BY id FOR SHARE NOWAIT LOOP
        relevant := relevant OR a.type = 'investment';
      END LOOP;
    EXCEPTION WHEN lock_not_available THEN
      RAISE EXCEPTION 'investment account contention; retry the entire transaction' USING ERRCODE='40001';
    END;
  END IF;
  IF relevant THEN
    BEGIN
      PERFORM 1 FROM home_intelligence_private.investment_valuation_revision WHERE singleton FOR UPDATE NOWAIT;
    EXCEPTION WHEN lock_not_available THEN
      RAISE EXCEPTION 'investment valuation contention; retry the entire transaction with a fresh valuation' USING ERRCODE='40001';
    END;
    UPDATE home_intelligence_private.investment_valuation_revision SET revision=revision+1 WHERE singleton;
  END IF;
  RETURN NULL;
END;
$$;
DO $$
DECLARE relation regclass;
BEGIN
  FOREACH relation IN ARRAY ARRAY['public.accounts'::regclass,'public.transactions'::regclass,'public.settings'::regclass] LOOP
    EXECUTE format('CREATE TRIGGER valuation_revision_row AFTER INSERT OR UPDATE OR DELETE ON %s FOR EACH ROW EXECUTE FUNCTION home_intelligence_private.bump_relevant_valuation_revision()', relation);
    EXECUTE format('CREATE TRIGGER valuation_revision_truncate BEFORE TRUNCATE ON %s FOR EACH STATEMENT EXECUTE FUNCTION home_intelligence_private.bump_investment_valuation_revision()', relation);
  END LOOP;
END;
$$;

-- Reset runs with public user triggers disabled, so it must invalidate the
-- revision explicitly. Refuse to restore while private review evidence exists:
-- the demo baseline does not capture or restore that private metadata.
CREATE FUNCTION home_intelligence_private.prepare_demo_investment_reset() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  LOCK TABLE home_intelligence_private.investment_legacy_review,
    home_intelligence_private.investment_legacy_review_items IN SHARE MODE NOWAIT;
  IF EXISTS (SELECT FROM home_intelligence_private.investment_legacy_review) OR
     EXISTS (SELECT FROM home_intelligence_private.investment_legacy_review_items) THEN
    RAISE EXCEPTION 'demo reset requires investment review reconciliation';
  END IF;
  BEGIN
    PERFORM 1 FROM home_intelligence_private.investment_valuation_revision WHERE singleton FOR UPDATE NOWAIT;
  EXCEPTION WHEN lock_not_available THEN
    RAISE EXCEPTION 'investment valuation contention; retry the entire transaction with a fresh valuation' USING ERRCODE='40001';
  END;
  UPDATE home_intelligence_private.investment_valuation_revision SET revision=revision+1 WHERE singleton;

  -- A transaction-wide snapshot could predate a committed baseline edit or
  -- timezone change even after acquiring these locks. Refuse rather than use it.
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'demo reset requires read committed isolation';
  END IF;
  LOCK TABLE demo.baseline, demo.baseline_meta IN SHARE MODE NOWAIT;
  -- Inspect the actual saved rows, not live rows or a caller-controlled marker.
  -- Treat missing timestamp evidence conservatively when an event date exists.
  -- A null event date is not an 0500 candidate; absent keys are schema errors.
  IF EXISTS (
    SELECT FROM demo.baseline b
    WHERE (b.table_name = 'investment_movements' AND
      (NOT (b.row_data ?& ARRAY['movement_date','created_at']) OR
       ((b.row_data->>'movement_date') IS NOT NULL AND
        ((b.row_data->>'created_at') IS NULL OR
         (b.row_data->>'movement_date')::date > home_intelligence_private.investment_today() OR
         (b.row_data->>'movement_date')::date > ((b.row_data->>'created_at')::timestamptz AT TIME ZONE 'UTC')::date + 1))))
    OR (b.table_name = 'assets' AND
      (NOT (b.row_data ?& ARRAY['opened_at','created_at']) OR
       ((b.row_data->>'opened_at') IS NOT NULL AND
        ((b.row_data->>'created_at') IS NULL OR
         (b.row_data->>'opened_at')::date > home_intelligence_private.investment_today() OR
         (b.row_data->>'opened_at')::date > ((b.row_data->>'created_at')::timestamptz AT TIME ZONE 'UTC')::date + 1))))
    OR (b.table_name = 'dual_investments' AND
      (NOT (b.row_data ?& ARRAY['subscribed_at','settled_at','created_at','updated_at']) OR
       ((b.row_data->>'subscribed_at') IS NOT NULL AND
        ((b.row_data->>'created_at') IS NULL OR
         (b.row_data->>'subscribed_at')::date > home_intelligence_private.investment_today() OR
         (b.row_data->>'subscribed_at')::date > ((b.row_data->>'created_at')::timestamptz AT TIME ZONE 'UTC')::date + 1)) OR
       ((b.row_data->>'settled_at') IS NOT NULL AND
        ((b.row_data->>'updated_at') IS NULL OR
         (b.row_data->>'settled_at')::date > home_intelligence_private.investment_today() OR
         (b.row_data->>'settled_at')::date > ((b.row_data->>'updated_at')::timestamptz AT TIME ZONE 'UTC')::date + 1))))
  ) THEN
    RAISE EXCEPTION 'demo reset requires investment review reconciliation of saved baseline';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION home_intelligence_private.prepare_demo_investment_reset() FROM PUBLIC, anon, authenticated, service_role;

-- Retrofit only a recognized existing demo reset; no demo objects are created
-- in ordinary app/blog projects. Abort instead of leaving an unknown reset unsafe.
DO $retrofit$
DECLARE definition text; anchor text := E'BEGIN\n  -- A reset that cannot restore must not delete.';
BEGIN
  IF to_regprocedure('demo.reset_demo_data()') IS NOT NULL THEN
    SELECT replace(pg_get_functiondef('demo.reset_demo_data()'::regprocedure), E'\r\n', E'\n') INTO definition;
    IF strpos(definition, 'home_intelligence_private.prepare_demo_investment_reset()') = 0 THEN
      IF strpos(definition, anchor) = 0 THEN
        RAISE EXCEPTION 'unrecognized demo reset; install the updated demo reset before this migration';
      END IF;
      definition := replace(definition, anchor, E'BEGIN\n  PERFORM home_intelligence_private.prepare_demo_investment_reset();\n  -- A reset that cannot restore must not delete.');
      EXECUTE definition;
    END IF;
  END IF;
END;
$retrofit$;

-- Use actual wall-clock time: a transaction may straddle household midnight.
CREATE FUNCTION home_intelligence_private.valuation_today() RETURNS date
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = '' AS $$
  SELECT (clock_timestamp() AT TIME ZONE zone_name)::date
  FROM home_intelligence_private.household_timezone WHERE singleton;
$$;
REVOKE ALL ON FUNCTION home_intelligence_private.valuation_today() FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.investment_valuation_token() RETURNS jsonb
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object('revision', revision::text, 'date', home_intelligence_private.valuation_today())
  FROM home_intelligence_private.investment_valuation_revision WHERE singleton;
$$;
REVOKE ALL ON FUNCTION public.investment_valuation_token() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.investment_valuation_token() TO service_role;

-- Historical rows are never addressed by this RPC. Revocation closes the old
-- direct upsert path; database owners remain able to perform manual repairs.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.investment_valuation_snapshots FROM PUBLIC, anon, authenticated, service_role;
CREATE FUNCTION public.write_investment_valuation_snapshots(p_token jsonb, p_rows jsonb) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = '' AS $$
DECLARE current_revision bigint; today date;
BEGIN
  -- NOWAIT avoids cycles with input rows, FK checks and advisory locks already
  -- held by callers. A 40001 aborts the statement; callers must roll back the
  -- whole transaction and recompute, never retry just this call or reuse a token.
  BEGIN
    PERFORM 1 FROM home_intelligence_private.investment_valuation_revision WHERE singleton FOR UPDATE NOWAIT;
  EXCEPTION WHEN lock_not_available THEN
    RAISE EXCEPTION 'investment valuation contention; retry the entire transaction with a fresh valuation' USING ERRCODE='40001';
  END;
  -- Updating (rather than only locking) also rejects stale REPEATABLE READ
  -- snapshots with PostgreSQL serialization failure, including first use.
  UPDATE home_intelligence_private.investment_valuation_revision SET revision=revision+1
    WHERE singleton RETURNING revision-1 INTO current_revision;
  today := home_intelligence_private.valuation_today();
  IF p_token IS NULL OR p_token->>'revision' IS DISTINCT FROM current_revision::text
     OR p_token->>'date' IS DISTINCT FROM today::text OR jsonb_typeof(p_rows) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'stale investment valuation candidate' USING ERRCODE='40001';
  END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements(p_rows) r WHERE r ? 'recorded_at') THEN
    RAISE EXCEPTION 'historical valuation writes are not allowed' USING ERRCODE='22023';
  END IF;
  INSERT INTO public.investment_valuation_snapshots(account_id, recorded_at, value_ars, value_usd, cost_ars, cost_usd, cost_basis_known, valuation_complete)
  SELECT r.account_id, today, r.value_ars, r.value_usd, r.cost_ars, r.cost_usd, r.cost_basis_known, r.valuation_complete
  FROM jsonb_to_recordset(p_rows) AS r(account_id uuid, value_ars numeric, value_usd numeric, cost_ars numeric, cost_usd numeric, cost_basis_known boolean, valuation_complete boolean)
  ON CONFLICT(account_id, recorded_at) DO UPDATE SET value_ars=EXCLUDED.value_ars, value_usd=EXCLUDED.value_usd,
    cost_ars=EXCLUDED.cost_ars, cost_usd=EXCLUDED.cost_usd, cost_basis_known=EXCLUDED.cost_basis_known, valuation_complete=EXCLUDED.valuation_complete;
END;
$$;
REVOKE ALL ON FUNCTION public.write_investment_valuation_snapshots(jsonb,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.write_investment_valuation_snapshots(jsonb,jsonb) TO service_role;
