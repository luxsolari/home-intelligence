-- The demo shares its database with the blog: review and apply out of band there.
-- The serialized write guard must use the same household-day cutoff as reads.
-- Store only catalog-validated names, never a caller-controlled session setting.
CREATE TABLE home_intelligence_private.household_timezone (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton), zone_name text NOT NULL
);
INSERT INTO home_intelligence_private.household_timezone VALUES (true, coalesce(
  (SELECT name FROM pg_catalog.pg_timezone_names WHERE lower(name) = lower(
    (SELECT value FROM public.settings WHERE key = 'user_timezone')) LIMIT 1),
  'America/Argentina/Buenos_Aires'));
ALTER TABLE home_intelligence_private.household_timezone OWNER TO postgres;
REVOKE ALL ON home_intelligence_private.household_timezone FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION home_intelligence_private.refresh_household_timezone() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE new_zone text;
BEGIN
  IF TG_OP = 'TRUNCATE' OR (TG_OP = 'DELETE' AND OLD.key = 'user_timezone')
     OR (TG_OP = 'UPDATE' AND OLD.key = 'user_timezone' AND NEW.key <> 'user_timezone') THEN
    new_zone := 'America/Argentina/Buenos_Aires';
  ELSIF TG_OP IN ('INSERT', 'UPDATE') AND NEW.key = 'user_timezone' THEN
    SELECT name INTO new_zone FROM pg_catalog.pg_timezone_names WHERE lower(name) = lower(NEW.value) LIMIT 1;
    new_zone := coalesce(new_zone, 'America/Argentina/Buenos_Aires');
  ELSE
    RETURN NULL;
  END IF;
  -- Never wait while holding settings or valuation locks: retry the transaction.
  BEGIN
    PERFORM 1 FROM home_intelligence_private.household_timezone WHERE singleton FOR UPDATE NOWAIT;
  EXCEPTION WHEN lock_not_available THEN
    RAISE EXCEPTION 'household timezone contention; retry the entire transaction' USING ERRCODE = '40001';
  END;
  UPDATE home_intelligence_private.household_timezone SET zone_name = new_zone WHERE singleton;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION home_intelligence_private.refresh_household_timezone() FROM PUBLIC, anon, authenticated, service_role;
-- The z prefix makes 0600's valuation revision trigger run first.
CREATE TRIGGER z_household_timezone_row AFTER INSERT OR UPDATE OR DELETE ON public.settings
FOR EACH ROW EXECUTE FUNCTION home_intelligence_private.refresh_household_timezone();
CREATE TRIGGER z_household_timezone_truncate BEFORE TRUNCATE ON public.settings
FOR EACH STATEMENT EXECUTE FUNCTION home_intelligence_private.refresh_household_timezone();

CREATE FUNCTION home_intelligence_private.investment_today() RETURNS date
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = '' AS $$
  SELECT (current_timestamp AT TIME ZONE zone_name)::date
  FROM home_intelligence_private.household_timezone WHERE singleton;
$$;
ALTER FUNCTION home_intelligence_private.investment_today() OWNER TO postgres;
REVOKE ALL ON FUNCTION home_intelligence_private.investment_today() FROM PUBLIC, anon, authenticated, service_role;
CREATE OR REPLACE FUNCTION home_intelligence_private.investment_cash_contribution(row_data jsonb, source_table text, account uuid)
RETURNS TABLE(ars numeric, usd numeric) LANGUAGE sql STABLE SET search_path = '' AS $$
  WITH clock AS (
    SELECT home_intelligence_private.investment_today() AS today
  ), contribution AS (
    SELECT CASE WHEN source_table='investment_movements' AND row_data->>'account_id'=account::text
      AND NOT (row_data->>'type' IN ('expense','income','fee') AND row_data->>'asset_id' IS NOT NULL) THEN 1
      WHEN source_table='transactions' AND row_data->>'transaction_type'='transfer'
      AND (row_data->>'is_projected')::boolean IS FALSE AND (row_data->>'transaction_date')::date <= (SELECT today FROM clock)
      THEN (CASE WHEN row_data->>'destination_account_id'=account::text THEN 1 ELSE 0 END - CASE WHEN row_data->>'account_id'=account::text THEN 1 ELSE 0 END)
      ELSE 0 END AS factor
  )
  SELECT factor * coalesce((row_data->>'amount_ars')::numeric, 0),
    factor * coalesce((row_data->>CASE WHEN source_table='transactions' THEN 'amount_usd_oficial' ELSE 'amount_usd' END)::numeric, 0)
  FROM contribution;
