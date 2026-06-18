SET client_encoding = 'UTF8';

-- Repara datos y funciones corrompidos por la falta de SET client_encoding = 'UTF8'
-- en las migraciones 000006-000008, aplicadas desde un cliente Windows/psql que
-- usó la codificación del sistema en lugar de UTF-8.
--
-- Pasos:
--   1. Corregir los nombres de las categorías internas (si quedaron garbled).
--   2. Re-crear las funciones trigger con literales Unicode correctos.
--   3. Re-disparar el trigger de conciliación inicial para regenerar las
--      descripciones de las transacciones de apertura.

-- 1. Corregir categorías internas
UPDATE public.categories
SET name = 'Conciliación de saldo inicial'
WHERE id = '00000000-0000-0000-0000-000000000004'
  AND name <> 'Conciliación de saldo inicial';

-- 2a. Re-crear sync_account_opening_balance_transaction (versión de 000007)
CREATE OR REPLACE FUNCTION public.sync_account_opening_balance_transaction()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  opening_transaction_id UUID;
  opening_type transaction_type;
  opening_category_id UUID;
  opening_amount NUMERIC;
  opening_occurred_at TIMESTAMPTZ;
  configured_timezone TEXT;
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM public.transactions
    WHERE account_id = OLD.id
      AND is_account_opening_balance = true;
    RETURN OLD;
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
  configured_timezone := COALESCE(configured_timezone, 'America/Argentina/Buenos_Aires');

  SELECT id INTO opening_transaction_id
  FROM public.transactions
  WHERE account_id = NEW.id
    AND is_account_opening_balance = true;

  IF NEW.initial_balance = 0 THEN
    IF opening_transaction_id IS NOT NULL THEN
      DELETE FROM public.transactions WHERE id = opening_transaction_id;
    END IF;
    RETURN NEW;
  END IF;

  opening_type := CASE
    WHEN NEW.initial_balance < 0 THEN 'expense'::transaction_type
    ELSE 'income'::transaction_type
  END;
  opening_category_id := CASE
    WHEN NEW.initial_balance < 0
      THEN '00000000-0000-0000-0000-000000000005'::UUID
    ELSE '00000000-0000-0000-0000-000000000004'::UUID
  END;
  opening_amount := ABS(NEW.initial_balance);
  opening_occurred_at :=
    (NEW.initial_balance_date::timestamp + TIME '12:00')
    AT TIME ZONE configured_timezone;

  IF opening_transaction_id IS NULL THEN
    INSERT INTO public.transactions (
      category_id, description, amount_ars, amount_usd_oficial,
      amount_usd_crypto, transaction_type, is_balance_deducting,
      transaction_date, transaction_occurred_at, month, year, notes,
      account_id, destination_account_id, created_by, updated_by,
      is_projected, is_account_opening_balance
    )
    VALUES (
      opening_category_id,
      'Conciliación inicial · ' || NEW.name,
      CASE WHEN NEW.currency = 'ARS' THEN opening_amount ELSE 0 END,
      CASE WHEN NEW.currency = 'USD' THEN opening_amount ELSE 0 END,
      CASE WHEN NEW.currency = 'USD' THEN opening_amount ELSE 0 END,
      opening_type,
      false,
      NEW.initial_balance_date,
      opening_occurred_at,
      EXTRACT(MONTH FROM NEW.initial_balance_date)::INTEGER,
      EXTRACT(YEAR FROM NEW.initial_balance_date)::INTEGER,
      'Generada automáticamente desde el saldo inicial de la cuenta.',
      NEW.id,
      NULL,
      NEW.created_by,
      COALESCE(NEW.updated_by, NEW.created_by),
      false,
      true
    );
  ELSE
    UPDATE public.transactions
    SET
      category_id = opening_category_id,
      description = 'Conciliación inicial · ' || NEW.name,
      amount_ars = CASE WHEN NEW.currency = 'ARS' THEN opening_amount ELSE 0 END,
      amount_usd_oficial = CASE WHEN NEW.currency = 'USD' THEN opening_amount ELSE 0 END,
      amount_usd_crypto = CASE WHEN NEW.currency = 'USD' THEN opening_amount ELSE 0 END,
      transaction_type = opening_type,
      transaction_date = NEW.initial_balance_date,
      transaction_occurred_at = opening_occurred_at,
      month = EXTRACT(MONTH FROM NEW.initial_balance_date)::INTEGER,
      year = EXTRACT(YEAR FROM NEW.initial_balance_date)::INTEGER,
      account_id = NEW.id,
      destination_account_id = NULL,
      updated_by = COALESCE(NEW.updated_by, NEW.created_by),
      updated_at = NOW(),
      is_projected = false,
      is_account_opening_balance = true
    WHERE id = opening_transaction_id;
  END IF;

  RETURN NEW;
END;
$$;

-- 2b. Re-crear protect_account_opening_balance_transaction
CREATE OR REPLACE FUNCTION public.protect_account_opening_balance_transaction()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Las mutaciones iniciadas por el trigger de accounts tienen profundidad 2.
  -- Toda mutación directa (PostgREST, SQL o flujo de aprobación) se rechaza.
  IF OLD.is_account_opening_balance AND pg_trigger_depth() < 2 THEN
    RAISE EXCEPTION 'La conciliación inicial se administra desde la cuenta';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

-- 2c. Re-crear protect_system_category
CREATE OR REPLACE FUNCTION public.protect_system_category()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF OLD.is_system THEN
    RAISE EXCEPTION 'Las categorías internas del sistema no se pueden modificar ni eliminar';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

-- 2d. Re-crear validate_transaction_account_semantics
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
  destination_currency TEXT;
  destination_active BOOLEAN;
  category_type transaction_type;
  category_link TEXT;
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
    SELECT type, links_to_account_type, is_internal_transfer
    INTO category_type, category_link, category_internal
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

    IF origin_type IS NULL THEN
      RAISE EXCEPTION 'La cuenta origen no existe';
    END IF;
    IF category_link IS NOT NULL AND origin_type <> category_link THEN
      RAISE EXCEPTION 'La cuenta origen no es compatible con la categoría';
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

    SELECT currency, is_active
    INTO destination_currency, destination_active
    FROM public.accounts
    WHERE id = NEW.destination_account_id;

    IF destination_currency IS NULL THEN
      RAISE EXCEPTION 'La cuenta destino no existe';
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

-- 3. Re-disparar el trigger de conciliación para regenerar descripciones
--    La protección (pg_trigger_depth() < 2) permite esta vía: el trigger de
--    accounts llama al trigger de transactions desde profundidad 2.
UPDATE public.accounts
SET initial_balance = initial_balance
WHERE initial_balance <> 0;
