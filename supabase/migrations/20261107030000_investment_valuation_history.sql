-- Read-only history, returned as one JSON value so PostgREST's row limit does
-- not truncate either the contributing accounts/snapshots or the daily series.
-- Account history deliberately uses snapshot RLS alone, as the old direct read
-- did. Portfolio history additionally applies account RLS, investment type,
-- and the caller's selected owner scope. Both use a single statement snapshot.
-- No historical valuation is recalculated or written. Missing account-days are
-- not filled forward; future dates are retained, as in the previous reads.
-- Snapshot SELECT policy is the account-read authority, not the UI owner scope;
-- this RPC does not make the existing permissive snapshot policy more restrictive.
-- Portfolio addition uses float8 like JavaScript Number. Same-day input order was
-- never specified, so bit-identical floating-point sums are not guaranteed.
-- One JSON value avoids the row cap, not server memory or response-size limits.
-- Expected portfolio accounts begin on the household-local creation date, or an
-- earlier visible snapshot date when historical data predates account creation.
-- Current is_active is not a historical closure date, so inactive accounts remain
-- in the population. Deletion, ownership/type changes, timezone changes and
-- imported/backdated history cannot be reconstructed from the available schema.
CREATE FUNCTION public.investment_valuation_history(
  p_since date,
  p_account_id uuid,
  p_scope_user_id uuid
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  -- Keep account-only reads independent of account table privileges and RLS.
  IF p_account_id IS NOT NULL THEN
    RETURN (SELECT coalesce(jsonb_agg(to_jsonb(point) ORDER BY point.recorded_at), '[]'::jsonb)
      FROM (SELECT s.recorded_at, s.value_ars, s.value_usd, s.cost_ars, s.cost_usd,
                   s.cost_basis_known, s.valuation_complete
            FROM public.investment_valuation_snapshots AS s
            WHERE s.account_id = p_account_id AND s.recorded_at >= p_since) AS point);
  END IF;

  RETURN (WITH zone AS (
    SELECT coalesce((SELECT name FROM pg_catalog.pg_timezone_names
      WHERE lower(name) = lower((SELECT value FROM public.settings WHERE key = 'user_timezone')) LIMIT 1),
      'America/Argentina/Buenos_Aires') AS name
  ), accounts AS (
    SELECT a.id, least((a.created_at AT TIME ZONE zone.name)::date,
      (SELECT min(s.recorded_at) FROM public.investment_valuation_snapshots AS s WHERE s.account_id = a.id)) AS since
    FROM public.accounts AS a CROSS JOIN zone
    WHERE a.type = 'investment' AND (p_scope_user_id IS NULL OR a.created_by = p_scope_user_id)
  ), daily AS (
    SELECT s.recorded_at,
           sum(s.value_ars::double precision) AS value_ars,
           sum(s.value_usd::double precision) AS value_usd,
           sum(s.cost_ars::double precision) AS cost_ars,
           sum(s.cost_usd::double precision) AS cost_usd,
           count(*) AS observed,
           bool_and(s.cost_basis_known) AS cost_basis_known,
           bool_and(s.valuation_complete) AS valuation_complete
    FROM public.investment_valuation_snapshots AS s
    JOIN accounts AS a ON a.id = s.account_id
    WHERE s.recorded_at >= p_since
    GROUP BY s.recorded_at
  ), points AS (
    SELECT d.recorded_at, d.value_ars, d.value_usd, d.cost_ars, d.cost_usd,
      d.cost_basis_known AND d.observed = (SELECT count(*) FROM accounts AS a WHERE a.since <= d.recorded_at) AS cost_basis_known,
      d.valuation_complete AND d.observed = (SELECT count(*) FROM accounts AS a WHERE a.since <= d.recorded_at) AS valuation_complete
    FROM daily AS d
  )
  SELECT coalesce(jsonb_agg(to_jsonb(points) ORDER BY recorded_at), '[]'::jsonb)
  FROM points);
END;
$$;

REVOKE ALL ON FUNCTION public.investment_valuation_history(date, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.investment_valuation_history(date, uuid, uuid) TO authenticated, service_role;