$$;
CREATE OR REPLACE FUNCTION home_intelligence_private.investment_cash_balance(account uuid)
RETURNS TABLE(ars numeric, usd numeric) LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = '' AS $$
  WITH clock AS (
    SELECT home_intelligence_private.investment_today() AS today
  )
  SELECT coalesce(sum(c.ars), 0), coalesce(sum(c.usd), 0) FROM (
    SELECT m.amount_ars AS ars, m.amount_usd AS usd FROM public.investment_movements m
      WHERE m.account_id=account AND NOT (m.type IN ('expense','income','fee') AND m.asset_id IS NOT NULL)
    UNION ALL
    SELECT t.amount_ars * (CASE WHEN t.destination_account_id=account THEN 1 ELSE 0 END - CASE WHEN t.account_id=account THEN 1 ELSE 0 END),
      t.amount_usd_oficial * (CASE WHEN t.destination_account_id=account THEN 1 ELSE 0 END - CASE WHEN t.account_id=account THEN 1 ELSE 0 END)
      FROM public.transactions t WHERE t.transaction_type='transfer' AND t.is_projected IS FALSE
        AND t.transaction_date <= (SELECT today FROM clock)
        AND (t.account_id=account OR t.destination_account_id=account)
  ) c;
$$;
-- An advisory lock orders writers, but cannot invalidate a REPEATABLE READ
-- snapshot. Updating one durable row per account makes PostgreSQL reject a
-- waiting writer whose transaction snapshot predates the preceding writer.
CREATE TABLE home_intelligence_private.investment_cash_revisions (
  account_id uuid PRIMARY KEY REFERENCES public.accounts(id) ON DELETE CASCADE,
  revision bigint NOT NULL DEFAULT 1
);
ALTER TABLE home_intelligence_private.investment_cash_revisions OWNER TO postgres;
ALTER TABLE home_intelligence_private.investment_cash_revisions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON home_intelligence_private.investment_cash_revisions FROM PUBLIC, anon, authenticated, service_role;

-- Track gross debits separately: a credit cannot make an uncertain debit safe.
ALTER TABLE home_intelligence_private.investment_cash_checks
  ADD COLUMN debit_ars boolean NOT NULL DEFAULT false,
  ADD COLUMN debit_usd boolean NOT NULL DEFAULT false;
CREATE OR REPLACE FUNCTION home_intelligence_private.queue_investment_cash_check() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  before_row jsonb := '{}'::jsonb; after_row jsonb := '{}'::jsonb;
  account uuid; before_cash record; after_cash record; difference_ars numeric; difference_usd numeric;
  undated_change boolean;
