SET client_encoding = 'UTF8';

-- Direct deletion for a member's own investment records follows the same
-- member_permissions override that the application resolves for other records.
-- Every function checks the JWT actor itself; callers cannot supply an owner or
-- role to elevate their access.

CREATE OR REPLACE FUNCTION public.delete_investment_asset(p_asset_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_is_admin BOOLEAN;
  v_created_by UUID;
BEGIN
  v_is_admin := public._assert_investment_rpc_actor(auth.uid());

  SELECT created_by INTO v_created_by
  FROM public.assets
  WHERE id = p_asset_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Activo no encontrado';
  END IF;

  IF NOT v_is_admin AND (
    NOT public.can_write()
    OR v_created_by IS DISTINCT FROM auth.uid()
    OR NOT public.can_modify_own('asset')
  ) THEN
    RAISE EXCEPTION 'No tenés permiso para eliminar este activo';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.dual_investments
    WHERE source_asset_id = p_asset_id
       OR settled_asset_id = p_asset_id
  ) THEN
    RAISE EXCEPTION 'No se puede eliminar: el activo está vinculado a una inversión dual';
  END IF;

  DELETE FROM public.assets WHERE id = p_asset_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_dual_investment(p_dual_investment_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_is_admin BOOLEAN;
  v_source_asset_id UUID;
  v_source_owner UUID;
  v_status TEXT;
BEGIN
  v_is_admin := public._assert_investment_rpc_actor(auth.uid());

  SELECT source_asset_id, status
  INTO v_source_asset_id, v_status
  FROM public.dual_investments
  WHERE id = p_dual_investment_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Inversión dual no encontrada';
  END IF;

  IF v_status IN ('pending', 'settling') THEN
    RAISE EXCEPTION 'Cancelá el contrato antes de eliminarlo';
  END IF;

  SELECT created_by INTO v_source_owner
  FROM public.assets
  WHERE id = v_source_asset_id;

  IF NOT v_is_admin AND (
    NOT public.can_write()
    OR v_source_owner IS DISTINCT FROM auth.uid()
    OR NOT public.can_modify_own('asset')
  ) THEN
    RAISE EXCEPTION 'No tenés permiso para eliminar esta inversión dual';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.dual_investments
    WHERE rolled_from_id = p_dual_investment_id
  ) THEN
    RAISE EXCEPTION 'Este contrato tiene un ciclo posterior; eliminá ese primero';
  END IF;

  DELETE FROM public.dual_investments WHERE id = p_dual_investment_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_investment_account(p_account_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_is_admin BOOLEAN;
  v_account_type TEXT;
  v_created_by UUID;
BEGIN
  v_is_admin := public._assert_investment_rpc_actor(auth.uid());

  SELECT type, created_by
  INTO v_account_type, v_created_by
  FROM public.accounts
  WHERE id = p_account_id
  FOR UPDATE;

  IF NOT FOUND OR v_account_type IS DISTINCT FROM 'investment' THEN
    RAISE EXCEPTION 'Cartera de inversión no encontrada';
  END IF;

  IF NOT v_is_admin AND (
    NOT public.can_write()
    OR v_created_by IS DISTINCT FROM auth.uid()
    OR NOT public.can_modify_own('account')
  ) THEN
    RAISE EXCEPTION 'No tenés permiso para eliminar esta cartera';
  END IF;

  -- Remove user-visible transactions and reverse any linked cash-pool changes.
  -- The account's opening-balance row is left to its BEFORE DELETE trigger,
  -- which is the only allowed path for removing that protected transaction.
  DELETE FROM public.transactions
  WHERE (account_id = p_account_id OR destination_account_id = p_account_id)
    AND is_account_opening_balance = false;

  DELETE FROM public.investment_movements
  WHERE account_id = p_account_id;

  -- Contracts must be removed before their assets because the asset FKs use
  -- ON DELETE RESTRICT. The account delete also cascades valuation snapshots.
  DELETE FROM public.dual_investments
  WHERE account_id = p_account_id;

  DELETE FROM public.assets
  WHERE account_id = p_account_id;

  DELETE FROM public.accounts
  WHERE id = p_account_id;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_investment_asset(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.delete_dual_investment(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.delete_investment_account(UUID) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.delete_investment_asset(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_dual_investment(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_investment_account(UUID) TO authenticated;
