SET client_encoding = 'UTF8';

-- Reemplaza el backfill global de la migración 000001 (todas las transacciones
-- asignadas a la cuenta MercadoPago compartida) por cuentas de legado individuales
-- por usuario, dejando claro que esos registros son anteriores al sistema de cuentas.
--
-- Por cada perfil que tenga transacciones o activos en las cuentas por defecto:
--   - Crea una cuenta 'Historial sin cuenta' (tipo cash) para sus transacciones.
--   - Crea una cuenta 'Activos sin cuenta' (tipo investment) para sus activos.
--   - Ambas se marcan como inactivas para no aparecer en selectores de nuevos movimientos.
--
-- El trigger validate_transaction_account_semantics rechazaría el UPDATE de account_id
-- en transacciones con categorías vinculadas a credit_card (links_to_account_type).
-- Se desactiva temporalmente a nivel DDL solo durante el backfill.

ALTER TABLE public.transactions DISABLE TRIGGER validate_transaction_account_semantics;

DO $$
DECLARE
  profile_rec    RECORD;
  tx_account_id  UUID;
  ast_account_id UUID;
BEGIN
  FOR profile_rec IN
    SELECT id FROM public.profiles ORDER BY created_at ASC
  LOOP

    -- ── Transacciones ────────────────────────────────────────────────────────
    IF EXISTS (
      SELECT 1 FROM public.transactions
      WHERE created_by          = profile_rec.id
        AND account_id          = '00000000-0000-0000-0000-000000000001'
        AND is_account_opening_balance = false
    ) THEN
      INSERT INTO public.accounts (
        name, type, currency,
        initial_balance, initial_balance_date,
        color, icon, is_active,
        notes, created_by, updated_by
      )
      VALUES (
        'Historial sin cuenta',
        'cash',
        'ARS',
        0,
        '2020-01-01',
        '#6B7280',
        'archive',
        false,
        'Cuenta de legado generada automáticamente. Contiene transacciones registradas antes de que el sistema de cuentas estuviera disponible. Podés reasignarlas a tus cuentas reales cuando quieras.',
        profile_rec.id,
        profile_rec.id
      )
      RETURNING id INTO tx_account_id;

      UPDATE public.transactions
         SET account_id = tx_account_id
       WHERE created_by          = profile_rec.id
         AND account_id          = '00000000-0000-0000-0000-000000000001'
         AND is_account_opening_balance = false;
    END IF;

    -- ── Activos ──────────────────────────────────────────────────────────────
    IF EXISTS (
      SELECT 1 FROM public.assets
      WHERE created_by = profile_rec.id
        AND account_id = '00000000-0000-0000-0000-000000000002'
    ) THEN
      INSERT INTO public.accounts (
        name, type, currency,
        initial_balance, initial_balance_date,
        color, icon, is_active,
        notes, created_by, updated_by
      )
      VALUES (
        'Activos sin cuenta',
        'investment',
        'ARS',
        0,
        '2020-01-01',
        '#6B7280',
        'archive',
        false,
        'Cuenta de legado generada automáticamente. Contiene activos registrados antes de que el sistema de cuentas estuviera disponible. Podés reasignarlos a tus cuentas de inversión reales cuando quieras.',
        profile_rec.id,
        profile_rec.id
      )
      RETURNING id INTO ast_account_id;

      UPDATE public.assets
         SET account_id = ast_account_id
       WHERE created_by = profile_rec.id
         AND account_id = '00000000-0000-0000-0000-000000000002';
    END IF;

  END LOOP;
END $$;

ALTER TABLE public.transactions ENABLE TRIGGER validate_transaction_account_semantics;
