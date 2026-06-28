SET client_encoding = 'UTF8';

-- Mantiene los pools de efectivo de carteras de inversión como un efecto
-- transaccional de los movimientos entre cuentas. Esto evita depender de un
-- segundo UPDATE desde Server Actions (service role/RLS/cache), que podía fallar
-- silenciosamente después de insertar la transacción.
CREATE OR REPLACE FUNCTION public.apply_investment_cash_pool_transaction_delta(
  p_transaction public.transactions,
  p_multiplier NUMERIC
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  category_internal BOOLEAN;
  origin_type TEXT;
  origin_currency TEXT;
  destination_type TEXT;
  destination_currency TEXT;
  amount_ars NUMERIC;
  amount_usd NUMERIC;
  applied BOOLEAN := false;
BEGIN
  IF COALESCE(p_transaction.is_account_opening_balance, false)
    OR COALESCE(p_transaction.is_asset_deployment, false)
    OR COALESCE(p_transaction.is_projected, false)
    OR p_transaction.transaction_type <> 'transfer'
    OR p_transaction.category_id IS NULL THEN
    RETURN false;
  END IF;

  SELECT is_internal_transfer
  INTO category_internal
  FROM public.categories
  WHERE id = p_transaction.category_id;

  IF NOT COALESCE(category_internal, false) THEN
    RETURN false;
  END IF;

  SELECT type, currency
  INTO origin_type, origin_currency
  FROM public.accounts
  WHERE id = p_transaction.account_id;

  SELECT type, currency
  INTO destination_type, destination_currency
  FROM public.accounts
  WHERE id = p_transaction.destination_account_id;

  amount_ars := ABS(COALESCE(p_transaction.amount_ars, 0));
  amount_usd := ABS(COALESCE(p_transaction.amount_usd_oficial, 0));

  -- Depósito: el destino es una cartera de inversión → acreditar pool de efectivo.
  IF destination_type = 'investment' THEN
    IF destination_currency = 'USD' AND origin_currency = 'ARS' THEN
      UPDATE public.accounts
      SET
        cash_ars = COALESCE(cash_ars, 0) + (p_multiplier * amount_ars),
        updated_at = NOW()
      WHERE id = p_transaction.destination_account_id;
      applied := amount_ars <> 0;
    ELSIF destination_currency = 'USD' THEN
      UPDATE public.accounts
      SET
        initial_balance = COALESCE(initial_balance, 0) + (p_multiplier * amount_usd),
        updated_at = NOW()
      WHERE id = p_transaction.destination_account_id;
      applied := amount_usd <> 0;
    ELSIF destination_currency = 'ARS' THEN
      UPDATE public.accounts
      SET
        cash_ars = COALESCE(cash_ars, 0) + (p_multiplier * amount_ars),
        updated_at = NOW()
      WHERE id = p_transaction.destination_account_id;
      applied := amount_ars <> 0;
    END IF;
  END IF;

  -- Retiro: el origen es una cartera de inversión → descontar pool de efectivo.
  IF origin_type = 'investment' THEN
    IF origin_currency = 'USD' THEN
      UPDATE public.accounts
      SET
        initial_balance = COALESCE(initial_balance, 0) - (p_multiplier * amount_usd),
        updated_at = NOW()
      WHERE id = p_transaction.account_id;
      applied := applied OR amount_usd <> 0;
    ELSIF origin_currency = 'ARS' THEN
      UPDATE public.accounts
      SET
        cash_ars = COALESCE(cash_ars, 0) - (p_multiplier * amount_ars),
        updated_at = NOW()
      WHERE id = p_transaction.account_id;
      applied := applied OR amount_ars <> 0;
    END IF;
  END IF;

  RETURN applied;
END;
$$;

CREATE TABLE IF NOT EXISTS public.investment_cash_pool_transaction_syncs (
  transaction_id UUID PRIMARY KEY REFERENCES public.transactions(id) ON DELETE CASCADE,
  synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE OR REPLACE FUNCTION public.sync_investment_cash_pools_from_transaction()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  was_synced BOOLEAN;
  did_apply BOOLEAN;
BEGIN
  IF TG_OP = 'INSERT' THEN
    did_apply := public.apply_investment_cash_pool_transaction_delta(NEW, 1);
    IF did_apply THEN
      INSERT INTO public.investment_cash_pool_transaction_syncs (transaction_id)
      VALUES (NEW.id)
      ON CONFLICT (transaction_id) DO UPDATE SET synced_at = NOW();
    END IF;
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    SELECT EXISTS (
      SELECT 1
      FROM public.investment_cash_pool_transaction_syncs
      WHERE transaction_id = OLD.id
    ) INTO was_synced;

    IF was_synced THEN
      PERFORM public.apply_investment_cash_pool_transaction_delta(OLD, -1);
      DELETE FROM public.investment_cash_pool_transaction_syncs WHERE transaction_id = OLD.id;
    END IF;

    did_apply := public.apply_investment_cash_pool_transaction_delta(NEW, 1);
    IF did_apply THEN
      INSERT INTO public.investment_cash_pool_transaction_syncs (transaction_id)
      VALUES (NEW.id)
      ON CONFLICT (transaction_id) DO UPDATE SET synced_at = NOW();
    END IF;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    SELECT EXISTS (
      SELECT 1
      FROM public.investment_cash_pool_transaction_syncs
      WHERE transaction_id = OLD.id
    ) INTO was_synced;

    IF was_synced THEN
      PERFORM public.apply_investment_cash_pool_transaction_delta(OLD, -1);
      DELETE FROM public.investment_cash_pool_transaction_syncs WHERE transaction_id = OLD.id;
    END IF;
    RETURN OLD;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS sync_investment_cash_pools_from_transaction ON public.transactions;
DROP TRIGGER IF EXISTS sync_investment_cash_pools_from_transaction_insert_delete ON public.transactions;
DROP TRIGGER IF EXISTS sync_investment_cash_pools_from_transaction_update ON public.transactions;

CREATE TRIGGER sync_investment_cash_pools_from_transaction_insert_delete
  AFTER INSERT OR DELETE
  ON public.transactions
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_investment_cash_pools_from_transaction();

CREATE TRIGGER sync_investment_cash_pools_from_transaction_update
  AFTER UPDATE OF
    category_id,
    transaction_type,
    account_id,
    destination_account_id,
    amount_ars,
    amount_usd_oficial,
    is_projected,
    is_account_opening_balance,
    is_asset_deployment
  ON public.transactions
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_investment_cash_pools_from_transaction();
