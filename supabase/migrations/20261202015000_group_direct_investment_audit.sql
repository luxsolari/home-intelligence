BEGIN;

CREATE FUNCTION home_intelligence_private.start_direct_financial_audit(
  p_action text, p_resource text, p_record_id uuid, p_request_id uuid DEFAULT NULL, p_requester uuid DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  audit_id uuid;
BEGIN
  IF p_record_id IS NULL OR auth.role() IS DISTINCT FROM 'authenticated'
    OR NOT home_intelligence_private.has_active_profile()
    OR NOT EXISTS (
      SELECT 1 FROM home_intelligence_private.household_audit_config WHERE activated_at <= statement_timestamp()
    ) OR EXISTS (
      SELECT 1 FROM home_intelligence_private.financial_audit_context
      WHERE transaction_id = pg_current_xact_id_if_assigned()
    ) THEN
    RETURN NULL;
  END IF;

  INSERT INTO home_intelligence_private.household_audit_events
    (action, actor_id, actor_kind, resource, record_id, request_id, requester_id)
  VALUES (p_action, auth.uid(), 'user', p_resource, p_record_id, p_request_id, p_requester)
  RETURNING id INTO audit_id;
  INSERT INTO home_intelligence_private.financial_audit_context
    (transaction_id, event_id, decision_request_id, decision_request_table, decision_status, decision_resolver)
  VALUES (pg_current_xact_id(), audit_id, p_request_id,
    CASE WHEN p_request_id IS NOT NULL THEN 'pending_edits' END,
    CASE WHEN p_request_id IS NOT NULL THEN 'approved' END, auth.uid());
  RETURN audit_id;
END;
$$;

CREATE FUNCTION home_intelligence_private.finish_direct_financial_audit(p_event_id uuid)
RETURNS void
LANGUAGE plpgsql STRICT
SET search_path = ''
AS $$
BEGIN
  DELETE FROM home_intelligence_private.financial_audit_context
  WHERE transaction_id = pg_current_xact_id() AND event_id = p_event_id;
  DELETE FROM home_intelligence_private.household_audit_events AS e
  WHERE e.id = p_event_id AND e.request_id IS NULL AND NOT EXISTS (
    SELECT 1 FROM home_intelligence_private.household_audit_effects AS f WHERE f.event_id = e.id
  );
END;
$$;

ALTER FUNCTION public.delete_investment_account(uuid) SET SCHEMA home_intelligence_private;
ALTER FUNCTION public.delete_investment_asset(uuid) SET SCHEMA home_intelligence_private;
ALTER FUNCTION public.delete_dual_investment(uuid) SET SCHEMA home_intelligence_private;
ALTER FUNCTION public.correct_investment_movement(uuid, jsonb, uuid) SET SCHEMA home_intelligence_private;

CREATE FUNCTION public.delete_investment_account(p_account_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  audit_id uuid;
BEGIN
  audit_id := home_intelligence_private.start_direct_financial_audit('investment.account.delete', 'account', p_account_id);
  PERFORM home_intelligence_private.delete_investment_account(p_account_id);
  PERFORM home_intelligence_private.finish_direct_financial_audit(audit_id);
END;
$$;

CREATE FUNCTION public.delete_investment_asset(p_asset_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  audit_id uuid;
BEGIN
  audit_id := home_intelligence_private.start_direct_financial_audit('investment.asset.delete', 'asset', p_asset_id);
  PERFORM home_intelligence_private.delete_investment_asset(p_asset_id);
  PERFORM home_intelligence_private.finish_direct_financial_audit(audit_id);
END;
$$;

CREATE FUNCTION public.delete_dual_investment(p_dual_investment_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  audit_id uuid;
BEGIN
  audit_id := home_intelligence_private.start_direct_financial_audit(
    'investment.dual.delete', 'dual_investment', p_dual_investment_id
  );
  PERFORM home_intelligence_private.delete_dual_investment(p_dual_investment_id);
  PERFORM home_intelligence_private.finish_direct_financial_audit(audit_id);
END;
$$;

CREATE FUNCTION public.correct_investment_movement(
  p_movement_id uuid, p_correction jsonb, p_request_id uuid DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  request public.pending_edits;
  audit_id uuid;
BEGIN
  IF p_request_id IS NOT NULL AND public.is_admin() THEN
    -- The native correction locks the movement before the request.
    PERFORM 1 FROM public.investment_movements WHERE id = p_movement_id FOR UPDATE;
    SELECT r.* INTO request FROM public.pending_edits r
    WHERE r.id = p_request_id AND r.resource_type = 'investment_movement'
      AND r.resource_id = p_movement_id AND r.proposed_data = p_correction FOR UPDATE;
    IF FOUND AND request.status = 'approved' AND request.resolved_by = auth.uid() THEN
      RETURN;
    END IF;
  END IF;
  audit_id := home_intelligence_private.start_direct_financial_audit(
    CASE WHEN p_request_id IS NULL THEN 'investment.movement.correct' ELSE 'investment_movement.edit.approved' END,
    'investment_movement', p_movement_id, p_request_id, request.requested_by
  );
  PERFORM home_intelligence_private.correct_investment_movement(p_movement_id, p_correction, p_request_id);
  PERFORM home_intelligence_private.finish_direct_financial_audit(audit_id);
END;
$$;

REVOKE ALL ON FUNCTION
  home_intelligence_private.start_direct_financial_audit(text, text, uuid, uuid, uuid),
  home_intelligence_private.finish_direct_financial_audit(uuid),
  home_intelligence_private.delete_investment_account(uuid),
  home_intelligence_private.delete_investment_asset(uuid),
  home_intelligence_private.delete_dual_investment(uuid),
  home_intelligence_private.correct_investment_movement(uuid, jsonb, uuid),
  public.delete_investment_account(uuid),
  public.delete_investment_asset(uuid),
  public.delete_dual_investment(uuid),
  public.correct_investment_movement(uuid, jsonb, uuid)
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION
  public.delete_investment_account(uuid),
  public.delete_investment_asset(uuid),
  public.delete_dual_investment(uuid),
  public.correct_investment_movement(uuid, jsonb, uuid)
TO authenticated, service_role;

COMMIT;
