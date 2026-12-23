-- Performance fixes for hot read paths. Security semantics stay with RLS:
-- select policies narrow from USING (auth.role() = 'authenticated') to
-- TO authenticated USING (true); the restrictive require_active_profile
-- policy still intersects every authenticated read.

DO $policies$
DECLARE
  target record;
BEGIN
  FOR target IN
    SELECT * FROM (VALUES
      ('accounts', 'accounts_select_all'),
      ('assets', 'assets_select_all'),
      ('categories', 'categories_select_all'),
      ('crypto_prices', 'crypto_prices_select_all'),
      ('dual_investments', 'dual_investments_select_all'),
      ('exchange_rates', 'exchange_rates_select_all'),
      ('investment_movements', 'inv_movements_select_all'),
      ('investment_valuation_snapshots', 'valuation_snapshots_select_all'),
      ('market_prices', 'market_prices_select_all'),
      ('profiles', 'profiles_select_all'),
      ('settings', 'settings_select_all'),
      ('subscription_categories', 'sub_categories_select_auth'),
      ('subscriptions', 'subscriptions_select_all'),
      ('transactions', 'transactions_select_all')
    ) AS policies(table_name, policy_name)
  LOOP
    EXECUTE format(
      'ALTER POLICY %I ON public.%I TO authenticated USING (true)',
      target.policy_name, target.table_name
    );
  END LOOP;
END $policies$;

-- Use the trigger-maintained household timezone instead of scanning
-- pg_timezone_names on every RPC call.
DO $clock$
DECLARE
  def text;
  spaced text := '(current_timestamp AT TIME ZONE coalesce((SELECT name FROM pg_catalog.pg_timezone_names WHERE lower(name) = lower((SELECT value FROM public.settings WHERE key = ''user_timezone'')) LIMIT 1), ''America/Argentina/Buenos_Aires''))::date';
  compact text := '(current_timestamp AT TIME ZONE coalesce((SELECT name FROM pg_catalog.pg_timezone_names WHERE lower(name)=lower((SELECT value FROM public.settings WHERE key=''user_timezone'')) LIMIT 1),''America/Argentina/Buenos_Aires''))::date';
  fn text;
BEGIN
  FOREACH fn IN ARRAY ARRAY[
    'public.balance_page_snapshot(integer,integer,boolean,boolean)',
    'public.investment_read_snapshot(boolean,uuid,boolean)',
    'public.account_balance_snapshot(boolean,date[],uuid[],boolean)',
    'public.partial_balance_diagnostics(integer,integer,boolean)',
    'public.partial_period_diagnostics(integer,integer,boolean)'
  ] LOOP
    IF to_regprocedure(fn) IS NULL THEN CONTINUE; END IF;
    SELECT pg_get_functiondef(fn::regprocedure) INTO def;
    def := replace(def, E'\r\n', E'\n');
    def := replace(def, spaced, 'public.investment_event_today()');
    def := replace(def, compact, 'public.investment_event_today()');
    IF position('pg_timezone_names' in def) > 0 THEN
      RAISE EXCEPTION 'unsupported timezone clock in %', fn;
    END IF;
    def := replace(def, 'WITH clock AS (', 'WITH clock AS MATERIALIZED (');
    EXECUTE def;
  END LOOP;
END $clock$;

-- The dashboard balance snapshot only needs the future-review flag from the
-- investment snapshot. Compute it from investment_accounts directly instead
-- of running a nested investment_read_snapshot on every dashboard render.
DO $future$
DECLARE
  def text;
  old_pattern text := $pat$'future_event_review', EXISTS \(SELECT 1 FROM jsonb_array_elements\(public\.investment_read_snapshot\(p_mine, NULL, true\)->'totals'\) AS total\s+WHERE total->'future_event_review' IS DISTINCT FROM 'false'::jsonb\),$pat$;
  replacement text := $new$    'future_event_review', (
      EXISTS (SELECT 1 FROM public.investment_movements fm
        LEFT JOIN public.assets movement_asset ON movement_asset.id = fm.asset_id
        LEFT JOIN public.assets counter_asset ON counter_asset.id = fm.counter_asset_id
        WHERE fm.movement_date > (SELECT today FROM bounds)
          AND (fm.account_id IN (SELECT id FROM investment_accounts)
            OR movement_asset.account_id IN (SELECT id FROM investment_accounts)
            OR counter_asset.account_id IN (SELECT id FROM investment_accounts)))
      OR EXISTS (SELECT 1 FROM public.assets fa
        WHERE fa.opened_at > (SELECT today FROM bounds)
          AND fa.account_id IN (SELECT id FROM investment_accounts))
      OR EXISTS (SELECT 1 FROM public.dual_investments fd
        LEFT JOIN public.assets source ON source.id = fd.source_asset_id
        LEFT JOIN public.assets settled ON settled.id = fd.settled_asset_id
        WHERE ((fd.account_id IN (SELECT id FROM investment_accounts) OR source.account_id IN (SELECT id FROM investment_accounts))
            AND fd.subscribed_at > (SELECT today FROM bounds))
          OR (fd.settled_at > (SELECT today FROM bounds)
            AND (fd.account_id IN (SELECT id FROM investment_accounts) OR settled.account_id IN (SELECT id FROM investment_accounts))))
    ),$new$;
