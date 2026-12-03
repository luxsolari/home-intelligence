BEGIN;

CREATE UNIQUE INDEX household_audit_unknown_invite_redemption
  ON home_intelligence_private.household_audit_events (record_id)
  WHERE action = 'invite.redemption.unknown';

CREATE FUNCTION public.mark_invite_redemption_unconfirmed(p_invite_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'No tenés permiso para registrar este resultado' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (
    SELECT 1 FROM home_intelligence_private.household_audit_config WHERE activated_at <= statement_timestamp()
  ) AND EXISTS (
    SELECT 1 FROM public.invites
    WHERE id = p_invite_id AND redeemed_at IS NOT NULL AND redeemed_by IS NULL FOR UPDATE
  ) THEN
    INSERT INTO home_intelligence_private.household_audit_events (action, actor_kind, resource, record_id)
    VALUES ('invite.redemption.unknown', 'unknown', 'invite', p_invite_id)
    ON CONFLICT (record_id) WHERE action = 'invite.redemption.unknown' DO NOTHING;
  END IF;
END;
$$;

CREATE FUNCTION public.regenerate_audited_invite(p_invite_id uuid, p_code_hash text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  original public.invites;
  days_of_validity integer;
  audit_id uuid;
BEGIN
  IF auth.role() IS DISTINCT FROM 'authenticated' OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Solo los administradores pueden regenerar invitaciones' USING ERRCODE = '42501';
  END IF;
  IF p_code_hash IS NULL OR p_code_hash !~ '^[a-f0-9]{64}$' THEN
    RAISE EXCEPTION 'El código de invitación no es válido' USING ERRCODE = '22023';
  END IF;
  SELECT i.* INTO original FROM public.invites i WHERE id = p_invite_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No se encontró la invitación' USING ERRCODE = 'P0002';
  END IF;
  IF original.redeemed_at IS NOT NULL THEN
    RAISE EXCEPTION 'Esa invitación ya fue usada; no se puede regenerar' USING ERRCODE = '40001';
  END IF;

  days_of_validity := greatest(1, least(30, round(extract(epoch FROM original.expires_at - original.created_at) / 86400)::int));
  audit_id := home_intelligence_private.start_direct_financial_audit('invite.regenerate', 'invite', p_invite_id);
  INSERT INTO public.invites (code_hash, role, email, created_by, expires_at)
  VALUES (p_code_hash, original.role, original.email, auth.uid(), statement_timestamp() + make_interval(days => days_of_validity));
  UPDATE public.invites SET revoked_at = statement_timestamp()
  WHERE id = p_invite_id AND revoked_at IS NULL;
  PERFORM home_intelligence_private.finish_direct_financial_audit(audit_id);
END;
$$;

REVOKE ALL ON FUNCTION public.mark_invite_redemption_unconfirmed(uuid), public.regenerate_audited_invite(uuid, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.mark_invite_redemption_unconfirmed(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.regenerate_audited_invite(uuid, text) TO authenticated;

COMMIT;
