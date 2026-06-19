SET client_encoding = 'UTF8';

-- Desactiva las versiones sembradas de "Transf. a Ahorros" y "Transf. desde Ahorros".
-- Las nuevas versiones built-in con UUID fijo (000008, 000009) las reemplazan,
-- siguiendo el patrón de 000003 "Transferencia entre cuentas propias",
-- 000006 "Activo vinculado" y 000007 "Activo desvinculado".
UPDATE public.categories
SET is_active = false, is_internal_transfer = false
WHERE name IN ('Transf. a Ahorros', 'Transf. desde Ahorros')
  AND id NOT IN (
      '00000000-0000-0000-0000-000000000008',
      '00000000-0000-0000-0000-000000000009'
  );

-- Inserta las categorías built-in de transferencia a/desde ahorro.
-- 000008: "Transf. a Ahorros"   — origen libre, destino inversión (el usuario lo elige)
-- 000009: "Transf. desde Ahorros" — origen inversión (links_to_account_type), destino libre
INSERT INTO public.categories (
    id, name, type, color, icon, sort_order,
    balance_deducting_default, is_savings_transfer, is_internal_transfer,
    is_active, is_system, links_to_account_type
)
VALUES
    (
        '00000000-0000-0000-0000-000000000008',
        'Transf. a Ahorros',
        'transfer',
        '#06B6D4',
        'piggy-bank',
        2,
        false, true, true,
        true, true, null
    ),
    (
        '00000000-0000-0000-0000-000000000009',
        'Transf. desde Ahorros',
        'transfer',
        '#22D3EE',
        'piggy-bank',
        3,
        false, true, true,
        true, true, 'investment'
    )
ON CONFLICT (id) DO NOTHING;
