SET client_encoding = 'UTF8';

-- Re-categoriza las 64 transacciones (41 gastos + 23 ingresos) que quedaron
-- con category_id = NULL. El mapeo se basa en coincidencia de patrones en la
-- descripción, verificados contra los registros reales del DB remoto.
--
-- Categorías reutilizadas del usuario (ya existentes):
--   Honorarios, Liquidacion de Prestamos, Supermercado, Salud
-- Categorías re-creadas por 20260619000006:
--   Luz, Gas, Agua, Préstamos, Ayudas/Asistencias, Compras y Cursos,
--   Gastos con Débito/Extracciones, Sueldo, Extraordinarios

ALTER TABLE public.transactions DISABLE TRIGGER validate_transaction_account_semantics;

-- ============================================================
-- GASTOS
-- ============================================================

-- Luz: Edenor (facturas eléctricas) y "Factura Luz"
UPDATE public.transactions t
SET category_id = c.id
FROM public.categories c
WHERE c.name = 'Luz' AND c.type = 'expense'
  AND t.category_id IS NULL AND t.transaction_type = 'expense'
  AND (t.description ILIKE '%edenor%' OR t.description ILIKE '%factura luz%');

-- Gas: Naturgy y facturas de gas
UPDATE public.transactions t
SET category_id = c.id
FROM public.categories c
WHERE c.name = 'Gas' AND c.type = 'expense'
  AND t.category_id IS NULL AND t.transaction_type = 'expense'
  AND (t.description ILIKE '%naturgy%'
       OR t.description ILIKE '%factura gas%'
       OR LOWER(t.description) = 'pago de gas');

-- Agua: AySA
UPDATE public.transactions t
SET category_id = c.id
FROM public.categories c
WHERE c.name = 'Agua' AND c.type = 'expense'
  AND t.category_id IS NULL AND t.transaction_type = 'expense'
  AND t.description ILIKE '%aysa%';

-- Préstamos: cuotas, créditos MP, cancelaciones, préstamo a Omar
UPDATE public.transactions t
SET category_id = c.id
FROM public.categories c
WHERE c.name = 'Préstamos' AND c.type = 'expense'
  AND t.category_id IS NULL AND t.transaction_type = 'expense'
  AND (t.description ILIKE '%préstamo%'
       OR t.description ILIKE '%prestamo%'
       OR t.description ILIKE '%cuota%'
       OR t.description ILIKE '%crédito%'
       OR t.description ILIKE '%credito%'
       OR t.description ILIKE '%cancelacion anticipada%'
       OR t.description ILIKE '%transferencia a omar%');

-- Ayudas/Asistencias: remedios y asistencia a la abuela
UPDATE public.transactions t
SET category_id = c.id
FROM public.categories c
WHERE c.name = 'Ayudas/Asistencias' AND c.type = 'expense'
  AND t.category_id IS NULL AND t.transaction_type = 'expense'
  AND (t.description ILIKE '%remedios%'
       OR t.description ILIKE '%asistencia%'
       OR t.description ILIKE '%abuela%');

-- Salud: clases de yoga
UPDATE public.transactions t
SET category_id = c.id
FROM public.categories c
WHERE c.name = 'Salud' AND c.type = 'expense'
  AND t.category_id IS NULL AND t.transaction_type = 'expense'
  AND t.description ILIKE '%yoga%';

-- Supermercado: compras en supermercado
UPDATE public.transactions t
SET category_id = c.id
FROM public.categories c
WHERE c.name = 'Supermercado' AND c.type = 'expense'
  AND t.category_id IS NULL AND t.transaction_type = 'expense'
  AND t.description ILIKE '%supermercado%';

-- Compras y Cursos: compras varias, PlayStation, cursos
UPDATE public.transactions t
SET category_id = c.id
FROM public.categories c
WHERE c.name = 'Compras y Cursos' AND c.type = 'expense'
  AND t.category_id IS NULL AND t.transaction_type = 'expense'
  AND (t.description ILIKE '%compra%'
       OR t.description ILIKE '%playstation%'
       OR t.description ILIKE '%cursos%');

-- Gastos con Débito/Extracciones: comisiones por extracción, gastos varios
UPDATE public.transactions t
SET category_id = c.id
FROM public.categories c
WHERE c.name = 'Gastos con Débito/Extracciones' AND c.type = 'expense'
  AND t.category_id IS NULL AND t.transaction_type = 'expense'
  AND (t.description ILIKE '%extraccion%'
       OR t.description ILIKE '%gastos varios%');

-- ============================================================
-- INGRESOS
-- ============================================================

-- Sueldo: acreditaciones de haberes
UPDATE public.transactions t
SET category_id = c.id
FROM public.categories c
WHERE c.name = 'Sueldo' AND c.type = 'income'
  AND t.category_id IS NULL AND t.transaction_type = 'income'
  AND t.description ILIKE '%haberes%';

-- Extraordinarios: bonos anuales, ingresos extraordinarios, reintegro de saldo de plataformas
UPDATE public.transactions t
SET category_id = c.id
FROM public.categories c
WHERE c.name = 'Extraordinarios' AND c.type = 'income'
  AND t.category_id IS NULL AND t.transaction_type = 'income'
  AND (t.description ILIKE '%bono%'
       OR t.description ILIKE '%extraordinari%'
       OR t.description ILIKE '%reintegro de saldo%');

-- Liquidacion de Prestamos (categoría del usuario): reintegro de dinero prestado
UPDATE public.transactions t
SET category_id = c.id
FROM public.categories c
WHERE c.name = 'Liquidacion de Prestamos' AND c.type = 'income'
  AND t.category_id IS NULL AND t.transaction_type = 'income'
  AND t.description ILIKE '%reintegro de dinero%';

-- Honorarios (categoría del usuario): honorarios profesionales, comisiones, Estudio Luna, Ganancias
UPDATE public.transactions t
SET category_id = c.id
FROM public.categories c
WHERE c.name = 'Honorarios' AND c.type = 'income'
  AND t.category_id IS NULL AND t.transaction_type = 'income'
  AND (t.description ILIKE '%honor%'
       OR t.description ILIKE '%comisión%'
       OR t.description ILIKE '%estudio luna%'
       OR t.description ILIKE '%ganancias%');

ALTER TABLE public.transactions ENABLE TRIGGER validate_transaction_account_semantics;
