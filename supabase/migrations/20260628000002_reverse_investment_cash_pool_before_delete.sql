SET client_encoding = 'UTF8';

-- La reversa de pools en DELETE debe ejecutarse ANTES de borrar la transacción.
-- La tabla ledger tiene FK ON DELETE CASCADE hacia transactions; con un trigger
-- AFTER DELETE, el registro del ledger puede desaparecer por cascada antes de
-- que la función alcance a verificar si la transacción había sido sincronizada.
-- Al mover solo el caso DELETE a BEFORE DELETE, el ledger todavía existe y la
-- reversa descuenta correctamente initial_balance/cash_ars.
DROP TRIGGER IF EXISTS sync_investment_cash_pools_from_transaction_insert_delete ON public.transactions;
DROP TRIGGER IF EXISTS sync_investment_cash_pools_from_transaction_insert ON public.transactions;
DROP TRIGGER IF EXISTS sync_investment_cash_pools_from_transaction_delete ON public.transactions;

CREATE TRIGGER sync_investment_cash_pools_from_transaction_insert
  AFTER INSERT
  ON public.transactions
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_investment_cash_pools_from_transaction();

CREATE TRIGGER sync_investment_cash_pools_from_transaction_delete
  BEFORE DELETE
  ON public.transactions
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_investment_cash_pools_from_transaction();
