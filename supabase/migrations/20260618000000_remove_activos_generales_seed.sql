SET client_encoding = 'UTF8';

-- Elimina la cuenta de inversión "Activos Generales" sembrada en la migración
-- 20260617000000. Con v0.9.1 las cuentas de inversión son carteras creadas por
-- el usuario; una cuenta pre-sembrada invisible no tiene lugar.
DELETE FROM public.accounts
WHERE id = '00000000-0000-0000-0000-000000000002';