BEGIN
  IF to_regprocedure('public.balance_page_snapshot(integer,integer,boolean,boolean)') IS NOT NULL THEN
    SELECT pg_get_functiondef('public.balance_page_snapshot(integer,integer,boolean,boolean)'::regprocedure) INTO def;
    def := replace(def, E'\r\n', E'\n');
    IF def ~ old_pattern THEN
      EXECUTE regexp_replace(def, old_pattern, replacement);
    END IF;
  END IF;
END $future$;

-- Indexes for common ordered/filtered reads and the pending-notification checks.
CREATE INDEX IF NOT EXISTS idx_transactions_unprojected_order
  ON public.transactions USING btree
  (transaction_date DESC NULLS LAST, transaction_occurred_at DESC NULLS LAST, id DESC)
  WHERE is_projected = false;
CREATE INDEX IF NOT EXISTS idx_transactions_year_unprojected_order
  ON public.transactions USING btree
  (year, transaction_date DESC NULLS LAST, transaction_occurred_at DESC NULLS LAST, id DESC)
  WHERE is_projected = false;
CREATE INDEX IF NOT EXISTS idx_transactions_year_month_unprojected_order
  ON public.transactions USING btree
  (year, month, transaction_date DESC NULLS LAST, transaction_occurred_at DESC NULLS LAST, id DESC)
  WHERE is_projected = false;
CREATE INDEX IF NOT EXISTS idx_transactions_expense_date_amount
  ON public.transactions USING btree (transaction_date, amount_ars)
  WHERE is_projected = false AND transaction_type = 'expense';
CREATE INDEX IF NOT EXISTS idx_transactions_account_date
  ON public.transactions USING btree (account_id, transaction_date);
CREATE INDEX IF NOT EXISTS idx_transactions_destination_date
  ON public.transactions USING btree (destination_account_id, transaction_date);
CREATE INDEX IF NOT EXISTS idx_inv_movements_account_date
  ON public.investment_movements USING btree (account_id, movement_date DESC);
CREATE INDEX IF NOT EXISTS pending_deletions_unnotified_idx
  ON public.pending_deletions USING btree (requested_by)
  WHERE member_notified_at IS NULL AND status IN ('approved', 'rejected');
CREATE INDEX IF NOT EXISTS pending_edits_unnotified_idx
  ON public.pending_edits USING btree (requested_by)
  WHERE member_notified_at IS NULL AND status IN ('approved', 'rejected');

-- One aggregate round trip for every large-expense window.
CREATE FUNCTION public.large_expense_window_averages()
RETURNS TABLE(window_months integer, expense_count integer, expense_sum numeric)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$
  WITH bounds AS MATERIALIZED (
    SELECT public.investment_event_today() AS today
  )
  SELECT w.months,
    count(t.id)::integer,
    coalesce(sum(abs(coalesce(t.amount_ars, 0))), 0)
  FROM (VALUES (3), (6), (12)) AS w(months)
  CROSS JOIN bounds b
  LEFT JOIN public.transactions t
    ON t.transaction_type = 'expense'
    AND NOT t.is_projected
    AND t.transaction_date >= b.today - make_interval(months => w.months)
  GROUP BY w.months
  ORDER BY w.months
$$;

REVOKE ALL ON FUNCTION public.large_expense_window_averages() FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.large_expense_window_averages() TO authenticated;
