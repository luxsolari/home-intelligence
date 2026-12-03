BEGIN;

ALTER TABLE public.pending_edits ADD COLUMN ledger_baseline text;
ALTER TABLE public.pending_deletions ADD COLUMN ledger_baseline text;

ALTER TABLE home_intelligence_private.financial_audit_context
  ADD COLUMN decision_request_id uuid,
  ADD COLUMN decision_request_table text,
  ADD COLUMN decision_status text,
  ADD COLUMN decision_resolver uuid;

CREATE FUNCTION home_intelligence_private.ledger_request_subject(
  p_resource text, p_record_id uuid, p_for_approval boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  subject_table regclass := CASE p_resource
    WHEN 'transaction' THEN 'public.transactions'::regclass
    WHEN 'account' THEN 'public.accounts'::regclass
    WHEN 'category' THEN 'public.categories'::regclass
    WHEN 'asset' THEN 'public.assets'::regclass
    WHEN 'dual_investment' THEN 'public.dual_investments'::regclass
    WHEN 'investment_movement' THEN 'public.investment_movements'::regclass
  END;
  subject jsonb;
BEGIN
  IF subject_table IS NULL THEN
    RAISE EXCEPTION 'Tipo de recurso no soportado' USING ERRCODE = '22023';
  END IF;
  EXECUTE format('SELECT to_jsonb(s) FROM %s s WHERE id = $1 %s',
    subject_table, CASE WHEN p_for_approval THEN 'FOR UPDATE' ELSE 'FOR SHARE' END)
  INTO subject USING p_record_id;
  IF subject IS NULL THEN
    RAISE EXCEPTION 'No se encontró el registro de la solicitud' USING ERRCODE = 'P0002';
  END IF;
  RETURN subject;
END;
$$;

CREATE FUNCTION home_intelligence_private.ledger_request_fingerprint(p_subject jsonb)
RETURNS text
LANGUAGE sql IMMUTABLE STRICT
SET search_path = ''
AS $$
  SELECT encode(sha256(convert_to((p_subject - ARRAY['updated_at', 'updated_by'])::text, 'UTF8')), 'hex');
$$;

CREATE FUNCTION home_intelligence_private.validate_ledger_edit(p_resource text, p_changes jsonb)
RETURNS void
LANGUAGE plpgsql IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  fields text[] := CASE p_resource
    WHEN 'transaction' THEN ARRAY[
      'category_id', 'description', 'amount_ars', 'amount_usd_oficial', 'amount_usd_crypto',
      'transaction_type', 'is_balance_deducting', 'transfer_direction', 'transaction_date',
      'transaction_occurred_at', 'month', 'year', 'notes', 'account_id', 'destination_account_id',
      'updated_by', 'updated_at'
    ]
    WHEN 'account' THEN ARRAY[
      'name', 'type', 'currency', 'initial_balance', 'initial_balance_date', 'impacts_balance',
      'color', 'icon', 'is_active', 'notes', 'updated_by', 'updated_at'
    ]
  END;
BEGIN
  IF fields IS NULL OR jsonb_typeof(p_changes) IS DISTINCT FROM 'object'
    OR p_changes = '{}'::jsonb OR p_changes - fields <> '{}'::jsonb THEN
    RAISE EXCEPTION 'La solicitud incluye campos que no se pueden modificar' USING ERRCODE = '22023';
  END IF;
END;
$$;

CREATE FUNCTION home_intelligence_private.guard_ledger_requests()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
SET timezone = 'UTC'
AS $$
DECLARE
  covered text[] := ARRAY['transaction', 'account', 'category', 'asset', 'dual_investment', 'investment_movement'];
  subject jsonb;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT NEW.resource_type = ANY(covered) THEN
      RETURN NEW;
    END IF;
    IF auth.role() IS DISTINCT FROM 'authenticated' OR NOT public.can_write()
      OR auth.uid() IS DISTINCT FROM NEW.requested_by THEN
      RAISE EXCEPTION 'No tenés permiso para crear esta solicitud' USING ERRCODE = '42501';
    END IF;
    IF NEW.status IS DISTINCT FROM 'pending' OR NEW.resolved_at IS NOT NULL
      OR NEW.resolved_by IS NOT NULL OR NEW.member_notified_at IS NOT NULL THEN
      RAISE EXCEPTION 'Una solicitud nueva tiene que estar pendiente' USING ERRCODE = '22023';
    END IF;
    subject := home_intelligence_private.ledger_request_subject(NEW.resource_type, NEW.resource_id, false);
    NEW.ledger_baseline := home_intelligence_private.ledger_request_fingerprint(subject);
    NEW.requested_at := statement_timestamp();
    IF NEW.resource_type = 'investment_movement' THEN
      IF jsonb_typeof(NEW.proposed_data) IS DISTINCT FROM 'object' THEN
        RAISE EXCEPTION 'La corrección no es válida' USING ERRCODE = '22023';
      END IF;
    ELSIF TG_TABLE_NAME = 'pending_edits' THEN
      PERFORM home_intelligence_private.validate_ledger_edit(NEW.resource_type, NEW.proposed_data);
      SELECT jsonb_object_agg(field, subject -> field) INTO NEW.original_data
      FROM jsonb_object_keys(NEW.proposed_data) AS fields(field);
    END IF;
    RETURN NEW;
  END IF;

  IF NOT (OLD.resource_type = ANY(covered) OR NEW.resource_type = ANY(covered)) THEN
    RETURN NEW;
  END IF;
  IF to_jsonb(NEW) - ARRAY['status', 'resolved_at', 'resolved_by', 'member_notified_at']
    IS DISTINCT FROM to_jsonb(OLD) - ARRAY['status', 'resolved_at', 'resolved_by', 'member_notified_at'] THEN
    RAISE EXCEPTION 'No podés modificar los datos de esta solicitud' USING ERRCODE = '42501';
  END IF;
  IF (NEW.status, NEW.resolved_at, NEW.resolved_by) IS DISTINCT FROM (OLD.status, OLD.resolved_at, OLD.resolved_by)
    AND EXISTS (
      SELECT 1 FROM home_intelligence_private.household_audit_config WHERE activated_at <= statement_timestamp()
    )
    AND NOT EXISTS (
      SELECT 1 FROM home_intelligence_private.financial_audit_context AS context
      WHERE context.transaction_id = pg_current_xact_id_if_assigned()
        AND context.decision_request_id = OLD.id AND context.decision_request_table = TG_TABLE_NAME
        AND context.decision_status = NEW.status AND context.decision_resolver = NEW.resolved_by
    ) THEN
    RAISE EXCEPTION 'Resolvé la solicitud desde Administración' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION home_intelligence_private.capture_ledger_request_submission()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM home_intelligence_private.household_audit_config WHERE activated_at <= statement_timestamp()
  ) THEN
    INSERT INTO home_intelligence_private.household_audit_events
      (action, actor_id, actor_kind, resource, record_id, request_id, requester_id)
    VALUES (NEW.resource_type || CASE WHEN TG_TABLE_NAME = 'pending_edits'
      THEN '.edit.requested' ELSE '.delete.requested' END,
      auth.uid(), 'user', NEW.resource_type, NEW.resource_id, NEW.id, NEW.requested_by);
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER guard_ledger_requests BEFORE INSERT OR UPDATE ON public.pending_edits
  FOR EACH ROW EXECUTE FUNCTION home_intelligence_private.guard_ledger_requests();
