SET client_encoding = 'UTF8';

-- ═══════════════════════════════════════════════════════════════════
-- Elimina el módulo Activos para re-implementación desde cero.
-- Revierte: assets table, investment account type, cash_ars column,
-- is_asset_deployment/asset_id columns on transactions, and all
-- related triggers, functions, and system categories.
-- ═══════════════════════════════════════════════════════════════════

-- 1. Eliminar triggers de sincronización de pools en transactions
DROP TRIGGER IF EXISTS sync_investment_cash_pools_from_transaction_insert ON public.transactions;
DROP TRIGGER IF EXISTS sync_investment_cash_pools_from_transaction_delete ON public.transactions;
DROP TRIGGER IF EXISTS sync_investment_cash_pools_from_transaction_update ON public.transactions;
DROP TRIGGER IF EXISTS sync_investment_cash_pools_from_transaction ON public.transactions;
DROP TRIGGER IF EXISTS sync_investment_cash_pools_from_transaction_insert_delete ON public.transactions;

-- 2. Eliminar trigger de despliegue atómico en assets
DROP TRIGGER IF EXISTS sync_asset_deployment_transaction ON public.assets;

-- 3. Eliminar funciones de inversión
DROP FUNCTION IF EXISTS public.sync_investment_cash_pools_from_transaction();
DROP FUNCTION IF EXISTS public.apply_investment_cash_pool_transaction_delta(public.transactions, NUMERIC);
DROP FUNCTION IF EXISTS public.sync_asset_deployment_transaction();

-- 4. Eliminar tabla ledger de sincronización de pools
DROP TABLE IF EXISTS public.investment_cash_pool_transaction_syncs;

-- 5. Eliminar el índice único de deployment sobre transactions
DROP INDEX IF EXISTS public.idx_transactions_one_asset_deployment;

-- 6. Eliminar las categorías de sistema relacionadas a activos
ALTER TABLE public.categories DISABLE TRIGGER protect_system_category_update;
ALTER TABLE public.categories DISABLE TRIGGER protect_system_category_delete;
DELETE FROM public.categories
WHERE id IN (
  '00000000-0000-0000-0000-000000000006', -- Activo vinculado
  '00000000-0000-0000-0000-000000000007', -- Activo desvinculado
  '00000000-0000-0000-0000-000000000010', -- Transf. a Cta. Inversión
  '00000000-0000-0000-0000-000000000011'  -- Transf. desde Cta. Inversión
);
ALTER TABLE public.categories ENABLE TRIGGER protect_system_category_delete;
ALTER TABLE public.categories ENABLE TRIGGER protect_system_category_update;

-- 7. Eliminar transacciones de despliegue antes de borrar la FK
DELETE FROM public.transactions WHERE is_asset_deployment = true;

-- 8. Eliminar la FK asset_id en transactions (la constraint ON DELETE CASCADE
--    fue definida sobre assets; hay que quitarla antes de DROP TABLE assets)
ALTER TABLE public.transactions
  DROP CONSTRAINT IF EXISTS transactions_asset_id_fkey;

-- 9. Eliminar la tabla assets
DROP TABLE IF EXISTS public.assets;

-- 10. Eliminar columnas de activos de transactions
ALTER TABLE public.transactions
  DROP COLUMN IF EXISTS is_asset_deployment,
  DROP COLUMN IF EXISTS asset_id;

-- 11. Convertir cuentas de inversión a reservas antes de quitar el tipo
UPDATE public.accounts
   SET type = 'savings'
 WHERE type = 'investment';

-- 12. Eliminar cash_ars de accounts
ALTER TABLE public.accounts
  DROP COLUMN IF EXISTS cash_ars;

-- 13. Actualizar constraint de tipo de cuentas (eliminar 'investment')
ALTER TABLE public.accounts
  DROP CONSTRAINT IF EXISTS accounts_type_check;
ALTER TABLE public.accounts
  ADD CONSTRAINT accounts_type_check
  CHECK (type IN ('cash', 'bank', 'digital_wallet', 'credit_card', 'savings', 'legacy'));

-- 14. Limpiar referencias a 'investment' en links_to_account_type de categories
UPDATE public.categories
   SET links_to_account_type = NULL
 WHERE links_to_account_type = 'investment';

UPDATE public.categories
   SET links_to_destination_account_type = NULL
 WHERE links_to_destination_account_type = 'investment';

-- 15. Actualizar constraint de categories (eliminar 'investment' de los tipos permitidos)
ALTER TABLE public.categories
  DROP CONSTRAINT IF EXISTS categories_links_to_account_type_check;
ALTER TABLE public.categories
  ADD CONSTRAINT categories_links_to_account_type_check
  CHECK (
    links_to_account_type IS NULL
    OR links_to_account_type IN ('cash', 'bank', 'digital_wallet', 'credit_card', 'savings')
  );

ALTER TABLE public.categories
  DROP CONSTRAINT IF EXISTS categories_links_to_destination_account_type_check;
