SET client_encoding = 'UTF8';

-- Reasigna las 47 transacciones de "Transf. internas (legado)" a
-- "Transf. a Otras Cuentas" y elimina la categoría legado vacía.

ALTER TABLE public.transactions DISABLE TRIGGER validate_transaction_account_semantics;

UPDATE public.transactions t
SET category_id = dest.id
FROM public.categories src
JOIN public.categories dest
  ON dest.name = 'Transf. a Otras Cuentas' AND dest.type = 'transfer'
WHERE src.name = 'Transf. internas (legado)' AND src.type = 'transfer'
  AND t.category_id = src.id;

ALTER TABLE public.transactions ENABLE TRIGGER validate_transaction_account_semantics;

DELETE FROM public.categories
WHERE name = 'Transf. internas (legado)' AND type = 'transfer' AND is_system = false;