CREATE TRIGGER guard_ledger_requests BEFORE INSERT OR UPDATE ON public.pending_deletions
  FOR EACH ROW EXECUTE FUNCTION home_intelligence_private.guard_ledger_requests();

CREATE TRIGGER capture_ledger_request_submission AFTER INSERT ON public.pending_edits
  FOR EACH ROW WHEN (NEW.resource_type IN ('transaction', 'account', 'investment_movement'))
  EXECUTE FUNCTION home_intelligence_private.capture_ledger_request_submission();
CREATE TRIGGER capture_ledger_request_submission AFTER INSERT ON public.pending_deletions
  FOR EACH ROW WHEN (NEW.resource_type IN ('transaction', 'account', 'category', 'asset', 'dual_investment'))
  EXECUTE FUNCTION home_intelligence_private.capture_ledger_request_submission();

CREATE FUNCTION home_intelligence_private.apply_ledger_edit(
  p_resource text, p_subject jsonb, p_changes jsonb, p_attributed_owner uuid
)
RETURNS void
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  values_to_apply jsonb;
  transaction_data public.transactions;
  account_data public.accounts;
BEGIN
  PERFORM home_intelligence_private.validate_ledger_edit(p_resource, p_changes);
  values_to_apply := p_subject || p_changes;
  IF p_changes ? 'updated_by' THEN
    values_to_apply := values_to_apply || jsonb_build_object('updated_by', p_attributed_owner);
  END IF;

  IF p_resource = 'transaction' THEN
    transaction_data := jsonb_populate_record(NULL::public.transactions, values_to_apply);
    UPDATE public.transactions SET category_id = transaction_data.category_id, description = transaction_data.description,
      amount_ars = transaction_data.amount_ars, amount_usd_oficial = transaction_data.amount_usd_oficial,
      amount_usd_crypto = transaction_data.amount_usd_crypto, transaction_type = transaction_data.transaction_type,
      is_balance_deducting = transaction_data.is_balance_deducting, transfer_direction = transaction_data.transfer_direction,
      transaction_date = transaction_data.transaction_date, transaction_occurred_at = transaction_data.transaction_occurred_at,
      month = transaction_data.month, year = transaction_data.year, notes = transaction_data.notes,
      account_id = transaction_data.account_id, destination_account_id = transaction_data.destination_account_id,
      updated_by = transaction_data.updated_by, updated_at = statement_timestamp()
    WHERE id = transaction_data.id;
  ELSE
    account_data := jsonb_populate_record(NULL::public.accounts, values_to_apply);
    UPDATE public.accounts SET name = account_data.name, type = account_data.type, currency = account_data.currency,
      initial_balance = account_data.initial_balance, initial_balance_date = account_data.initial_balance_date,
      impacts_balance = account_data.impacts_balance, color = account_data.color, icon = account_data.icon,
      is_active = account_data.is_active, notes = account_data.notes,
      updated_by = account_data.updated_by, updated_at = statement_timestamp()
    WHERE id = account_data.id;
  END IF;
