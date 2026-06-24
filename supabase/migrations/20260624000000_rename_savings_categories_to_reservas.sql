SET client_encoding = 'UTF8';

-- Renombra las categorías built-in de transferencia a/desde ahorros.
-- El trigger protect_system_category_update bloquea UPDATE en filas is_system=true,
-- por lo que se deshabilita temporalmente durante esta operación de mantenimiento.

ALTER TABLE public.categories DISABLE TRIGGER protect_system_category_update;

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

ALTER TABLE public.categories ENABLE TRIGGER protect_system_category_update;
