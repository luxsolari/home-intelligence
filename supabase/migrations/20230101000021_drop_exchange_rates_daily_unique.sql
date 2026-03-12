-- Allow multiple exchange-rate snapshots per day
-- Drop daily uniqueness on (rate_type, recorded_at)

-- Drop constraint created by UNIQUE(rate_type, recorded_at) in schema
ALTER TABLE public.exchange_rates
DROP CONSTRAINT IF EXISTS exchange_rates_rate_type_recorded_at_key;

-- Defensive: if an index exists from older migrations/manual changes
DROP INDEX IF EXISTS idx_exchange_rates_unique_daily;

-- Add indexes optimized for timestamped history
CREATE INDEX IF NOT EXISTS idx_exchange_rates_created_at_desc
ON public.exchange_rates (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_exchange_rates_rate_type_created_at_desc
ON public.exchange_rates (rate_type, created_at DESC);
