SET client_encoding = 'UTF8';

-- Renombra las categorías built-in de transferencia a/desde ahorros.
-- 000008: "Transf. a Ahorros"   → "Transf. a Reservas"
-- 000009: "Transf. desde Ahorros" → "Transf. desde Reservas"
UPDATE public.categories
SET name = 'Transf. a Reservas'
WHERE id = '00000000-0000-0000-0000-000000000008';

UPDATE public.categories
SET name = 'Transf. desde Reservas'
WHERE id = '00000000-0000-0000-0000-000000000009';

-- También renombra variantes sembradas o creadas por usuarios con el nombre anterior.
UPDATE public.categories
SET name = 'Transf. a Reservas'
WHERE name = 'Transf. a Ahorros'
  AND id NOT IN ('00000000-0000-0000-0000-000000000008', '00000000-0000-0000-0000-000000000009');

UPDATE public.categories
SET name = 'Transf. desde Reservas'
WHERE name = 'Transf. desde Ahorros'
  AND id NOT IN ('00000000-0000-0000-0000-000000000008', '00000000-0000-0000-0000-000000000009');
