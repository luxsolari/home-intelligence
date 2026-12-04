BEGIN;

CREATE OR REPLACE FUNCTION home_intelligence_private.capture_subscription_audit()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor uuid;
  parent_event_id uuid;
  subject_id uuid;
  previous_values jsonb;
  next_values jsonb;
  fields text[] := '{}';
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM home_intelligence_private.household_audit_config
    WHERE activated_at <= statement_timestamp()
  ) THEN
    RETURN NULL;
  END IF;

  -- Selective clear records its aggregate count; do not create a row-level event.
  IF TG_OP = 'DELETE' AND EXISTS (
    SELECT 1 FROM home_intelligence_private.financial_audit_context AS context
    WHERE context.transaction_id = pg_current_xact_id_if_assigned() AND context.clear_stage
  ) THEN
    RETURN NULL;
  END IF;

  IF TG_OP <> 'INSERT' THEN
    subject_id := OLD.id;
    previous_values := home_intelligence_private.subscription_audit_values(OLD);
  END IF;
  IF TG_OP <> 'DELETE' THEN
    subject_id := NEW.id;
    next_values := home_intelligence_private.subscription_audit_values(NEW);
  END IF;

  IF TG_OP = 'UPDATE' THEN
    SELECT coalesce(array_agg(field.key ORDER BY field.key), '{}'),
      coalesce(jsonb_object_agg(field.key, previous_values -> field.key), '{}'),
      coalesce(jsonb_object_agg(field.key, field.value), '{}')
    INTO fields, previous_values, next_values
    FROM jsonb_each(next_values) AS field
    WHERE field.value IS DISTINCT FROM previous_values -> field.key;

    fields := fields || array_remove(ARRAY[
      CASE WHEN OLD.service_name IS DISTINCT FROM NEW.service_name THEN 'service_name' END,
      CASE WHEN OLD.category IS DISTINCT FROM NEW.category THEN 'category' END,
      CASE WHEN OLD.description IS DISTINCT FROM NEW.description THEN 'description' END,
      CASE WHEN OLD.payment_method IS DISTINCT FROM NEW.payment_method THEN 'payment_method' END,
      CASE WHEN OLD.period IS DISTINCT FROM NEW.period THEN 'period' END
    ], NULL);

    IF cardinality(fields) = 0 THEN
      RETURN NULL;
    END IF;
  END IF;

  SELECT context.event_id INTO parent_event_id
  FROM home_intelligence_private.subscription_approval_audit_context AS context
  WHERE context.transaction_id = pg_current_xact_id_if_assigned()
    AND context.subscription_id = subject_id AND context.operation = TG_OP;

  IF parent_event_id IS NULL THEN
    IF auth.role() = 'authenticated' AND home_intelligence_private.has_active_profile() THEN
      actor := auth.uid();
    END IF;

    INSERT INTO home_intelligence_private.household_audit_events
      (action, actor_id, actor_kind, resource, record_id)
    VALUES ('subscription.' || lower(TG_OP), actor,
      CASE WHEN actor IS NULL THEN 'unknown' ELSE 'user' END, 'subscription', subject_id)
    RETURNING id INTO parent_event_id;
  END IF;

  INSERT INTO home_intelligence_private.household_audit_effects
    (event_id, ordinal, resource, record_id, operation, before_values, after_values, changed_fields)
  VALUES (parent_event_id, 1, 'subscription', subject_id, lower(TG_OP), previous_values, next_values, fields);
  RETURN NULL;
END;
$$;

CREATE FUNCTION public.clear_household_category(p_category text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_resource text;
  v_event_id uuid;
  deleted bigint;
BEGIN
  IF auth.role() IS DISTINCT FROM 'authenticated' OR NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role = 'admin' AND NOT is_system AND deleted_at IS NULL
    FOR SHARE
  ) THEN
    RAISE EXCEPTION 'Solo los administradores pueden limpiar datos del hogar' USING ERRCODE = '42501';
  END IF;
  v_resource := CASE p_category
    WHEN 'accounts' THEN 'account'
    WHEN 'transactions' THEN 'transaction'
    WHEN 'exchange_rates' THEN 'exchange_rate'
    WHEN 'subscriptions' THEN 'subscription'
  END;
  IF v_resource IS NULL THEN
    RAISE EXCEPTION 'La categoría no es válida' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1 FROM home_intelligence_private.household_audit_config
    WHERE activated_at <= statement_timestamp()
  ) THEN
    INSERT INTO home_intelligence_private.household_audit_events
      (action, actor_id, actor_kind, resource, record_id)
    VALUES ('household.clear.' || v_resource, auth.uid(), 'user', 'household_clear', gen_random_uuid())
    RETURNING id INTO v_event_id;
    INSERT INTO home_intelligence_private.financial_audit_context (transaction_id, event_id, clear_stage)
    VALUES (pg_current_xact_id(), v_event_id, true);
  END IF;

  CASE p_category
    WHEN 'accounts' THEN
      -- Account FKs detach ordinary transactions; remove linked movements before the account.
      DELETE FROM public.transactions
      WHERE NOT is_account_opening_balance AND (
        account_id IN (SELECT id FROM public.accounts WHERE created_at >= '1900-01-01')
        OR destination_account_id IN (SELECT id FROM public.accounts WHERE created_at >= '1900-01-01')
      );
      DELETE FROM public.accounts WHERE created_at >= '1900-01-01';
    WHEN 'transactions' THEN
      DELETE FROM public.transactions WHERE created_at >= '1900-01-01' AND NOT is_account_opening_balance;
    WHEN 'exchange_rates' THEN DELETE FROM public.exchange_rates WHERE created_at >= '1900-01-01';
    WHEN 'subscriptions' THEN DELETE FROM public.subscriptions WHERE created_at >= '1900-01-01';
  END CASE;
  GET DIAGNOSTICS deleted = ROW_COUNT;

  IF v_event_id IS NOT NULL THEN
    DELETE FROM home_intelligence_private.financial_audit_context
    WHERE transaction_id = pg_current_xact_id();
    INSERT INTO home_intelligence_private.household_clear_counts (event_id, resource, deleted_count)
    VALUES (v_event_id, v_resource, deleted)
    ON CONFLICT (event_id, resource) DO UPDATE SET deleted_count = excluded.deleted_count;
    INSERT INTO home_intelligence_private.household_audit_effects
      (event_id, ordinal, resource, record_id, operation, before_values)
    SELECT v_event_id, row_number() OVER (ORDER BY c.resource)::integer, c.resource, v_event_id,
      'delete', jsonb_build_object('deleted_count', c.deleted_count)
    FROM home_intelligence_private.household_clear_counts c WHERE c.event_id = v_event_id;
    DELETE FROM home_intelligence_private.household_clear_counts WHERE event_id = v_event_id;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.clear_household_category(text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.clear_household_category(text) TO authenticated;

COMMIT;
