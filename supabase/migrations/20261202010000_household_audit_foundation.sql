BEGIN;

CREATE TABLE home_intelligence_private.household_audit_config (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  activated_at timestamptz
);

INSERT INTO home_intelligence_private.household_audit_config DEFAULT VALUES;

CREATE TABLE home_intelligence_private.household_audit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  action text NOT NULL,
  schema_version smallint NOT NULL DEFAULT 1 CHECK (schema_version > 0),
  actor_id uuid,
  actor_kind text NOT NULL CHECK (
    (actor_kind = 'user' AND actor_id IS NOT NULL)
    OR (actor_kind IN ('system', 'unknown') AND actor_id IS NULL)
  ),
  resource text NOT NULL,
  record_id uuid NOT NULL
);

CREATE INDEX household_audit_events_timeline_idx
  ON home_intelligence_private.household_audit_events (occurred_at DESC, id DESC);

CREATE TABLE home_intelligence_private.household_audit_effects (
  event_id uuid NOT NULL REFERENCES home_intelligence_private.household_audit_events(id) ON DELETE CASCADE,
  ordinal integer NOT NULL CHECK (ordinal > 0),
  resource text NOT NULL,
  record_id uuid NOT NULL,
  operation text NOT NULL CHECK (operation IN ('insert', 'update', 'delete')),
  before_values jsonb CHECK (jsonb_typeof(before_values) = 'object'),
  after_values jsonb CHECK (jsonb_typeof(after_values) = 'object'),
  changed_fields text[] NOT NULL DEFAULT '{}',
  PRIMARY KEY (event_id, ordinal),
  CHECK ((before_values IS NULL) = (operation = 'insert')),
  CHECK ((after_values IS NULL) = (operation = 'delete'))
);

ALTER TABLE home_intelligence_private.household_audit_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE home_intelligence_private.household_audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE home_intelligence_private.household_audit_effects ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON
  home_intelligence_private.household_audit_config,
  home_intelligence_private.household_audit_events,
  home_intelligence_private.household_audit_effects
FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION home_intelligence_private.household_audit_cutoff()
RETURNS timestamptz
LANGUAGE sql STABLE
SET search_path = ''
AS $$
  SELECT ((statement_timestamp() AT TIME ZONE 'UTC') - interval '24 months') AT TIME ZONE 'UTC';
$$;

CREATE FUNCTION home_intelligence_private.purge_expired_household_audit()
RETURNS integer
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  purged integer;
BEGIN
  WITH expired AS (
    SELECT id FROM home_intelligence_private.household_audit_events
    WHERE occurred_at < home_intelligence_private.household_audit_cutoff()
    ORDER BY occurred_at, id
    LIMIT 500
    FOR UPDATE SKIP LOCKED
  )
  DELETE FROM home_intelligence_private.household_audit_events AS events
  USING expired WHERE events.id = expired.id;
  GET DIAGNOSTICS purged = ROW_COUNT;
  RETURN purged;
END;
$$;

-- Only pass approved fields into the stored snapshot. Numeric text preserves scale
-- across JSON clients; civil dates and timestamp instants remain separate fields.
CREATE FUNCTION home_intelligence_private.subscription_audit_values(row_data public.subscriptions)
RETURNS jsonb
LANGUAGE sql STABLE
SET search_path = ''
SET timezone = 'UTC'
AS $$
  SELECT jsonb_build_object(
    'id', row_data.id,
    'cost_ars', row_data.cost_ars::text,
    'cost_usd', row_data.cost_usd::text,
    'renewal_date', row_data.renewal_date,
    'renewal_at', row_data.renewal_at,
    'trial_end_date', row_data.trial_end_date,
    'trial_end_at', row_data.trial_end_at,
    'status', row_data.status,
    'is_shared', row_data.is_shared
  );
$$;

