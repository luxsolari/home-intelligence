-- Persist provider market history for dashboard sparklines. This is price
-- history and stays outside the demo hourly reset, like exchange_rates and
-- crypto_prices. Retention is enforced by the sync worker and configurable.
CREATE TABLE IF NOT EXISTS public.market_history_points (
  kind text NOT NULL CHECK (kind IN ('exchange_rate', 'crypto')),
  series_key text NOT NULL CHECK (char_length(series_key) BETWEEN 1 AND 120),
  point_date date NOT NULL,
  value_usd numeric CHECK (value_usd IS NULL OR value_usd > 0),
  value_ars numeric CHECK (value_ars IS NULL OR value_ars > 0),
  source text NOT NULL CHECK (char_length(source) BETWEEN 1 AND 60),
  fetched_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (kind, series_key, point_date),
  CHECK (
    (kind = 'exchange_rate' AND value_ars IS NOT NULL AND value_usd IS NULL)
    OR (kind = 'crypto' AND value_usd IS NOT NULL AND value_ars IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_market_history_points_date
  ON public.market_history_points (point_date);

ALTER TABLE public.market_history_points ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.market_history_points FROM PUBLIC, anon;
GRANT SELECT ON TABLE public.market_history_points TO authenticated;
GRANT ALL ON TABLE public.market_history_points TO service_role;

CREATE POLICY market_history_points_select_all
  ON public.market_history_points FOR SELECT TO authenticated USING (true);
CREATE POLICY require_active_profile
  ON public.market_history_points AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT home_intelligence_private.has_active_profile()))
  WITH CHECK ((SELECT home_intelligence_private.has_active_profile()));

CREATE FUNCTION public.provider_market_sparklines(p_days integer DEFAULT 30)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$
  WITH bounds AS (
    SELECT greatest(1, least(coalesce(p_days, 30), 365)) AS days
  ),
  exchange_points AS (
    SELECT p.series_key, jsonb_agg(p.value_ars ORDER BY p.point_date) AS values
    FROM public.market_history_points p
    CROSS JOIN bounds b
    WHERE p.kind = 'exchange_rate'
      AND p.point_date >= public.investment_event_today() - (b.days - 1)
    GROUP BY p.series_key
  ),
  crypto_points AS (
    SELECT p.series_key, jsonb_agg(p.value_usd ORDER BY p.point_date) AS values
    FROM public.market_history_points p
    CROSS JOIN bounds b
    WHERE p.kind = 'crypto'
      AND p.point_date >= public.investment_event_today() - (b.days - 1)
    GROUP BY p.series_key
  )
  SELECT jsonb_build_object(
    'exchange', coalesce((SELECT jsonb_object_agg(series_key, values) FROM exchange_points), '{}'::jsonb),
    'crypto', coalesce((SELECT jsonb_object_agg(series_key, values) FROM crypto_points), '{}'::jsonb)
  )
$$;

REVOKE ALL ON FUNCTION public.provider_market_sparklines(integer) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.provider_market_sparklines(integer) TO authenticated;
