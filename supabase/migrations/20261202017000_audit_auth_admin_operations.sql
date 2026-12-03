BEGIN;

CREATE TABLE home_intelligence_private.auth_admin_audit_operations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid NOT NULL,
  target_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('ban', 'password_reset')),
  state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'confirmed', 'rejected', 'unknown', 'closed_unconfirmed')),
  initiated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  finished_at timestamptz
);

CREATE UNIQUE INDEX auth_admin_audit_unresolved
  ON home_intelligence_private.auth_admin_audit_operations (kind, target_id)
  WHERE state IN ('pending', 'unknown');
ALTER TABLE home_intelligence_private.auth_admin_audit_operations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON home_intelligence_private.auth_admin_audit_operations FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.begin_audited_auth_change(p_actor uuid, p_target uuid, p_kind text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  operation_id uuid;
  profile_event uuid;
  active boolean;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' OR NOT EXISTS (
    SELECT 1 FROM public.profiles WHERE id = p_actor AND role = 'admin' AND deleted_at IS NULL AND NOT is_system
    FOR SHARE
  ) OR p_target = p_actor THEN
    RAISE EXCEPTION 'No tenés permiso para realizar esta operación' USING ERRCODE = '42501';
  END IF;
  IF p_kind IS NULL OR p_kind NOT IN ('ban', 'password_reset') THEN
    RAISE EXCEPTION 'La operación no es válida' USING ERRCODE = '22023';
  END IF;
  PERFORM 1 FROM public.profiles WHERE id = p_target AND NOT is_system FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No se encontró el perfil' USING ERRCODE = 'P0002';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM home_intelligence_private.household_audit_config WHERE activated_at <= statement_timestamp()
  ) INTO active;

  IF active THEN
    INSERT INTO home_intelligence_private.auth_admin_audit_operations (actor_id, target_id, kind)
    VALUES (p_actor, p_target, p_kind)
    ON CONFLICT (kind, target_id) WHERE state IN ('pending', 'unknown') DO NOTHING
    RETURNING id INTO operation_id;
    IF operation_id IS NULL THEN
      RAISE EXCEPTION 'Ya hay una operación sin confirmar para este perfil' USING ERRCODE = '40001';
    END IF;
  END IF;

  IF p_kind = 'ban' AND EXISTS (SELECT 1 FROM public.profiles WHERE id = p_target AND deleted_at IS NULL) THEN
    IF active THEN
      INSERT INTO home_intelligence_private.household_audit_events
        (action, actor_id, actor_kind, resource, record_id, request_id)
      VALUES ('profile.deactivate', p_actor, 'user', 'profile', p_target, operation_id)
      RETURNING id INTO profile_event;
      INSERT INTO home_intelligence_private.financial_audit_context (transaction_id, event_id)
      VALUES (pg_current_xact_id(), profile_event);
    END IF;
    UPDATE public.profiles
    SET deleted_at = statement_timestamp(), deleted_by = p_actor,
      full_name = 'Miembro ' || left(p_target::text, 4), avatar_url = NULL, updated_at = statement_timestamp()
    WHERE id = p_target;
    PERFORM home_intelligence_private.finish_direct_financial_audit(profile_event);
  END IF;

  IF active THEN
    INSERT INTO home_intelligence_private.household_audit_events
      (action, actor_id, actor_kind, resource, record_id, request_id)
    VALUES ('profile.' || p_kind || '.requested', p_actor, 'user', 'profile', p_target, operation_id);
  END IF;
  RETURN operation_id;
END;
$$;

CREATE FUNCTION public.finish_audited_auth_change(p_actor uuid, p_operation uuid, p_outcome text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  operation home_intelligence_private.auth_admin_audit_operations;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'No tenés permiso para registrar este resultado' USING ERRCODE = '42501';
  END IF;
  IF p_outcome IS NULL OR p_outcome NOT IN ('confirmed', 'rejected', 'unknown') THEN
    RAISE EXCEPTION 'El resultado no es válido' USING ERRCODE = '22023';
  END IF;

  SELECT o.* INTO operation FROM home_intelligence_private.auth_admin_audit_operations o
  WHERE o.id = p_operation AND o.actor_id = p_actor FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No se encontró la operación' USING ERRCODE = 'P0002';
  END IF;
  IF operation.state = p_outcome THEN
    RETURN;
  END IF;
  IF operation.state <> 'pending' THEN
    RAISE EXCEPTION 'La operación ya tiene un resultado registrado' USING ERRCODE = '40001';
  END IF;
  UPDATE home_intelligence_private.auth_admin_audit_operations
  SET state = p_outcome, finished_at = statement_timestamp() WHERE id = p_operation;
  INSERT INTO home_intelligence_private.household_audit_events
    (action, actor_id, actor_kind, resource, record_id, request_id)
  VALUES ('profile.' || operation.kind || '.' || p_outcome, operation.actor_id,
    'user', 'profile', operation.target_id, operation.id);
END;
$$;

REVOKE ALL ON FUNCTION public.begin_audited_auth_change(uuid, uuid, text),
  public.finish_audited_auth_change(uuid, uuid, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.begin_audited_auth_change(uuid, uuid, text),
  public.finish_audited_auth_change(uuid, uuid, text) TO service_role;

-- Operator-only recovery after establishing the original request is no longer in flight.
CREATE FUNCTION home_intelligence_private.close_unconfirmed_auth_change(p_operation uuid, p_reviewer uuid)
RETURNS void
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  operation home_intelligence_private.auth_admin_audit_operations;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles WHERE id = p_reviewer AND role = 'admin' AND NOT is_system AND deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'El revisor no es un administrador activo' USING ERRCODE = '42501';
  END IF;
  UPDATE home_intelligence_private.auth_admin_audit_operations
  SET state = 'closed_unconfirmed', finished_at = statement_timestamp()
  WHERE id = p_operation AND state IN ('pending', 'unknown')
  RETURNING * INTO operation;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No se encontró una operación sin confirmar' USING ERRCODE = 'P0002';
  END IF;
  INSERT INTO home_intelligence_private.household_audit_events
    (action, actor_id, actor_kind, resource, record_id, request_id)
  VALUES ('profile.' || operation.kind || '.closed_unconfirmed', p_reviewer,
    'user', 'profile', operation.target_id, operation.id);
END;
$$;

REVOKE ALL ON FUNCTION home_intelligence_private.close_unconfirmed_auth_change(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;

COMMIT;
