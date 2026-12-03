BEGIN;

CREATE FUNCTION home_intelligence_private.capture_admin_audit()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
SET timezone = 'UTC'
AS $$
DECLARE
  previous_row jsonb;
  next_row jsonb;
  before_fields jsonb;
  after_fields jsonb;
  fields text[];
  changed_fields text[] := '{}';
  data_id uuid;
  actor uuid;
  resource_key text;
  action_key text;
  audit_id uuid;
  ordinal_to_write integer := 1;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM home_intelligence_private.household_audit_config WHERE activated_at <= statement_timestamp()
  ) THEN
    RETURN NULL;
  END IF;
  IF TG_OP <> 'INSERT' THEN previous_row := to_jsonb(OLD); data_id := OLD.id; END IF;
  IF TG_OP <> 'DELETE' THEN next_row := to_jsonb(NEW); data_id := NEW.id; END IF;

  CASE TG_TABLE_NAME
    WHEN 'profiles' THEN
      resource_key := 'profile';
      fields := ARRAY['role', 'deleted_at'];
      IF coalesce(next_row, previous_row) -> 'is_system' = 'true'::jsonb THEN RETURN NULL; END IF;
    WHEN 'member_permissions' THEN
      resource_key := 'permission';
      fields := ARRAY['user_id', 'resource_type', 'edit_mode', 'others_member_edit_mode', 'others_admin_edit_mode'];
    WHEN 'settings' THEN
      -- Credentialless provider jobs write settings too; keep their bookkeeping out of the log.
      IF auth.role() IS DISTINCT FROM 'authenticated' THEN RETURN NULL; END IF;
      resource_key := 'setting';
      fields := '{}';
    WHEN 'invites' THEN
      resource_key := 'invite';
      fields := ARRAY['role', 'expires_at', 'redeemed_at', 'redeemed_by', 'revoked_at'];
    ELSE RAISE EXCEPTION 'Unsupported audit resource: %', TG_TABLE_NAME;
  END CASE;

  action_key := resource_key || '.' || lower(TG_OP);
  IF TG_OP = 'UPDATE' THEN
    IF resource_key = 'profile' AND next_row ->> 'deleted_at' IS NOT NULL
      AND previous_row ->> 'deleted_at' IS NULL THEN
      action_key := 'profile.deactivate';
    ELSIF resource_key = 'invite' AND next_row ->> 'redeemed_by' IS NOT NULL
      AND previous_row ->> 'redeemed_by' IS NULL THEN
      action_key := 'invite.redeem';
    ELSIF resource_key = 'invite' AND next_row ->> 'revoked_at' IS NOT NULL
      AND previous_row ->> 'revoked_at' IS NULL THEN
      action_key := 'invite.revoke';
    ELSIF resource_key = 'invite' AND previous_row ->> 'redeemed_at' IS NULL
      AND next_row ->> 'redeemed_at' IS NOT NULL THEN
      action_key := 'invite.claimed';
    ELSIF resource_key = 'invite' AND previous_row ->> 'redeemed_at' IS NOT NULL
      AND next_row ->> 'redeemed_at' IS NULL THEN
      action_key := 'invite.claim_released';
    END IF;
  END IF;

  before_fields := home_intelligence_private.ledger_audit_values(previous_row, fields, '{}');
  after_fields := home_intelligence_private.ledger_audit_values(next_row, fields, '{}');

  IF resource_key = 'setting' THEN
    -- Only recognized keys are retained and no setting values enter the audit store.
    IF previous_row ->> 'key' IN (
      'household_name', 'user_timezone', 'large_amount_multiplier', 'large_amount_window_months', 'projection_model'
    ) THEN
      before_fields := jsonb_build_object('key', previous_row -> 'key');
    END IF;
    IF next_row ->> 'key' IN (
      'household_name', 'user_timezone', 'large_amount_multiplier', 'large_amount_window_months', 'projection_model'
    ) THEN
      after_fields := jsonb_build_object('key', next_row -> 'key');
    END IF;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    SELECT coalesce(jsonb_object_agg(field.key, before_fields -> field.key), '{}'),
      coalesce(jsonb_object_agg(field.key, field.value), '{}')
    INTO before_fields, after_fields
    FROM jsonb_each(after_fields) AS field
    WHERE field.value IS DISTINCT FROM before_fields -> field.key;

    SELECT ARRAY(
      SELECT key FROM jsonb_object_keys(after_fields) AS keys(key)
      UNION
      SELECT 'value' WHERE resource_key = 'setting' AND previous_row -> 'value' IS DISTINCT FROM next_row -> 'value'
      UNION
      SELECT 'key' WHERE resource_key = 'setting' AND previous_row -> 'key' IS DISTINCT FROM next_row -> 'key'
      ORDER BY 1
    ) INTO changed_fields;

    IF cardinality(changed_fields) = 0 THEN RETURN NULL; END IF;
  END IF;

  SELECT c.event_id INTO audit_id FROM home_intelligence_private.financial_audit_context AS c
  WHERE c.transaction_id = pg_current_xact_id_if_assigned();
  IF audit_id IS NULL THEN
    IF auth.role() = 'authenticated' AND home_intelligence_private.has_active_profile() THEN
      actor := auth.uid();
    END IF;
    INSERT INTO home_intelligence_private.household_audit_events
      (action, actor_id, actor_kind, resource, record_id)
    VALUES (action_key, actor, CASE WHEN actor IS NULL THEN 'unknown' ELSE 'user' END, resource_key, data_id)
    RETURNING id INTO audit_id;
  ELSE
    SELECT coalesce(max(f.ordinal), 0) + 1 INTO ordinal_to_write
    FROM home_intelligence_private.household_audit_effects AS f WHERE f.event_id = audit_id;
  END IF;
  INSERT INTO home_intelligence_private.household_audit_effects
    (event_id, ordinal, resource, record_id, operation, before_values, after_values, changed_fields)
  VALUES (audit_id, ordinal_to_write, resource_key, data_id, lower(TG_OP), before_fields, after_fields, changed_fields);
  RETURN NULL;
