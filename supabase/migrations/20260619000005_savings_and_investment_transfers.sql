SET client_encoding = 'UTF8';

ALTER TABLE public.accounts
  DROP CONSTRAINT IF EXISTS accounts_type_check;
ALTER TABLE public.accounts
  ADD CONSTRAINT accounts_type_check
  CHECK (type IN (
    'cash', 'bank', 'digital_wallet', 'credit_card',
    'savings', 'investment', 'legacy'
  ));

ALTER TABLE public.categories
  ADD COLUMN IF NOT EXISTS links_to_destination_account_type VARCHAR(50);

ALTER TABLE public.categories
  DROP CONSTRAINT IF EXISTS categories_links_to_account_type_check;
ALTER TABLE public.categories
  ADD CONSTRAINT categories_links_to_account_type_check
  CHECK (
    links_to_account_type IS NULL
    OR links_to_account_type IN (
      'cash', 'bank', 'digital_wallet', 'credit_card', 'savings', 'investment'
    )
  );

ALTER TABLE public.categories
  DROP CONSTRAINT IF EXISTS categories_links_to_destination_account_type_check;
ALTER TABLE public.categories
  ADD CONSTRAINT categories_links_to_destination_account_type_check
  CHECK (
    links_to_destination_account_type IS NULL
    OR links_to_destination_account_type IN (
      'cash', 'bank', 'digital_wallet', 'credit_card', 'savings', 'investment'
    )
  );

-- Las categorías 000008/000009 ya son de sistema. La migración necesita
-- ajustar sus restricciones; el trigger se restaura dentro de la misma
-- transacción antes de finalizar.
ALTER TABLE public.categories
  DISABLE TRIGGER protect_system_category_update;

UPDATE public.categories
SET
  links_to_account_type = NULL,
  links_to_destination_account_type = 'savings',
  is_savings_transfer = true,
  is_internal_transfer = true
WHERE id = '00000000-0000-0000-0000-000000000008';

UPDATE public.categories
SET
  links_to_account_type = 'savings',
  links_to_destination_account_type = NULL,
  is_savings_transfer = true,
  is_internal_transfer = true
WHERE id = '00000000-0000-0000-0000-000000000009';

INSERT INTO public.categories (
  id, name, type, color, icon, sort_order,
  balance_deducting_default, is_savings_transfer, is_internal_transfer,
  is_active, is_system, links_to_account_type,
  links_to_destination_account_type
)
VALUES
  (
    '00000000-0000-0000-0000-000000000010',
    'Transf. a Cta. Inversión',
    'transfer',
    '#7C3AED',
    'trending-up',
    4,
    false, false, true,
    true, true, NULL, 'investment'
  ),
  (
    '00000000-0000-0000-0000-000000000011',
    'Transf. desde Cta. Inversión',
    'transfer',
    '#8B5CF6',
    'trending-down',
    5,
    false, false, true,
    true, true, 'investment', NULL
  )
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  is_active = true,
  is_system = true,
  is_internal_transfer = true,
  links_to_account_type = EXCLUDED.links_to_account_type,
  links_to_destination_account_type = EXCLUDED.links_to_destination_account_type;

ALTER TABLE public.categories
  ENABLE TRIGGER protect_system_category_update;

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
  IF NEW.is_account_opening_balance OR NEW.is_asset_deployment THEN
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
      AND category_destination_link IN ('savings', 'investment')
      AND origin_type IN ('savings', 'investment') THEN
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
      AND category_origin_link IN ('savings', 'investment')
      AND destination_type IN ('savings', 'investment') THEN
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
