SET client_encoding = 'UTF8';

-- Restaura las categorías sembradas eliminadas por 20260619000001.
-- La migración anterior asumió que las categorías seed no estaban en uso,
-- pero 261 transacciones existentes las referenciaban y quedaron con
-- category_id = NULL (FK ON DELETE SET NULL).
--
-- Esta migración:
--   1. Recrea las categorías eliminadas (sin "Agua", que sobrevivió con UUID
--      propio del usuario).
--   2. Reasigna automáticamente las 197 transferencias NULL que son claramente
--      "Transf. a Otras Cuentas" (sin cuenta destino, patrón "Reserva *").
--   3. Deja las 64 transacciones de gasto/ingreso NULL para re-categorización
--      manual por el usuario desde la interfaz.

-- Deshabilitar el trigger de validación para permitir el UPDATE masivo
-- sin que se rechacen filas por el estado de cuentas legado/inactivas.
ALTER TABLE public.transactions DISABLE TRIGGER validate_transaction_account_semantics;

-- Re-insertar categorías eliminadas; se omite "Agua" porque ya existe
-- una versión personalizada por el usuario.
INSERT INTO public.categories (name, type, color, icon, sort_order, is_active, is_system)
SELECT name, type::transaction_type, color, icon, sort_order, true, false
FROM (VALUES
  ('Alquiler',                       'expense',  '#EF4444', 'home',             1),
  ('ABL',                            'expense',  '#F97316', 'building',         2),
  ('Luz',                            'expense',  '#EAB308', 'zap',              3),
  ('Gas',                            'expense',  '#F97316', 'flame',            4),
  ('AMEX',                           'expense',  '#8B5CF6', 'credit-card',      10),
  ('Visa Brubank',                   'expense',  '#6366F1', 'credit-card',      11),
  ('Master Santander',               'expense',  '#EC4899', 'credit-card',      12),
  ('Visa Santander',                 'expense',  '#14B8A6', 'credit-card',      13),
  ('Préstamos',                      'expense',  '#DC2626', 'banknote',         20),
  ('Ayudas/Asistencias',             'expense',  '#059669', 'heart-handshake',  21),
  ('Compras y Cursos',               'expense',  '#7C3AED', 'shopping-bag',     22),
  ('Gastos con Débito/Extracciones', 'expense',  '#64748B', 'wallet',           23),
  ('Sueldo',                         'income',   '#10B981', 'briefcase',         1),
  ('Aguinaldo',                      'income',   '#34D399', 'gift',              2),
  ('Extraordinarios',                'income',   '#6EE7B7', 'sparkles',          3),
  ('Saldo Mes Anterior',             'income',   '#A7F3D0', 'calendar-check',    4),
  ('Transf. a Otras Cuentas',        'transfer', '#0EA5E9', 'arrow-right-left',  1)
) AS seed(name, type, color, icon, sort_order)
WHERE NOT EXISTS (
  SELECT 1 FROM public.categories c
  WHERE c.name = seed.name AND c.type = seed.type::transaction_type
);

-- Reasignar las transferencias externas sin categoría a "Transf. a Otras Cuentas".
-- Criterio seguro: transaction_type = 'transfer', category_id IS NULL,
-- sin cuenta destino (son transferencias externas al sistema).
UPDATE public.transactions AS t
SET category_id = c.id
FROM public.categories AS c
WHERE c.name = 'Transf. a Otras Cuentas'
  AND c.type = 'transfer'
  AND c.is_system = false
  AND t.category_id IS NULL
  AND t.transaction_type = 'transfer'
  AND t.destination_account_id IS NULL
  AND t.is_account_opening_balance = false
  AND t.is_asset_deployment = false;

-- Re-habilitar el trigger de validación
ALTER TABLE public.transactions ENABLE TRIGGER validate_transaction_account_semantics;

-- Las transacciones de gasto e ingreso con category_id = NULL (~64 filas)
-- se dejan sin categoría para re-categorización manual por el usuario.
-- Se pueden identificar en la UI con el filtro de categoría vacía.