END;
$$;

CREATE TRIGGER capture_admin_audit AFTER INSERT OR UPDATE OR DELETE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION home_intelligence_private.capture_admin_audit();
CREATE TRIGGER capture_admin_audit AFTER INSERT OR UPDATE OR DELETE ON public.member_permissions
  FOR EACH ROW EXECUTE FUNCTION home_intelligence_private.capture_admin_audit();
CREATE TRIGGER capture_admin_audit AFTER INSERT OR UPDATE OR DELETE ON public.settings
  FOR EACH ROW EXECUTE FUNCTION home_intelligence_private.capture_admin_audit();
CREATE TRIGGER capture_admin_audit AFTER INSERT OR UPDATE OR DELETE ON public.invites
  FOR EACH ROW EXECUTE FUNCTION home_intelligence_private.capture_admin_audit();

CREATE FUNCTION public.set_audited_profile_role(p_actor uuid, p_target uuid, p_role text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  audit_id uuid;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' OR NOT EXISTS (
    SELECT 1 FROM public.profiles WHERE id = p_actor AND role = 'admin' AND deleted_at IS NULL AND NOT is_system
    FOR SHARE
  ) THEN
    RAISE EXCEPTION 'Solo los administradores pueden cambiar roles' USING ERRCODE = '42501';
  END IF;
  IF p_role IS NULL OR p_role NOT IN ('admin', 'member', 'viewer') THEN
    RAISE EXCEPTION 'El rol no es válido' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1 FROM home_intelligence_private.household_audit_config WHERE activated_at <= statement_timestamp()
  ) THEN
    INSERT INTO home_intelligence_private.household_audit_events
      (action, actor_id, actor_kind, resource, record_id)
    VALUES ('profile.role.change', p_actor, 'user', 'profile', p_target)
    RETURNING id INTO audit_id;
    INSERT INTO home_intelligence_private.financial_audit_context (transaction_id, event_id)
    VALUES (pg_current_xact_id(), audit_id);
  END IF;
  UPDATE public.profiles SET role = p_role, updated_at = statement_timestamp()
  WHERE id = p_target AND NOT is_system;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No se encontró el perfil' USING ERRCODE = 'P0002';
  END IF;
  PERFORM home_intelligence_private.finish_direct_financial_audit(audit_id);
END;
$$;

REVOKE TRUNCATE ON public.profiles, public.member_permissions, public.settings, public.invites
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION
  home_intelligence_private.capture_admin_audit(),
  public.set_audited_profile_role(uuid, uuid, text)
FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_audited_profile_role(uuid, uuid, text) TO service_role;

COMMIT;
