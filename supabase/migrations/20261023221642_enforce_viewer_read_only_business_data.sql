BEGIN;

-- Ownership alone must not restore write access after a member becomes a viewer.
-- Profiles and user_settings retain their existing self-service policies.
DO $$
DECLARE
  app_table text;
BEGIN
  FOREACH app_table IN ARRAY ARRAY[
    'accounts', 'assets', 'categories', 'crypto_prices', 'dual_investments',
    'exchange_rates', 'investment_history_corrections', 'investment_movements',
    'investment_valuation_snapshots', 'invites', 'market_prices',
    'member_permissions', 'pending_deletions', 'pending_edits', 'settings',
    'subscription_categories', 'subscriptions', 'transactions'
  ] LOOP
    EXECUTE format(
      'CREATE POLICY require_writer_insert ON public.%I AS RESTRICTIVE FOR INSERT TO authenticated '
      'WITH CHECK ((SELECT public.can_write()))', app_table
    );
    EXECUTE format(
      'CREATE POLICY require_writer_update ON public.%I AS RESTRICTIVE FOR UPDATE TO authenticated '
      'USING ((SELECT public.can_write())) WITH CHECK ((SELECT public.can_write()))', app_table
    );
    EXECUTE format(
      'CREATE POLICY require_writer_delete ON public.%I AS RESTRICTIVE FOR DELETE TO authenticated '
      'USING ((SELECT public.can_write()))', app_table
    );
  END LOOP;
END;
$$;

-- These routines bypass RLS and must enforce the same writer requirement.
CREATE OR REPLACE FUNCTION public._assert_investment_rpc_actor(p_actor uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL OR p_actor IS DISTINCT FROM auth.uid() OR NOT public.can_write() THEN
    RAISE EXCEPTION 'No autorizado' USING ERRCODE = '42501';
  END IF;
  RETURN public.is_admin();
END;
$$;

COMMIT;