BEGIN
  IF TG_OP <> 'INSERT' THEN before_row := to_jsonb(OLD); END IF;
  IF TG_OP <> 'DELETE' THEN after_row := to_jsonb(NEW); END IF;
  undated_change := coalesce(TG_TABLE_NAME='transactions' AND (
    (before_row->>'transaction_type'='transfer' AND (before_row->>'is_projected')::boolean IS FALSE AND before_row->>'transaction_date' IS NULL)
    OR (after_row->>'transaction_type'='transfer' AND (after_row->>'is_projected')::boolean IS FALSE AND after_row->>'transaction_date' IS NULL)), false);
  FOR account IN SELECT a.id FROM public.accounts a WHERE a.type='investment' AND a.id IN (
    (before_row->>'account_id')::uuid, (before_row->>'destination_account_id')::uuid,
    (after_row->>'account_id')::uuid, (after_row->>'destination_account_id')::uuid
  ) ORDER BY a.id LOOP
    SELECT * INTO before_cash FROM home_intelligence_private.investment_cash_contribution(before_row,TG_TABLE_NAME,account);
    SELECT * INTO after_cash FROM home_intelligence_private.investment_cash_contribution(after_row,TG_TABLE_NAME,account);
    difference_ars := after_cash.ars - before_cash.ars;
    difference_usd := after_cash.usd - before_cash.usd;
    IF difference_ars=0 AND difference_usd=0 AND NOT undated_change THEN CONTINUE; END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended('home-intelligence:investment-cash:' || account::text,0));
    INSERT INTO home_intelligence_private.investment_cash_revisions(account_id) VALUES (account)
      ON CONFLICT (account_id) DO UPDATE SET revision=investment_cash_revisions.revision+1;
    IF difference_ars=0 AND difference_usd=0 THEN CONTINUE; END IF;
    INSERT INTO home_intelligence_private.investment_cash_checks(transaction_id,account_id,delta_ars,delta_usd,debit_ars,debit_usd)
      VALUES (pg_current_xact_id(),account,difference_ars,difference_usd,difference_ars<0,difference_usd<0)
      ON CONFLICT (transaction_id,account_id) DO UPDATE SET
        delta_ars=investment_cash_checks.delta_ars + EXCLUDED.delta_ars,
        delta_usd=investment_cash_checks.delta_usd + EXCLUDED.delta_usd,
        debit_ars=investment_cash_checks.debit_ars OR EXCLUDED.debit_ars,
        debit_usd=investment_cash_checks.debit_usd OR EXCLUDED.debit_usd;
  END LOOP;
  RETURN NULL;
END;
$$;
-- Run as owner so review detection cannot be bypassed by row-level visibility.
CREATE FUNCTION home_intelligence_private.investment_future_review(account uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.investment_movements m
    LEFT JOIN public.assets movement_asset ON movement_asset.id = m.asset_id
    LEFT JOIN public.assets counter_asset ON counter_asset.id = m.counter_asset_id
    WHERE m.movement_date > home_intelligence_private.investment_today()
      AND (m.account_id = account OR movement_asset.account_id = account OR counter_asset.account_id = account))
    OR EXISTS (SELECT 1 FROM public.assets a WHERE a.account_id = account AND a.opened_at > home_intelligence_private.investment_today())
    OR EXISTS (SELECT 1 FROM public.dual_investments d
      LEFT JOIN public.assets source ON source.id = d.source_asset_id
      LEFT JOIN public.assets settled ON settled.id = d.settled_asset_id
      WHERE ((d.account_id = account OR source.account_id = account) AND d.subscribed_at > home_intelligence_private.investment_today())
        OR (d.settled_at > home_intelligence_private.investment_today() AND (d.account_id = account OR settled.account_id = account)));
