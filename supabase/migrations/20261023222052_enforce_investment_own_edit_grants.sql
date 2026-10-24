BEGIN;

DO $$
DECLARE
  app_table text;
  predicate text := 'public.is_admin() OR (
    created_by = auth.uid() AND public.can_write() AND public.can_modify_own(''asset'')
    AND EXISTS (SELECT 1 FROM public.accounts a WHERE a.id = account_id AND a.created_by = auth.uid())
  )';
BEGIN
  FOREACH app_table IN ARRAY ARRAY['assets', 'dual_investments'] LOOP
    EXECUTE format('ALTER POLICY %I ON public.%I USING (%s) WITH CHECK (%s)',
      app_table || '_update_own_or_admin', app_table, predicate, predicate);
  END LOOP;
END;
$$;

-- Opening cash is an owner-controlled account setup operation, not history editing.
ALTER POLICY inv_movements_update_own_or_admin ON public.investment_movements
USING (public.is_admin() OR (
  created_by = auth.uid() AND public.can_write()
  AND (type = 'opening' OR public.can_modify_own('transaction'))
  AND EXISTS (SELECT 1 FROM public.accounts a WHERE a.id = account_id AND a.created_by = auth.uid())
))
WITH CHECK (public.is_admin() OR (
  created_by = auth.uid() AND public.can_write()
  AND (type = 'opening' OR public.can_modify_own('transaction'))
  AND EXISTS (SELECT 1 FROM public.accounts a WHERE a.id = account_id AND a.created_by = auth.uid())
));

ALTER POLICY inv_movements_delete_own_or_admin ON public.investment_movements
USING (public.is_admin() OR (
  created_by = auth.uid() AND public.can_write() AND public.can_modify_own('transaction')
  AND EXISTS (SELECT 1 FROM public.accounts a WHERE a.id = account_id AND a.created_by = auth.uid())
));

CREATE OR REPLACE FUNCTION public._assert_can_mutate_asset(p_asset_id uuid, p_is_admin boolean) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_account_id uuid;
  v_created_by uuid;
BEGIN
  SELECT account_id, created_by INTO v_account_id, v_created_by
    FROM public.assets WHERE id = p_asset_id;
  IF v_account_id IS NULL THEN RAISE EXCEPTION 'Activo no encontrado'; END IF;
  IF NOT p_is_admin AND (
    v_created_by IS DISTINCT FROM auth.uid() OR NOT public.can_modify_own('asset')
  ) THEN
    RAISE EXCEPTION 'No autorizado para operar este activo' USING ERRCODE = '42501';
  END IF;
  RETURN v_account_id;
END;
$$;

COMMIT;