END;
$$;

CREATE FUNCTION home_intelligence_private.apply_ledger_deletion(p_resource text, p_record_id uuid, p_subject jsonb)
RETURNS void
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  CASE p_resource
    WHEN 'transaction' THEN DELETE FROM public.transactions WHERE id = p_record_id;
    WHEN 'account' THEN
      IF p_subject ->> 'type' = 'investment' THEN
        PERFORM public.delete_investment_account(p_record_id);
      ELSE
        DELETE FROM public.accounts WHERE id = p_record_id;
      END IF;
    WHEN 'category' THEN
      IF (p_subject ->> 'is_system')::boolean THEN
        RAISE EXCEPTION 'Las categorías internas del sistema no se pueden eliminar' USING ERRCODE = '42501';
      END IF;
      DELETE FROM public.categories WHERE id = p_record_id;
    WHEN 'asset' THEN
      IF EXISTS (
        SELECT 1 FROM public.dual_investments WHERE source_asset_id = p_record_id OR settled_asset_id = p_record_id
      ) THEN
        RAISE EXCEPTION 'No se puede eliminar: el activo está vinculado a una inversión dual';
      END IF;
      PERFORM public.delete_investment_asset(p_record_id);
    WHEN 'dual_investment' THEN
      IF EXISTS (SELECT 1 FROM public.dual_investments WHERE rolled_from_id = p_record_id) THEN
        RAISE EXCEPTION 'Este contrato tiene un ciclo posterior; eliminá ese primero';
      END IF;
      PERFORM public.delete_dual_investment(p_record_id);
    ELSE RAISE EXCEPTION 'Tipo de recurso no soportado' USING ERRCODE = '22023';
  END CASE;
END;
$$;

