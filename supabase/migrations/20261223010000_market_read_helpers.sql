-- Bounded read helpers for market data. Callers authenticate through RLS;
-- these functions do not bypass row security.

CREATE FUNCTION public.latest_exchange_rates()
RETURNS SETOF public.exchange_rates
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$
  SELECT DISTINCT ON (rate_type) *
  FROM public.exchange_rates
  WHERE rate_type IN ('usd_oficial', 'usd_crypto', 'usd_tarjeta', 'usd_mep')
  ORDER BY rate_type, recorded_at DESC, created_at DESC NULLS LAST, id DESC
$$;

REVOKE ALL ON FUNCTION public.latest_exchange_rates() FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.latest_exchange_rates() TO authenticated;

CREATE FUNCTION public.latest_crypto_prices()
RETURNS SETOF public.crypto_prices
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$
  SELECT DISTINCT ON (coin_id) *
  FROM public.crypto_prices
  ORDER BY coin_id, created_at DESC NULLS LAST, id DESC
$$;

REVOKE ALL ON FUNCTION public.latest_crypto_prices() FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.latest_crypto_prices() TO authenticated;

-- One bounded payload for the dashboard: latest crypto snapshot, up to 30
-- daily exchange representatives, and at most 30 sampled crypto points per coin.
CREATE FUNCTION public.dashboard_market_history(p_days integer DEFAULT 30)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$
  WITH bounds AS (
    SELECT
      coalesce(
        (SELECT max(created_at) FROM public.exchange_rates
          WHERE rate_type IN ('usd_oficial', 'usd_crypto', 'usd_tarjeta', 'usd_mep')),
        now()
      ) AS exchange_cutoff,
      coalesce((SELECT max(created_at) FROM public.crypto_prices), now()) AS crypto_cutoff
  ),
  exchange_window AS (
    SELECT r.*,
      row_number() OVER (
        PARTITION BY r.rate_type, r.recorded_at
        ORDER BY r.created_at DESC NULLS LAST, r.id DESC
      ) AS day_rank
    FROM public.exchange_rates r
    CROSS JOIN bounds b
    WHERE r.rate_type IN ('usd_oficial', 'usd_crypto', 'usd_tarjeta', 'usd_mep')
      AND r.created_at >= b.exchange_cutoff - make_interval(days => p_days)
      AND r.created_at <= b.exchange_cutoff
  ),
  exchange_days AS (
    SELECT * FROM exchange_window WHERE day_rank = 1
  ),
  exchange_trimmed AS (
    SELECT *
    FROM (
      SELECT d.*,
        row_number() OVER (
          PARTITION BY d.rate_type
          ORDER BY d.recorded_at DESC, d.created_at DESC NULLS LAST, d.id DESC
        ) AS seq
      FROM exchange_days d
    ) ranked
    WHERE seq <= 30
  ),
  crypto_latest AS (
    SELECT p.*
    FROM public.crypto_prices p
    CROSS JOIN bounds b
    WHERE p.created_at <= b.crypto_cutoff
    ORDER BY p.created_at DESC NULLS LAST, p.id DESC
    LIMIT 1
  ),
  crypto_snapshot_key AS (
    SELECT
      coalesce(sync_run_id::text, '') AS run_id,
      date_trunc('second', created_at) AS bucket,
      created_at AS latest_ts
    FROM crypto_latest
  ),
  crypto_latest_rows AS (
    SELECT p.*
    FROM public.crypto_prices p
    CROSS JOIN bounds b
    CROSS JOIN crypto_snapshot_key k
    WHERE p.created_at <= b.crypto_cutoff
      AND (
        (k.run_id <> '' AND p.sync_run_id::text = k.run_id)
        OR (k.run_id = '' AND p.sync_run_id IS NULL AND date_trunc('second', p.created_at) = k.bucket)
      )
  ),
  crypto_window AS (
    SELECT p.*,
      row_number() OVER (
        PARTITION BY p.coin_id
        ORDER BY p.created_at DESC NULLS LAST, p.id DESC
      ) AS recency
    FROM public.crypto_prices p
    CROSS JOIN bounds b
    WHERE p.created_at >= b.crypto_cutoff - make_interval(days => p_days)
      AND p.created_at <= b.crypto_cutoff
  ),
  crypto_last AS (
    SELECT *,
      row_number() OVER (
        PARTITION BY coin_id
        ORDER BY created_at ASC NULLS LAST, id ASC
      ) AS idx,
      count(*) OVER (PARTITION BY coin_id) AS total
    FROM crypto_window
    WHERE recency <= 500
  ),
  crypto_sampled AS (
    SELECT coin_id, price_usd, price_ars, idx - 1 AS sample_index
    FROM crypto_last
    WHERE total <= 30
    UNION ALL
    SELECT c.coin_id, c.price_usd, c.price_ars, s.i AS sample_index
    FROM crypto_last c
    CROSS JOIN LATERAL generate_series(0, 29) AS s(i)
    WHERE c.total > 30
      AND c.idx = least(c.total - 1, round((s.i * (c.total - 1)::numeric) / 29.0))::int + 1
  ),
  crypto_series AS (
    SELECT
      coin_id,
      jsonb_agg(price_usd ORDER BY sample_index) AS usd,
      jsonb_agg(price_ars ORDER BY sample_index) AS ars
    FROM crypto_sampled
    GROUP BY coin_id
  )
  SELECT jsonb_build_object(
    'exchange_rates', coalesce((
      SELECT jsonb_agg(to_jsonb(e) ORDER BY e.recorded_at, e.created_at, e.id)
      FROM exchange_trimmed e
    ), '[]'::jsonb),
    'crypto', jsonb_build_object(
      'latest_timestamp', (SELECT latest_ts FROM crypto_snapshot_key),
      'prices', coalesce((
        SELECT jsonb_agg(to_jsonb(c) ORDER BY c.created_at DESC NULLS LAST, c.coin_id ASC, c.id DESC)
        FROM crypto_latest_rows c
      ), '[]'::jsonb),
      'sparklines', coalesce((
        SELECT jsonb_object_agg(s.coin_id, jsonb_build_object('usd', s.usd, 'ars', s.ars))
        FROM crypto_series s
      ), '{}'::jsonb)
    )
  )
$$;

REVOKE ALL ON FUNCTION public.dashboard_market_history(integer) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.dashboard_market_history(integer) TO authenticated;
