BEGIN;

CREATE INDEX household_audit_effects_subject_idx
  ON home_intelligence_private.household_audit_effects (record_id, resource, event_id);
CREATE INDEX household_audit_effects_resource_idx
  ON home_intelligence_private.household_audit_effects (resource, event_id);

CREATE FUNCTION home_intelligence_private.assert_household_audit_reader()
RETURNS void
LANGUAGE plpgsql STABLE
SET search_path = ''
AS $$
BEGIN
  IF auth.role() IS DISTINCT FROM 'authenticated' OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'No tenés acceso a la auditoría' USING ERRCODE = '42501';
  END IF;
END;
$$;

CREATE FUNCTION home_intelligence_private.household_audit_event_summary(
  e home_intelligence_private.household_audit_events
)
RETURNS jsonb
LANGUAGE sql STABLE
SET search_path = ''
AS $$
  SELECT to_jsonb(e) || jsonb_build_object(
    'actor_name', (
      SELECT full_name FROM public.profiles WHERE id = e.actor_id AND deleted_at IS NULL AND NOT is_system
    ),
    'requester_name', (
      SELECT full_name FROM public.profiles WHERE id = e.requester_id AND deleted_at IS NULL AND NOT is_system
    ),
    'auth_outcome', (
      SELECT CASE WHEN o.state = 'pending' AND o.initiated_at < statement_timestamp() - interval '5 minutes'
        THEN 'unknown' ELSE o.state END
      FROM home_intelligence_private.auth_admin_audit_operations o
      WHERE e.action IN ('profile.ban.requested', 'profile.password_reset.requested') AND o.id = e.request_id
    )
  );
$$;

CREATE FUNCTION public.get_household_audit_coverage()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  active_since timestamptz;
BEGIN
  PERFORM home_intelligence_private.assert_household_audit_reader();
  SELECT activated_at INTO active_since FROM home_intelligence_private.household_audit_config;
  IF active_since IS NULL OR active_since > statement_timestamp() THEN
    RETURN NULL;
  END IF;
  RETURN jsonb_build_object(
    'activated_at', active_since,
    'visible_since', greatest(active_since, home_intelligence_private.household_audit_cutoff())
  );
END;
$$;

CREATE FUNCTION public.search_household_audit_events(
  p_from timestamptz DEFAULT NULL,
  p_until timestamptz DEFAULT NULL,
  p_actor uuid DEFAULT NULL,
  p_unattributed boolean DEFAULT false,
  p_action text DEFAULT NULL,
  p_resource text DEFAULT NULL,
  p_record uuid DEFAULT NULL,
  p_before_at timestamptz DEFAULT NULL,
  p_before_id uuid DEFAULT NULL,
  p_limit integer DEFAULT 50
)
RETURNS SETOF jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM home_intelligence_private.assert_household_audit_reader();
  IF (p_before_at IS NULL) <> (p_before_id IS NULL)
    OR (p_from IS NOT NULL AND p_until IS NOT NULL AND p_from >= p_until)
    OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'Los filtros de auditoría no son válidos' USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
    SELECT home_intelligence_private.household_audit_event_summary(e)
    FROM home_intelligence_private.household_audit_events e
    WHERE e.occurred_at >= greatest(p_from, home_intelligence_private.household_audit_cutoff())
      AND (p_until IS NULL OR e.occurred_at < p_until)
      AND (p_actor IS NULL OR p_actor = e.actor_id)
      AND (NOT coalesce(p_unattributed, false) OR e.actor_kind = 'unknown')
      AND (p_action IS NULL OR p_action = e.action)
      AND (p_before_at IS NULL OR (e.occurred_at, e.id) < (p_before_at, p_before_id))
      AND (
        ((p_resource IS NULL OR p_resource = e.resource) AND (p_record IS NULL OR p_record = e.record_id))
        OR EXISTS (
          SELECT 1 FROM home_intelligence_private.household_audit_effects f WHERE f.event_id = e.id
            AND (p_resource IS NULL OR p_resource = f.resource)
            AND (p_record IS NULL OR p_record = f.record_id)
        )
      )
    ORDER BY e.occurred_at DESC, e.id DESC
    LIMIT p_limit;
END;
$$;

CREATE FUNCTION public.get_household_audit_event(
  p_event uuid, p_after integer DEFAULT 0, p_limit integer DEFAULT 50
)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  audit_entry jsonb;
  details jsonb;
BEGIN
  PERFORM home_intelligence_private.assert_household_audit_reader();
  IF p_after IS NULL OR p_after < 0 OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'La página de auditoría no es válida' USING ERRCODE = '22023';
  END IF;
  SELECT home_intelligence_private.household_audit_event_summary(e) INTO audit_entry
  FROM home_intelligence_private.household_audit_events e
  WHERE e.id = p_event AND e.occurred_at >= home_intelligence_private.household_audit_cutoff();
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT coalesce(jsonb_agg(f ORDER BY f.ordinal), '[]'::jsonb) INTO details
  FROM (
    SELECT f.ordinal, f.resource, f.record_id, f.operation, f.before_values, f.after_values, f.changed_fields
    FROM home_intelligence_private.household_audit_effects f
    WHERE f.event_id = p_event AND f.ordinal > p_after
    ORDER BY f.ordinal
    LIMIT p_limit
  ) f;
  RETURN jsonb_build_object('event', audit_entry, 'effects', details);
END;
$$;

REVOKE ALL ON FUNCTION
  home_intelligence_private.assert_household_audit_reader(),
  home_intelligence_private.household_audit_event_summary(home_intelligence_private.household_audit_events),
  public.get_household_audit_coverage(),
  public.search_household_audit_events(timestamptz, timestamptz, uuid, boolean, text, text, uuid, timestamptz, uuid, integer),
  public.get_household_audit_event(uuid, integer, integer)
FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION
  public.get_household_audit_coverage(),
  public.search_household_audit_events(timestamptz, timestamptz, uuid, boolean, text, text, uuid, timestamptz, uuid, integer),
  public.get_household_audit_event(uuid, integer, integer)
TO authenticated;

COMMIT;