CREATE FUNCTION public.resolve_ledger_request(p_request_id uuid, p_kind text, p_approve boolean)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
SET timezone = 'UTC'
AS $$
DECLARE
  actor uuid := auth.uid();
  decision text := CASE WHEN p_approve THEN 'approved' ELSE 'rejected' END;
  resource_name text;
  subject_id uuid;
  requester uuid;
  resolver uuid;
  request_status text;
  requested_changes jsonb;
  baseline text;
  subject jsonb;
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
    SELECT resource_type, resource_id, requested_by, resolved_by, status, proposed_data, ledger_baseline
    INTO resource_name, subject_id, requester, resolver, request_status, requested_changes, baseline
    FROM public.pending_edits WHERE id = p_request_id
      AND (resource_type IN ('transaction', 'account') OR (NOT p_approve AND resource_type = 'investment_movement'))
    FOR UPDATE;
  ELSE
    SELECT resource_type, resource_id, requested_by, resolved_by, status, ledger_baseline
    INTO resource_name, subject_id, requester, resolver, request_status, baseline
    FROM public.pending_deletions WHERE id = p_request_id
      AND resource_type IN ('transaction', 'account', 'category', 'asset', 'dual_investment') FOR UPDATE;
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
    subject := home_intelligence_private.ledger_request_subject(resource_name, subject_id, true);
    IF baseline IS NOT NULL AND baseline <> home_intelligence_private.ledger_request_fingerprint(subject) THEN
      RAISE EXCEPTION 'El registro cambió desde que se creó la solicitud. Rechazala y pedí una nueva.'
        USING ERRCODE = '40001';
    END IF;
    IF resource_name = 'transaction' AND (subject ->> 'is_account_opening_balance')::boolean THEN
      RAISE EXCEPTION 'La conciliación inicial se administra desde la cuenta' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF EXISTS (
    SELECT 1 FROM home_intelligence_private.household_audit_config WHERE activated_at <= statement_timestamp()
  ) THEN
    INSERT INTO home_intelligence_private.household_audit_events
      (action, actor_id, actor_kind, resource, record_id, request_id, requester_id)
    VALUES (resource_name || '.' || p_kind || '.' || decision, actor, 'user',
      resource_name, subject_id, p_request_id, requester)
    RETURNING id INTO parent_event_id;
    INSERT INTO home_intelligence_private.financial_audit_context
      (transaction_id, event_id, decision_request_id, decision_request_table, decision_status, decision_resolver)
    VALUES (pg_current_xact_id(), parent_event_id, p_request_id,
      CASE WHEN p_kind = 'edit' THEN 'pending_edits' ELSE 'pending_deletions' END, decision, actor);
  END IF;

  IF p_approve AND p_kind = 'edit' THEN
    PERFORM home_intelligence_private.apply_ledger_edit(resource_name, subject, requested_changes, requester);
  ELSIF p_approve THEN
    PERFORM home_intelligence_private.apply_ledger_deletion(resource_name, subject_id, subject);
  END IF;

  IF p_kind = 'edit' THEN
    UPDATE public.pending_edits SET status = decision, resolved_by = actor, resolved_at = statement_timestamp()
    WHERE id = p_request_id;
  ELSE
    UPDATE public.pending_deletions SET status = decision, resolved_by = actor, resolved_at = statement_timestamp()
    WHERE id = p_request_id;
  END IF;
  IF parent_event_id IS NOT NULL THEN
    DELETE FROM home_intelligence_private.financial_audit_context WHERE transaction_id = pg_current_xact_id();
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION
  home_intelligence_private.ledger_request_subject(text, uuid, boolean),
  home_intelligence_private.ledger_request_fingerprint(jsonb),
  home_intelligence_private.validate_ledger_edit(text, jsonb),
  home_intelligence_private.guard_ledger_requests(),
  home_intelligence_private.capture_ledger_request_submission(),
  home_intelligence_private.apply_ledger_edit(text, jsonb, jsonb, uuid),
  home_intelligence_private.apply_ledger_deletion(text, uuid, jsonb),
  public.resolve_ledger_request(uuid, text, boolean)
FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.resolve_ledger_request(uuid, text, boolean) TO authenticated;

