-- Agrega campos de posición y ticker para activos cripto con precio automático.
-- quantity: cantidad de unidades del activo (ej: 0.05 BTC)
-- ticker: símbolo para lookup en crypto_prices (ej: 'BTC', 'ETH')
-- Ambos son opcionales; cuando están presentes, amount_usd y amount_ars
-- se calculan automáticamente al guardar.

ALTER TABLE assets
  ADD COLUMN IF NOT EXISTS quantity NUMERIC,
  ADD COLUMN IF NOT EXISTS ticker TEXT;
