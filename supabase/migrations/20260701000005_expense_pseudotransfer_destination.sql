SET client_encoding = 'UTF8';

-- ═══════════════════════════════════════════════════════════════════
-- Expense "pseudotransfers" — an expense category with is_internal_transfer
-- can now carry a destination_account_id too (ej. pagar una tarjeta de
-- crédito: gasto en lo contable, pero mueve dinero entre dos cuentas
-- propias). Previously destination_account_id was hard-restricted to
-- transaction_type = 'transfer'. category_type already must equal
-- transaction_type (checked earlier in this same function), so once
-- lib/actions/categories.ts allows an expense category to set
-- is_internal_transfer, the extra "must be transfer" check below is
-- redundant and over-restrictive — this migration just removes it.
-- Plain CREATE OR REPLACE, no schema change, no new trigger.
-- ═══════════════════════════════════════════════════════════════════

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
      type, links_to_account_type, links_to_destination_account_type, is_internal_transfer
    INTO
      category_type, category_origin_link, category_destination_link, category_internal
    FROM public.categories WHERE id = NEW.category_id;

    IF category_type IS NULL OR category_type <> NEW.transaction_type THEN
      RAISE EXCEPTION 'La categoría no corresponde al tipo de transacción';
    END IF;
  ELSE
    category_internal := false;
  END IF;

  IF NEW.account_id IS NOT NULL THEN
    SELECT type, currency, is_active
    INTO origin_type, origin_currency, origin_active
    FROM public.accounts WHERE id = NEW.account_id;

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
    -- category_type ya fue validado contra NEW.transaction_type arriba, así
    -- que category_internal solo puede ser true cuando la categoría es de
    -- transferencia o de gasto (pseudotransferencia) — no hace falta volver
    -- a exigir transaction_type = 'transfer' acá.
    IF NEW.account_id IS NULL OR NEW.destination_account_id IS NULL THEN
      RAISE EXCEPTION 'La transferencia interna requiere cuenta origen y destino';
    END IF;

    SELECT type, currency, is_active
    INTO destination_type, destination_currency, destination_active
    FROM public.accounts WHERE id = NEW.destination_account_id;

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

    -- Per-currency amount validation.
    -- Investment sides: exactly one currency non-zero (single-currency invariant).
    IF origin_type = 'investment' OR destination_type = 'investment' THEN
      IF (ABS(COALESCE(NEW.amount_ars, 0)) > 0) = (ABS(COALESCE(NEW.amount_usd_oficial, 0)) > 0) THEN
        RAISE EXCEPTION 'Las transferencias con cuentas de inversión deben mover exactamente una moneda (ARS o USD)';
      END IF;
    END IF;

    -- Non-investment sides keep the strict per-currency requirement.
    IF origin_type <> 'investment' THEN
      IF origin_currency = 'ARS' AND ABS(COALESCE(NEW.amount_ars, 0)) = 0 THEN
        RAISE EXCEPTION 'Falta el monto ARS de la cuenta origen';
      END IF;
      IF origin_currency = 'USD' AND ABS(COALESCE(NEW.amount_usd_oficial, 0)) = 0 THEN
        RAISE EXCEPTION 'Falta el monto USD de la cuenta origen';
      END IF;
    END IF;
    IF destination_type <> 'investment' THEN
      IF destination_currency = 'ARS' AND ABS(COALESCE(NEW.amount_ars, 0)) = 0 THEN
        RAISE EXCEPTION 'Falta el monto ARS de la cuenta destino';
      END IF;
      IF destination_currency = 'USD' AND ABS(COALESCE(NEW.amount_usd_oficial, 0)) = 0 THEN
        RAISE EXCEPTION 'Falta el monto USD de la cuenta destino';
      END IF;
    END IF;
  ELSIF NEW.destination_account_id IS NOT NULL THEN
    RAISE EXCEPTION 'Solo las transferencias internas pueden tener cuenta destino';
  END IF;

  RETURN NEW;
END;
$$;
