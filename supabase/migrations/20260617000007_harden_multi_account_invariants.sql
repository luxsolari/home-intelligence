SET client_encoding = 'UTF8';

-- Endurece los invariantes del sistema multi-cuenta después de la auditoría
-- transversal: registros internos, transferencias, categorías de tarjeta y RLS.

ALTER TABLE public.categories
  ADD COLUMN IF NOT EXISTS is_system BOOLEAN NOT NULL DEFAULT false;

UPDATE public.categories
SET
  is_system = true,
  is_active = CASE
    WHEN id IN (
      '00000000-0000-0000-0000-000000000004',
      '00000000-0000-0000-0000-000000000005'
    ) THEN false
    ELSE true
  END
WHERE id IN (
  '00000000-0000-0000-0000-000000000003',
  '00000000-0000-0000-0000-000000000004',
  '00000000-0000-0000-0000-000000000005'
);

-- Las categorías históricas de tarjeta usan nombres específicos.
UPDATE public.categories
SET links_to_account_type = 'credit_card'
WHERE type = 'expense'
  AND (
    lower(name) LIKE '%visa%'
    OR lower(name) LIKE '%master%'
    OR lower(name) LIKE '%amex%'
    OR lower(name) LIKE '%tarjeta%crédito%'
    OR lower(name) LIKE '%tarjeta%credito%'
  );

ALTER TABLE public.categories
  DROP CONSTRAINT IF EXISTS categories_links_to_account_type_check;
ALTER TABLE public.categories
  ADD CONSTRAINT categories_links_to_account_type_check
  CHECK (
    links_to_account_type IS NULL
    OR links_to_account_type IN ('cash', 'bank', 'digital_wallet', 'credit_card', 'investment')
  );

ALTER TABLE public.transactions
  DROP CONSTRAINT IF EXISTS transactions_distinct_accounts_check;
ALTER TABLE public.transactions
  ADD CONSTRAINT transactions_distinct_accounts_check
  CHECK (
    destination_account_id IS NULL
    OR account_id IS DISTINCT FROM destination_account_id
  );

ALTER TABLE public.transactions
  DROP CONSTRAINT IF EXISTS transactions_destination_requires_transfer_check;
ALTER TABLE public.transactions
  ADD CONSTRAINT transactions_destination_requires_transfer_check
  CHECK (
    destination_account_id IS NULL
    OR transaction_type = 'transfer'
  );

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

DROP TRIGGER IF EXISTS protect_system_category_update ON public.categories;
CREATE TRIGGER protect_system_category_update
  BEFORE UPDATE ON public.categories
  FOR EACH ROW
  WHEN (OLD.is_system = true)
  EXECUTE FUNCTION public.protect_system_category();

DROP TRIGGER IF EXISTS protect_system_category_delete ON public.categories;
CREATE TRIGGER protect_system_category_delete
  BEFORE DELETE ON public.categories
  FOR EACH ROW
  WHEN (OLD.is_system = true)
  EXECUTE FUNCTION public.protect_system_category();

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

-- Elimina conciliaciones cero creadas por versiones anteriores antes de
-- activar la protección contra mutaciones directas.
DELETE FROM public.transactions
WHERE is_account_opening_balance = true
  AND COALESCE(amount_ars, 0) = 0
  AND COALESCE(amount_usd_oficial, 0) = 0
  AND COALESCE(amount_usd_crypto, 0) = 0;

DROP TRIGGER IF EXISTS protect_account_opening_balance_update ON public.transactions;
CREATE TRIGGER protect_account_opening_balance_update
  BEFORE UPDATE ON public.transactions
  FOR EACH ROW
  WHEN (OLD.is_account_opening_balance = true)
  EXECUTE FUNCTION public.protect_account_opening_balance_transaction();

DROP TRIGGER IF EXISTS protect_account_opening_balance_delete ON public.transactions;
CREATE TRIGGER protect_account_opening_balance_delete
  BEFORE DELETE ON public.transactions
  FOR EACH ROW
  WHEN (OLD.is_account_opening_balance = true)
  EXECUTE FUNCTION public.protect_account_opening_balance_transaction();

-- No se conservan filas automáticas de valor cero.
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

-- La matriz de permisos se resuelve exclusivamente en acciones de servidor.
DROP POLICY IF EXISTS "transactions_update_own_or_admin" ON public.transactions;
CREATE POLICY "transactions_update_admin_only" ON public.transactions
  FOR UPDATE USING (is_admin()) WITH CHECK (is_admin());

DROP POLICY IF EXISTS "accounts_update_own_or_admin" ON public.accounts;
CREATE POLICY "accounts_update_admin_only" ON public.accounts
  FOR UPDATE USING (is_admin()) WITH CHECK (is_admin());

DROP POLICY IF EXISTS "assets_update_own_or_admin" ON public.assets;
CREATE POLICY "assets_update_admin_only" ON public.assets
  FOR UPDATE USING (is_admin()) WITH CHECK (is_admin());
