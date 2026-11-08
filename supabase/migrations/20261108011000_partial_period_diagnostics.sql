-- One row per missing generated-transfer reporting equivalent and affected period.
CREATE FUNCTION public.partial_period_diagnostics(p_year integer, p_month integer, p_mine boolean DEFAULT false)
RETURNS TABLE(label text, start_date date, end_date date, currency text, cause_code text,
              account_id uuid, transaction_id uuid, description text, issue_date date)
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF (p_year IS NULL) <> (p_month IS NULL) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'p_year and p_month must both be null or both be non-null';
  END IF;
  RETURN QUERY
  WITH clock AS (
    SELECT (current_timestamp AT TIME ZONE coalesce((SELECT name FROM pg_catalog.pg_timezone_names WHERE lower(name)=lower((SELECT value FROM public.settings WHERE key='user_timezone')) LIMIT 1),'America/Argentina/Buenos_Aires'))::date AS today
  ), bounds AS (
    SELECT CASE WHEN p_year IS NULL THEN date_trunc('month',today)::date ELSE make_date(p_year,p_month,1) END AS month_start,
           CASE WHEN p_year IS NULL THEN date_trunc('year',today)::date ELSE make_date(p_year,1,1) END AS year_start,
           CASE WHEN p_year IS NULL THEN (date_trunc('year',today)+interval '1 year')::date ELSE make_date(p_year+1,1,1) END AS year_end FROM clock
  ), periods AS (
    SELECT 'current'::text AS label, month_start AS start_date, (month_start+interval '1 month')::date AS end_date, false AS projected FROM bounds
    UNION ALL SELECT 'previous', (month_start-interval '1 month')::date, month_start, false FROM bounds
    UNION ALL SELECT 'scheduled', month_start, (month_start+interval '1 month')::date, true FROM bounds
    UNION ALL SELECT 'year', year_start, year_end, false FROM bounds
  ), accounts AS MATERIALIZED (SELECT * FROM public.accounts),
  scoped AS MATERIALIZED (
    SELECT t.*, o.created_by AS origin_creator, d.created_by AS destination_creator
    FROM public.transactions t LEFT JOIN accounts o ON o.id=t.account_id LEFT JOIN accounts d ON d.id=t.destination_account_id
    WHERE NOT p_mine OR o.created_by=(SELECT auth.uid()) OR d.created_by=(SELECT auth.uid())
  )
  SELECT p.label,p.start_date,p.end_date,v.currency,'generated_transfer_missing_fx'::text,
    CASE WHEN NOT p_mine OR s.origin_creator=(SELECT auth.uid()) THEN s.account_id
         WHEN s.destination_creator=(SELECT auth.uid()) THEN s.destination_account_id END,
    CASE WHEN p_mine AND s.created_by IS DISTINCT FROM (SELECT auth.uid()) THEN NULL ELSE s.id END,
    CASE WHEN p_mine AND s.created_by IS DISTINCT FROM (SELECT auth.uid()) THEN NULL ELSE s.description::text END,
    s.transaction_date
  FROM periods p JOIN scoped s ON s.is_projected=p.projected AND s.transaction_date>=p.start_date AND s.transaction_date<p.end_date
  JOIN LATERAL public.generated_transfer_amounts(s.id) fx ON true
  CROSS JOIN LATERAL (VALUES ('ars',fx.ars),('usd_oficial',fx.usd_oficial),('usd_crypto',fx.usd_crypto)) v(currency,amount)
  WHERE NOT s.is_account_opening_balance AND v.amount IS NULL
  ORDER BY p.label,v.currency,s.id;
END $$;
REVOKE ALL ON FUNCTION public.partial_period_diagnostics(integer,integer,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.partial_period_diagnostics(integer,integer,boolean) TO authenticated;
COMMENT ON FUNCTION public.partial_period_diagnostics(integer,integer,boolean) IS 'RLS-visible causes of dashboard period partial flags. Labels current, previous, scheduled, year; end_date is exclusive. Pass the same year, month and mine scope as balance_page_snapshot. In mine scope cross-creator transaction identifiers and descriptions are redacted. Read-only.';