$$;
ALTER FUNCTION home_intelligence_private.investment_future_review(uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION home_intelligence_private.investment_future_review(uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION home_intelligence_private.guard_investment_valuation_snapshot() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF home_intelligence_private.investment_future_review(NEW.account_id)
    OR (TG_OP = 'UPDATE' AND home_intelligence_private.investment_future_review(OLD.account_id)) THEN
    RAISE EXCEPTION 'La cartera requiere revisión manual por operaciones futuras' USING ERRCODE='40001';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER guard_investment_valuation_snapshot BEFORE INSERT OR UPDATE ON public.investment_valuation_snapshots
FOR EACH ROW EXECUTE FUNCTION home_intelligence_private.guard_investment_valuation_snapshot();

-- Check uncertainty inside the locked, deferred guard, including direct RPC writes.
CREATE OR REPLACE FUNCTION home_intelligence_private.validate_investment_cash() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE pending record; cash record;
BEGIN
  FOR pending IN SELECT * FROM home_intelligence_private.investment_cash_checks
    WHERE transaction_id=pg_current_xact_id() ORDER BY account_id LOOP
    IF EXISTS (SELECT FROM public.accounts WHERE id=pending.account_id AND type='investment') THEN
      IF EXISTS (
        SELECT FROM public.transactions t
        WHERE t.transaction_type='transfer' AND t.is_projected IS FALSE AND t.transaction_date IS NULL
          AND (t.account_id=pending.account_id OR t.destination_account_id=pending.account_id)
          AND t.account_id IS DISTINCT FROM t.destination_account_id
          AND ((pending.debit_ars AND coalesce(t.amount_ars,0)<>0)
            OR (pending.debit_usd AND coalesce(t.amount_usd_oficial,0)<>0))
      ) THEN
        RAISE EXCEPTION 'El efectivo de la cartera es incierto por transferencias sin fecha' USING ERRCODE='40001';
      END IF;
      IF (pending.debit_ars OR pending.debit_usd) AND home_intelligence_private.investment_future_review(pending.account_id) THEN
        RAISE EXCEPTION 'La cartera requiere revisión manual por operaciones futuras' USING ERRCODE='40001';
      END IF;
      SELECT * INTO cash FROM home_intelligence_private.investment_cash_balance(pending.account_id);
      IF (pending.delta_ars<0 AND cash.ars<0) OR (pending.delta_usd<0 AND cash.usd<0) THEN
        RAISE EXCEPTION 'El efectivo % de la cartera no alcanza para esta operación. Actualizá los saldos y revisá el monto.',
          CASE WHEN pending.delta_ars<0 AND cash.ars<0 THEN 'ARS' ELSE 'USD' END USING ERRCODE='40001';
      END IF;
    END IF;
  END LOOP;
  DELETE FROM home_intelligence_private.investment_cash_checks WHERE transaction_id=pg_current_xact_id();
  RETURN NULL;
END;
$$;
-- This function returns positions and aggregate ledger facts, never ledger history.
CREATE FUNCTION public.investment_read_snapshot(
  p_mine boolean DEFAULT false,
  p_account_id uuid DEFAULT NULL,
  p_cash_only boolean DEFAULT false
) RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER
SET search_path = ''
AS $$
WITH clock AS (
  SELECT (current_timestamp AT TIME ZONE coalesce((SELECT name FROM pg_catalog.pg_timezone_names WHERE lower(name) = lower((SELECT value FROM public.settings WHERE key = 'user_timezone')) LIMIT 1), 'America/Argentina/Buenos_Aires'))::date AS today
), selected AS MATERIALIZED (
  SELECT a.* FROM public.accounts a
  WHERE a.type = 'investment'
    AND (NOT p_mine OR a.created_by = (SELECT auth.uid()))
    AND (p_account_id IS NULL OR a.id = p_account_id)
), movements AS (
  SELECT m.account_id,
    coalesce(sum(m.amount_ars) FILTER (WHERE NOT (m.type IN ('expense','income','fee') AND m.asset_id IS NOT NULL)), 0) AS cash_ars,
    coalesce(sum(m.amount_usd) FILTER (WHERE NOT (m.type IN ('expense','income','fee') AND m.asset_id IS NOT NULL)), 0) AS cash_usd,
    coalesce(sum(CASE WHEN m.type = 'sell' OR (m.type = 'expense' AND m.asset_id IS NOT NULL) OR (m.type = 'fee' AND m.asset_id IS NOT NULL AND m.operation_component = 'fee_acquisition') THEN abs(m.amount_ars) WHEN m.type = 'fee' AND m.asset_id IS NULL AND m.operation_component = 'fee_disposal' THEN m.amount_ars ELSE 0 END), 0) AS realized_proceeds_ars,
    coalesce(sum(CASE WHEN m.type = 'sell' OR (m.type = 'expense' AND m.asset_id IS NOT NULL) OR (m.type = 'fee' AND m.asset_id IS NOT NULL AND m.operation_component = 'fee_acquisition') THEN abs(m.amount_usd) WHEN m.type = 'fee' AND m.asset_id IS NULL AND m.operation_component = 'fee_disposal' THEN m.amount_usd ELSE 0 END), 0) AS realized_proceeds_usd,
    coalesce(sum(CASE WHEN m.type = 'sell' OR (m.type IN ('expense','fee') AND m.asset_id IS NOT NULL) THEN coalesce(m.cost_basis_removed_ars, 0) ELSE 0 END), 0) AS realized_cost_ars,
    coalesce(sum(CASE WHEN m.type = 'sell' OR (m.type IN ('expense','fee') AND m.asset_id IS NOT NULL) THEN coalesce(m.cost_basis_removed_usd, 0) ELSE 0 END), 0) AS realized_cost_usd,
    count(*) FILTER (WHERE m.cost_basis_known = false AND (m.type = 'sell' OR (m.type IN ('expense','fee') AND m.asset_id IS NOT NULL))) AS unknown_realized_count
  FROM public.investment_movements m JOIN selected a ON a.id = m.account_id
  GROUP BY m.account_id
), transfer_deltas AS (
  SELECT a.id AS account_id, t.amount_ars AS ars, t.amount_usd_oficial AS usd
  FROM selected a JOIN public.transactions t ON t.destination_account_id = a.id
  WHERE t.transaction_type = 'transfer' AND NOT t.is_projected AND t.transaction_date <= (SELECT today FROM clock)
  UNION ALL
  SELECT a.id, -t.amount_ars, -t.amount_usd_oficial
  FROM selected a JOIN public.transactions t ON t.account_id = a.id
  WHERE t.transaction_type = 'transfer' AND NOT t.is_projected AND t.transaction_date <= (SELECT today FROM clock)
), transfers AS (
  SELECT account_id, coalesce(sum(ars), 0) AS ars, coalesce(sum(usd), 0) AS usd
  FROM transfer_deltas GROUP BY account_id
), undated AS (
  SELECT a.id AS account_id,
    bool_or(coalesce(t.amount_ars, 0) <> 0) AS cash_ars_partial,
    bool_or(coalesce(t.amount_usd_oficial, 0) <> 0) AS cash_usd_partial
  FROM selected a JOIN public.transactions t ON (t.account_id = a.id OR t.destination_account_id = a.id)
  WHERE t.transaction_type = 'transfer' AND NOT t.is_projected AND t.transaction_date IS NULL
    AND t.account_id IS DISTINCT FROM t.destination_account_id
  GROUP BY a.id
), totals AS (
  SELECT a.id AS account_id,
    (EXISTS (SELECT 1 FROM public.investment_movements fm
       LEFT JOIN public.assets movement_asset ON movement_asset.id = fm.asset_id
       LEFT JOIN public.assets counter_asset ON counter_asset.id = fm.counter_asset_id
       WHERE fm.movement_date > (SELECT today FROM clock)
         AND (fm.account_id = a.id OR movement_asset.account_id = a.id OR counter_asset.account_id = a.id))
     OR EXISTS (SELECT 1 FROM public.assets fa WHERE fa.account_id = a.id AND fa.opened_at > (SELECT today FROM clock))
     OR EXISTS (SELECT 1 FROM public.dual_investments fd
       LEFT JOIN public.assets source ON source.id = fd.source_asset_id
       LEFT JOIN public.assets settled ON settled.id = fd.settled_asset_id
       WHERE ((fd.account_id = a.id OR source.account_id = a.id) AND fd.subscribed_at > (SELECT today FROM clock))
         OR (fd.settled_at > (SELECT today FROM clock) AND (fd.account_id = a.id OR settled.account_id = a.id)))) AS future_event_review,
    coalesce(m.cash_ars, 0) + coalesce(t.ars, 0) AS cash_ars,
    coalesce(m.cash_usd, 0) + coalesce(t.usd, 0) AS cash_usd,
    coalesce(u.cash_ars_partial, false) AS cash_ars_partial,
    coalesce(u.cash_usd_partial, false) AS cash_usd_partial,
    coalesce(m.realized_proceeds_ars, 0) AS realized_proceeds_ars,
    coalesce(m.realized_proceeds_usd, 0) AS realized_proceeds_usd,
    coalesce(m.realized_cost_ars, 0) AS realized_cost_ars,
    coalesce(m.realized_cost_usd, 0) AS realized_cost_usd,
    coalesce(m.unknown_realized_count, 0) AS unknown_realized_count
  FROM selected a LEFT JOIN movements m ON m.account_id = a.id LEFT JOIN transfers t ON t.account_id = a.id LEFT JOIN undated u ON u.account_id = a.id
), assets AS MATERIALIZED (
  SELECT a.* FROM public.assets a JOIN selected s ON s.id = a.account_id WHERE NOT p_cash_only
), duals AS MATERIALIZED (
  SELECT d.* FROM public.dual_investments d JOIN selected s ON s.id = d.account_id WHERE NOT p_cash_only
), coin_keys AS (
  SELECT coin_id FROM assets WHERE nullif(coin_id, '') IS NOT NULL
  UNION SELECT counter_coin_id FROM duals WHERE nullif(counter_coin_id, '') IS NOT NULL
), symbol_keys AS (
  SELECT upper(trim(ticker)) AS symbol FROM assets WHERE nullif(coin_id, '') IS NULL AND ticker IS NOT NULL
  UNION SELECT upper(trim(counter_ticker)) FROM duals WHERE nullif(counter_coin_id, '') IS NULL AND counter_ticker IS NOT NULL
), crypto_coins AS (
  SELECT DISTINCT ON (p.coin_id) p.* FROM public.crypto_prices p JOIN coin_keys k ON k.coin_id = p.coin_id
  ORDER BY p.coin_id, p.created_at DESC NULLS FIRST, p.id DESC
), crypto_symbols AS (
  SELECT DISTINCT ON (upper(trim(p.symbol))) p.* FROM public.crypto_prices p JOIN symbol_keys k ON k.symbol = upper(trim(p.symbol))
  ORDER BY upper(trim(p.symbol)), p.created_at DESC NULLS FIRST, p.id DESC
), market_keys AS (
  SELECT DISTINCT type AS asset_class, CASE WHEN type = 'fci' THEN lower(trim(name)) ELSE upper(trim(ticker)) END AS symbol
  FROM assets WHERE type IN ('stock','cedear','bond','fci') AND (type = 'fci' OR ticker IS NOT NULL)
), market_quotes AS (
  SELECT DISTINCT ON (p.asset_class, CASE WHEN p.asset_class = 'fci' THEN lower(trim(p.symbol)) ELSE upper(trim(p.symbol)) END) p.*
  FROM public.market_prices p JOIN market_keys k ON k.asset_class = p.asset_class
    AND k.symbol = CASE WHEN p.asset_class = 'fci' THEN lower(trim(p.symbol)) ELSE upper(trim(p.symbol)) END
  ORDER BY p.asset_class, CASE WHEN p.asset_class = 'fci' THEN lower(trim(p.symbol)) ELSE upper(trim(p.symbol)) END, p.created_at DESC NULLS FIRST, p.id DESC
), latest_rates AS (
  SELECT DISTINCT ON (r.rate_type) r.* FROM public.exchange_rates r
  WHERE NOT p_cash_only AND r.rate_type IN ('usd_oficial','usd_crypto','usd_mep')
  ORDER BY r.rate_type, r.recorded_at DESC, r.created_at DESC NULLS FIRST, r.id DESC
)
SELECT jsonb_build_object(
  'totals', coalesce((SELECT jsonb_agg(to_jsonb(t)) FROM totals t), '[]'::jsonb),
  'accounts', coalesce((SELECT jsonb_agg(to_jsonb(a) || jsonb_build_object('creator',
    (SELECT jsonb_build_object('full_name', p.full_name, 'avatar_color', p.avatar_color) FROM public.profiles p WHERE p.id = a.created_by)) ORDER BY a.name, a.id)
    FROM selected a WHERE NOT p_cash_only), '[]'::jsonb),
  'assets', coalesce((SELECT jsonb_agg(to_jsonb(a) || jsonb_build_object('creator',
    (SELECT jsonb_build_object('full_name', p.full_name, 'avatar_color', p.avatar_color) FROM public.profiles p WHERE p.id = a.created_by)) ORDER BY a.created_at, a.id) FROM assets a), '[]'::jsonb),
  'duals', coalesce((SELECT jsonb_agg(to_jsonb(d) || jsonb_build_object(
    'creator', (SELECT jsonb_build_object('full_name', p.full_name, 'avatar_color', p.avatar_color) FROM public.profiles p WHERE p.id = d.created_by),
    'source_asset', (SELECT jsonb_build_object('name', a.name, 'ticker', a.ticker, 'coin_id', a.coin_id, 'created_by', a.created_by) FROM public.assets a WHERE a.id = d.source_asset_id),
    'settled_asset', (SELECT jsonb_build_object('name', a.name, 'ticker', a.ticker, 'coin_id', a.coin_id) FROM public.assets a WHERE a.id = d.settled_asset_id)
  ) ORDER BY d.subscribed_at DESC, d.id) FROM duals d), '[]'::jsonb),
  'crypto_coins', coalesce((SELECT jsonb_agg(to_jsonb(p)) FROM crypto_coins p), '[]'::jsonb),
  'crypto_symbols', coalesce((SELECT jsonb_agg(to_jsonb(p)) FROM crypto_symbols p), '[]'::jsonb),
  'market_quotes', coalesce((SELECT jsonb_agg(to_jsonb(p)) FROM market_quotes p), '[]'::jsonb),
  'exchange_rates', coalesce((SELECT jsonb_agg(to_jsonb(r)) FROM latest_rates r), '[]'::jsonb)
);
$$;

REVOKE ALL ON FUNCTION public.investment_read_snapshot(boolean, uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.investment_read_snapshot(boolean, uuid, boolean) TO authenticated, service_role;

CREATE FUNCTION public.investment_quote_snapshot(p_type text, p_name text, p_ticker text, p_coin_id text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
SELECT jsonb_build_object(
  'crypto', (SELECT to_jsonb(p) FROM public.crypto_prices p
    WHERE p_type = 'crypto' AND CASE WHEN nullif(p_coin_id, '') IS NOT NULL THEN p.coin_id = p_coin_id
      ELSE upper(trim(p.symbol)) = upper(trim(p_ticker)) END
    ORDER BY p.created_at DESC NULLS FIRST, p.id DESC LIMIT 1),
  'market', (SELECT to_jsonb(p) FROM public.market_prices p
    WHERE p_type <> 'crypto' AND p.asset_class = p_type
      AND CASE WHEN p_type = 'fci' THEN lower(trim(p.symbol)) = lower(trim(p_name))
        ELSE upper(trim(p.symbol)) = upper(trim(p_ticker)) END
    ORDER BY p.created_at DESC NULLS FIRST, p.id DESC LIMIT 1)
);
$$;
REVOKE ALL ON FUNCTION public.investment_quote_snapshot(text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.investment_quote_snapshot(text, text, text, text) TO authenticated, service_role;
