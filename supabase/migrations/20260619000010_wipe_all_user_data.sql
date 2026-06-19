SET client_encoding = 'UTF8';

-- Limpia todos los datos de usuario para empezar desde cero.
-- Se preservan: profiles, settings, user_settings, member_permissions,
--               subscription_categories, categories (reemplazadas por 000011).
--
-- Orden: primero tablas que referencian otras (pending_*, transactions, assets)
-- luego las tablas base (accounts, subscriptions, exchange_rates, crypto_prices).

TRUNCATE TABLE
  public.pending_deletions,
  public.pending_edits,
  public.transactions,
  public.assets,
  public.subscriptions,
  public.exchange_rates,
  public.crypto_prices,
  public.accounts
CASCADE;