CREATE FUNCTION home_intelligence_private.capture_subscription_audit()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor uuid;
  event_id uuid;
  subject_id uuid;
  previous_values jsonb;
  next_values jsonb;
  fields text[] := '{}';
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM home_intelligence_private.household_audit_config
    WHERE activated_at <= statement_timestamp()
  ) THEN
    RETURN NULL;
  END IF;

  IF TG_OP <> 'INSERT' THEN
    subject_id := OLD.id;
    previous_values := home_intelligence_private.subscription_audit_values(OLD);
  END IF;
  IF TG_OP <> 'DELETE' THEN
    subject_id := NEW.id;
    next_values := home_intelligence_private.subscription_audit_values(NEW);
  END IF;

  IF TG_OP = 'UPDATE' THEN
    SELECT coalesce(array_agg(field.key ORDER BY field.key), '{}'),
      coalesce(jsonb_object_agg(field.key, previous_values -> field.key), '{}'),
      coalesce(jsonb_object_agg(field.key, field.value), '{}')
    INTO fields, previous_values, next_values
    FROM jsonb_each(next_values) AS field
    WHERE field.value IS DISTINCT FROM previous_values -> field.key;

    fields := fields || array_remove(ARRAY[
      CASE WHEN OLD.service_name IS DISTINCT FROM NEW.service_name THEN 'service_name' END,
      CASE WHEN OLD.category IS DISTINCT FROM NEW.category THEN 'category' END,
      CASE WHEN OLD.description IS DISTINCT FROM NEW.description THEN 'description' END,
      CASE WHEN OLD.payment_method IS DISTINCT FROM NEW.payment_method THEN 'payment_method' END,
      CASE WHEN OLD.period IS DISTINCT FROM NEW.period THEN 'period' END
    ], NULL);

    IF cardinality(fields) = 0 THEN
      RETURN NULL;
    END IF;
  END IF;

  IF auth.role() = 'authenticated' AND home_intelligence_private.has_active_profile() THEN
    actor := auth.uid();
  END IF;

  INSERT INTO home_intelligence_private.household_audit_events
    (action, actor_id, actor_kind, resource, record_id)
  VALUES ('subscription.' || lower(TG_OP), actor,
    CASE WHEN actor IS NULL THEN 'unknown' ELSE 'user' END, 'subscription', subject_id)
  RETURNING id INTO event_id;

  INSERT INTO home_intelligence_private.household_audit_effects
    (event_id, ordinal, resource, record_id, operation, before_values, after_values, changed_fields)
  VALUES (event_id, 1, 'subscription', subject_id, lower(TG_OP), previous_values, next_values, fields);
  RETURN NULL;
END;
$$;

-- Row triggers cannot capture TRUNCATE, and RLS does not apply to it.
REVOKE TRUNCATE ON public.subscriptions FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER capture_subscription_audit
  AFTER INSERT OR UPDATE OR DELETE ON public.subscriptions
  FOR EACH ROW EXECUTE FUNCTION home_intelligence_private.capture_subscription_audit();

CREATE FUNCTION public.list_household_audit_events(
  p_before_at timestamptz DEFAULT NULL,
  p_before_id uuid DEFAULT NULL,
  p_limit integer DEFAULT 50
)
RETURNS TABLE (
  id uuid,
  occurred_at timestamptz,
  action text,
  schema_version smallint,
  actor_id uuid,
  actor_kind text,
  resource text,
  record_id uuid
)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.role() IS DISTINCT FROM 'authenticated' OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'No tenés acceso a la auditoría' USING ERRCODE = '42501';
  END IF;
  IF (p_before_at IS NULL) <> (p_before_id IS NULL) OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'La página de auditoría no es válida' USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
    SELECT e.id, e.occurred_at, e.action, e.schema_version, e.actor_id, e.actor_kind, e.resource, e.record_id
    FROM home_intelligence_private.household_audit_events AS e
    WHERE e.occurred_at >= home_intelligence_private.household_audit_cutoff()
      AND (p_before_at IS NULL OR (e.occurred_at, e.id) < (p_before_at, p_before_id))
    ORDER BY e.occurred_at DESC, e.id DESC
    LIMIT p_limit;
END;
$$;

REVOKE ALL ON FUNCTION
  home_intelligence_private.household_audit_cutoff(),
  home_intelligence_private.purge_expired_household_audit(),
  home_intelligence_private.subscription_audit_values(public.subscriptions),
  home_intelligence_private.capture_subscription_audit(),
  public.list_household_audit_events(timestamptz, uuid, integer)
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.list_household_audit_events(timestamptz, uuid, integer) TO authenticated;

COMMIT;
