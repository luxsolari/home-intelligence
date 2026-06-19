-- Elimina únicamente las filas exactas sembradas por
-- 20230101000002_seed_categories.sql. No se usa una exclusión amplia por UUID:
-- las categorías creadas por usuarios deben preservarse.
-- Las FK de transactions usan ON DELETE SET NULL.

DELETE FROM public.categories AS category
USING (
  VALUES
    ('Alquiler', 'expense'::transaction_type, '#EF4444', 'home', 1),
    ('ABL', 'expense'::transaction_type, '#F97316', 'building', 2),
    ('Luz', 'expense'::transaction_type, '#EAB308', 'zap', 3),
    ('Gas', 'expense'::transaction_type, '#F97316', 'flame', 4),
    ('Agua', 'expense'::transaction_type, '#3B82F6', 'droplet', 5),
    ('AMEX', 'expense'::transaction_type, '#8B5CF6', 'credit-card', 10),
    ('Visa Brubank', 'expense'::transaction_type, '#6366F1', 'credit-card', 11),
    ('Master Santander', 'expense'::transaction_type, '#EC4899', 'credit-card', 12),
    ('Visa Santander', 'expense'::transaction_type, '#14B8A6', 'credit-card', 13),
    ('Préstamos', 'expense'::transaction_type, '#DC2626', 'banknote', 20),
    ('Ayudas/Asistencias', 'expense'::transaction_type, '#059669', 'heart-handshake', 21),
    ('Compras y Cursos', 'expense'::transaction_type, '#7C3AED', 'shopping-bag', 22),
    ('Gastos con Débito/Extracciones', 'expense'::transaction_type, '#64748B', 'wallet', 23),
    ('Sueldo', 'income'::transaction_type, '#10B981', 'briefcase', 1),
    ('Aguinaldo', 'income'::transaction_type, '#34D399', 'gift', 2),
    ('Extraordinarios', 'income'::transaction_type, '#6EE7B7', 'sparkles', 3),
    ('Saldo Mes Anterior', 'income'::transaction_type, '#A7F3D0', 'calendar-check', 4),
    ('Transf. a Otras Cuentas', 'transfer'::transaction_type, '#0EA5E9', 'arrow-right-left', 1),
    ('Transf. a Ahorros', 'transfer'::transaction_type, '#06B6D4', 'piggy-bank', 2),
    ('Transf. desde Ahorros', 'transfer'::transaction_type, '#22D3EE', 'piggy-bank', 3)
) AS seed(name, type, color, icon, sort_order)
WHERE category.name = seed.name
  AND category.type = seed.type
  AND category.color = seed.color
  AND category.icon = seed.icon
  AND category.sort_order = seed.sort_order
  AND category.is_system = false;
