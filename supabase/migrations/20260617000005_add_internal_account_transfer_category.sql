-- Distingue las transferencias internas entre cuentas propias de las
-- categorías históricas de ahorro y crea una opción estable en el formulario.

ALTER TABLE public.categories
  ADD COLUMN IF NOT EXISTS is_internal_transfer BOOLEAN NOT NULL DEFAULT false;

INSERT INTO public.categories (
  id,
  name,
  type,
  color,
  icon,
  sort_order,
  balance_deducting_default,
  is_savings_transfer,
  is_internal_transfer,
  is_active
)
VALUES (
  '00000000-0000-0000-0000-000000000003',
  'Transferencia entre cuentas propias',
  'transfer',
  '#0EA5E9',
  'arrow-right-left',
  0,
  false,
  false,
  true,
  true
)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  type = EXCLUDED.type,
  color = EXCLUDED.color,
  icon = EXCLUDED.icon,
  balance_deducting_default = false,
  is_internal_transfer = true,
  is_active = true;

