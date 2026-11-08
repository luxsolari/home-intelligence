-- Capture the quote values, not merely foreign keys to editable market data.
CREATE TABLE public.account_reference_fx (
  account_id uuid PRIMARY KEY REFERENCES public.accounts(id) ON DELETE CASCADE,
  reference_date date NOT NULL,
  native_currency text NOT NULL,
  native_amount numeric NOT NULL,
  oficial jsonb,
  crypto jsonb
);
ALTER TABLE public.account_reference_fx ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.account_reference_fx FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.account_reference_fx TO authenticated;
CREATE POLICY account_reference_fx_read ON public.account_reference_fx FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.accounts a WHERE a.id = account_id));

CREATE FUNCTION home_intelligence_private.capture_account_reference_fx() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE official jsonb; crypto_quote jsonb;
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW.initial_balance_date, NEW.currency, NEW.initial_balance)
     IS NOT DISTINCT FROM (OLD.initial_balance_date, OLD.currency, OLD.initial_balance) THEN
    RETURN NEW;
  END IF;
  -- An amount-only correction keeps the captured quote evidence.
  IF TG_OP = 'UPDATE' AND (NEW.initial_balance_date, NEW.currency)
     IS NOT DISTINCT FROM (OLD.initial_balance_date, OLD.currency) THEN
    UPDATE public.account_reference_fx SET native_amount=NEW.initial_balance WHERE account_id=NEW.id;
    IF NOT FOUND THEN RAISE EXCEPTION 'missing account reference FX snapshot'; END IF;
    RETURN NEW;
  END IF;
  SELECT to_jsonb(r) INTO official FROM public.exchange_rates r
    WHERE r.rate_type = 'usd_oficial' AND r.recorded_at <= NEW.initial_balance_date
      AND CASE WHEN NEW.currency = 'USD' THEN r.buy_rate > 0 ELSE r.sell_rate > 0 END
    ORDER BY r.recorded_at DESC, r.created_at DESC NULLS LAST, r.id DESC LIMIT 1;
  SELECT to_jsonb(r) INTO crypto_quote FROM public.exchange_rates r
    WHERE r.rate_type = 'usd_crypto' AND r.recorded_at <= NEW.initial_balance_date AND r.sell_rate > 0
    ORDER BY r.recorded_at DESC, r.created_at DESC NULLS LAST, r.id DESC LIMIT 1;
  INSERT INTO public.account_reference_fx(account_id,reference_date,native_currency,native_amount,oficial,crypto)
  VALUES (NEW.id,NEW.initial_balance_date,NEW.currency,NEW.initial_balance,official,crypto_quote)
  ON CONFLICT (account_id) DO UPDATE SET reference_date=excluded.reference_date,
    native_currency=excluded.native_currency,native_amount=excluded.native_amount,
    oficial=excluded.oficial,crypto=excluded.crypto;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION home_intelligence_private.capture_account_reference_fx() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER capture_account_reference_fx AFTER INSERT OR UPDATE OF initial_balance_date,currency,initial_balance ON public.accounts
FOR EACH ROW EXECUTE FUNCTION home_intelligence_private.capture_account_reference_fx();

-- Retrofit an already installed demo without replacing reset_demo_data(): later
-- migrations also augment its behavior. Missing baseline metadata must cause
-- the existing reset's pre-delete check to reject until an intentional recapture.
DO $demo$
DECLARE
  definition text;
  tables text[];
