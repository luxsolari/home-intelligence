BEGIN;

CREATE SCHEMA IF NOT EXISTS home_intelligence_private;
REVOKE ALL ON SCHEMA home_intelligence_private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA home_intelligence_private TO authenticated, service_role;

-- Read the caller's profile without recursing through its RLS policy.
CREATE OR REPLACE FUNCTION home_intelligence_private.has_active_profile()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND deleted_at IS NULL AND NOT is_system
  );
$$;
ALTER FUNCTION home_intelligence_private.has_active_profile() OWNER TO postgres;
REVOKE ALL ON FUNCTION home_intelligence_private.has_active_profile() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION home_intelligence_private.has_active_profile() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.can_write() RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role IN ('admin', 'member')
      AND deleted_at IS NULL AND NOT is_system
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.is_admin() RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role = 'admin'
      AND deleted_at IS NULL AND NOT is_system
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.can_modify_own(resource text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT home_intelligence_private.has_active_profile() AND coalesce(
    (SELECT mp.edit_mode FROM public.member_permissions mp
      WHERE mp.user_id = auth.uid() AND mp.resource_type = resource LIMIT 1),
    (SELECT mp.edit_mode FROM public.member_permissions mp
      WHERE mp.user_id IS NULL AND mp.resource_type = resource LIMIT 1),
    'request'
  ) = 'allow';
$$;

-- Investment RPCs run as their owner and bypass table policies.
CREATE OR REPLACE FUNCTION public._assert_investment_rpc_actor(p_actor uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL OR p_actor IS DISTINCT FROM auth.uid()
    OR NOT home_intelligence_private.has_active_profile() THEN
    RAISE EXCEPTION 'No autorizado' USING ERRCODE = '42501';
  END IF;
  RETURN public.is_admin();
END;
$$;

-- Avoid a recursive profile lookup when DELETE policies are expanded.
ALTER POLICY profiles_delete_admin ON public.profiles
USING (NOT is_system AND public.is_admin());

-- Restrictive policies intersect with existing grants; they grant no access.
-- Explicit app tables avoid affecting unrelated apps in the shared project.
DO $$
DECLARE
  app_table text;
BEGIN
  FOREACH app_table IN ARRAY ARRAY[
    'accounts', 'assets', 'categories', 'crypto_prices', 'dual_investments',
    'exchange_rates', 'investment_history_corrections', 'investment_movements',
    'investment_valuation_snapshots', 'invites', 'market_prices',
    'member_permissions', 'pending_deletions', 'pending_edits', 'profiles',
    'settings', 'subscription_categories', 'subscriptions', 'transactions', 'user_settings'
  ] LOOP
    EXECUTE format(
      'CREATE POLICY require_active_profile ON public.%I AS RESTRICTIVE FOR ALL TO authenticated '
      'USING ((SELECT home_intelligence_private.has_active_profile())) '
      'WITH CHECK ((SELECT home_intelligence_private.has_active_profile()))',
      app_table
    );
  END LOOP;
END;
$$;

COMMIT;
