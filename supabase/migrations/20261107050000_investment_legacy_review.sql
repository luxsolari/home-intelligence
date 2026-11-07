-- Preserve uncertainty observed at deployment; this only adds metadata and
-- never rewrites an investment, movement, correction or valuation snapshot.
-- No automatic clearance: correction or calendar rollover is not proof that
-- the affected current position and historical valuations were reconciled.
BEGIN;
LOCK TABLE public.investment_movements, public.assets, public.dual_investments IN SHARE ROW EXCLUSIVE MODE;

CREATE TABLE home_intelligence_private.investment_legacy_review (
  account_id uuid PRIMARY KEY,
  detected_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE home_intelligence_private.investment_legacy_review OWNER TO postgres;
ALTER TABLE home_intelligence_private.investment_legacy_review ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON home_intelligence_private.investment_legacy_review FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON home_intelligence_private.investment_legacy_review TO authenticated, service_role;
-- Preserve the historical snapshot-only read contract even when the caller
-- lacks account SELECT. Each branch uses the caller's own table privileges
-- and row security; do not bypass either with SECURITY DEFINER.
CREATE FUNCTION home_intelligence_private.investment_review_visible(account uuid)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF pg_catalog.has_table_privilege(current_user, 'public.accounts', 'SELECT') THEN
    IF EXISTS (SELECT 1 FROM public.accounts a WHERE a.id = account) THEN
      RETURN true;
    END IF;
  END IF;
  IF pg_catalog.has_table_privilege(current_user, 'public.investment_valuation_snapshots', 'SELECT') THEN
    RETURN EXISTS (SELECT 1 FROM public.investment_valuation_snapshots s WHERE s.account_id = account);
  END IF;
  RETURN false;
END;
$$;
REVOKE ALL ON FUNCTION home_intelligence_private.investment_review_visible(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION home_intelligence_private.investment_review_visible(uuid) TO authenticated, service_role;
CREATE POLICY investment_legacy_review_visible ON home_intelligence_private.investment_legacy_review
  FOR SELECT TO authenticated USING (
    (SELECT home_intelligence_private.has_active_profile())
    AND home_intelligence_private.investment_review_visible(account_id)
  );

-- Item evidence is restricted to the database owner for manual investigation.
-- A date after creation is only a candidate: later edits, imports and timezone
-- changes can make it a false positive. The UTC+1 day bound avoids asserting
-- knowledge of the historical household timezone.
CREATE TABLE home_intelligence_private.investment_legacy_review_items (
  account_id uuid NOT NULL,
  source_kind text NOT NULL,
  source_id uuid NOT NULL,
  event_date date NOT NULL,
  PRIMARY KEY (account_id, source_kind, source_id)
);
ALTER TABLE home_intelligence_private.investment_legacy_review_items OWNER TO postgres;
ALTER TABLE home_intelligence_private.investment_legacy_review_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON home_intelligence_private.investment_legacy_review_items FROM PUBLIC, anon, authenticated, service_role;

INSERT INTO home_intelligence_private.investment_legacy_review_items(account_id,source_kind,source_id,event_date)
SELECT account_id, 'movement', id, movement_date FROM (
  SELECT m.account_id, m.id, m.movement_date FROM public.investment_movements m
  WHERE m.movement_date > home_intelligence_private.investment_today()
    OR m.movement_date > (m.created_at AT TIME ZONE 'UTC')::date + 1
  UNION SELECT a.account_id, m.id, m.movement_date FROM public.investment_movements m
  JOIN public.assets a ON a.id=m.asset_id
  WHERE m.movement_date > home_intelligence_private.investment_today()
    OR m.movement_date > (m.created_at AT TIME ZONE 'UTC')::date + 1
  UNION SELECT a.account_id, m.id, m.movement_date FROM public.investment_movements m
  JOIN public.assets a ON a.id=m.counter_asset_id
  WHERE m.movement_date > home_intelligence_private.investment_today()
    OR m.movement_date > (m.created_at AT TIME ZONE 'UTC')::date + 1
) candidates;

INSERT INTO home_intelligence_private.investment_legacy_review_items(account_id,source_kind,source_id,event_date)
SELECT a.account_id, 'asset', a.id, a.opened_at FROM public.assets a
WHERE a.opened_at > home_intelligence_private.investment_today()
  OR a.opened_at > (a.created_at AT TIME ZONE 'UTC')::date + 1;

INSERT INTO home_intelligence_private.investment_legacy_review_items(account_id,source_kind,source_id,event_date)
SELECT account_id, 'dual_subscription', id, subscribed_at FROM (
  SELECT d.account_id, d.id, d.subscribed_at FROM public.dual_investments d
  WHERE d.subscribed_at > home_intelligence_private.investment_today()
    OR d.subscribed_at > (d.created_at AT TIME ZONE 'UTC')::date + 1
  UNION SELECT a.account_id, d.id, d.subscribed_at FROM public.dual_investments d
  JOIN public.assets a ON a.id=d.source_asset_id
  WHERE d.subscribed_at > home_intelligence_private.investment_today()
    OR d.subscribed_at > (d.created_at AT TIME ZONE 'UTC')::date + 1
) candidates;

-- A settlement normally occurs well after subscription, so creation time is
-- not evidence of an early settlement. A settlement date after the latest
-- update is a conservative candidate; later unrelated edits can hide it.
INSERT INTO home_intelligence_private.investment_legacy_review_items(account_id,source_kind,source_id,event_date)
SELECT account_id, 'dual_settlement', id, settled_at FROM (
  SELECT d.account_id, d.id, d.settled_at FROM public.dual_investments d
  WHERE d.settled_at > home_intelligence_private.investment_today()
    OR d.settled_at > (d.updated_at AT TIME ZONE 'UTC')::date + 1
  UNION SELECT a.account_id, d.id, d.settled_at FROM public.dual_investments d
  JOIN public.assets a ON a.id=d.settled_asset_id
  WHERE d.settled_at > home_intelligence_private.investment_today()
    OR d.settled_at > (d.updated_at AT TIME ZONE 'UTC')::date + 1
) candidates;

INSERT INTO home_intelligence_private.investment_legacy_review(account_id)
SELECT DISTINCT i.account_id FROM home_intelligence_private.investment_legacy_review_items i;

-- Amend both write guards and the invoker read at their existing review seam.
-- Fail the migration rather than silently omit protection if the prior function
-- definition changes. The invoker read uses RLS on the metadata table.
DO $migration$
DECLARE definition text; old_text text; new_text text;
BEGIN
  SELECT pg_get_functiondef('home_intelligence_private.investment_future_review(uuid)'::regprocedure) INTO definition;
  old_text := 'SELECT EXISTS (SELECT 1 FROM public.investment_movements m';
  new_text := 'SELECT EXISTS (SELECT 1 FROM home_intelligence_private.investment_legacy_review q WHERE q.account_id = account) OR EXISTS (SELECT 1 FROM public.investment_movements m';
  IF strpos(definition, old_text) = 0 THEN RAISE EXCEPTION 'unexpected investment review definition'; END IF;
  EXECUTE replace(definition, old_text, new_text);

  SELECT pg_get_functiondef('public.investment_read_snapshot(boolean,uuid,boolean)'::regprocedure) INTO definition;
  old_text := '(EXISTS (SELECT 1 FROM public.investment_movements fm';
  new_text := '(EXISTS (SELECT 1 FROM home_intelligence_private.investment_legacy_review q WHERE q.account_id = a.id) OR EXISTS (SELECT 1 FROM public.investment_movements fm';
  IF strpos(definition, old_text) = 0 THEN RAISE EXCEPTION 'unexpected investment read definition'; END IF;
  EXECUTE replace(definition, old_text, new_text);

  -- Existing snapshots may already have captured an affected current value.
  -- Return their original numbers but not a claim that they are complete.
  SELECT pg_get_functiondef('public.investment_valuation_history(date,uuid,uuid)'::regprocedure) INTO definition;
  old_text := 's.cost_basis_known, s.valuation_complete';
  new_text := 's.cost_basis_known AND NOT EXISTS (SELECT 1 FROM home_intelligence_private.investment_legacy_review q WHERE q.account_id=s.account_id) AS cost_basis_known, s.valuation_complete AND NOT EXISTS (SELECT 1 FROM home_intelligence_private.investment_legacy_review q WHERE q.account_id=s.account_id) AS valuation_complete';
  IF strpos(definition, old_text) = 0 THEN RAISE EXCEPTION 'unexpected investment account history definition'; END IF;
  definition := replace(definition, old_text, new_text);
  old_text := 'bool_and(s.cost_basis_known) AS cost_basis_known';
  new_text := 'bool_and(s.cost_basis_known AND NOT EXISTS (SELECT 1 FROM home_intelligence_private.investment_legacy_review q WHERE q.account_id=s.account_id)) AS cost_basis_known';
  IF strpos(definition, old_text) = 0 THEN RAISE EXCEPTION 'unexpected investment portfolio cost history definition'; END IF;
  definition := replace(definition, old_text, new_text);
  old_text := 'bool_and(s.valuation_complete) AS valuation_complete';
  new_text := 'bool_and(s.valuation_complete AND NOT EXISTS (SELECT 1 FROM home_intelligence_private.investment_legacy_review q WHERE q.account_id=s.account_id)) AS valuation_complete';
  IF strpos(definition, old_text) = 0 THEN RAISE EXCEPTION 'unexpected investment portfolio valuation history definition'; END IF;
  EXECUTE replace(definition, old_text, new_text);
END;
$migration$;
COMMIT;
