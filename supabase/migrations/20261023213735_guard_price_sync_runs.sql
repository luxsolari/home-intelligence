BEGIN;

CREATE TABLE home_intelligence_private.price_sync_control (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  run_token uuid,
  actor_id uuid,
  started_at timestamptz,
  finished_at timestamptz
);
ALTER TABLE home_intelligence_private.price_sync_control ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON home_intelligence_private.price_sync_control FROM PUBLIC, anon, authenticated, service_role;
INSERT INTO home_intelligence_private.price_sync_control(singleton) VALUES (true);

-- A crashed worker remains locked: elapsed time alone cannot prove it stopped.
CREATE FUNCTION public.try_start_price_sync(p_token uuid, p_actor uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  state home_intelligence_private.price_sync_control%ROWTYPE;
  attempt_time timestamptz;
  remaining integer;
BEGIN
  IF p_token IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.profiles WHERE id = p_actor
      AND role = 'admin' AND deleted_at IS NULL AND NOT is_system
  ) THEN
    RAISE EXCEPTION 'No autorizado' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO STRICT state FROM home_intelligence_private.price_sync_control
    WHERE singleton FOR UPDATE;
  attempt_time := clock_timestamp();
  IF state.run_token IS NOT NULL THEN
    RETURN jsonb_build_object('acquired', false, 'reason', 'busy', 'retry_after', 60);
  END IF;
  remaining := greatest(0, ceil(extract(epoch FROM state.started_at + interval '60 seconds' - attempt_time))::integer);
  IF remaining > 0 THEN
    RETURN jsonb_build_object('acquired', false, 'reason', 'cooldown', 'retry_after', remaining);
  END IF;
  UPDATE home_intelligence_private.price_sync_control
    SET run_token = p_token, actor_id = p_actor, started_at = attempt_time, finished_at = NULL
    WHERE singleton;
  RETURN jsonb_build_object('acquired', true);
END;
$$;

CREATE FUNCTION public.finish_price_sync(p_token uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE home_intelligence_private.price_sync_control
    SET run_token = NULL, finished_at = clock_timestamp()
    WHERE singleton AND run_token = p_token;
  RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION public.try_start_price_sync(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.finish_price_sync(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.try_start_price_sync(uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.finish_price_sync(uuid) TO service_role;

COMMIT;
