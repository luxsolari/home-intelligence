BEGIN;

CREATE TABLE home_intelligence_private.household_audit_windows (
  started_at timestamptz PRIMARY KEY,
  ended_at timestamptz CHECK (ended_at >= started_at)
);
CREATE UNIQUE INDEX household_audit_one_open_window
  ON home_intelligence_private.household_audit_windows ((true)) WHERE ended_at IS NULL;
ALTER TABLE home_intelligence_private.household_audit_windows ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON home_intelligence_private.household_audit_windows FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION home_intelligence_private.activate_household_audit()
RETURNS timestamptz
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  active_since timestamptz;
BEGIN
  SELECT activated_at INTO active_since
  FROM home_intelligence_private.household_audit_config WHERE singleton FOR UPDATE;
  IF active_since IS NOT NULL THEN
    RETURN active_since;
  END IF;

  active_since := clock_timestamp();
  INSERT INTO home_intelligence_private.household_audit_windows (started_at) VALUES (active_since);
  UPDATE home_intelligence_private.household_audit_config SET activated_at = active_since WHERE singleton;
  RETURN active_since;
END;
$$;

CREATE FUNCTION home_intelligence_private.pause_household_audit()
RETURNS timestamptz
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  active_since timestamptz;
  paused_at timestamptz;
BEGIN
  SELECT activated_at INTO active_since
  FROM home_intelligence_private.household_audit_config WHERE singleton FOR UPDATE;
  IF active_since IS NULL THEN
    SELECT max(ended_at) INTO paused_at FROM home_intelligence_private.household_audit_windows;
    RETURN paused_at;
  END IF;

  paused_at := clock_timestamp();
  UPDATE home_intelligence_private.household_audit_windows SET ended_at = paused_at
  WHERE started_at = active_since AND ended_at IS NULL;
  UPDATE home_intelligence_private.household_audit_config SET activated_at = NULL WHERE singleton;
  RETURN paused_at;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_household_audit_coverage()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  active_since timestamptz;
  first_activation timestamptz;
  last_pause timestamptz;
BEGIN
  PERFORM home_intelligence_private.assert_household_audit_reader();
  SELECT activated_at INTO active_since FROM home_intelligence_private.household_audit_config;
  SELECT min(started_at), max(ended_at) INTO first_activation, last_pause
  FROM home_intelligence_private.household_audit_windows;
  first_activation := coalesce(first_activation, active_since);
  IF first_activation IS NULL OR first_activation > statement_timestamp() THEN
    RETURN NULL;
  END IF;
  RETURN jsonb_build_object(
    'activated_at', first_activation,
    'visible_since', greatest(first_activation, home_intelligence_private.household_audit_cutoff()),
    'capture_active', active_since IS NOT NULL,
    'last_pause_at', last_pause
  );
END;
$$;

CREATE FUNCTION home_intelligence_private.run_household_audit_retention()
RETURNS integer
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  batch_count integer;
  removed integer := 0;
  cutoff timestamptz := home_intelligence_private.household_audit_cutoff();
BEGIN
  FOR batch IN 1..20 LOOP
    batch_count := home_intelligence_private.purge_expired_household_audit();
    removed := removed + batch_count;
    EXIT WHEN batch_count < 500;
  END LOOP;

  DELETE FROM home_intelligence_private.auth_admin_audit_operations o
  WHERE o.id IN (
    SELECT old.id FROM home_intelligence_private.auth_admin_audit_operations old
    WHERE coalesce(old.finished_at, old.initiated_at) < cutoff ORDER BY old.initiated_at LIMIT 500
    FOR UPDATE SKIP LOCKED
  );
  DELETE FROM home_intelligence_private.household_clear_runs r
  WHERE r.id IN (
    SELECT old.id FROM home_intelligence_private.household_clear_runs old
    WHERE old.started_at < cutoff ORDER BY old.started_at LIMIT 500 FOR UPDATE SKIP LOCKED
  );
  RETURN removed;
END;
$$;

CREATE FUNCTION home_intelligence_private.schedule_household_audit_retention()
RETURNS bigint
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  job bigint;
BEGIN
  IF to_regprocedure('cron.schedule(text,text,text)') IS NULL THEN
    RAISE EXCEPTION 'pg_cron must be enabled before scheduling household audit retention';
  END IF;
  EXECUTE 'SELECT cron.schedule($1, $2, $3)' INTO job USING
    'home-intelligence-audit-retention', '55 5 * * *',
    'SELECT home_intelligence_private.run_household_audit_retention()';
  RETURN job;
END;
$$;

CREATE FUNCTION home_intelligence_private.household_audit_health()
RETURNS jsonb
LANGUAGE sql STABLE
SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'activated_at', (SELECT activated_at FROM home_intelligence_private.household_audit_config),
    'oldest_event', (SELECT min(occurred_at) FROM home_intelligence_private.household_audit_events),
    'expired_events', (
      SELECT count(*) FROM home_intelligence_private.household_audit_events
      WHERE occurred_at < home_intelligence_private.household_audit_cutoff()
    ),
    'unresolved_auth_operations', (
      SELECT count(*) FROM home_intelligence_private.auth_admin_audit_operations
      WHERE state IN ('pending', 'unknown')
    )
  );
$$;

REVOKE ALL ON FUNCTION
  home_intelligence_private.activate_household_audit(),
  home_intelligence_private.pause_household_audit(),
  home_intelligence_private.run_household_audit_retention(),
  home_intelligence_private.schedule_household_audit_retention(),
  home_intelligence_private.household_audit_health()
FROM PUBLIC, anon, authenticated, service_role;

COMMIT;