ALTER TABLE public.categories
  ADD CONSTRAINT categories_links_to_destination_account_type_check
  CHECK (
    links_to_destination_account_type IS NULL
    OR links_to_destination_account_type IN ('cash', 'bank', 'digital_wallet', 'credit_card', 'savings')
  );

-- 16. Actualizar validate_transaction_account_semantics para eliminar
--     referencias a is_asset_deployment e 'investment'
CREATE OR REPLACE FUNCTION public.validate_transaction_account_semantics()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  origin_type TEXT;
  origin_currency TEXT;
  origin_active BOOLEAN;
  destination_type TEXT;
  destination_currency TEXT;
  destination_active BOOLEAN;
  category_type transaction_type;
  category_origin_link TEXT;
  category_destination_link TEXT;
  category_internal BOOLEAN;
BEGIN
  IF NEW.is_account_opening_balance THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND (
    (OLD.account_id IS NOT NULL AND NEW.account_id IS NULL)
    OR (OLD.destination_account_id IS NOT NULL AND NEW.destination_account_id IS NULL)
  ) THEN
    RETURN NEW;
  END IF;

  IF NEW.category_id IS NOT NULL THEN
    SELECT
      type,
      links_to_account_type,
      links_to_destination_account_type,
      is_internal_transfer
    INTO
      category_type,
      category_origin_link,
      category_destination_link,
      category_internal
    FROM public.categories
    WHERE id = NEW.category_id;

    IF category_type IS NULL OR category_type <> NEW.transaction_type THEN
      RAISE EXCEPTION 'La categoría no corresponde al tipo de transacción';
    END IF;
  ELSE
    category_internal := false;
  END IF;

  IF NEW.account_id IS NOT NULL THEN
    SELECT type, currency, is_active
    INTO origin_type, origin_currency, origin_active
    FROM public.accounts
    WHERE id = NEW.account_id;

    IF origin_type IS NULL THEN RAISE EXCEPTION 'La cuenta origen no existe'; END IF;
    IF category_origin_link IS NOT NULL AND origin_type <> category_origin_link THEN
      RAISE EXCEPTION 'La cuenta origen no es compatible con la categoría';
    END IF;
    IF category_origin_link IS NULL
      AND category_destination_link = 'savings'
      AND origin_type = 'savings' THEN
      RAISE EXCEPTION 'La cuenta origen no es compatible con esta transferencia';
    END IF;
    IF NOT origin_active
      AND (TG_OP = 'INSERT' OR NEW.account_id IS DISTINCT FROM OLD.account_id) THEN
      RAISE EXCEPTION 'No se pueden registrar movimientos nuevos en cuentas inactivas';
    END IF;
  END IF;

  IF COALESCE(category_internal, false) THEN
    IF NEW.transaction_type <> 'transfer'
      OR NEW.account_id IS NULL
      OR NEW.destination_account_id IS NULL THEN
      RAISE EXCEPTION 'La transferencia interna requiere cuenta origen y destino';
    END IF;

    SELECT type, currency, is_active
    INTO destination_type, destination_currency, destination_active
    FROM public.accounts
    WHERE id = NEW.destination_account_id;

    IF destination_type IS NULL THEN RAISE EXCEPTION 'La cuenta destino no existe'; END IF;
    IF category_destination_link IS NOT NULL
      AND destination_type <> category_destination_link THEN
      RAISE EXCEPTION 'La cuenta destino no es compatible con la categoría';
    END IF;
    IF category_destination_link IS NULL
      AND category_origin_link = 'savings'
      AND destination_type = 'savings' THEN
      RAISE EXCEPTION 'La cuenta destino no es compatible con esta transferencia';
    END IF;
    IF NOT destination_active
      AND (TG_OP = 'INSERT' OR NEW.destination_account_id IS DISTINCT FROM OLD.destination_account_id) THEN
      RAISE EXCEPTION 'No se pueden registrar movimientos nuevos en cuentas inactivas';
    END IF;

    IF origin_currency = 'ARS' AND ABS(COALESCE(NEW.amount_ars, 0)) = 0 THEN
      RAISE EXCEPTION 'Falta el monto ARS de la cuenta origen';
    END IF;
    IF origin_currency = 'USD' AND ABS(COALESCE(NEW.amount_usd_oficial, 0)) = 0 THEN
      RAISE EXCEPTION 'Falta el monto USD de la cuenta origen';
    END IF;
    IF destination_currency = 'ARS' AND ABS(COALESCE(NEW.amount_ars, 0)) = 0 THEN
      RAISE EXCEPTION 'Falta el monto ARS de la cuenta destino';
    END IF;
    IF destination_currency = 'USD' AND ABS(COALESCE(NEW.amount_usd_oficial, 0)) = 0 THEN
      RAISE EXCEPTION 'Falta el monto USD de la cuenta destino';
    END IF;
  ELSIF NEW.destination_account_id IS NOT NULL THEN
    RAISE EXCEPTION 'Solo las transferencias internas pueden tener cuenta destino';
  END IF;

  RETURN NEW;
END;
$$;
