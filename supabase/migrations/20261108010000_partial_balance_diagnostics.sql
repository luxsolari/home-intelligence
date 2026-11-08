-- One row per contributing cause and cumulative label/currency. Current is
-- household today; carry is December 31 before p_year, as in the dashboard.
-- Duplicate transactions can be returned for distinct included account sides.
CREATE FUNCTION public.partial_balance_diagnostics(p_year integer, p_month integer, p_mine boolean DEFAULT false)
RETURNS TABLE(label text, balance_date date, currency text, cause_code text, kind text,
              account_id uuid, transaction_id uuid, description text, issue_date date)
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF (p_year IS NULL) <> (p_month IS NULL) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'p_year and p_month must both be null or both be non-null';
  END IF;
  IF p_year IS NOT NULL THEN PERFORM make_date(p_year, p_month, 1); END IF;
  RETURN QUERY
  WITH clock AS (
    SELECT (current_timestamp AT TIME ZONE coalesce((SELECT name FROM pg_catalog.pg_timezone_names WHERE lower(name)=lower((SELECT value FROM public.settings WHERE key='user_timezone')) LIMIT 1),'America/Argentina/Buenos_Aires'))::date AS today
  ), bounds AS (
    SELECT today, CASE WHEN p_year IS NULL THEN date_trunc('year',today)::date ELSE make_date(p_year,1,1) END AS year_start,
      CASE WHEN p_month IS NULL THEN date_trunc('month',today)::date ELSE make_date(p_year,p_month,1) END AS month_start FROM clock
  ), dates AS (
    SELECT 'current'::text AS label, today AS day FROM bounds
    UNION ALL SELECT 'carry', year_start-1 FROM bounds
    UNION ALL SELECT 'previous', month_start-1 FROM bounds
  ), currencies AS (SELECT unnest(ARRAY['ars','usd_oficial','usd_crypto']) AS currency),
  accounts AS MATERIALIZED (SELECT * FROM public.accounts),
  visible AS MATERIALIZED (SELECT a.* FROM accounts a WHERE NOT p_mine OR a.created_by=(SELECT auth.uid())),
  sides AS MATERIALIZED (
    SELECT t.*,
      CASE WHEN o.id IS NULL THEN CASE WHEN p_mine AND t.account_id IS NOT NULL THEN false ELSE NULL END WHEN p_mine AND o.created_by IS DISTINCT FROM (SELECT auth.uid()) THEN false ELSE coalesce(o.impacts_balance,false) END AS origin_impact,
      CASE WHEN d.id IS NULL THEN CASE WHEN p_mine AND t.destination_account_id IS NOT NULL THEN false ELSE NULL END WHEN p_mine AND d.created_by IS DISTINCT FROM (SELECT auth.uid()) THEN false ELSE coalesce(d.impacts_balance,false) END AS destination_impact
    FROM public.transactions t LEFT JOIN accounts o ON o.id=t.account_id LEFT JOIN accounts d ON d.id=t.destination_account_id
    WHERE NOT p_mine OR o.created_by=(SELECT auth.uid()) OR d.created_by=(SELECT auth.uid())
  ), base AS MATERIALIZED (
    SELECT s.*, CASE WHEN s.transaction_type='income' THEN CASE WHEN s.origin_impact=false THEN 0 ELSE 1 END
      WHEN s.transaction_type='expense' AND s.destination_account_id IS NULL THEN CASE WHEN s.origin_impact=false THEN 0 ELSE -1 END
      WHEN s.origin_impact IS NULL OR s.destination_impact IS NULL THEN CASE WHEN s.origin_impact=false OR s.destination_impact=false THEN 0 WHEN s.transaction_type='transfer' AND s.is_balance_deducting THEN -1 ELSE 0 END
      WHEN s.origin_impact=s.destination_impact THEN 0 WHEN s.origin_impact THEN -1 ELSE 1 END AS factor FROM sides s
  ), legs AS MATERIALIZED (
    SELECT b.id, b.transaction_date, a.id AS account_id, a.initial_balance_date, CASE WHEN b.transaction_type='income' THEN 1 ELSE -1 END AS sign
    FROM base b JOIN visible a ON a.id=b.account_id AND coalesce(a.impacts_balance,false)
    WHERE NOT b.is_projected AND NOT b.is_account_opening_balance AND (b.transaction_type<>'transfer' OR (b.account_id IS NOT NULL AND b.destination_account_id IS NOT NULL))
    UNION ALL
    SELECT b.id,b.transaction_date,a.id,a.initial_balance_date,1 FROM base b JOIN visible a ON a.id=b.destination_account_id AND coalesce(a.impacts_balance,false)
    WHERE NOT b.is_projected AND NOT b.is_account_opening_balance AND b.transaction_type IN ('transfer','expense') AND (b.transaction_type<>'transfer' OR (b.account_id IS NOT NULL AND b.destination_account_id IS NOT NULL))
    UNION ALL
    SELECT b.id,b.transaction_date,coalesce(o.id,d.id),coalesce(o.initial_balance_date,d.initial_balance_date,'-infinity'::date),b.factor
    FROM base b LEFT JOIN visible o ON o.id=b.account_id LEFT JOIN visible d ON d.id=b.destination_account_id
    WHERE NOT b.is_projected AND NOT b.is_account_opening_balance AND b.factor<>0 AND ((b.transaction_type='transfer' AND (b.account_id IS NULL OR b.destination_account_id IS NULL)) OR (b.transaction_type IN ('income','expense') AND b.account_id IS NULL AND b.destination_account_id IS NULL))
  ), amounts AS MATERIALIZED (
    SELECT b.id, v.currency, v.amount FROM base b
    LEFT JOIN LATERAL (SELECT true AS captured, f.* FROM public.generated_transfer_amounts(b.id) f) fx ON true
    CROSS JOIN LATERAL (VALUES ('ars',CASE WHEN fx.captured THEN fx.ars ELSE coalesce(b.amount_ars,0) END),('usd_oficial',CASE WHEN fx.captured THEN fx.usd_oficial ELSE coalesce(b.amount_usd_oficial,0) END),('usd_crypto',CASE WHEN fx.captured THEN fx.usd_crypto ELSE coalesce(b.amount_usd_crypto,0) END)) v(currency,amount)
  ), causes AS (
    SELECT x.label,x.day,c.currency,CASE WHEN a.initial_balance_date>x.day THEN 'reference_after_balance_date' ELSE 'reference_missing_fx' END AS code,
      'account_reference'::text AS kind,a.id AS account_id,NULL::uuid AS transaction_id,a.name AS description,a.initial_balance_date AS issue_date
    FROM dates x CROSS JOIN currencies c CROSS JOIN visible a LEFT JOIN LATERAL public.account_reference_amounts(a.id) f ON true
    WHERE coalesce(a.impacts_balance,false) AND (a.initial_balance_date>x.day OR CASE c.currency WHEN 'ars' THEN f.ars WHEN 'usd_oficial' THEN f.usd_oficial ELSE f.usd_crypto END IS NULL)
    UNION ALL
    SELECT x.label,x.day,m.currency,CASE WHEN l.transaction_date IS NULL THEN 'undated_reporting_movement' ELSE 'generated_transfer_missing_fx' END,
      'transaction',l.account_id,CASE WHEN p_mine AND b.created_by IS DISTINCT FROM (SELECT auth.uid()) THEN NULL ELSE b.id END,CASE WHEN p_mine AND b.created_by IS DISTINCT FROM (SELECT auth.uid()) THEN NULL ELSE b.description END,b.transaction_date
    FROM dates x JOIN legs l ON true JOIN base b ON b.id=l.id JOIN amounts m ON m.id=l.id
    WHERE l.sign<>0 AND ((l.transaction_date IS NULL AND (m.amount IS NULL OR m.amount<>0)) OR (m.amount IS NULL AND l.transaction_date>=l.initial_balance_date AND l.transaction_date<=x.day))
    UNION ALL
    SELECT x.label,x.day,CASE WHEN a.currency='USD' THEN 'usd_oficial' ELSE 'ars' END,
      CASE WHEN b.transaction_date IS NULL THEN 'undated_native_movement' ELSE 'native_amount_mismatch' END,
      'transaction',a.id,CASE WHEN p_mine AND b.created_by IS DISTINCT FROM (SELECT auth.uid()) THEN NULL ELSE b.id END,CASE WHEN p_mine AND b.created_by IS DISTINCT FROM (SELECT auth.uid()) THEN NULL ELSE b.description END,b.transaction_date
    FROM dates x JOIN visible a ON coalesce(a.impacts_balance,false) JOIN base b ON (b.account_id=a.id OR (b.destination_account_id=a.id AND b.transaction_type IN ('transfer','expense')))
    WHERE NOT b.is_projected AND NOT b.is_account_opening_balance
      AND (coalesce(b.amount_ars,0)<>0 OR coalesce(b.amount_usd_oficial,0)<>0 OR coalesce(b.amount_usd_crypto,0)<>0)
      AND (b.transaction_date IS NULL OR (b.transaction_date>=a.initial_balance_date AND b.transaction_date<=x.day AND CASE WHEN a.currency='USD' THEN coalesce(b.amount_usd_oficial,0) ELSE coalesce(b.amount_ars,0) END=0))
  ) SELECT DISTINCT c.label,c.day,c.currency,c.code,c.kind,c.account_id,c.transaction_id,c.description::text,c.issue_date FROM causes c ORDER BY c.label,c.currency,c.kind,c.account_id,c.transaction_id,c.code;
END $$;
REVOKE ALL ON FUNCTION public.partial_balance_diagnostics(integer,integer,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.partial_balance_diagnostics(integer,integer,boolean) TO authenticated;
COMMENT ON FUNCTION public.partial_balance_diagnostics(integer,integer,boolean) IS 'RLS-visible causes of cumulative current, carry and previous partial flags; current is household today, carry is the day before the selected year, previous is the day before the selected month. Currency values are ars, usd_oficial and usd_crypto. Rows identify account references or transactions, with nullable account_id for unlinked movements; issue_date is the reference or transaction date. No FX or ledger data is modified.';
