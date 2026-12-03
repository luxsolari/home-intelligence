BEGIN;

ALTER TABLE home_intelligence_private.household_audit_events
  ADD COLUMN request_id uuid,
  ADD COLUMN requester_id uuid;

ALTER TABLE public.subscriptions ADD COLUMN request_revision uuid NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE public.pending_edits ADD COLUMN subscription_revision uuid;
ALTER TABLE public.pending_deletions ADD COLUMN subscription_revision uuid;

CREATE TABLE home_intelligence_private.subscription_approval_audit_context (
  transaction_id xid8 PRIMARY KEY,
  event_id uuid NOT NULL REFERENCES home_intelligence_private.household_audit_events(id),
  request_id uuid NOT NULL,
  request_table text NOT NULL CHECK (request_table IN ('pending_edits', 'pending_deletions')),
  resolver_id uuid NOT NULL,
  decision text NOT NULL CHECK (decision IN ('approved', 'rejected')),
  subscription_id uuid NOT NULL,
  operation text CHECK (operation IN ('UPDATE', 'DELETE'))
);

ALTER TABLE home_intelligence_private.subscription_approval_audit_context ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON home_intelligence_private.subscription_approval_audit_context
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION home_intelligence_private.assign_subscription_request_revision()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.request_revision := gen_random_uuid();
  ELSIF to_jsonb(NEW) - ARRAY['request_revision', 'updated_at', 'updated_by']
    IS DISTINCT FROM to_jsonb(OLD) - ARRAY['request_revision', 'updated_at', 'updated_by'] THEN
    NEW.request_revision := gen_random_uuid();
  ELSE
    NEW.request_revision := OLD.request_revision;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER assign_subscription_request_revision BEFORE INSERT OR UPDATE ON public.subscriptions
  FOR EACH ROW EXECUTE FUNCTION home_intelligence_private.assign_subscription_request_revision();

CREATE FUNCTION home_intelligence_private.guard_subscription_requests()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  subscription public.subscriptions;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.resource_type <> 'subscription' THEN
      RETURN NEW;
    END IF;
    IF auth.role() IS DISTINCT FROM 'authenticated' OR NOT public.can_write()
      OR NEW.requested_by IS DISTINCT FROM auth.uid() THEN
      RAISE EXCEPTION 'No tenés permiso para crear esta solicitud' USING ERRCODE = '42501';
    END IF;
    IF NEW.status IS DISTINCT FROM 'pending' OR NEW.resolved_at IS NOT NULL
      OR NEW.resolved_by IS NOT NULL OR NEW.member_notified_at IS NOT NULL THEN
      RAISE EXCEPTION 'Una solicitud nueva tiene que estar pendiente' USING ERRCODE = '22023';
    END IF;

    SELECT s.* INTO subscription
    FROM public.subscriptions AS s WHERE s.id = NEW.resource_id FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'No se encontró la suscripción' USING ERRCODE = 'P0002';
    END IF;
    NEW.subscription_revision := subscription.request_revision;
    NEW.requested_at := statement_timestamp();

    IF TG_TABLE_NAME = 'pending_edits' THEN
      PERFORM home_intelligence_private.validate_subscription_edit(NEW.proposed_data);
      SELECT jsonb_object_agg(field, to_jsonb(subscription) -> field) INTO NEW.original_data
      FROM jsonb_object_keys(NEW.proposed_data) AS fields(field);
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.resource_type <> 'subscription' AND NEW.resource_type <> 'subscription' THEN
    RETURN NEW;
  END IF;

  -- Only notification bookkeeping and the checked decision may change a request.
  IF to_jsonb(NEW) - ARRAY['status', 'resolved_at', 'resolved_by', 'member_notified_at']
    IS DISTINCT FROM to_jsonb(OLD) - ARRAY['status', 'resolved_at', 'resolved_by', 'member_notified_at'] THEN
    RAISE EXCEPTION 'No podés modificar los datos de una solicitud de suscripción' USING ERRCODE = '42501';
  END IF;

  IF (NEW.status, NEW.resolved_at, NEW.resolved_by) IS DISTINCT FROM (OLD.status, OLD.resolved_at, OLD.resolved_by)
    AND EXISTS (
      SELECT 1 FROM home_intelligence_private.household_audit_config
      WHERE activated_at <= statement_timestamp()
    )
    AND NOT EXISTS (
      SELECT 1 FROM home_intelligence_private.subscription_approval_audit_context AS context
      WHERE context.transaction_id = pg_current_xact_id_if_assigned()
        AND context.request_id = OLD.id AND context.request_table = TG_TABLE_NAME
        AND context.decision = NEW.status AND context.resolver_id = NEW.resolved_by
    ) THEN
    RAISE EXCEPTION 'Resolvé la solicitud desde Administración' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION home_intelligence_private.capture_subscription_request_submission()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  action_key text := CASE WHEN TG_TABLE_NAME = 'pending_edits'
    THEN 'subscription.edit.requested' ELSE 'subscription.delete.requested' END;
BEGIN
  IF EXISTS (
    SELECT 1 FROM home_intelligence_private.household_audit_config
    WHERE activated_at <= statement_timestamp()
  ) THEN
    INSERT INTO home_intelligence_private.household_audit_events
      (action, actor_id, actor_kind, resource, record_id, request_id, requester_id)
    VALUES (action_key, auth.uid(), 'user', 'subscription', NEW.resource_id, NEW.id, NEW.requested_by);
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER guard_subscription_requests BEFORE INSERT OR UPDATE ON public.pending_edits
  FOR EACH ROW EXECUTE FUNCTION home_intelligence_private.guard_subscription_requests();
