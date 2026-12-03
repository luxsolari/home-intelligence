BEGIN;

CREATE FUNCTION home_intelligence_private.validate_subscription_edit(p_changes jsonb)
RETURNS void
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF jsonb_typeof(p_changes) IS DISTINCT FROM 'object'
    OR p_changes = '{}'::jsonb
    OR p_changes - ARRAY[
      'service_name', 'category', 'description', 'cost_usd', 'cost_ars', 'period', 'payment_method',
      'renewal_date', 'renewal_at', 'status', 'is_shared', 'trial_end_date', 'trial_end_at'
    ] <> '{}'::jsonb THEN
    RAISE EXCEPTION 'La edición incluye campos que no se pueden modificar' USING ERRCODE = '22023';
  END IF;
END;
$$;

CREATE FUNCTION home_intelligence_private.apply_subscription_edit(
  p_subscription public.subscriptions,
  p_changes jsonb
)
RETURNS void
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  changes public.subscriptions;
BEGIN
  PERFORM home_intelligence_private.validate_subscription_edit(p_changes);
  changes := jsonb_populate_record(p_subscription, p_changes);
  UPDATE public.subscriptions
  SET service_name = changes.service_name, category = changes.category,
      description = changes.description, cost_usd = changes.cost_usd, cost_ars = changes.cost_ars,
      period = changes.period, payment_method = changes.payment_method,
      renewal_date = changes.renewal_date, renewal_at = changes.renewal_at,
      status = changes.status, is_shared = changes.is_shared,
      trial_end_date = changes.trial_end_date, trial_end_at = changes.trial_end_at
  WHERE id = p_subscription.id;
END;
$$;

CREATE FUNCTION public.edit_other_member_subscription(
  p_subscription_id uuid,
  p_expected_owner uuid,
  p_changes jsonb
)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor uuid := auth.uid();
  subscription public.subscriptions;
  edit_mode text;
BEGIN
  IF auth.role() IS DISTINCT FROM 'authenticated' OR NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = actor AND role = 'member' AND deleted_at IS NULL AND NOT is_system
    FOR SHARE
  ) THEN
    RAISE EXCEPTION 'No tenés permiso para editar esta suscripción' USING ERRCODE = '42501';
  END IF;

  SELECT s.* INTO subscription
  FROM public.subscriptions AS s WHERE s.id = p_subscription_id
  FOR UPDATE;

  IF NOT FOUND OR subscription.created_by IS DISTINCT FROM p_expected_owner THEN
    RAISE EXCEPTION 'La suscripción cambió o ya no existe. Actualizá la página y reintentá.'
      USING ERRCODE = '40001';
  END IF;

  IF subscription.created_by = actor OR EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = subscription.created_by AND role = 'admin'
    FOR SHARE
  ) THEN
    RAISE EXCEPTION 'No tenés permiso para editar esta suscripción' USING ERRCODE = '42501';
  END IF;

  -- A per-user grant takes precedence over the household grant.
  SELECT permission.others_member_edit_mode INTO edit_mode
  FROM public.member_permissions AS permission
  WHERE permission.resource_type = 'subscription'
    AND (permission.user_id = actor OR permission.user_id IS NULL)
  ORDER BY permission.user_id NULLS LAST
  LIMIT 1
  FOR SHARE;

  IF edit_mode IS DISTINCT FROM 'allow' THEN
    RAISE EXCEPTION 'No tenés permiso para editar esta suscripción' USING ERRCODE = '42501';
  END IF;

  PERFORM home_intelligence_private.apply_subscription_edit(subscription, p_changes);
END;
$$;

REVOKE ALL ON FUNCTION
  home_intelligence_private.validate_subscription_edit(jsonb),
  home_intelligence_private.apply_subscription_edit(public.subscriptions, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.edit_other_member_subscription(uuid, uuid, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.edit_other_member_subscription(uuid, uuid, jsonb) TO authenticated;

COMMIT;
