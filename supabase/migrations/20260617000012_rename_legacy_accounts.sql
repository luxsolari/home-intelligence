SET client_encoding = 'UTF8';

-- Renombra las cuentas de legado a un nombre más limpio.
UPDATE public.accounts
   SET name = 'Legado'
 WHERE type = 'legacy'
   AND is_active = false;