BEGIN
  IF to_regprocedure('demo.reset_demo_data()') IS NOT NULL THEN
    IF to_regprocedure('demo.managed_tables()') IS NULL OR
       to_regprocedure('demo.capture_baseline()') IS NULL OR
       to_regprocedure('demo.baseline_drift()') IS NULL THEN
      RAISE EXCEPTION 'unrecognized demo baseline; install a compatible demo reset before this migration';
    END IF;
    SELECT pg_get_functiondef('demo.reset_demo_data()'::regprocedure) INTO definition;
    IF position('demo.managed_tables()' in definition) = 0 OR
       position('DISABLE TRIGGER USER' in definition) = 0 OR
       position('baseline_meta has no entry' in definition) = 0 THEN
      RAISE EXCEPTION 'unrecognized demo reset; install a compatible demo reset before this migration';
    END IF;
    EXECUTE 'SELECT demo.managed_tables()' INTO tables;
    IF array_position(tables, 'accounts') IS NULL OR
       array_position(tables, 'account_reference_fx') IS NOT NULL THEN
      RAISE EXCEPTION 'unrecognized demo managed tables; install a compatible demo reset before this migration';
    END IF;
    SELECT pg_get_functiondef('demo.managed_tables()'::regprocedure) INTO definition;
    IF position('''accounts'',' in definition) = 0 THEN
      RAISE EXCEPTION 'unrecognized demo managed table definition';
    END IF;
    definition := replace(definition, '''accounts'',', '''accounts'', ''account_reference_fx'',');
    EXECUTE definition;
  END IF;
END;
$demo$;

-- Backfill current references only; historical valuation snapshots are untouched.
INSERT INTO public.account_reference_fx(account_id,reference_date,native_currency,native_amount,oficial,crypto)
SELECT a.id,a.initial_balance_date,a.currency,a.initial_balance,
  (SELECT to_jsonb(r) FROM public.exchange_rates r WHERE r.rate_type='usd_oficial' AND r.recorded_at<=a.initial_balance_date AND CASE WHEN a.currency='USD' THEN r.buy_rate>0 ELSE r.sell_rate>0 END ORDER BY r.recorded_at DESC,r.created_at DESC NULLS LAST,r.id DESC LIMIT 1),
  (SELECT to_jsonb(r) FROM public.exchange_rates r WHERE r.rate_type='usd_crypto' AND r.recorded_at<=a.initial_balance_date AND r.sell_rate>0 ORDER BY r.recorded_at DESC,r.created_at DESC NULLS LAST,r.id DESC LIMIT 1)
FROM public.accounts a;

-- Safe display-only projections: null means no historical quote, never a cash leg.
CREATE FUNCTION public.account_reference_amounts(p_account_id uuid)
RETURNS TABLE(ars numeric, usd_oficial numeric, usd_crypto numeric)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
 SELECT CASE WHEN s.native_amount=0 THEN 0 WHEN s.native_currency='ARS' THEN s.native_amount WHEN (s.oficial->>'buy_rate')::numeric > 0 THEN s.native_amount*(s.oficial->>'buy_rate')::numeric END,
        CASE WHEN s.native_amount=0 THEN 0 WHEN s.native_currency='USD' THEN s.native_amount ELSE s.native_amount/(s.oficial->>'sell_rate')::numeric END,
        CASE WHEN s.native_amount=0 THEN 0 WHEN s.native_currency='ARS' THEN s.native_amount/(s.crypto->>'sell_rate')::numeric
             WHEN (s.oficial->>'buy_rate')::numeric > 0 THEN s.native_amount*(s.oficial->>'buy_rate')::numeric/(s.crypto->>'sell_rate')::numeric END
 FROM public.account_reference_fx s WHERE s.account_id=p_account_id
$$;
REVOKE ALL ON FUNCTION public.account_reference_amounts(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.account_reference_amounts(uuid) TO authenticated;

-- Financial summaries and their account/category inputs share one statement snapshot.
CREATE OR REPLACE FUNCTION public.balance_page_snapshot(p_year integer, p_month integer, p_mine boolean DEFAULT false, p_include_investments boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
IF (p_year IS NULL) <> (p_month IS NULL) THEN
  RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'p_year and p_month must both be null or both be non-null';
END IF;
RETURN (
WITH clock AS (
  SELECT (current_timestamp AT TIME ZONE coalesce((SELECT name FROM pg_catalog.pg_timezone_names WHERE lower(name) = lower((SELECT value FROM public.settings WHERE key = 'user_timezone')) LIMIT 1), 'America/Argentina/Buenos_Aires'))::date AS today
), bounds AS (
  SELECT today,
    CASE WHEN p_year IS NULL AND p_month IS NULL THEN date_trunc('month', today)::date ELSE make_date(p_year, p_month, 1) END AS current_month,
    CASE WHEN p_year IS NULL AND p_month IS NULL THEN date_trunc('year', today)::date ELSE make_date(p_year, 1, 1) END AS current_year,
    CASE WHEN p_year IS NULL AND p_month IS NULL THEN (date_trunc('year', today) + interval '1 year')::date ELSE make_date(p_year + 1, 1, 1) END AS next_year
  FROM clock
), accounts AS MATERIALIZED (
  SELECT * FROM public.accounts
), visible_accounts AS MATERIALIZED (
  SELECT * FROM accounts a WHERE NOT p_mine OR a.created_by = (SELECT auth.uid())
), categories AS MATERIALIZED (
  SELECT * FROM public.categories WHERE is_active
), sides AS MATERIALIZED (
  SELECT t.*,
    CASE WHEN o.id IS NULL THEN CASE WHEN p_mine AND t.account_id IS NOT NULL THEN false ELSE NULL END
      WHEN p_mine AND o.created_by IS DISTINCT FROM (SELECT auth.uid()) THEN false ELSE coalesce(o.impacts_balance, false) END AS origin_impact,
    CASE WHEN d.id IS NULL THEN CASE WHEN p_mine AND t.destination_account_id IS NOT NULL THEN false ELSE NULL END
      WHEN p_mine AND d.created_by IS DISTINCT FROM (SELECT auth.uid()) THEN false ELSE coalesce(d.impacts_balance, false) END AS destination_impact,
    coalesce(c.is_savings_transfer, false) AS savings
  FROM public.transactions t
  LEFT JOIN accounts o ON o.id = t.account_id
  LEFT JOIN accounts d ON d.id = t.destination_account_id
  LEFT JOIN public.categories c ON c.id = t.category_id
  WHERE NOT p_mine OR o.created_by = (SELECT auth.uid()) OR d.created_by = (SELECT auth.uid())
), base AS MATERIALIZED (
  SELECT s.*,
    CASE
      WHEN s.transaction_type = 'income' THEN CASE WHEN s.origin_impact = false THEN 0 ELSE 1 END
      WHEN s.transaction_type = 'expense' AND s.destination_account_id IS NULL
        THEN CASE WHEN s.origin_impact = false THEN 0 ELSE -1 END
      WHEN s.origin_impact IS NULL OR s.destination_impact IS NULL
        THEN CASE WHEN s.origin_impact = false OR s.destination_impact = false THEN 0
          WHEN s.transaction_type = 'transfer' AND s.is_balance_deducting THEN -1 ELSE 0 END
      WHEN s.origin_impact = s.destination_impact THEN 0
      WHEN s.origin_impact THEN -1 ELSE 1
    END AS factor
  FROM sides s
), amounts AS MATERIALIZED (
  SELECT b.*, v.currency, v.amount
  FROM base b CROSS JOIN LATERAL (VALUES
    ('ars', coalesce(b.amount_ars, 0)),
    ('usd_oficial', coalesce(b.amount_usd_oficial, 0)),
    ('usd_crypto', coalesce(b.amount_usd_crypto, 0))
  ) AS v(currency, amount)
), periods AS (
  SELECT 'current'::text AS name, current_month AS start_date, (current_month + interval '1 month')::date AS end_date, false AS projected FROM bounds
  UNION ALL SELECT 'previous', (current_month - interval '1 month')::date, current_month, false FROM bounds
  UNION ALL SELECT 'scheduled', current_month, (current_month + interval '1 month')::date, true FROM bounds
  UNION ALL SELECT 'year', current_year, next_year, false FROM bounds
), currencies AS (SELECT unnest(ARRAY['ars','usd_oficial','usd_crypto']) AS currency),
period_totals AS (
  SELECT p.name, c.currency,
    coalesce(sum(a.amount) FILTER (WHERE NOT a.is_account_opening_balance AND a.transaction_type = 'income' AND a.factor <> 0), 0) AS income,
    coalesce(sum(a.amount) FILTER (WHERE NOT a.is_account_opening_balance AND a.transaction_type = 'expense' AND a.origin_impact IS DISTINCT FROM false), 0) AS expense,
    coalesce(sum(a.amount) FILTER (WHERE NOT a.is_account_opening_balance AND a.transaction_type = 'transfer'), 0) AS transfer,
    coalesce(sum(a.amount * a.factor) FILTER (WHERE NOT a.is_account_opening_balance), 0) AS balance,
    coalesce(sum(a.amount) FILTER (WHERE NOT a.savings AND NOT a.is_account_opening_balance AND a.transaction_type = 'income' AND a.factor <> 0), 0) AS non_savings_income,
    coalesce(sum(a.amount) FILTER (WHERE NOT a.savings AND NOT a.is_account_opening_balance AND a.transaction_type = 'expense' AND a.origin_impact IS DISTINCT FROM false), 0) AS non_savings_expense,
    coalesce(sum(a.amount * a.factor) FILTER (WHERE NOT a.savings AND NOT a.is_account_opening_balance), 0) AS non_savings_balance
  FROM periods p CROSS JOIN currencies c
  LEFT JOIN amounts a ON a.currency = c.currency AND a.is_projected = p.projected
    AND a.transaction_date >= p.start_date AND a.transaction_date < p.end_date
  GROUP BY p.name, c.currency
), account_deltas AS (
  SELECT a.id, b.transaction_date, b.is_account_opening_balance,
    CASE WHEN b.transaction_type = 'income' THEN 1 ELSE -1 END *
      CASE WHEN a.currency = 'USD' THEN coalesce(b.amount_usd_oficial, 0) ELSE coalesce(b.amount_ars, 0) END AS amount
  FROM visible_accounts a JOIN base b ON b.account_id = a.id AND b.transaction_date >= a.initial_balance_date AND NOT b.is_projected
  UNION ALL
  SELECT a.id, b.transaction_date, b.is_account_opening_balance,
    CASE WHEN a.currency = 'USD' THEN coalesce(b.amount_usd_oficial, 0) ELSE coalesce(b.amount_ars, 0) END
  FROM visible_accounts a JOIN base b ON b.destination_account_id = a.id AND b.transaction_date >= a.initial_balance_date
    AND NOT b.is_projected AND b.transaction_type IN ('transfer', 'expense')
), undated_accounts AS MATERIALIZED (
  SELECT DISTINCT a.id FROM visible_accounts a JOIN base t ON
    (t.account_id = a.id OR (t.destination_account_id = a.id AND t.transaction_type IN ('transfer', 'expense')))
  WHERE t.transaction_date IS NULL AND NOT t.is_projected AND NOT t.is_account_opening_balance
    AND (coalesce(t.amount_ars, 0) <> 0 OR coalesce(t.amount_usd_oficial, 0) <> 0 OR coalesce(t.amount_usd_crypto, 0) <> 0)
), ambiguous_accounts AS MATERIALIZED (
  SELECT a.id, min(t.transaction_date) AS first_day FROM visible_accounts a JOIN base t ON
    (t.account_id = a.id OR (t.destination_account_id = a.id AND t.transaction_type IN ('transfer', 'expense')))
  WHERE NOT t.is_projected AND NOT t.is_account_opening_balance AND t.transaction_date >= a.initial_balance_date
    AND (CASE WHEN a.currency = 'USD' THEN coalesce(t.amount_usd_oficial, 0) ELSE coalesce(t.amount_ars, 0) END) = 0
    AND (coalesce(t.amount_ars, 0) <> 0 OR coalesce(t.amount_usd_oficial, 0) <> 0 OR coalesce(t.amount_usd_crypto, 0) <> 0)
  GROUP BY a.id
), current_accounts AS (
  SELECT a.id, CASE WHEN a.initial_balance_date <= (SELECT today FROM bounds) AND u.id IS NULL AND (q.first_day IS NULL OR q.first_day > (SELECT today FROM bounds)) THEN a.initial_balance + coalesce(sum(d.amount) FILTER (WHERE NOT d.is_account_opening_balance AND d.transaction_date <= (SELECT today FROM bounds)), 0) ELSE 0 END AS balance,
    a.initial_balance_date <= (SELECT today FROM bounds) AND u.id IS NULL AND (q.first_day IS NULL OR q.first_day > (SELECT today FROM bounds)) AS known
  FROM visible_accounts a LEFT JOIN account_deltas d ON d.id = a.id LEFT JOIN undated_accounts u ON u.id = a.id LEFT JOIN ambiguous_accounts q ON q.id = a.id
  GROUP BY a.id, a.initial_balance, a.initial_balance_date, u.id, q.first_day
), account_activity AS (
  SELECT a.id, b.transaction_date,
    (CASE WHEN b.transaction_type = 'income' THEN 1 ELSE -1 END) *
    (CASE WHEN a.currency = 'USD' THEN coalesce(b.amount_usd_oficial, 0) ELSE coalesce(b.amount_ars, 0) END) AS amount
  FROM visible_accounts a JOIN base b ON b.account_id = a.id
  WHERE NOT b.is_projected AND NOT b.is_account_opening_balance
  UNION ALL
  SELECT a.id, b.transaction_date,
    CASE WHEN a.currency = 'USD' THEN coalesce(b.amount_usd_oficial, 0) ELSE coalesce(b.amount_ars, 0) END
  FROM visible_accounts a JOIN base b ON b.destination_account_id = a.id
  WHERE NOT b.is_projected AND NOT b.is_account_opening_balance AND b.transaction_type IN ('transfer', 'expense')
), account_months AS (
  SELECT d.id, to_char(d.transaction_date, 'YYYY-MM') AS month, sum(d.amount) AS amount
  FROM account_activity d CROSS JOIN bounds b
  WHERE d.transaction_date >= b.current_year AND d.transaction_date < b.next_year
  GROUP BY d.id, to_char(d.transaction_date, 'YYYY-MM')
), snapshot_dates AS (
  SELECT 'current'::text AS label, today AS day FROM bounds
  UNION ALL SELECT 'carry', current_year - 1 FROM bounds
  UNION ALL SELECT to_char(m, 'YYYY-MM'), (m + interval '1 month - 1 day')::date
  FROM bounds CROSS JOIN LATERAL generate_series(current_year::timestamp, (next_year - interval '1 month')::timestamp, interval '1 month') m
), reporting_legs AS MATERIALIZED (
  -- Each linked side starts at its own start-of-day reference, not the other side's.
  SELECT b.id AS transaction_id, b.transaction_date, a.initial_balance_date,
    CASE WHEN b.transaction_type = 'income' THEN 1 ELSE -1 END AS sign
  FROM base b JOIN visible_accounts a ON a.id = b.account_id AND coalesce(a.impacts_balance, false)
  WHERE NOT b.is_projected AND NOT b.is_account_opening_balance
    AND (b.transaction_type <> 'transfer' OR (b.account_id IS NOT NULL AND b.destination_account_id IS NOT NULL))
  UNION ALL
  SELECT b.id, b.transaction_date, a.initial_balance_date, 1
  FROM base b JOIN visible_accounts a ON a.id = b.destination_account_id AND coalesce(a.impacts_balance, false)
  WHERE NOT b.is_projected AND NOT b.is_account_opening_balance AND b.transaction_type IN ('transfer', 'expense')
    AND (b.transaction_type <> 'transfer' OR (b.account_id IS NOT NULL AND b.destination_account_id IS NOT NULL))
  UNION ALL
  -- Legacy unlinked/one-sided transfers retain their perimeter factor; scope 'mine'
  -- has already excluded movements with no owned account in base.
  SELECT b.id, b.transaction_date, coalesce(o.initial_balance_date, d.initial_balance_date, '-infinity'::date), b.factor
  FROM base b LEFT JOIN visible_accounts o ON o.id = b.account_id
  LEFT JOIN visible_accounts d ON d.id = b.destination_account_id
  WHERE NOT b.is_projected AND NOT b.is_account_opening_balance AND b.factor <> 0
    AND ((b.transaction_type = 'transfer' AND (b.account_id IS NULL OR b.destination_account_id IS NULL))
      OR (b.transaction_type IN ('income','expense') AND b.account_id IS NULL AND b.destination_account_id IS NULL))
), reporting_movements AS MATERIALIZED (
  -- Join once rather than once for every currency and closing date.
  SELECT l.transaction_date, l.initial_balance_date, m.currency,
    sum(m.amount * l.sign) AS amount, bool_or(m.amount <> 0 AND l.sign <> 0) AS has_activity
  FROM reporting_legs l JOIN amounts m ON m.id = l.transaction_id
  GROUP BY l.transaction_date, l.initial_balance_date, m.currency
), timeline AS (
  -- A known subtotal is the sum of known reference components and dated,
  -- post-reference recorded movement equivalents, even when another component
  -- is unknown. A zero reference is known in every reporting currency;
  -- nonzero equivalents use the captured, date-eligible quote values.
  -- The synthetic opening transaction's other amounts are not FX evidence.
  SELECT x.label, x.day, c.currency, x.day > (SELECT today FROM bounds) AS future,
    coalesce((SELECT sum(CASE c.currency WHEN 'ars' THEN f.ars WHEN 'usd_oficial' THEN f.usd_oficial ELSE f.usd_crypto END) FROM visible_accounts a CROSS JOIN LATERAL public.account_reference_amounts(a.id) f
      WHERE coalesce(a.impacts_balance, false) AND a.initial_balance_date <= x.day), 0)
    + coalesce((SELECT sum(m.amount) FROM reporting_movements m WHERE m.currency = c.currency
      AND m.transaction_date >= m.initial_balance_date AND m.transaction_date <= x.day), 0) AS balance,
    EXISTS (SELECT 1 FROM visible_accounts a LEFT JOIN LATERAL public.account_reference_amounts(a.id) f ON true WHERE coalesce(a.impacts_balance, false)
      AND (a.initial_balance_date > x.day OR CASE c.currency WHEN 'ars' THEN f.ars WHEN 'usd_oficial' THEN f.usd_oficial ELSE f.usd_crypto END IS NULL))
    OR EXISTS (SELECT 1 FROM reporting_movements m WHERE m.currency = c.currency
      AND m.transaction_date IS NULL AND m.has_activity)
    OR EXISTS (SELECT 1 FROM visible_accounts a LEFT JOIN undated_accounts u ON u.id = a.id LEFT JOIN ambiguous_accounts q ON q.id = a.id
      WHERE coalesce(a.impacts_balance, false)
        AND ((c.currency = 'ars' AND a.currency <> 'USD') OR (c.currency = 'usd_oficial' AND a.currency = 'USD'))
        AND (u.id IS NOT NULL OR q.first_day <= x.day)) AS partial
  FROM snapshot_dates x CROSS JOIN currencies c
), cumulative AS (
  SELECT c.currency, c.balance, c.partial,
    p.balance AS carry_in, p.partial AS carry_in_partial
  FROM timeline c JOIN timeline p ON p.currency = c.currency AND p.label = 'carry'
  WHERE c.label = 'current'
),
report_facts AS (
  SELECT a.*, to_char(a.transaction_date, 'YYYY-MM') AS report_month,
    (NOT a.is_account_opening_balance AND a.factor <> 0
      AND (a.transaction_type <> 'expense' OR a.origin_impact IS DISTINCT FROM false)) AS operational
  FROM amounts a CROSS JOIN bounds b
  WHERE NOT a.is_projected AND a.transaction_date >= (b.current_year - interval '2 years')::date AND a.transaction_date < b.next_year
), report_amounts AS (
  SELECT r.*,
    CASE WHEN r.is_account_opening_balance THEN 0 ELSE
      CASE WHEN r.operational
        THEN CASE WHEN r.transaction_type = 'income' THEN 1 WHEN r.transaction_type = 'expense' THEN -1 ELSE 0 END
        ELSE 0 END - r.factor END AS adjustment
  FROM report_facts r
), report_months AS (
  SELECT report_month AS month, currency,
    coalesce(sum(amount) FILTER (WHERE operational AND transaction_type = 'income'), 0) AS income,
    coalesce(sum(amount) FILTER (WHERE operational AND transaction_type = 'expense'), 0) AS expenses,
    coalesce(sum(amount) FILTER (WHERE operational AND transaction_type = 'transfer'), 0) AS transfers,
    coalesce(sum(amount * adjustment), 0) AS adjustment
  FROM report_amounts GROUP BY report_month, currency
), report_categories AS (
  SELECT report_month AS month, category_id, currency, sum(amount) AS amount
  FROM report_amounts WHERE operational AND category_id IS NOT NULL
  GROUP BY report_month, category_id, currency
), report_years AS (
  SELECT extract(year FROM transaction_date)::integer AS year, currency,
    coalesce(sum(amount) FILTER (WHERE operational AND transaction_type = 'income'), 0) AS income,
    coalesce(sum(amount) FILTER (WHERE operational AND transaction_type = 'expense'), 0) AS expenses,
    coalesce(sum(amount) FILTER (WHERE operational AND transaction_type = 'transfer'), 0) AS transfers,
    coalesce(sum(amount * adjustment), 0) AS adjustment,
    coalesce(sum(amount * adjustment) FILTER (WHERE is_account_opening_balance), 0) AS opening_adjustment
  FROM report_amounts GROUP BY extract(year FROM transaction_date), currency
), report_year_categories AS (
  SELECT extract(year FROM transaction_date)::integer AS year, category_id, currency, sum(amount) AS amount
  FROM report_amounts WHERE operational AND category_id IS NOT NULL
  GROUP BY extract(year FROM transaction_date), category_id, currency
), investment_accounts AS MATERIALIZED (
  SELECT id FROM visible_accounts WHERE p_include_investments AND type = 'investment'
), pending_duals AS MATERIALIZED (
  SELECT d.* FROM public.dual_investments d JOIN investment_accounts a ON a.id = d.account_id WHERE d.status = 'pending'
), investment_assets AS MATERIALIZED (
  SELECT a.* FROM public.assets a JOIN investment_accounts i ON i.id = a.account_id
  WHERE a.status = 'open' OR EXISTS (SELECT 1 FROM pending_duals d WHERE d.source_asset_id = a.id)
), investment_cash_deltas AS (
  SELECT m.amount_ars AS ars, m.amount_usd AS usd
  FROM public.investment_movements m JOIN investment_accounts a ON a.id = m.account_id
  WHERE NOT (m.type IN ('expense','income','fee') AND m.asset_id IS NOT NULL)
  UNION ALL
  SELECT t.amount_ars, t.amount_usd_oficial FROM public.transactions t
  JOIN investment_accounts a ON a.id = t.destination_account_id
  WHERE t.transaction_type = 'transfer' AND NOT t.is_projected AND t.transaction_date <= (SELECT today FROM bounds)
  UNION ALL
  SELECT -t.amount_ars, -t.amount_usd_oficial FROM public.transactions t
  JOIN investment_accounts a ON a.id = t.account_id
  WHERE t.transaction_type = 'transfer' AND NOT t.is_projected AND t.transaction_date <= (SELECT today FROM bounds)
), coin_keys AS (
  SELECT coin_id FROM investment_assets WHERE coin_id IS NOT NULL AND coin_id <> ''
  UNION SELECT counter_coin_id FROM pending_duals WHERE counter_coin_id IS NOT NULL AND counter_coin_id <> ''
), symbol_keys AS (
  SELECT upper(trim(ticker)) AS symbol FROM investment_assets WHERE (coin_id IS NULL OR coin_id = '') AND ticker IS NOT NULL
  UNION SELECT upper(trim(counter_ticker)) FROM pending_duals WHERE (counter_coin_id IS NULL OR counter_coin_id = '') AND counter_ticker IS NOT NULL
), crypto_coins AS (
  SELECT DISTINCT ON (p.coin_id) p.* FROM public.crypto_prices p JOIN coin_keys k ON k.coin_id = p.coin_id
  ORDER BY p.coin_id, p.created_at DESC NULLS FIRST, p.id DESC
), crypto_symbols AS (
  SELECT DISTINCT ON (upper(trim(p.symbol))) p.* FROM public.crypto_prices p JOIN symbol_keys k ON k.symbol = upper(trim(p.symbol))
  ORDER BY upper(trim(p.symbol)), p.created_at DESC NULLS FIRST, p.id DESC
), market_keys AS (
  SELECT DISTINCT type AS asset_class, CASE WHEN type = 'fci' THEN lower(trim(name)) ELSE upper(trim(ticker)) END AS symbol
  FROM investment_assets WHERE type IN ('stock','cedear','bond','fci') AND (type = 'fci' OR ticker IS NOT NULL)
), market_quotes AS (
  SELECT DISTINCT ON (p.asset_class, CASE WHEN p.asset_class = 'fci' THEN lower(trim(p.symbol)) ELSE upper(trim(p.symbol)) END) p.*
  FROM public.market_prices p JOIN market_keys k ON k.asset_class = p.asset_class
    AND k.symbol = CASE WHEN p.asset_class = 'fci' THEN lower(trim(p.symbol)) ELSE upper(trim(p.symbol)) END
  ORDER BY p.asset_class, CASE WHEN p.asset_class = 'fci' THEN lower(trim(p.symbol)) ELSE upper(trim(p.symbol)) END, p.created_at DESC NULLS FIRST, p.id DESC
), latest_rates AS (
  SELECT DISTINCT ON (r.rate_type) r.* FROM public.exchange_rates r
  WHERE p_include_investments AND r.rate_type IN ('usd_oficial','usd_crypto','usd_tarjeta','usd_mep')
  ORDER BY r.rate_type, r.recorded_at DESC, r.created_at DESC NULLS FIRST, r.id DESC
)
SELECT jsonb_build_object(
  'reference_date', (SELECT today FROM bounds),
  'periods', coalesce((SELECT jsonb_agg(to_jsonb(p)) FROM period_totals p), '[]'::jsonb),
  'cumulative', coalesce((SELECT jsonb_agg(to_jsonb(c)) FROM cumulative c), '[]'::jsonb),
  'first_transaction_date', (SELECT min(transaction_date) FROM base WHERE NOT is_projected),
  'undated_income_expense', (SELECT jsonb_object_agg(c.currency, EXISTS (
    SELECT 1 FROM amounts u WHERE u.currency = c.currency AND u.transaction_date IS NULL
      AND NOT u.is_account_opening_balance AND u.amount <> 0
      AND ((u.transaction_type = 'income' AND u.factor <> 0)
        OR (u.transaction_type = 'expense' AND u.origin_impact IS DISTINCT FROM false))
  )) FROM currencies c),
  'undated_transfer', (SELECT jsonb_object_agg(c.currency, EXISTS (
    SELECT 1 FROM amounts u WHERE u.currency = c.currency AND u.transaction_date IS NULL
      AND u.transaction_type = 'transfer' AND NOT u.is_account_opening_balance AND u.amount <> 0
  )) FROM currencies c),
  'accounts', coalesce((SELECT jsonb_agg(to_jsonb(a) ORDER BY a.name) FROM visible_accounts a), '[]'::jsonb),
  'account_balances', coalesce((SELECT jsonb_object_agg(id, balance) FROM current_accounts), '{}'::jsonb),
  'account_balance_known', coalesce((SELECT jsonb_object_agg(id, known) FROM current_accounts), '{}'::jsonb),
  'monthly_closings', coalesce((SELECT jsonb_agg(to_jsonb(t)) FROM timeline t WHERE t.label NOT IN ('carry','current')), '[]'::jsonb),
  'account_months', coalesce((SELECT jsonb_agg(to_jsonb(a)) FROM account_months a), '[]'::jsonb),
  'categories', coalesce((SELECT jsonb_agg(to_jsonb(c) ORDER BY c.name) FROM categories c), '[]'::jsonb),
  'report_months', coalesce((SELECT jsonb_agg(to_jsonb(m)) FROM report_months m), '[]'::jsonb),
  'report_categories', coalesce((SELECT jsonb_agg(to_jsonb(c)) FROM report_categories c), '[]'::jsonb),
  'report_years', coalesce((SELECT jsonb_agg(to_jsonb(y)) FROM report_years y), '[]'::jsonb),
  'report_year_categories', coalesce((SELECT jsonb_agg(to_jsonb(c)) FROM report_year_categories c), '[]'::jsonb),
  'investment', CASE WHEN p_include_investments THEN jsonb_build_object(
    'future_event_review', EXISTS (SELECT 1 FROM jsonb_array_elements(public.investment_read_snapshot(p_mine, NULL, true)->'totals') AS total
      WHERE total->'future_event_review' IS DISTINCT FROM 'false'::jsonb),
    'cash_ars', coalesce((SELECT sum(ars) FROM investment_cash_deltas), 0),
    'cash_usd', coalesce((SELECT sum(usd) FROM investment_cash_deltas), 0),
    'cash_ars_partial', EXISTS (SELECT 1 FROM public.transactions t JOIN investment_accounts a ON a.id IN (t.account_id, t.destination_account_id)
      WHERE t.transaction_type = 'transfer' AND NOT t.is_projected AND t.transaction_date IS NULL
        AND t.account_id IS DISTINCT FROM t.destination_account_id AND coalesce(t.amount_ars, 0) <> 0),
    'cash_usd_partial', EXISTS (SELECT 1 FROM public.transactions t JOIN investment_accounts a ON a.id IN (t.account_id, t.destination_account_id)
      WHERE t.transaction_type = 'transfer' AND NOT t.is_projected AND t.transaction_date IS NULL
        AND t.account_id IS DISTINCT FROM t.destination_account_id AND coalesce(t.amount_usd_oficial, 0) <> 0),
    'assets', coalesce((SELECT jsonb_agg(to_jsonb(a)) FROM investment_assets a), '[]'::jsonb),
    'duals', coalesce((SELECT jsonb_agg(to_jsonb(d)) FROM pending_duals d), '[]'::jsonb),
    'crypto_coins', coalesce((SELECT jsonb_agg(to_jsonb(p)) FROM crypto_coins p), '[]'::jsonb),
    'crypto_symbols', coalesce((SELECT jsonb_agg(to_jsonb(p)) FROM crypto_symbols p), '[]'::jsonb),
    'market_quotes', coalesce((SELECT jsonb_agg(to_jsonb(p)) FROM market_quotes p), '[]'::jsonb),
    'exchange_rates', coalesce((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.recorded_at DESC, r.created_at DESC NULLS FIRST, r.id DESC) FROM latest_rates r), '[]'::jsonb)
  ) ELSE NULL END
));
END;
$$;

REVOKE ALL ON FUNCTION public.balance_page_snapshot(integer, integer, boolean, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.balance_page_snapshot(integer, integer, boolean, boolean) TO authenticated;
