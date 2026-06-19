SET client_encoding = 'UTF8';

-- Sincroniza el movimiento de despliegue dentro de la misma transacción SQL
-- que crea o cambia la cartera de un activo. Si el INSERT del movimiento falla,
-- PostgreSQL revierte también la mutación del activo.

ALTER TABLE public.assets
  ADD COLUMN IF NOT EXISTS deployment_amount_native NUMERIC;

DELETE FROM public.transactions AS duplicate
USING public.transactions AS keeper
WHERE duplicate.is_asset_deployment = true
  AND keeper.is_asset_deployment = true
  AND duplicate.asset_id = keeper.asset_id
  AND duplicate.id > keeper.id;

CREATE UNIQUE INDEX IF NOT EXISTS idx_transactions_one_asset_deployment
  ON public.transactions(asset_id)
  WHERE is_asset_deployment = true;

CREATE OR REPLACE FUNCTION public.sync_asset_deployment_transaction()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  configured_timezone TEXT;
  deployment_date DATE;
  deployment_occurred_at TIMESTAMPTZ;
  portfolio_currency TEXT;
  portfolio_initial_balance NUMERIC;
  portfolio_initial_date DATE;
  portfolio_active BOOLEAN;
  available_cash NUMERIC;
  deployment_amount NUMERIC;
