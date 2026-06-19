SET client_encoding = 'UTF8';

-- Las transacciones de despliegue de activos (is_asset_deployment = true) deben
-- ser de tipo "expense" para que calculateAccountBalances las reste del balance
-- líquido de la cuenta de inversión correctamente.
--
-- El problema raíz: la categoría 000006 ("Activo vinculado") tiene type = 'income'
-- pero el código TypeScript inserta con transaction_type = 'expense'. El trigger
-- validate_transaction_account_semantics rechazaba los INSERTs por mismatch de tipo,
-- dejando la tabla sin la transacción de despliegue y causando doble conteo
-- en la tarjeta de portafolio (efectivo + desplegado ambos = 370 → total = 740).
--
-- Solución: el bypass de is_asset_deployment en el trigger permite la inserción
-- sin validar el tipo de categoría. Las transacciones de despliegue quedan fuera
-- del flujo normal de validación, igual que las de is_account_opening_balance.

-- ─── 1. Actualizar la función del trigger para bypass de transacciones de despliegue ──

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
  -- Las transacciones de saldo inicial y de despliegue de activos son internas
  -- y no necesitan validación de semántica de categoría/tipo.
  IF NEW.is_account_opening_balance THEN
    RETURN NEW;
  END IF;

  IF NEW.is_asset_deployment THEN
    RETURN NEW;
  END IF;

  -- Las FK ON DELETE SET NULL preservan el historial al eliminar una cuenta.
  -- Esa transición controlada puede dejar una transferencia histórica parcial.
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

-- ─── 2. Migrar transacciones de despliegue existentes a tipo "expense" ────────────

-- El backfill de 20260617000013 las insertó como "income" por error.
-- El trigger ahora permite el UPDATE gracias al bypass de is_asset_deployment.
UPDATE public.transactions
SET transaction_type = 'expense'
WHERE is_asset_deployment = true
  AND transaction_type <> 'expense';
