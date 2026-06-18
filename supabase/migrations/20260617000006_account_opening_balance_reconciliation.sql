SET client_encoding = 'UTF8';

-- Sincroniza el saldo inicial de cada cuenta con una transacción de
-- conciliación visible en el libro mayor global.

ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS is_account_opening_balance BOOLEAN NOT NULL DEFAULT false;

CREATE UNIQUE INDEX IF NOT EXISTS idx_transactions_account_opening_balance
  ON public.transactions(account_id)
  WHERE is_account_opening_balance = true;

-- Categorías internas: permanecen inactivas para no aparecer en formularios,
-- pero permiten clasificar correctamente conciliaciones positivas y negativas.
INSERT INTO public.categories (
  id,
  name,
  type,
  color,
  icon,
  sort_order,
  balance_deducting_default,
  is_savings_transfer,
  is_internal_transfer,
  is_active
)
VALUES
  (
    '00000000-0000-0000-0000-000000000004',
    'Conciliación de saldo inicial',
    'income',
    '#64748B',
    'landmark',
    9998,
    false,
    false,
    false,
    false
  ),
  (
    '00000000-0000-0000-0000-000000000005',
    'Deuda inicial de cuenta',
    'expense',
    '#64748B',
    'landmark',
    9999,
    false,
    false,
    false,
    false
  )
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  type = EXCLUDED.type,
  color = EXCLUDED.color,
  icon = EXCLUDED.icon,
  is_active = false;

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
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM public.transactions
    WHERE account_id = OLD.id
      AND is_account_opening_balance = true;
    RETURN OLD;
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
    AT TIME ZONE 'America/Argentina/Buenos_Aires';

  SELECT id INTO opening_transaction_id
  FROM public.transactions
  WHERE account_id = NEW.id
    AND is_account_opening_balance = true;

  IF opening_transaction_id IS NULL THEN
    INSERT INTO public.transactions (
      category_id,
      description,
      amount_ars,
      amount_usd_oficial,
      amount_usd_crypto,
      transaction_type,
      is_balance_deducting,
      transaction_date,
      transaction_occurred_at,
      month,
      year,
      notes,
      account_id,
      destination_account_id,
      created_by,
      updated_by,
      is_projected,
      is_account_opening_balance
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

DROP TRIGGER IF EXISTS sync_account_opening_balance_transaction ON public.accounts;
CREATE TRIGGER sync_account_opening_balance_transaction
  AFTER INSERT OR UPDATE OF
    name,
    currency,
    initial_balance,
    initial_balance_date,
    created_by,
    updated_by
  ON public.accounts
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_account_opening_balance_transaction();

DROP TRIGGER IF EXISTS delete_account_opening_balance_transaction ON public.accounts;
CREATE TRIGGER delete_account_opening_balance_transaction
  BEFORE DELETE ON public.accounts
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_account_opening_balance_transaction();

-- Backfill de cuentas creadas antes de esta migración.
UPDATE public.accounts
SET initial_balance = initial_balance;
