-- Completa la semántica de cuentas:
-- - permite excluir cuentas del balance global;
-- - habilita solicitudes de edición de cuentas;
-- - preserva el historial migrado en las cuentas semilla.

ALTER TABLE public.accounts
  ADD COLUMN IF NOT EXISTS impacts_balance BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE public.pending_edits
  DROP CONSTRAINT IF EXISTS pending_edits_resource_type_check;
ALTER TABLE public.pending_edits
  ADD CONSTRAINT pending_edits_resource_type_check
    CHECK (resource_type IN ('transaction', 'subscription', 'account'));

UPDATE public.accounts
  SET initial_balance_date = DATE '1970-01-01'
  WHERE id IN (
    '00000000-0000-0000-0000-000000000001',
    '00000000-0000-0000-0000-000000000002'
  );

DROP POLICY IF EXISTS "accounts_insert_auth" ON public.accounts;
CREATE POLICY "accounts_insert_non_viewer" ON public.accounts
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.profiles
      WHERE profiles.id = auth.uid()
        AND profiles.role IN ('admin', 'member')
    )
  );

DROP POLICY IF EXISTS "accounts_update_own_or_admin" ON public.accounts;
CREATE POLICY "accounts_update_own_or_admin" ON public.accounts
  FOR UPDATE USING (
    (
      auth.uid() = created_by
      AND EXISTS (
        SELECT 1
        FROM public.profiles
        WHERE profiles.id = auth.uid()
          AND profiles.role = 'member'
      )
    )
    OR is_admin()
  );
