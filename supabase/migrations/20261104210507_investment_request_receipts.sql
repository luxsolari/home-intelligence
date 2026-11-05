BEGIN;

CREATE TABLE home_intelligence_private.investment_request_receipts (
  actor_id uuid NOT NULL REFERENCES public.profiles(id),
  request_id uuid NOT NULL,
  fingerprint text NOT NULL,
  command text NOT NULL,
  result jsonb,
  reply jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(actor_id,request_id)
);
ALTER TABLE home_intelligence_private.investment_request_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON home_intelligence_private.investment_request_receipts FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.get_investment_request(p_request_id uuid,p_intent jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE receipt home_intelligence_private.investment_request_receipts%ROWTYPE;
BEGIN
  PERFORM public._assert_investment_rpc_actor(auth.uid());
  IF p_intent->>'actorId' IS DISTINCT FROM auth.uid()::text THEN RAISE EXCEPTION 'La sesión cambió. Volvé a abrir Activos.' USING ERRCODE='42501'; END IF;
  IF p_request_id IS NULL OR jsonb_typeof(p_intent) IS DISTINCT FROM 'object' OR octet_length(p_intent::text)>1048576 THEN
    RAISE EXCEPTION 'La solicitud de la operación no es válida' USING ERRCODE='23514';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('home-intelligence:request:'||auth.uid()::text||':'||p_request_id::text,0));
  SELECT * INTO receipt FROM home_intelligence_private.investment_request_receipts WHERE actor_id=auth.uid() AND request_id=p_request_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF receipt.fingerprint<>encode(sha256(convert_to(p_intent::text,'UTF8')),'hex') THEN
    RAISE EXCEPTION 'Esta solicitud ya corresponde a otros valores. Verificá la operación pendiente antes de registrar otra.' USING ERRCODE='23514';
  END IF;
  RETURN jsonb_build_object('result',receipt.result,'reply',receipt.reply);
END;
$$;
REVOKE ALL ON FUNCTION public.get_investment_request(uuid,jsonb) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.get_investment_request(uuid,jsonb) TO authenticated;

CREATE FUNCTION public.apply_investment_request(p_request_id uuid,p_intent jsonb,p_command text,p_args jsonb,p_reply jsonb DEFAULT '{"success":true}') RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  actor uuid := auth.uid(); is_admin boolean; receipt jsonb; result jsonb; value_id uuid;
  movement jsonb; transaction_data jsonb; account_id uuid; item uuid;