-- This entry point retains application validation on existing cross-owner paths.
CREATE FUNCTION public.apply_authorized_member_ledger_change(
  p_actor uuid, p_resource text, p_action text, p_record_id uuid, p_expected_owner uuid,
  p_changes jsonb DEFAULT NULL, p_expected_updated_at timestamptz DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
SET timezone = 'UTC'
AS $$
DECLARE
  subject jsonb;
  owner_id uuid;
  mode text;
  audit_id uuid;
  result jsonb;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' OR NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = p_actor AND role = 'member' AND deleted_at IS NULL AND NOT is_system FOR SHARE
  ) THEN
    RAISE EXCEPTION 'No tenés permiso para modificar este registro' USING ERRCODE = '42501';
  END IF;
  IF ((p_resource = 'transaction' AND p_action = 'update')
    OR (p_resource = 'account' AND p_action IN ('update', 'delete'))
    OR (p_resource = 'category' AND p_action = 'delete')) IS NOT TRUE THEN
    RAISE EXCEPTION 'Tipo de operación no soportado' USING ERRCODE = '22023';
  END IF;

  subject := home_intelligence_private.ledger_request_subject(p_resource, p_record_id, true);
  owner_id := (subject ->> 'created_by')::uuid;
  IF owner_id IS DISTINCT FROM p_expected_owner OR (p_expected_updated_at IS NOT NULL
    AND (subject ->> 'updated_at')::timestamptz IS DISTINCT FROM p_expected_updated_at) THEN
    RAISE EXCEPTION 'El registro cambió. Actualizá la página y reintentá.' USING ERRCODE = '40001';
  END IF;

  IF p_resource = 'category' THEN
    IF owner_id IS DISTINCT FROM p_actor OR (subject ->> 'is_system')::boolean THEN
      RAISE EXCEPTION 'No tenés permiso para eliminar esta categoría' USING ERRCODE = '42501';
    END IF;
    IF EXISTS (SELECT 1 FROM public.transactions WHERE category_id = p_record_id) THEN
      RAISE EXCEPTION 'La categoría tiene transacciones asociadas. Eliminalas o reasignalas primero.';
    END IF;
    SELECT p.edit_mode INTO mode FROM public.member_permissions p
    WHERE p.resource_type = 'category' AND (p.user_id = p_actor OR p.user_id IS NULL)
    ORDER BY p.user_id NULLS LAST LIMIT 1 FOR SHARE;
    mode := coalesce(mode, 'allow');
  ELSE
    IF owner_id = p_actor OR EXISTS (
      SELECT 1 FROM public.profiles WHERE id = owner_id AND role = 'admin' FOR SHARE
    ) OR (p_resource = 'transaction' AND (subject ->> 'is_account_opening_balance')::boolean) THEN
      RAISE EXCEPTION 'No tenés permiso para modificar este registro' USING ERRCODE = '42501';
    END IF;
    SELECT p.others_member_edit_mode INTO mode FROM public.member_permissions p
    WHERE p.resource_type = p_resource AND (p.user_id = p_actor OR p.user_id IS NULL)
    ORDER BY p.user_id NULLS LAST LIMIT 1 FOR SHARE;
  END IF;
  IF mode IS DISTINCT FROM 'allow' THEN
    RAISE EXCEPTION 'No tenés permiso para modificar este registro' USING ERRCODE = '42501';
  END IF;

  IF EXISTS (
    SELECT 1 FROM home_intelligence_private.household_audit_config WHERE activated_at <= statement_timestamp()
  ) THEN
    INSERT INTO home_intelligence_private.household_audit_events
      (action, actor_id, actor_kind, resource, record_id)
    VALUES (p_resource || '.' || p_action, p_actor, 'user', p_resource, p_record_id)
    RETURNING id INTO audit_id;
    INSERT INTO home_intelligence_private.financial_audit_context (transaction_id, event_id)
    VALUES (pg_current_xact_id(), audit_id);
  END IF;

  IF p_action = 'update' THEN
    PERFORM home_intelligence_private.apply_ledger_edit(p_resource, subject, p_changes, p_actor);
    IF p_resource = 'account' THEN
      SELECT to_jsonb(a) INTO result FROM public.accounts AS a WHERE a.id = p_record_id;
    ELSE
      result := jsonb_build_object('id', p_record_id);
    END IF;
  ELSIF p_resource = 'account' THEN
    DELETE FROM public.accounts WHERE id = p_record_id;
  ELSE
    DELETE FROM public.categories WHERE id = p_record_id;
  END IF;

  IF audit_id IS NOT NULL THEN
    DELETE FROM home_intelligence_private.financial_audit_context WHERE transaction_id = pg_current_xact_id();
    DELETE FROM home_intelligence_private.household_audit_events AS e
    WHERE e.id = audit_id AND NOT EXISTS (
      SELECT 1 FROM home_intelligence_private.household_audit_effects f WHERE f.event_id = e.id
    );
  END IF;
  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.apply_authorized_member_ledger_change(uuid, text, text, uuid, uuid, jsonb, timestamptz)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.apply_authorized_member_ledger_change(uuid, text, text, uuid, uuid, jsonb, timestamptz)
  TO service_role;

COMMIT;
