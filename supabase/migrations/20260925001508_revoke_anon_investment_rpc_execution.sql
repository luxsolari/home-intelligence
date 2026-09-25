-- Investment RPCs run as their owner and must not be exposed to anon.
-- Supabase's default grants add explicit role ACLs, so revoking PUBLIC alone
-- does not remove anon's EXECUTE privilege.

-- The asset mutation helpers do not check the caller or row ownership. Keep
-- every helper internal; the guarded SECURITY DEFINER entrypoints call them
-- as their owner.
REVOKE ALL ON FUNCTION public._upsert_target_asset(JSONB)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public._reduce_source_asset(JSONB)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public._assert_investment_rpc_actor(UUID)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public._assert_can_mutate_investment_account(UUID, BOOLEAN)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public._assert_can_mutate_asset(UUID, BOOLEAN)
  FROM PUBLIC, anon, authenticated, service_role;

-- Keep the authenticated and service-role app entrypoints while explicitly
-- excluding anon from every investment mutation RPC.
REVOKE ALL ON FUNCTION public.apply_asset_change(JSONB, JSONB) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.apply_asset_swap(JSONB, JSONB, JSONB) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.apply_asset_move(JSONB, JSONB, JSONB) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.apply_dual_investment_open(JSONB, JSONB) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.apply_dual_investment_settle(JSONB, JSONB) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.apply_dual_investment_cancel(JSONB) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.apply_asset_change(JSONB, JSONB)
  TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.apply_asset_swap(JSONB, JSONB, JSONB)
  TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.apply_asset_move(JSONB, JSONB, JSONB)
  TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.apply_dual_investment_open(JSONB, JSONB)
  TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.apply_dual_investment_settle(JSONB, JSONB)
  TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.apply_dual_investment_cancel(JSONB)
  TO authenticated, service_role;
