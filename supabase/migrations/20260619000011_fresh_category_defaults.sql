SET client_encoding = 'UTF8';

-- Reemplaza todas las categorías de usuario con un set limpio y práctico.
-- Las categorías del sistema (is_system = true) se mantienen intactas.

DELETE FROM public.categories WHERE is_system = false;

INSERT INTO public.categories (name, type, color, icon, sort_order, is_active, is_system)
VALUES
  -- ── GASTOS ──────────────────────────────────────────────────────────────────
  ('Vivienda',              'expense', '#EF4444', 'home',             1,  true, false),
  ('Luz',                   'expense', '#EAB308', 'zap',              2,  true, false),
  ('Gas',                   'expense', '#F97316', 'flame',            3,  true, false),
  ('Agua',                  'expense', '#3B82F6', 'droplets',         4,  true, false),
  ('Internet y Telefonía',  'expense', '#8B5CF6', 'wifi',             5,  true, false),
  ('Supermercado',          'expense', '#22C55E', 'shopping-cart',    6,  true, false),
  ('Salud y Farmacia',      'expense', '#EC4899', 'heart-pulse',      7,  true, false),
  ('Transporte',            'expense', '#64748B', 'car',              8,  true, false),
  ('Salidas y Ocio',        'expense', '#F59E0B', 'utensils',         9,  true, false),
  ('Viajes y Vacaciones',   'expense', '#06B6D4', 'plane',           10,  true, false),
  ('Ropa y Accesorios',     'expense', '#A855F7', 'shirt',           11,  true, false),
  ('Educación',             'expense', '#6366F1', 'book-open',       12,  true, false),
  ('Préstamos y Cuotas',    'expense', '#DC2626', 'banknote',        13,  true, false),
  ('Tarjeta de Crédito',    'expense', '#7C3AED', 'credit-card',     14,  true, false),
  ('Impuestos y Tasas',     'expense', '#374151', 'landmark',        15,  true, false),
  ('Gastos Profesionales',  'expense', '#059669', 'briefcase',       16,  true, false),
  ('Gastos del Hogar',      'expense', '#78716C', 'wrench',          17,  true, false),
  ('Gastos Personales',     'expense', '#6B7280', 'user',            18,  true, false),
  ('Gastos Varios',         'expense', '#9CA3AF', 'circle-ellipsis', 19,  true, false),

  -- ── INGRESOS ────────────────────────────────────────────────────────────────
  ('Sueldo',                      'income', '#10B981', 'briefcase',    1, true, false),
  ('Honorarios',                  'income', '#34D399', 'file-text',    2, true, false),
  ('Aguinaldo',                   'income', '#6EE7B7', 'gift',         3, true, false),
  ('Ventas',                      'income', '#059669', 'tag',          4, true, false),
  ('Pensión',                     'income', '#A7F3D0', 'users',        5, true, false),
  ('Inversiones e Intereses',     'income', '#0EA5E9', 'trending-up',  6, true, false),
  ('Extraordinarios',             'income', '#FBBF24', 'sparkles',     7, true, false),

  -- ── TRANSFERENCIAS (usuario) — las del sistema ya cubren cuentas propias ───
  ('Transf. a terceros',   'transfer', '#0EA5E9', 'arrow-right', 1, true, false),
  ('Transf. de terceros',  'transfer', '#22D3EE', 'arrow-left',  2, true, false);
