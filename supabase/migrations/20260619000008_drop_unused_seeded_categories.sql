SET client_encoding = 'UTF8';

-- Elimina las categorías restauradas por 20260619000006 que no tienen
-- ninguna transacción asignada. Las 9 categorías con transacciones se conservan.
--
-- Eliminadas (0 transacciones):
--   Expense: Alquiler, ABL, AMEX, Visa Brubank, Master Santander, Visa Santander
--   Income:  Aguinaldo, Saldo Mes Anterior

DELETE FROM public.categories
WHERE (name, type) IN (
  ('Alquiler',         'expense'),
  ('ABL',             'expense'),
  ('AMEX',            'expense'),
  ('Visa Brubank',    'expense'),
  ('Master Santander','expense'),
  ('Visa Santander',  'expense'),
  ('Aguinaldo',       'income'),
  ('Saldo Mes Anterior', 'income')
)
AND is_system = false;
