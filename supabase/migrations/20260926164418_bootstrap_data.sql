-- Fresh-install defaults for the consolidated schema baseline.
-- These are the deterministic rows and Storage bucket that a schema-only squash omits.
-- No household or public-demo user data is present here.
-- Existing households passed through the original migrations and may have
-- changed these defaults. After schema and permission verification, mark this
-- version applied there without replaying fresh-install rows.

-- System identity for records whose author has been deleted.
insert into auth.users (
  id,
  instance_id,
  aud,
  role,
  email,
  encrypted_password,
  email_confirmed_at,
  raw_app_meta_data,
  raw_user_meta_data,
  is_super_admin,
  created_at,
  updated_at
)
values (
  '00000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000000',
  'authenticated',
  'authenticated',
  'deleted-user@system.internal',
  -- Static invalid bcrypt hash — effectively impossible to log in with
  '$2b$10$placeholder.for.deleted.user.account.do.not.use.XXXXXX',
  now(),
  '{"provider": "email", "providers": ["email"]}',
  '{"full_name": "Usuario Eliminado", "is_system": true}',
  false,
  now(),
  now()
)
on conflict (id) do nothing;

-- Upsert the profile: ensures correct values whether the trigger
-- fired (wrong role/color on first-user promotion) or was
-- suppressed by the ON CONFLICT above (re-run scenario).
insert into public.profiles (id, full_name, role, avatar_color, is_system)
values (
  '00000000-0000-0000-0000-000000000001',
  'Usuario Eliminado',
  'viewer',
  '#64748b',  -- slate-500, neutral gray
  true
)
on conflict (id) do update set
  full_name    = 'Usuario Eliminado',
  role         = 'viewer',
  avatar_color = '#64748b',
  is_system    = true;

-- Protected, fixed-ID categories used by account and investment invariants.
INSERT INTO public.categories (
  id, name, type, color, icon, sort_order, is_active, is_system,
  is_internal_transfer, is_savings_transfer,
  links_to_account_type, links_to_destination_account_type
) VALUES
  ('00000000-0000-0000-0000-000000000003', 'Transferencia entre cuentas propias', 'transfer', '#0EA5E9', 'arrow-right-left', 0, true, true, true, false, NULL, NULL),
  ('00000000-0000-0000-0000-000000000004', 'Conciliación de saldo inicial', 'income', '#64748B', 'landmark', 9998, false, true, false, false, NULL, NULL),
  ('00000000-0000-0000-0000-000000000005', 'Deuda inicial de cuenta', 'expense', '#64748B', 'landmark', 9999, false, true, false, false, NULL, NULL),
  ('00000000-0000-0000-0000-000000000008', 'Transf. a Reservas', 'transfer', '#06B6D4', 'piggy-bank', 2, true, true, true, true, NULL, 'savings'),
  ('00000000-0000-0000-0000-000000000009', 'Transf. desde Reservas', 'transfer', '#22D3EE', 'piggy-bank', 3, true, true, true, true, 'savings', NULL),
  ('00000000-0000-0000-0000-000000000010', 'Transf. a Cta. Inversión', 'transfer', '#7C3AED', 'trending-up', 4, true, true, true, false, NULL, 'investment'),
  ('00000000-0000-0000-0000-000000000011', 'Transf. desde Cta. Inversión', 'transfer', '#8B5CF6', 'trending-down', 5, true, true, true, false, 'investment', NULL),
  ('00000000-0000-0000-0000-000000000012', 'Transf. entre carteras', 'transfer', '#A78BFA', 'arrow-left-right', 6, true, true, true, false, 'investment', 'investment');

-- Editable default taxonomy; IDs and timestamps are generated on installation.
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

-- Default subscription taxonomy.
INSERT INTO public.subscription_categories (name, display_order) VALUES
  ('Streaming',     1),
  ('Storage / AI',  2),
  ('Programación',  3),
  ('Productividad', 4),
  ('Fotos',         5),
  ('Música',        6),
  ('Juegos',        7),
  ('Noticias',      8),
  ('Otro',          99)
ON CONFLICT (name) DO NOTHING;

-- Household defaults still read by the application. Legacy current_year and
-- currency_display entries are retained for parity with existing installs.
INSERT INTO public.settings (key, value, description) VALUES
  ('currency_display', 'ARS', 'Moneda principal de visualización'),
  ('current_year', '2025', 'Año activo para visualización'),
  ('large_amount_multiplier', '3', NULL),
  ('large_amount_window_months', '6', NULL),
  ('projection_include_scheduled_expenses', 'true', NULL),
  ('projection_include_transfers', 'true', NULL),
  ('projection_model', 'prorated_current', NULL),
  ('projection_sensitivity', 'normal', NULL),
  ('user_timezone', 'America/Argentina/Buenos_Aires',
   'Zona horaria IANA del usuario. Usada para convertir la hora ingresada en formularios a UTC y para mostrar timestamps con la hora local correcta.')
ON CONFLICT (key) DO NOTHING;

-- Legacy fabricated price snapshot, preserved from the original fresh replay.
INSERT INTO crypto_prices (coin_id, symbol, name, price_usd, price_ars, change_24h_usd, change_24h_ars, recorded_at, created_at, updated_at)
VALUES
  ('bitcoin', 'BTC', 'Bitcoin', 59500.00, 2388000.00, 2.5, 2.1, CURRENT_DATE, NOW(), NOW()),
  ('ethereum', 'ETH', 'Ethereum', 3250.00, 130500.00, 1.8, 1.5, CURRENT_DATE, NOW(), NOW()),
  ('tether', 'USDT', 'Tether', 1.02, 40.80, 0.1, 0.1, CURRENT_DATE, NOW(), NOW()),
  ('usd-coin', 'USDC', 'USD Coin', 1.02, 40.80, 0.1, 0.1, CURRENT_DATE, NOW(), NOW()),
  ('solana', 'SOL', 'Solana', 145.50, 5840.00, 3.2, 2.8, CURRENT_DATE, NOW(), NOW()),
  ('ripple', 'XRP', 'XRP', 2.45, 98.00, 1.5, 1.2, CURRENT_DATE, NOW(), NOW())
ON CONFLICT DO NOTHING;

-- Bucket setup for profile avatars.
INSERT INTO storage.buckets (id, name, public)
VALUES ('avatars', 'avatars', true)
ON CONFLICT (id) DO NOTHING;
