SET client_encoding = 'UTF8';

-- Lleva las validaciones críticas de cuenta/transacción a la base de datos y
-- evita falsificar propiedad desde clientes PostgREST.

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

DROP TRIGGER IF EXISTS validate_transaction_account_semantics ON public.transactions;
CREATE TRIGGER validate_transaction_account_semantics
  BEFORE INSERT OR UPDATE OF
    category_id,
    transaction_type,
    account_id,
    destination_account_id,
    amount_ars,
    amount_usd_oficial
  ON public.transactions
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_transaction_account_semantics();

DROP POLICY IF EXISTS "transactions_insert_auth" ON public.transactions;
CREATE POLICY "transactions_insert_owned" ON public.transactions
  FOR INSERT WITH CHECK (
    can_write()
    AND created_by = auth.uid()
    AND is_account_opening_balance = false
  );

DROP POLICY IF EXISTS "accounts_insert_non_viewer" ON public.accounts;
CREATE POLICY "accounts_insert_owned" ON public.accounts
  FOR INSERT WITH CHECK (
    can_write()
    AND created_by = auth.uid()
  );

DROP POLICY IF EXISTS "assets_insert_auth" ON public.assets;
CREATE POLICY "assets_insert_owned" ON public.assets
  FOR INSERT WITH CHECK (
    can_write()
    AND created_by = auth.uid()
  );

DROP POLICY IF EXISTS "categories_insert_member" ON public.categories;
CREATE POLICY "categories_insert_owned" ON public.categories
  FOR INSERT WITH CHECK (
    can_write()
    AND created_by = auth.uid()
    AND is_system = false
  );

DROP POLICY IF EXISTS "Authenticated users can insert pending_edits" ON public.pending_edits;
CREATE POLICY "Users can request their own pending_edits" ON public.pending_edits
  FOR INSERT TO authenticated
  WITH CHECK (
    can_write()
    AND requested_by = auth.uid()
  );
