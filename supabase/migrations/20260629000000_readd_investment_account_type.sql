SET client_encoding = 'UTF8';

-- ═══════════════════════════════════════════════════════════════════
-- Investments module rework — Phase 1, migration 1/5
-- Re-adds the `investment` account type, rewrites the account-semantics
-- trigger to support multi-currency investment accounts (single-currency
-- transfer invariant), and re-seeds the three investment transfer categories.
-- See docs/16-investments-module-design.md §3.3, §9.
-- ═══════════════════════════════════════════════════════════════════

-- 1. Re-add 'investment' to the accounts type constraint
ALTER TABLE public.accounts
  DROP CONSTRAINT IF EXISTS accounts_type_check;
ALTER TABLE public.accounts
  ADD CONSTRAINT accounts_type_check
  CHECK (type IN ('cash', 'bank', 'digital_wallet', 'credit_card', 'savings', 'investment', 'legacy'));

-- 2. Re-add 'investment' to the category link constraints
ALTER TABLE public.categories
  DROP CONSTRAINT IF EXISTS categories_links_to_account_type_check;
ALTER TABLE public.categories
  ADD CONSTRAINT categories_links_to_account_type_check
  CHECK (
    links_to_account_type IS NULL
    OR links_to_account_type IN ('cash', 'bank', 'digital_wallet', 'credit_card', 'savings', 'investment')
  );

ALTER TABLE public.categories
  DROP CONSTRAINT IF EXISTS categories_links_to_destination_account_type_check;
ALTER TABLE public.categories
  ADD CONSTRAINT categories_links_to_destination_account_type_check
  CHECK (
    links_to_destination_account_type IS NULL
    OR links_to_destination_account_type IN ('cash', 'bank', 'digital_wallet', 'credit_card', 'savings', 'investment')
  );

-- 3. Re-seed the three investment transfer categories.
--    Explicit links let the semantics trigger validate the endpoints and
--    bypass the savings-mislabel guard (which only fires on NULL links).
ALTER TABLE public.categories DISABLE TRIGGER protect_system_category_update;
ALTER TABLE public.categories DISABLE TRIGGER protect_system_category_delete;

INSERT INTO public.categories (
  id, name, type, color, icon, sort_order,
  balance_deducting_default, is_savings_transfer, is_internal_transfer,
  is_active, is_system, links_to_account_type, links_to_destination_account_type
)
VALUES
  (
    '00000000-0000-0000-0000-000000000010',
    'Transf. a Cta. Inversión', 'transfer', '#7C3AED', 'trending-up', 4,
    false, false, true, true, true, NULL, 'investment'
  ),
  (
    '00000000-0000-0000-0000-000000000011',
    'Transf. desde Cta. Inversión', 'transfer', '#8B5CF6', 'trending-down', 5,
    false, false, true, true, true, 'investment', NULL
  ),
  (
    '00000000-0000-0000-0000-000000000012',
    'Transf. entre carteras', 'transfer', '#A78BFA', 'arrow-left-right', 6,
    false, false, true, true, true, 'investment', 'investment'
  )
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  is_active = true,
  is_system = true,
  is_internal_transfer = true,
  links_to_account_type = EXCLUDED.links_to_account_type,
  links_to_destination_account_type = EXCLUDED.links_to_destination_account_type;

ALTER TABLE public.categories ENABLE TRIGGER protect_system_category_delete;
ALTER TABLE public.categories ENABLE TRIGGER protect_system_category_update;

-- 4. Rewrite the account-semantics trigger so investment accounts can be
--    multi-currency. The ONLY behavioral change vs. the previous version is
--    the per-currency amount block at the end: investment sides require
--    exactly one currency (single-currency invariant) instead of a specific
--    one; non-investment sides keep the strict check. The savings-mislabel
--    guard is intentionally left savings-only.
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
    IF NEW.transaction_type <> 'transfer'
      OR NEW.account_id IS NULL
      OR NEW.destination_account_id IS NULL THEN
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
