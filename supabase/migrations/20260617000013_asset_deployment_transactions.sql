SET client_encoding = 'UTF8';

-- Registra transacciones de sistema cuando un activo se vincula o desvincula
-- de una cuenta de inversión, siguiendo el mismo patrón que las conciliaciones
-- de saldo inicial (is_account_opening_balance).

-- ─── Columnas nuevas en transactions ──────────────────────────────────────────

ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS is_asset_deployment BOOLEAN NOT NULL DEFAULT false;

-- FK nullable: si el activo se elimina, la transacción queda huérfana pero
-- persiste para el historial. La lógica de código limpia el deployment TX antes
-- de borrar el activo, pero el CASCADE es la red de seguridad.
ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS asset_id UUID REFERENCES public.assets(id) ON DELETE CASCADE;

-- ─── Categorías de sistema para vinculación/desvinculación ────────────────────

INSERT INTO public.categories (
  id, name, type, color, icon, sort_order,
  balance_deducting_default, is_savings_transfer, is_internal_transfer,
  is_active, is_system
)
VALUES
  (
    '00000000-0000-0000-0000-000000000006',
    'Activo vinculado',
    'income',
    '#7c3aed',
    'trending-up',
    9996,
    false, false, false,
    false, true
  ),
  (
    '00000000-0000-0000-0000-000000000007',
    'Activo desvinculado',
    'expense',
    '#7c3aed',
    'trending-down',
    9997,
    false, false, false,
    false, true
  )
ON CONFLICT (id) DO NOTHING;

-- ─── Backfill para activos ya vinculados ──────────────────────────────────────
-- Crea una transacción de despliegue para cada activo que ya tiene account_id,
-- usando la fecha de last_updated como fecha de la transacción.

INSERT INTO public.transactions (
  asset_id,
  account_id,
  category_id,
  transaction_type,
  amount_ars,
  amount_usd_oficial,
  amount_usd_crypto,
  is_balance_deducting,
  is_projected,
  is_asset_deployment,
  transaction_date,
  month,
  year,
  description,
  created_by,
  updated_by
)
SELECT
  a.id,
  a.account_id,
  '00000000-0000-0000-0000-000000000006',
  'income',
  a.amount_ars,
  a.amount_usd,
  a.amount_usd,
  false,
  false,
  true,
  COALESCE(a.last_updated::date, CURRENT_DATE),
  EXTRACT(month FROM COALESCE(a.last_updated::date, CURRENT_DATE))::int,
  EXTRACT(year  FROM COALESCE(a.last_updated::date, CURRENT_DATE))::int,
  'Activo vinculado: ' || a.name,
  COALESCE(a.created_by, (SELECT id FROM public.profiles WHERE role = 'admin' ORDER BY created_at LIMIT 1)),
  COALESCE(a.created_by, (SELECT id FROM public.profiles WHERE role = 'admin' ORDER BY created_at LIMIT 1))
FROM public.assets a
WHERE a.account_id IS NOT NULL;