BEGIN
  is_admin := public._assert_investment_rpc_actor(actor);
  -- Serialize identical requests before any balance/version check. A rollback stores no receipt.
  PERFORM pg_advisory_xact_lock(hashtextextended('home-intelligence:request:'||actor::text||':'||p_request_id::text,0));
  receipt := public.get_investment_request(p_request_id,p_intent);
  IF receipt IS NOT NULL THEN
    IF (receipt#>>'{reply,canceled}')::boolean THEN RETURN receipt; END IF;
    IF NOT EXISTS (SELECT 1 FROM home_intelligence_private.investment_request_receipts WHERE actor_id=actor AND request_id=p_request_id AND command=p_command) THEN
      RAISE EXCEPTION 'La solicitud ya corresponde a otra operación' USING ERRCODE='23514';
    END IF;
    RETURN receipt;
  END IF;
  IF jsonb_typeof(p_args) IS DISTINCT FROM 'object' OR jsonb_typeof(p_reply) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Solicitud inválida'; END IF;
  p_reply := jsonb_build_object('success',true) || jsonb_strip_nulls(jsonb_build_object('amount',p_reply->'amount'));
  CASE p_command
    WHEN 'apply_asset_change' THEN result := to_jsonb(public.apply_asset_change(p_args->'p_asset',nullif(p_args->'p_movement','null'::jsonb)));
    WHEN 'apply_asset_swap' THEN result := to_jsonb(public.apply_asset_swap(p_args->'p_from',p_args->'p_to',nullif(p_args->'p_movement','null'::jsonb)));
    WHEN 'apply_asset_move' THEN result := to_jsonb(public.apply_asset_move(p_args->'p_from',p_args->'p_to',p_args->'p_move'));
    WHEN 'apply_investment_operation' THEN result := to_jsonb(public.apply_investment_operation(p_args->'p_operation',p_args->'p_fees',p_args->'p_cashback',p_args->'p_positions'));
    WHEN 'apply_dual_investment_open' THEN
      result := to_jsonb(public.apply_dual_investment_open(p_args->'p_source',p_args->'p_contract'));
      p_reply := p_reply || jsonb_build_object('data',jsonb_build_object('id',result));
    WHEN 'apply_dual_investment_settle' THEN PERFORM public.apply_dual_investment_settle(p_args->'p_settlement',nullif(p_args->'p_next','null'::jsonb));
    WHEN 'apply_dual_investment_cancel' THEN PERFORM public.apply_dual_investment_cancel(p_args->'p_cancel');
    WHEN 'cash' THEN
      movement := p_args->'movement'; account_id := (movement->>'account_id')::uuid;
      PERFORM public._assert_can_mutate_investment_account(account_id,is_admin);
      IF movement->>'type' NOT IN ('income','expense','conversion') OR movement->>'asset_id' IS NOT NULL THEN RAISE EXCEPTION 'Movimiento inválido'; END IF;
      INSERT INTO public.investment_movements(account_id,type,amount_ars,amount_usd,category_id,movement_date,notes,created_by)
      VALUES(account_id,movement->>'type',coalesce((movement->>'amount_ars')::numeric,0),coalesce((movement->>'amount_usd')::numeric,0),
        (movement->>'category_id')::uuid,(movement->>'movement_date')::date,movement->>'notes',actor) RETURNING id INTO value_id;
      result := to_jsonb(value_id);
    WHEN 'transfer' THEN
      transaction_data := p_args->'transaction';
      IF transaction_data->>'transaction_type' IS DISTINCT FROM 'transfer' OR coalesce((transaction_data->>'is_projected')::boolean,false)
        OR coalesce((transaction_data->>'is_account_opening_balance')::boolean,false) THEN RAISE EXCEPTION 'Transferencia inválida'; END IF;
      FOR item IN SELECT a.id FROM public.accounts a WHERE a.type='investment' AND a.id IN ((transaction_data->>'account_id')::uuid,(transaction_data->>'destination_account_id')::uuid)
      LOOP PERFORM public._assert_can_mutate_investment_account(item,is_admin); END LOOP;
      IF NOT FOUND THEN RAISE EXCEPTION 'Elegí una cartera de inversión'; END IF;
      INSERT INTO public.transactions(category_id,description,account_id,destination_account_id,amount_ars,amount_usd_oficial,amount_usd_crypto,
        transaction_type,is_balance_deducting,is_projected,transaction_date,month,year,notes,created_by,updated_by)
      VALUES((transaction_data->>'category_id')::uuid,transaction_data->>'description',(transaction_data->>'account_id')::uuid,(transaction_data->>'destination_account_id')::uuid,
        coalesce((transaction_data->>'amount_ars')::numeric,0),coalesce((transaction_data->>'amount_usd_oficial')::numeric,0),0,'transfer',false,false,
        (transaction_data->>'transaction_date')::date,extract(month FROM (transaction_data->>'transaction_date')::date),extract(year FROM (transaction_data->>'transaction_date')::date),transaction_data->>'notes',actor,actor)
      RETURNING id INTO value_id;
      result := to_jsonb(value_id);
    WHEN 'valuation' THEN
      movement := p_args->'asset';
      account_id := public._assert_can_mutate_asset((movement->>'id')::uuid,is_admin);
      PERFORM public._assert_can_mutate_investment_account(account_id,is_admin);
      UPDATE public.assets SET current_unit_price_ars=(movement->>'current_unit_price_ars')::numeric,current_unit_price_usd=(movement->>'current_unit_price_usd')::numeric,
        stated_value_ars=(movement->>'stated_value_ars')::numeric,stated_value_usd=(movement->>'stated_value_usd')::numeric,updated_by=actor WHERE id=(movement->>'id')::uuid;
      INSERT INTO public.investment_movements(account_id,type,asset_id,amount_ars,amount_usd,notes,created_by)
      VALUES(account_id,'valuation',(movement->>'id')::uuid,0,0,p_args->>'notes',actor);
    WHEN 'create_cartera' THEN
      IF coalesce(length(btrim(p_args->>'name')),0) NOT BETWEEN 1 AND 100 OR p_args->>'currency' NOT IN ('ARS','USD')
        OR (p_args->>'amountArs')::numeric<0 OR (p_args->>'amountUsd')::numeric<0 THEN RAISE EXCEPTION 'Datos de cartera inválidos'; END IF;
      INSERT INTO public.accounts(name,type,currency,initial_balance,initial_balance_date,impacts_balance,color,icon,is_active,notes,created_by,updated_by)
      VALUES(btrim(p_args->>'name'),'investment',p_args->>'currency',0,(p_args->>'date')::date,false,p_args->>'color','trending-up',true,p_args->>'notes',actor,actor) RETURNING id INTO value_id;
      IF (p_args->>'amountArs')::numeric<>0 OR (p_args->>'amountUsd')::numeric<>0 THEN
        INSERT INTO public.investment_movements(account_id,type,amount_ars,amount_usd,movement_date,created_by)
        VALUES(value_id,'opening',(p_args->>'amountArs')::numeric,(p_args->>'amountUsd')::numeric,(p_args->>'date')::date,actor);
      END IF;
      result := to_jsonb(value_id); p_reply := p_reply || jsonb_build_object('data',jsonb_build_object('id',value_id));
    ELSE RAISE EXCEPTION 'Operación no admitida' USING ERRCODE='23514';
  END CASE;
  p_reply := p_reply || '{"success":true}'::jsonb;
  INSERT INTO home_intelligence_private.investment_request_receipts(actor_id,request_id,fingerprint,command,result,reply)
  VALUES(actor,p_request_id,encode(sha256(convert_to(p_intent::text,'UTF8')),'hex'),p_command,result,p_reply);
  RETURN jsonb_build_object('result',result,'reply',p_reply);
END;
$$;
REVOKE ALL ON FUNCTION public.apply_investment_request(uuid,jsonb,text,jsonb,jsonb) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.apply_investment_request(uuid,jsonb,text,jsonb,jsonb) TO authenticated;

CREATE FUNCTION public.cancel_investment_request(p_request_id uuid,p_intent jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE receipt jsonb; reply jsonb := '{"success":false,"canceled":true,"error":"La operación pendiente fue cancelada sin registrar cambios."}';
BEGIN
  -- The lookup holds the same transaction lock as execution, including when no row exists yet.
  receipt := public.get_investment_request(p_request_id,p_intent);
  IF receipt IS NOT NULL THEN RETURN receipt->'reply'; END IF;
  INSERT INTO home_intelligence_private.investment_request_receipts(actor_id,request_id,fingerprint,command,reply)
  VALUES(auth.uid(),p_request_id,encode(sha256(convert_to(p_intent::text,'UTF8')),'hex'),'canceled',reply);
  RETURN reply;
END;
$$;
REVOKE ALL ON FUNCTION public.cancel_investment_request(uuid,jsonb) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.cancel_investment_request(uuid,jsonb) TO authenticated;

COMMIT;
