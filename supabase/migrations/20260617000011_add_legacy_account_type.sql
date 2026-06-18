SET client_encoding = 'UTF8';

-- Extiende el CHECK constraint de accounts.type para incluir 'legacy'
-- y actualiza las cuentas de legado creadas por la migración 000010.

ALTER TABLE public.accounts
  DROP CONSTRAINT IF EXISTS accounts_type_check;

ALTER TABLE public.accounts
  ADD CONSTRAINT accounts_type_check
  CHECK (type IN ('cash', 'bank', 'digital_wallet', 'credit_card', 'investment', 'legacy'));

-- Actualiza las cuentas de backfill creadas en 000010 al tipo correcto.
UPDATE public.accounts
   SET type = 'legacy'
 WHERE name IN ('Historial sin cuenta', 'Activos sin cuenta')
   AND is_active = false;