CREATE TRIGGER guard_subscription_requests BEFORE INSERT OR UPDATE ON public.pending_deletions
  FOR EACH ROW EXECUTE FUNCTION home_intelligence_private.guard_subscription_requests();

CREATE TRIGGER capture_subscription_request_submission AFTER INSERT ON public.pending_edits
  FOR EACH ROW WHEN (NEW.resource_type = 'subscription')
  EXECUTE FUNCTION home_intelligence_private.capture_subscription_request_submission();
CREATE TRIGGER capture_subscription_request_submission AFTER INSERT ON public.pending_deletions
  FOR EACH ROW WHEN (NEW.resource_type = 'subscription')
  EXECUTE FUNCTION home_intelligence_private.capture_subscription_request_submission();

REVOKE TRUNCATE ON public.pending_edits, public.pending_deletions FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION
  home_intelligence_private.assign_subscription_request_revision(),
  home_intelligence_private.guard_subscription_requests(),
  home_intelligence_private.capture_subscription_request_submission()
FROM PUBLIC, anon, authenticated, service_role;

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

CREATE FUNCTION public.resolve_subscription_request(
  p_request_id uuid,
  p_kind text,
  p_approve boolean
)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor uuid := auth.uid();
  subscription public.subscriptions;
  subject_id uuid;
  requester uuid;
  resolver uuid;
  request_status text;
  requested_changes jsonb;
  baseline_revision uuid;
  decision text := CASE WHEN p_approve THEN 'approved' ELSE 'rejected' END;
  parent_event_id uuid;
BEGIN
  IF auth.role() IS DISTINCT FROM 'authenticated' OR NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = actor AND role = 'admin' AND deleted_at IS NULL AND NOT is_system
    FOR SHARE
  ) THEN
    RAISE EXCEPTION 'Solo los administradores pueden resolver solicitudes' USING ERRCODE = '42501';
  END IF;

  IF p_kind IS NULL OR p_kind NOT IN ('edit', 'delete') OR p_approve IS NULL THEN
    RAISE EXCEPTION 'La decisión de la solicitud no es válida' USING ERRCODE = '22023';
  END IF;

  IF p_kind = 'edit' THEN
    SELECT resource_id, requested_by, resolved_by, status, proposed_data, subscription_revision
    INTO subject_id, requester, resolver, request_status, requested_changes, baseline_revision
    FROM public.pending_edits
    WHERE id = p_request_id AND resource_type = 'subscription'
    FOR UPDATE;
  ELSE
    SELECT resource_id, requested_by, resolved_by, status, subscription_revision
    INTO subject_id, requester, resolver, request_status, baseline_revision
    FROM public.pending_deletions
    WHERE id = p_request_id AND resource_type = 'subscription'
    FOR UPDATE;
  END IF;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No se encontró la solicitud' USING ERRCODE = 'P0002';
  END IF;
  IF request_status = decision AND resolver = actor THEN
    RETURN;
  END IF;
  IF request_status IS DISTINCT FROM 'pending' THEN
    RAISE EXCEPTION 'La solicitud ya fue resuelta' USING ERRCODE = '40001';
  END IF;

  IF p_approve THEN
    SELECT s.* INTO subscription FROM public.subscriptions AS s
    WHERE s.id = subject_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'No se encontró la suscripción' USING ERRCODE = 'P0002';
    END IF;
    -- Pre-migration requests have no trusted revision and keep their existing review flow.
    IF baseline_revision IS NOT NULL AND baseline_revision <> subscription.request_revision THEN
      RAISE EXCEPTION 'La suscripción cambió desde que se creó la solicitud. Rechazala y pedí una nueva.'
        USING ERRCODE = '40001';
    END IF;
  END IF;

  IF EXISTS (
    SELECT 1 FROM home_intelligence_private.household_audit_config
    WHERE activated_at <= statement_timestamp()
  ) THEN
    INSERT INTO home_intelligence_private.household_audit_events
      (action, actor_id, actor_kind, resource, record_id, request_id, requester_id)
    VALUES ('subscription.' || p_kind || '.' || decision,
      actor, 'user', 'subscription', subject_id, p_request_id, requester)
    RETURNING id INTO parent_event_id;

    INSERT INTO home_intelligence_private.subscription_approval_audit_context
      (transaction_id, event_id, request_id, request_table, resolver_id, decision, subscription_id, operation)
    VALUES (pg_current_xact_id(), parent_event_id, p_request_id,
      CASE WHEN p_kind = 'edit' THEN 'pending_edits' ELSE 'pending_deletions' END,
      actor, decision, subject_id,
      CASE WHEN NOT p_approve THEN NULL WHEN p_kind = 'edit' THEN 'UPDATE' ELSE 'DELETE' END);
  END IF;

  IF p_approve AND p_kind = 'edit' THEN
    PERFORM home_intelligence_private.apply_subscription_edit(subscription, requested_changes);
  ELSIF p_approve THEN
    DELETE FROM public.subscriptions WHERE id = subject_id;
  END IF;

  IF p_kind = 'edit' THEN
    UPDATE public.pending_edits
    SET status = decision, resolved_by = actor, resolved_at = statement_timestamp()
    WHERE id = p_request_id;
  ELSE
    UPDATE public.pending_deletions
    SET status = decision, resolved_by = actor, resolved_at = statement_timestamp()
    WHERE id = p_request_id;
  END IF;

  IF parent_event_id IS NOT NULL THEN
    DELETE FROM home_intelligence_private.subscription_approval_audit_context
    WHERE transaction_id = pg_current_xact_id();
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.resolve_subscription_request(uuid, text, boolean)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.resolve_subscription_request(uuid, text, boolean) TO authenticated;

COMMIT;