BEGIN
  IF TG_OP = 'UPDATE'
    AND OLD.account_id IS NOT DISTINCT FROM NEW.account_id THEN
    RETURN NEW;
  END IF;

  DELETE FROM public.transactions
  WHERE asset_id = NEW.id
    AND is_asset_deployment = true;

  IF NEW.account_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT currency, initial_balance, initial_balance_date, is_active
  INTO
    portfolio_currency,
    portfolio_initial_balance,
    portfolio_initial_date,
    portfolio_active
  FROM public.accounts
  WHERE id = NEW.account_id
    AND type = 'investment'
  FOR UPDATE;

  IF portfolio_currency IS NULL THEN
    RAISE EXCEPTION 'La cuenta seleccionada no es una cuenta de inversión';
  END IF;
  IF NOT portfolio_active THEN
    RAISE EXCEPTION 'No se pueden desplegar activos en una cartera cerrada';
  END IF;

  SELECT
    portfolio_initial_balance
    + COALESCE(SUM(
      CASE
        WHEN tx.account_id = NEW.account_id
          AND tx.transaction_date >= portfolio_initial_date
        THEN CASE
          WHEN tx.transaction_type = 'income'
            THEN CASE WHEN portfolio_currency = 'USD'
              THEN tx.amount_usd_oficial ELSE tx.amount_ars END
          ELSE -CASE WHEN portfolio_currency = 'USD'
            THEN tx.amount_usd_oficial ELSE tx.amount_ars END
        END
        ELSE 0
      END
      + CASE
        WHEN tx.transaction_type = 'transfer'
          AND tx.destination_account_id = NEW.account_id
          AND tx.transaction_date >= portfolio_initial_date
        THEN CASE WHEN portfolio_currency = 'USD'
          THEN tx.amount_usd_oficial ELSE tx.amount_ars END
        ELSE 0
      END
    ), 0)
  INTO available_cash
  FROM public.transactions AS tx;

  deployment_amount := COALESCE(
    NEW.deployment_amount_native,
    CASE WHEN portfolio_currency = 'USD' THEN NEW.amount_usd ELSE NEW.amount_ars END
  );

  IF deployment_amount > available_cash THEN
    RAISE EXCEPTION 'El despliegue supera el efectivo disponible de la cartera';
  END IF;

  SELECT value INTO configured_timezone
  FROM public.user_settings
  WHERE user_id = NEW.created_by
    AND key = 'user_timezone';

  IF configured_timezone IS NULL THEN
    SELECT value INTO configured_timezone
    FROM public.settings
    WHERE key = 'user_timezone';
  END IF;

  configured_timezone := COALESCE(
    configured_timezone,
    'America/Argentina/Buenos_Aires'
  );
  deployment_date := (CURRENT_TIMESTAMP AT TIME ZONE configured_timezone)::date;
  deployment_occurred_at :=
    (deployment_date::timestamp + TIME '12:00')
    AT TIME ZONE configured_timezone;

  INSERT INTO public.transactions (
    asset_id,
    account_id,
    category_id,
    transaction_type,
    amount_ars,
    amount_usd_oficial,
    amount_usd_crypto,
    is_balance_deducting,
    is_projected,
    is_asset_deployment,
    transaction_date,
    transaction_occurred_at,
    month,
    year,
    description,
    created_by,
    updated_by
  )
  VALUES (
    NEW.id,
    NEW.account_id,
    '00000000-0000-0000-0000-000000000006',
    'expense',
    CASE WHEN portfolio_currency = 'ARS' THEN deployment_amount ELSE NEW.amount_ars END,
    CASE WHEN portfolio_currency = 'USD' THEN deployment_amount ELSE NEW.amount_usd END,
    CASE WHEN portfolio_currency = 'USD' THEN deployment_amount ELSE NEW.amount_usd END,
    false,
    false,
    true,
    deployment_date,
    deployment_occurred_at,
    EXTRACT(MONTH FROM deployment_date)::INTEGER,
    EXTRACT(YEAR FROM deployment_date)::INTEGER,
    'Activo vinculado: ' || NEW.name,
    NEW.created_by,
    COALESCE(NEW.updated_by, NEW.created_by)
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS sync_asset_deployment_transaction ON public.assets;
CREATE TRIGGER sync_asset_deployment_transaction
  AFTER INSERT OR UPDATE OF account_id
  ON public.assets
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_asset_deployment_transaction();

-- Repara activos vinculados que hayan quedado sin movimiento por el flujo
-- no atómico anterior. Conserva cualquier despliegue ya existente.
UPDATE public.assets AS asset
SET deployment_amount_native = CASE
  WHEN account.currency = 'USD' THEN asset.amount_usd
  ELSE asset.amount_ars
END
FROM public.accounts AS account
WHERE account.id = asset.account_id
  AND asset.deployment_amount_native IS NULL;

WITH linked_assets AS (
  SELECT
    asset.*,
    COALESCE(
      (
        SELECT value
        FROM public.user_settings
        WHERE user_id = asset.created_by
          AND key = 'user_timezone'
      ),
      (
        SELECT value
        FROM public.settings
        WHERE key = 'user_timezone'
      ),
      'America/Argentina/Buenos_Aires'
    ) AS configured_timezone
  FROM public.assets AS asset
  WHERE asset.account_id IS NOT NULL
),
dated_assets AS (
  SELECT
    linked_assets.*,
    (CURRENT_TIMESTAMP AT TIME ZONE configured_timezone)::date AS deployment_date
  FROM linked_assets
)
INSERT INTO public.transactions (
  asset_id,
  account_id,
  category_id,
  transaction_type,
  amount_ars,
  amount_usd_oficial,
  amount_usd_crypto,
  is_balance_deducting,
  is_projected,
  is_asset_deployment,
  transaction_date,
  transaction_occurred_at,
  month,
  year,
  description,
  created_by,
  updated_by
)
SELECT
  asset.id,
  asset.account_id,
  '00000000-0000-0000-0000-000000000006',
  'expense',
  CASE
    WHEN account.currency = 'ARS'
      THEN COALESCE(asset.deployment_amount_native, asset.amount_ars)
    ELSE asset.amount_ars
  END,
  CASE
    WHEN account.currency = 'USD'
      THEN COALESCE(asset.deployment_amount_native, asset.amount_usd)
    ELSE asset.amount_usd
  END,
  CASE
    WHEN account.currency = 'USD'
      THEN COALESCE(asset.deployment_amount_native, asset.amount_usd)
    ELSE asset.amount_usd
  END,
  false,
  false,
  true,
  asset.deployment_date,
  (asset.deployment_date::timestamp + TIME '12:00')
    AT TIME ZONE asset.configured_timezone,
  EXTRACT(MONTH FROM asset.deployment_date)::INTEGER,
  EXTRACT(YEAR FROM asset.deployment_date)::INTEGER,
  'Activo vinculado: ' || asset.name,
  asset.created_by,
  COALESCE(asset.updated_by, asset.created_by)
FROM dated_assets AS asset
JOIN public.accounts AS account ON account.id = asset.account_id
WHERE NOT EXISTS (
  SELECT 1
  FROM public.transactions AS tx
  WHERE tx.asset_id = asset.id
    AND tx.is_asset_deployment = true
);
