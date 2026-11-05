BEGIN;

CREATE FUNCTION home_intelligence_private.crypto_tracking_snapshot(actor uuid) RETURNS jsonb
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'tracked_cryptos',CASE WHEN EXISTS(SELECT FROM public.user_settings WHERE user_id=actor AND key='tracked_cryptos')
      THEN (SELECT value FROM public.user_settings WHERE user_id=actor AND key='tracked_cryptos') ELSE (SELECT value FROM public.settings WHERE key='tracked_cryptos') END,
    'custom_cryptos',CASE WHEN EXISTS(SELECT FROM public.user_settings WHERE user_id=actor AND key='custom_cryptos')
      THEN (SELECT value FROM public.user_settings WHERE user_id=actor AND key='custom_cryptos') ELSE (SELECT value FROM public.settings WHERE key='custom_cryptos') END
  );
$$;
ALTER FUNCTION home_intelligence_private.crypto_tracking_snapshot(uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION home_intelligence_private.crypto_tracking_snapshot(uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION home_intelligence_private.valid_crypto_metadata(raw_value text) RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE SET search_path = '' AS $$
DECLARE parsed jsonb;
BEGIN
  BEGIN parsed := raw_value::jsonb; EXCEPTION WHEN invalid_text_representation THEN RETURN '[]'::jsonb; END;
  IF jsonb_typeof(parsed) IS DISTINCT FROM 'array' THEN RETURN '[]'::jsonb; END IF;
  RETURN coalesce((SELECT jsonb_agg(value) FROM jsonb_array_elements(parsed) WHERE jsonb_typeof(value->'id')='string' AND jsonb_typeof(value->'symbol')='string' AND jsonb_typeof(value->'name')='string'),'[]'::jsonb);
END;
$$;
ALTER FUNCTION home_intelligence_private.valid_crypto_metadata(text) OWNER TO postgres;
REVOKE ALL ON FUNCTION home_intelligence_private.valid_crypto_metadata(text) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.add_tracked_crypto(p_coin_id text,p_symbol text,p_name text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  actor uuid := auth.uid();
  snapshot jsonb;
  tracked text;
  metadata jsonb;
BEGIN
  PERFORM public._assert_investment_rpc_actor(actor);
  p_coin_id := btrim(p_coin_id); p_symbol := upper(btrim(p_symbol)); p_name := btrim(p_name);
  IF p_coin_id IS NULL OR p_coin_id !~ '^[a-z0-9][a-z0-9-]{0,79}$' OR coalesce(length(p_symbol),0) NOT BETWEEN 1 AND 30 OR coalesce(length(p_name),0) NOT BETWEEN 1 AND 120 THEN
    RAISE EXCEPTION 'Datos de cripto inválidos' USING ERRCODE='22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('home-intelligence:crypto-tracking:' || actor::text,0));
  snapshot := home_intelligence_private.crypto_tracking_snapshot(actor);
  SELECT string_agg(id,',' ORDER BY first_seen) INTO tracked FROM (
    SELECT btrim(value) AS id,min(ordinality) AS first_seen
    FROM regexp_split_to_table(coalesce(snapshot->>'tracked_cryptos','bitcoin,ethereum,solana,ripple,cardano,polkadot,chainlink,avalanche-2') || ',' || p_coin_id,',') WITH ORDINALITY AS parts(value,ordinality)
    GROUP BY btrim(value) HAVING btrim(value)<>''
  ) ids;
  metadata := home_intelligence_private.valid_crypto_metadata(snapshot->>'custom_cryptos');
  IF NOT EXISTS(SELECT FROM jsonb_array_elements(metadata) entry WHERE entry->>'id'=p_coin_id) THEN
    metadata := metadata || jsonb_build_array(jsonb_build_object('id',p_coin_id,'symbol',p_symbol,'name',p_name));
  END IF;
  INSERT INTO public.user_settings(user_id,key,value) VALUES
    (actor,'tracked_cryptos',tracked),(actor,'custom_cryptos',metadata::text)
    ON CONFLICT(user_id,key) DO UPDATE SET value=EXCLUDED.value,updated_at=clock_timestamp();
END;
$$;
ALTER FUNCTION public.add_tracked_crypto(text,text,text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.add_tracked_crypto(text,text,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.add_tracked_crypto(text,text,text) TO authenticated;

CREATE FUNCTION public.save_crypto_tracking(p_entries jsonb,p_expected jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE actor uuid := auth.uid();
BEGIN
  IF actor IS NULL OR NOT home_intelligence_private.has_active_profile() THEN
    RAISE EXCEPTION 'No autenticado' USING ERRCODE='42501';
  END IF;
  IF jsonb_typeof(p_entries) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Configuración inválida' USING ERRCODE='22023'; END IF;
  IF EXISTS(SELECT FROM jsonb_array_elements(p_entries) entry WHERE
      jsonb_typeof(entry->'key') IS DISTINCT FROM 'string' OR jsonb_typeof(entry->'value') IS DISTINCT FROM 'string'
      OR entry->>'key' NOT IN ('tracked_cryptos','custom_cryptos','rates_refresh_interval','tracked_rate_types'))
    OR (SELECT count(*)<>count(DISTINCT entry->>'key') FROM jsonb_array_elements(p_entries) entry)
    OR NOT EXISTS(SELECT FROM jsonb_array_elements(p_entries) entry WHERE entry->>'key' IN ('tracked_cryptos','custom_cryptos')) THEN
    RAISE EXCEPTION 'Configuración inválida' USING ERRCODE='22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('home-intelligence:crypto-tracking:' || actor::text,0));
  IF p_expected IS DISTINCT FROM home_intelligence_private.crypto_tracking_snapshot(actor) THEN
    RAISE EXCEPTION 'El seguimiento cambió en otra operación. Recargá la configuración y revisá la lista antes de guardarla.' USING ERRCODE='40001';
  END IF;
  INSERT INTO public.user_settings(user_id,key,value)
    SELECT actor,entry->>'key',entry->>'value' FROM jsonb_array_elements(p_entries) entry
    ON CONFLICT(user_id,key) DO UPDATE SET value=EXCLUDED.value,updated_at=clock_timestamp();
END;
$$;
ALTER FUNCTION public.save_crypto_tracking(jsonb,jsonb) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.save_crypto_tracking(jsonb,jsonb) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.save_crypto_tracking(jsonb,jsonb) TO authenticated;

-- Personal tracking remains readable; ordinary writes must use the locked RPCs.
CREATE POLICY crypto_tracking_insert_via_rpc ON public.user_settings AS RESTRICTIVE FOR INSERT TO authenticated
WITH CHECK (key NOT IN ('tracked_cryptos','custom_cryptos'));
CREATE POLICY crypto_tracking_update_via_rpc ON public.user_settings AS RESTRICTIVE FOR UPDATE TO authenticated
USING (key NOT IN ('tracked_cryptos','custom_cryptos')) WITH CHECK (key NOT IN ('tracked_cryptos','custom_cryptos'));
CREATE POLICY crypto_tracking_delete_via_rpc ON public.user_settings AS RESTRICTIVE FOR DELETE TO authenticated
USING (key NOT IN ('tracked_cryptos','custom_cryptos'));

COMMIT;
