BEGIN;

ALTER TABLE home_intelligence_private.financial_audit_context
  ADD COLUMN clear_stage boolean NOT NULL DEFAULT false;

CREATE TABLE home_intelligence_private.household_clear_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid NOT NULL,
  completed_stages integer NOT NULL DEFAULT 0 CHECK (completed_stages BETWEEN 0 AND 4),
  started_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE home_intelligence_private.household_clear_counts (
  event_id uuid NOT NULL REFERENCES home_intelligence_private.household_audit_events(id),
  resource text NOT NULL,
  deleted_count bigint NOT NULL,
  PRIMARY KEY (event_id, resource)
);

ALTER TABLE home_intelligence_private.household_clear_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE home_intelligence_private.household_clear_counts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON home_intelligence_private.household_clear_runs, home_intelligence_private.household_clear_counts
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION home_intelligence_private.summarize_household_clear_effect()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM home_intelligence_private.financial_audit_context c
    WHERE c.transaction_id = pg_current_xact_id_if_assigned() AND c.event_id = NEW.event_id AND c.clear_stage
  ) THEN
    RETURN NEW;
  END IF;
  IF NEW.operation = 'delete' THEN
    INSERT INTO home_intelligence_private.household_clear_counts AS c (event_id, resource, deleted_count)
    VALUES (NEW.event_id, NEW.resource, 1)
    ON CONFLICT (event_id, resource) DO UPDATE SET deleted_count = c.deleted_count + 1;
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER summarize_household_clear_effect BEFORE INSERT ON home_intelligence_private.household_audit_effects
  FOR EACH ROW EXECUTE FUNCTION home_intelligence_private.summarize_household_clear_effect();

CREATE FUNCTION public.begin_household_clear()
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  run_id uuid;
BEGIN
  IF auth.role() IS DISTINCT FROM 'authenticated' OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Solo los administradores pueden limpiar los datos del hogar' USING ERRCODE = '42501';
  END IF;
  INSERT INTO home_intelligence_private.household_clear_runs (actor_id) VALUES (auth.uid()) RETURNING id INTO run_id;

  IF EXISTS (
    SELECT 1 FROM home_intelligence_private.household_audit_config WHERE activated_at <= statement_timestamp()
  ) THEN
    INSERT INTO home_intelligence_private.household_audit_events
      (action, actor_id, actor_kind, resource, record_id, request_id)
    VALUES ('household.clear.requested', auth.uid(), 'user', 'household_clear', run_id, run_id);
  END IF;
  RETURN run_id;
END;
$$;

CREATE FUNCTION public.clear_household_stage(p_run uuid, p_stage integer)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  run home_intelligence_private.household_clear_runs;
  stage_resource text;
  stage_event uuid;
  rows_deleted bigint;
BEGIN
  IF auth.role() IS DISTINCT FROM 'authenticated' OR NOT EXISTS (
    SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin' AND NOT is_system AND deleted_at IS NULL
    FOR SHARE
  ) THEN
    RAISE EXCEPTION 'Solo los administradores pueden limpiar los datos del hogar' USING ERRCODE = '42501';
  END IF;
  stage_resource := CASE p_stage
    WHEN 1 THEN 'account'
    WHEN 2 THEN 'transaction'
    WHEN 3 THEN 'exchange_rate'
    WHEN 4 THEN 'subscription'
  END;
  IF stage_resource IS NULL THEN
    RAISE EXCEPTION 'La etapa de limpieza no es válida' USING ERRCODE = '22023';
  END IF;

  SELECT r.* INTO run FROM home_intelligence_private.household_clear_runs AS r
  WHERE r.id = p_run AND r.actor_id = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No se encontró la limpieza' USING ERRCODE = 'P0002';
  END IF;
  IF p_stage <= run.completed_stages THEN
    RETURN;
  END IF;
  IF p_stage <> run.completed_stages + 1 THEN
    RAISE EXCEPTION 'Faltan etapas anteriores de la limpieza' USING ERRCODE = '40001';
  END IF;

  IF EXISTS (
    SELECT 1 FROM home_intelligence_private.household_audit_config WHERE activated_at <= statement_timestamp()
  ) THEN
    INSERT INTO home_intelligence_private.household_audit_events
      (action, actor_id, actor_kind, resource, record_id, request_id)
    VALUES ('household.clear.' || stage_resource, auth.uid(), 'user', 'household_clear', p_run, p_run)
    RETURNING id INTO stage_event;
    INSERT INTO home_intelligence_private.financial_audit_context (transaction_id, event_id, clear_stage)
    VALUES (pg_current_xact_id(), stage_event, true);
  END IF;

  -- Keep the existing four commit boundaries and delete conditions.
  CASE stage_resource
    WHEN 'account' THEN DELETE FROM public.accounts WHERE created_at >= '1900-01-01';
    WHEN 'transaction' THEN DELETE FROM public.transactions WHERE created_at >= '1900-01-01';
    WHEN 'exchange_rate' THEN DELETE FROM public.exchange_rates WHERE created_at >= '1900-01-01';
    WHEN 'subscription' THEN DELETE FROM public.subscriptions WHERE created_at >= '1900-01-01';
  END CASE;
  GET DIAGNOSTICS rows_deleted = ROW_COUNT;

  IF stage_event IS NOT NULL THEN
    DELETE FROM home_intelligence_private.financial_audit_context
    WHERE transaction_id = pg_current_xact_id();
    -- Include automated quote deletions and zero-row stages even when no row audit exists.
    INSERT INTO home_intelligence_private.household_clear_counts (event_id, resource, deleted_count)
    VALUES (stage_event, stage_resource, rows_deleted)
    ON CONFLICT (event_id, resource) DO UPDATE SET deleted_count = excluded.deleted_count;
    INSERT INTO home_intelligence_private.household_audit_effects
      (event_id, ordinal, resource, record_id, operation, before_values)
    SELECT stage_event, row_number() OVER (ORDER BY c.resource)::integer, c.resource, p_run,
      'delete', jsonb_build_object('deleted_count', c.deleted_count)
    FROM home_intelligence_private.household_clear_counts c WHERE c.event_id = stage_event;
    DELETE FROM home_intelligence_private.household_clear_counts WHERE event_id = stage_event;
  END IF;

  UPDATE home_intelligence_private.household_clear_runs SET completed_stages = p_stage WHERE id = p_run;
END;
$$;

REVOKE ALL ON FUNCTION home_intelligence_private.summarize_household_clear_effect(),
  public.begin_household_clear(), public.clear_household_stage(uuid, integer)
FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.begin_household_clear(), public.clear_household_stage(uuid, integer) TO authenticated;

COMMIT;
