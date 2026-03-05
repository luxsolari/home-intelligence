-- Add sync_run_id for strict snapshot grouping across dolar and crypto

ALTER TABLE public.exchange_rates
ADD COLUMN IF NOT EXISTS sync_run_id UUID;

ALTER TABLE public.crypto_prices
ADD COLUMN IF NOT EXISTS sync_run_id UUID;

CREATE INDEX IF NOT EXISTS idx_exchange_rates_sync_run_id
ON public.exchange_rates (sync_run_id);

CREATE INDEX IF NOT EXISTS idx_crypto_prices_sync_run_id
ON public.crypto_prices (sync_run_id);

CREATE INDEX IF NOT EXISTS idx_crypto_prices_created_at_desc
ON public.crypto_prices (created_at DESC);
