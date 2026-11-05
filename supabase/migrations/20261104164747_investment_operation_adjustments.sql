BEGIN;

ALTER TABLE public.investment_movements DROP CONSTRAINT investment_movements_type_check;
ALTER TABLE public.investment_movements ADD CONSTRAINT investment_movements_type_check CHECK (
  type IN ('opening','conversion','buy','sell','swap','move','valuation','expense','income','dual_lock','dual_settle','fee')
);
ALTER TABLE public.investment_movements ADD COLUMN operation_id uuid;
ALTER TABLE public.investment_movements ADD COLUMN operation_component text;
ALTER TABLE public.investment_movements ADD COLUMN fee_terms jsonb;
ALTER TABLE public.investment_movements ADD CONSTRAINT investment_fee_terms_shape CHECK (fee_terms IS NULL OR (
  type='fee' AND jsonb_typeof(fee_terms)='object' AND fee_terms->>'coverage' IN ('paid','free','subsidized')
  AND jsonb_typeof(fee_terms->'reported')='number' AND jsonb_typeof(fee_terms->'covered')='number'
  AND jsonb_typeof(fee_terms->'denomination')='string' AND length(fee_terms->>'denomination') BETWEEN 1 AND 30
  AND fee_terms->>'mode' IN ('cash','asset','received')
) IS TRUE);
ALTER TABLE public.transactions ADD COLUMN operation_id uuid;
ALTER TABLE public.transactions ADD COLUMN operation_component text;
ALTER TABLE public.investment_movements ADD CONSTRAINT investment_operation_component_check CHECK (
  (operation_id IS NULL AND operation_component IS NULL) OR
  (operation_id IS NOT NULL AND operation_component IN ('principal','fee_acquisition','fee_disposal','fee_expense','fee_received','cashback'))
);
ALTER TABLE public.transactions ADD CONSTRAINT transaction_investment_operation_component_check CHECK (
  (operation_id IS NULL AND operation_component IS NULL) OR (operation_id IS NOT NULL AND operation_component='principal')
);
CREATE INDEX investment_movements_operation_idx ON public.investment_movements(operation_id) WHERE operation_id IS NOT NULL;
CREATE UNIQUE INDEX transactions_investment_operation_idx ON public.transactions(operation_id) WHERE operation_id IS NOT NULL;

CREATE FUNCTION home_intelligence_private.stamp_investment_operation() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $$
DECLARE context jsonb;
BEGIN
  context := nullif(current_setting('home_intelligence.operation_context',true),'')::jsonb;
  NEW.operation_id := (context->>'id')::uuid;
  NEW.operation_component := context->>'component';
  RETURN NEW;
END;
$$;
ALTER FUNCTION home_intelligence_private.stamp_investment_operation() OWNER TO postgres;
REVOKE ALL ON FUNCTION home_intelligence_private.stamp_investment_operation() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER stamp_investment_operation BEFORE INSERT ON public.investment_movements
FOR EACH ROW EXECUTE FUNCTION home_intelligence_private.stamp_investment_operation();
CREATE TRIGGER stamp_investment_operation BEFORE INSERT ON public.transactions
FOR EACH ROW EXECUTE FUNCTION home_intelligence_private.stamp_investment_operation();

CREATE FUNCTION home_intelligence_private.guard_investment_operation_edit() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $$
DECLARE allowed jsonb := coalesce(nullif(current_setting('home_intelligence.operation_edits',true),'')::jsonb,'[]'::jsonb);
BEGIN
  IF OLD.operation_id IS NOT NULL AND NOT (allowed ? OLD.operation_id::text)
    AND NOT (TG_OP='UPDATE' AND OLD.operation_id::text IS NOT DISTINCT FROM (nullif(current_setting('home_intelligence.operation_context',true),'')::jsonb->>'id')) THEN
    RAISE EXCEPTION 'Esta operación incluye comisiones o cashback. Corregila completa desde el historial de Activos.' USING ERRCODE='23514';
  END IF;
  IF TG_OP='UPDATE' THEN
    IF NEW.operation_id IS DISTINCT FROM OLD.operation_id OR NEW.operation_component IS DISTINCT FROM OLD.operation_component THEN
      RAISE EXCEPTION 'No se pueden separar los componentes de una operación' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
  END IF;
  RETURN OLD;
END;
$$;
ALTER FUNCTION home_intelligence_private.guard_investment_operation_edit() OWNER TO postgres;
REVOKE ALL ON FUNCTION home_intelligence_private.guard_investment_operation_edit() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER guard_investment_operation_edit BEFORE UPDATE OR DELETE ON public.investment_movements
FOR EACH ROW EXECUTE FUNCTION home_intelligence_private.guard_investment_operation_edit();
CREATE TRIGGER guard_investment_operation_edit BEFORE UPDATE OR DELETE ON public.transactions
FOR EACH ROW EXECUTE FUNCTION home_intelligence_private.guard_investment_operation_edit();

CREATE OR REPLACE FUNCTION home_intelligence_private.investment_cash_contribution(row_data jsonb, source_table text, account uuid)
RETURNS TABLE(ars numeric, usd numeric) LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT
    CASE WHEN source_table='investment_movements' THEN
      CASE WHEN row_data->>'account_id'=account::text
        AND NOT (row_data->>'type' IN ('expense','income','fee') AND row_data->>'asset_id' IS NOT NULL)
        THEN coalesce((row_data->>'amount_ars')::numeric,0) ELSE 0 END
    WHEN row_data->>'transaction_type'='transfer' AND (row_data->>'is_projected')::boolean IS FALSE THEN
      coalesce((row_data->>'amount_ars')::numeric,0) *
        (CASE WHEN row_data->>'destination_account_id'=account::text THEN 1 ELSE 0 END
         - CASE WHEN row_data->>'account_id'=account::text THEN 1 ELSE 0 END)
    ELSE 0 END,
    CASE WHEN source_table='investment_movements' THEN
      CASE WHEN row_data->>'account_id'=account::text
        AND NOT (row_data->>'type' IN ('expense','income','fee') AND row_data->>'asset_id' IS NOT NULL)
        THEN coalesce((row_data->>'amount_usd')::numeric,0) ELSE 0 END
    WHEN row_data->>'transaction_type'='transfer' AND (row_data->>'is_projected')::boolean IS FALSE THEN
      coalesce((row_data->>'amount_usd_oficial')::numeric,0) *
        (CASE WHEN row_data->>'destination_account_id'=account::text THEN 1 ELSE 0 END
         - CASE WHEN row_data->>'account_id'=account::text THEN 1 ELSE 0 END)
    ELSE 0 END;
$$;

CREATE OR REPLACE FUNCTION home_intelligence_private.investment_cash_balance(account uuid)
RETURNS TABLE(ars numeric, usd numeric) LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(sum(c.ars),0), coalesce(sum(c.usd),0) FROM (
    SELECT m.amount_ars AS ars, m.amount_usd AS usd FROM public.investment_movements m
      WHERE m.account_id=account AND NOT (m.type IN ('expense','income','fee') AND m.asset_id IS NOT NULL)
    UNION ALL
    SELECT t.amount_ars * (CASE WHEN t.destination_account_id=account THEN 1 ELSE 0 END - CASE WHEN t.account_id=account THEN 1 ELSE 0 END),
      t.amount_usd_oficial * (CASE WHEN t.destination_account_id=account THEN 1 ELSE 0 END - CASE WHEN t.account_id=account THEN 1 ELSE 0 END)
      FROM public.transactions t WHERE t.transaction_type='transfer' AND t.is_projected IS FALSE
        AND (t.account_id=account OR t.destination_account_id=account)
  ) c;
$$;

CREATE FUNCTION home_intelligence_private.investment_fee_terms(p_terms jsonb,p_actual numeric,p_mode text,p_unit text)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE
  coverage text := coalesce(p_terms->>'coverage',CASE WHEN p_actual=0 THEN 'free' ELSE 'paid' END);
  reported numeric := coalesce((p_terms->>'reported')::numeric,p_actual);
  covered numeric := coalesce((p_terms->>'covered')::numeric,0);
  precision integer := CASE WHEN p_mode='cash' THEN 2 ELSE 8 END;
BEGIN
  IF p_actual IS NULL OR p_actual<0 OR reported<0 OR covered<0 OR covered>reported
    OR p_mode NOT IN ('cash','asset','received') OR coverage NOT IN ('paid','free','subsidized')
    OR reported<>round(reported,precision) OR covered<>round(covered,precision)
    OR reported-covered<>p_actual OR (coverage='paid' AND covered<>0)
    OR (coverage='free' AND p_actual<>0) OR (coverage='subsidized' AND covered<=0)
    OR length(coalesce(p_unit,'')) NOT BETWEEN 1 AND 30 THEN
    RAISE EXCEPTION 'La comisión, la bonificación y la parte a tu cargo no coinciden' USING ERRCODE='23514';
  END IF;
  IF p_actual=0 AND covered=0 THEN coverage:='free'; END IF;
  RETURN jsonb_build_object('coverage',coverage,'reported',reported,'covered',covered,'denomination',p_unit,'mode',p_mode);
END;
$$;
ALTER FUNCTION home_intelligence_private.investment_fee_terms(jsonb,numeric,text,text) OWNER TO postgres;
REVOKE ALL ON FUNCTION home_intelligence_private.investment_fee_terms(jsonb,numeric,text,text) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION home_intelligence_private.corrected_investment_fee_terms(p_before jsonb,p_values jsonb)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE
  old_terms jsonb := p_before->'fee_terms';
  entered jsonb := p_values->'feeTerms';
  mode text := coalesce(old_terms->>'mode',CASE WHEN p_before->>'asset_id' IS NULL THEN 'cash' ELSE 'asset' END);
  ars numeric := coalesce((p_values->>'amountArs')::numeric,0);
  usd numeric := coalesce((p_values->>'amountUsd')::numeric,0);
  qty numeric := (p_values->>'quantityDelta')::numeric;
  actual numeric;
  covered numeric := coalesce((entered->>'covered')::numeric,(old_terms->>'covered')::numeric,0);
  coverage text := coalesce(entered->>'coverage',old_terms->>'coverage','paid');
  unit text;
BEGIN
  IF ars>0 OR usd>0 OR (ars<>0 AND usd<>0) OR qty>0
    OR (mode='cash' AND coalesce(qty,0)<>0)
    OR (mode<>'cash' AND coalesce(qty,0)<>0 AND p_before->>'asset_id' IS NULL) THEN
    RAISE EXCEPTION 'Revisá el cargo efectivo. Para cambiar el activo que lo paga, registrá la operación de nuevo.' USING ERRCODE='23514';
  END IF;
  actual := CASE WHEN mode='cash' THEN abs(ars)+abs(usd) ELSE abs(coalesce(qty,0)) END;
  unit := CASE WHEN mode='cash' AND ars<>0 THEN 'ARS' WHEN mode='cash' AND usd<>0 THEN 'USD'
    ELSE coalesce(CASE WHEN mode='cash' AND entered->>'denomination' IN ('ARS','USD') THEN entered->>'denomination' ELSE NULL END,old_terms->>'denomination',CASE WHEN mode='cash' THEN 'USD' ELSE 'unidades' END) END;
  IF mode<>'cash' AND actual=0 AND (ars<>0 OR usd<>0 OR coalesce((p_values->>'costBasisRemovedArs')::numeric,0)<>0 OR coalesce((p_values->>'costBasisRemovedUsd')::numeric,0)<>0) THEN
    RAISE EXCEPTION 'Una comisión sin cargo no puede retirar costo base ni tener un importe efectivo';
  END IF;
  RETURN home_intelligence_private.investment_fee_terms(jsonb_build_object('coverage',coverage,'reported',actual+covered,'covered',covered),actual,mode,unit);
END;
$$;
ALTER FUNCTION home_intelligence_private.corrected_investment_fee_terms(jsonb,jsonb) OWNER TO postgres;
REVOKE ALL ON FUNCTION home_intelligence_private.corrected_investment_fee_terms(jsonb,jsonb) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.apply_investment_operation(
  p_operation jsonb, p_fees jsonb DEFAULT '[]'::jsonb,
  p_cashback jsonb DEFAULT NULL, p_positions jsonb DEFAULT '[]'::jsonb
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  actor uuid := auth.uid();
  is_admin boolean;
  v_operation_id uuid := gen_random_uuid();
  kind text := p_operation->>'kind';
  purpose text;
  v_account_id uuid;
  target_id uuid;
  result_id uuid;
  operation_date date := (p_operation->>'date')::date;
  fee jsonb;
  component text;
  fee_asset public.assets%ROWTYPE;
  source_before public.assets%ROWTYPE;
  network_fee numeric := coalesce((p_operation->>'network_fee')::numeric,0);
  withdrawn_quantity numeric;
  acquired_payload jsonb;
  received_fee_total numeric;
  acquisition_fee_ars numeric;
  acquisition_fee_usd numeric;
  terms jsonb;
  network_terms jsonb := nullif(p_operation->'network_fee_terms','null'::jsonb);
  fee_unit text;
  target public.assets%ROWTYPE;
  transaction_data jsonb;
  amount numeric;
  ars numeric;
  usd numeric;
  quantity numeric;
  removed_ars numeric;
  removed_usd numeric;
  ids uuid[];
  seen uuid;
  before_context text := current_setting('home_intelligence.operation_context',true);
BEGIN
  is_admin := public._assert_investment_rpc_actor(actor);
  IF operation_date IS NULL OR operation_date::text IS DISTINCT FROM p_operation->>'date'
    OR jsonb_typeof(p_fees) IS DISTINCT FROM 'array' OR jsonb_array_length(p_fees)>5
    OR (jsonb_array_length(p_fees)=0 AND (p_cashback IS NULL OR p_cashback='null'::jsonb) AND NOT (kind='move' AND (network_fee>0 OR network_terms IS NOT NULL)))
    OR jsonb_typeof(p_positions) IS DISTINCT FROM 'array'
    OR (p_operation::text || p_fees::text || coalesce(p_cashback::text,'')) ~* '"[[:space:]]*[+-]?(nan|inf(inity)?)[[:space:]]*"' THEN
    RAISE EXCEPTION 'La operación, sus comisiones o la fecha no son válidas' USING ERRCODE='23514';
  END IF;
  SELECT coalesce(array_agg((value->>'id')::uuid),ARRAY[]::uuid[]) INTO ids FROM jsonb_array_elements(p_positions);
  -- Every originally known position participates in the same sorted lock set.
  FOR seen IN SELECT DISTINCT id FROM (
    SELECT nullif(p_operation#>>'{asset,id}','')::uuid AS id
    UNION ALL SELECT nullif(p_operation#>>'{from,id}','')::uuid
    UNION ALL SELECT nullif(p_operation#>>'{to,id}','')::uuid
    UNION ALL SELECT nullif(value->>'asset_id','')::uuid FROM jsonb_array_elements(p_fees) WHERE value->>'mode'='asset' AND (value->>'quantity')::numeric>0
    UNION ALL SELECT nullif(p_cashback->>'asset_id','')::uuid
  ) known WHERE id IS NOT NULL LOOP
    IF NOT seen=ANY(ids) THEN RAISE EXCEPTION 'Falta la revisión de una posición afectada' USING ERRCODE='40001'; END IF;
  END LOOP;
  IF EXISTS(SELECT 1 FROM jsonb_array_elements(p_fees) f WHERE f->>'mode'='received') AND (
    (CASE WHEN kind='swap' THEN coalesce((p_operation#>>'{movement,counter_quantity_delta}')::numeric,0) ELSE coalesce((p_operation#>>'{movement,quantity_delta}')::numeric,0) END)<=0
    OR (SELECT coalesce(sum((f->>'quantity')::numeric),0) FROM jsonb_array_elements(p_fees) f WHERE f->>'mode'='received')
      >= CASE WHEN kind='swap' THEN coalesce((p_operation#>>'{movement,counter_quantity_delta}')::numeric,0) ELSE coalesce((p_operation#>>'{movement,quantity_delta}')::numeric,0) END
  ) THEN RAISE EXCEPTION 'La comisión retenida debe ser menor a las unidades recibidas'; END IF;
  PERFORM home_intelligence_private.lock_position_versions(p_positions);
  IF kind='change' THEN
    purpose := p_operation#>>'{movement,type}';
    IF p_operation#>>'{asset,id}' IS NOT NULL THEN
      SELECT a.account_id INTO v_account_id FROM public.assets a WHERE a.id=(p_operation#>>'{asset,id}')::uuid;
    ELSE v_account_id := (p_operation#>>'{asset,account_id}')::uuid; END IF;
    IF purpose IS NULL OR purpose NOT IN ('buy','sell','expense','income') THEN RAISE EXCEPTION 'Esta operación no admite comisiones'; END IF;
  ELSIF kind IN ('move','swap') THEN
    purpose := kind;
    SELECT a.account_id INTO v_account_id FROM public.assets a WHERE a.id=(p_operation#>>'{from,id}')::uuid;
  ELSIF kind='cash' THEN
    purpose := p_operation#>>'{movement,type}'; v_account_id := (p_operation#>>'{movement,account_id}')::uuid;
    IF purpose IS NULL OR purpose NOT IN ('expense','income','conversion') THEN RAISE EXCEPTION 'Movimiento de efectivo inválido'; END IF;
  ELSIF kind='transfer' THEN
    purpose := 'transfer'; v_account_id := (p_operation->>'account_id')::uuid;
    IF v_account_id IS DISTINCT FROM (p_operation#>>'{transaction,account_id}')::uuid
      AND v_account_id IS DISTINCT FROM (p_operation#>>'{transaction,destination_account_id}')::uuid THEN
      RAISE EXCEPTION 'La comisión debe pertenecer a una cartera de la transferencia';
    END IF;
  ELSE RAISE EXCEPTION 'Operación inválida'; END IF;
  PERFORM public._assert_can_mutate_investment_account(v_account_id,is_admin);
  IF kind IN ('change','cash') THEN
    ars:=coalesce((p_operation#>>'{movement,amount_ars}')::numeric,0); usd:=coalesce((p_operation#>>'{movement,amount_usd}')::numeric,0);
    IF (p_operation#>>'{movement,account_id}')::uuid IS DISTINCT FROM v_account_id
      OR (purpose IN ('buy','expense') AND (ars>0 OR usd>0))
      OR (purpose IN ('sell','income') AND (ars<0 OR usd<0))
      OR (purpose='conversion' AND ars*usd>=0) THEN RAISE EXCEPTION 'El importe principal no corresponde a esta operación'; END IF;
  END IF;
  IF kind='transfer' THEN
    ars:=coalesce((p_operation#>>'{transaction,amount_ars}')::numeric,0); usd:=coalesce((p_operation#>>'{transaction,amount_usd_oficial}')::numeric,0);
    IF ars<0 OR usd<0 OR (ars=0 AND usd=0) OR (ars>0 AND usd>0)
      OR ars<>round(ars,2) OR usd<>round(usd,2)
      OR EXISTS(SELECT 1 FROM public.accounts a WHERE a.id IN ((p_operation#>>'{transaction,account_id}')::uuid,(p_operation#>>'{transaction,destination_account_id}')::uuid)
        AND a.type<>'investment' AND a.currency<>CASE WHEN ars>0 THEN 'ARS' ELSE 'USD' END) THEN RAISE EXCEPTION 'Revisá el importe y la moneda de la transferencia'; END IF;
  END IF;
  IF kind='move' AND (network_fee>0 OR network_terms IS NOT NULL) THEN
    withdrawn_quantity := (p_operation#>>'{movement,quantity_from}')::numeric;
    IF withdrawn_quantity IS NULL OR withdrawn_quantity<=0 OR network_fee<>round(network_fee,8) OR withdrawn_quantity<>round(withdrawn_quantity,8)
      OR network_fee>=withdrawn_quantity OR network_fee<0
      OR round((p_operation#>>'{movement,quantity_to}')::numeric,8) IS DISTINCT FROM withdrawn_quantity-network_fee THEN
      RAISE EXCEPTION 'Revisá el total retirado, la comisión de red y las unidades que llegan';
    END IF;
    SELECT * INTO source_before FROM public.assets WHERE id=(p_operation#>>'{from,id}')::uuid;
    network_terms := home_intelligence_private.investment_fee_terms(network_terms,network_fee,'asset',coalesce(source_before.ticker,'unidades'));
  END IF;
  IF purpose IN ('buy','swap') THEN
    acquired_payload := CASE WHEN kind='swap' THEN p_operation->'to' ELSE p_operation->'asset' END;
    SELECT coalesce(sum(CASE WHEN f->>'mode'='received' THEN (f->>'quantity')::numeric ELSE 0 END),0),
      coalesce(sum(CASE WHEN f->>'mode'<>'received' AND f->>'currency'='ARS' THEN (f->>'amount')::numeric ELSE 0 END),0),
      coalesce(sum(CASE WHEN f->>'mode'<>'received' AND f->>'currency'='USD' THEN (f->>'amount')::numeric ELSE 0 END),0)
      INTO received_fee_total,acquisition_fee_ars,acquisition_fee_usd FROM jsonb_array_elements(p_fees) f;
    acquired_payload := acquired_payload || jsonb_build_object(
      'cost_basis_ars',coalesce((acquired_payload->>'cost_basis_ars')::numeric,0)+acquisition_fee_ars,
      'cost_basis_usd',coalesce((acquired_payload->>'cost_basis_usd')::numeric,0)+acquisition_fee_usd);
    IF received_fee_total>0 THEN
      IF (acquired_payload->>'quantity')::numeric IS NULL OR (acquired_payload->>'quantity')::numeric<=received_fee_total THEN
        RAISE EXCEPTION 'Las unidades netas recibidas deben ser positivas';
      END IF;
      acquired_payload := acquired_payload || jsonb_build_object('quantity',(acquired_payload->>'quantity')::numeric-received_fee_total);
    END IF;
    p_operation := jsonb_set(p_operation,CASE WHEN kind='swap' THEN ARRAY['to'] ELSE ARRAY['asset'] END,acquired_payload);
  END IF;
  PERFORM set_config('home_intelligence.operation_context',jsonb_build_object('id',v_operation_id,'component','principal')::text,true);
  IF kind='change' THEN
    result_id := public.apply_asset_change(p_operation->'asset', (p_operation->'movement') || jsonb_build_object('movement_date',operation_date));
    target_id := result_id;
  ELSIF kind='swap' THEN
    result_id := public.apply_asset_swap(p_operation->'from',p_operation->'to',(p_operation->'movement') || jsonb_build_object('movement_date',operation_date));
    target_id := result_id;
  ELSIF kind='move' THEN
    result_id := public.apply_asset_move(p_operation->'from',p_operation->'to',(p_operation->'movement') || jsonb_build_object('movement_date',operation_date));
    target_id := result_id;
  ELSIF kind='cash' THEN
    IF (p_operation#>>'{movement,created_by}')::uuid IS DISTINCT FROM actor THEN RAISE EXCEPTION 'No autorizado' USING ERRCODE='42501'; END IF;
    INSERT INTO public.investment_movements(account_id,type,amount_ars,amount_usd,category_id,movement_date,notes,created_by)
    VALUES(v_account_id,purpose,coalesce((p_operation#>>'{movement,amount_ars}')::numeric,0),coalesce((p_operation#>>'{movement,amount_usd}')::numeric,0),
      (p_operation#>>'{movement,category_id}')::uuid,operation_date,p_operation#>>'{movement,notes}',actor) RETURNING id INTO result_id;
  ELSE
    transaction_data := p_operation->'transaction';
    IF (transaction_data->>'created_by')::uuid IS DISTINCT FROM actor
      OR transaction_data->>'transaction_type' IS DISTINCT FROM 'transfer'
      OR coalesce((transaction_data->>'is_projected')::boolean,false)
      OR coalesce((transaction_data->>'is_account_opening_balance')::boolean,false) THEN RAISE EXCEPTION 'Transferencia inválida' USING ERRCODE='42501'; END IF;
    -- Match ordinary transfer insert ownership, and additionally validate both carteras.
    FOR seen IN SELECT a.id FROM public.accounts a WHERE a.type='investment' AND a.id IN (
      (transaction_data->>'account_id')::uuid,(transaction_data->>'destination_account_id')::uuid
    ) LOOP PERFORM public._assert_can_mutate_investment_account(seen,is_admin); END LOOP;
    INSERT INTO public.transactions(category_id,description,account_id,destination_account_id,amount_ars,amount_usd_oficial,amount_usd_crypto,
      transaction_type,is_balance_deducting,is_projected,transaction_date,month,year,notes,created_by,updated_by)
    VALUES((transaction_data->>'category_id')::uuid,transaction_data->>'description',(transaction_data->>'account_id')::uuid,
      (transaction_data->>'destination_account_id')::uuid,coalesce((transaction_data->>'amount_ars')::numeric,0),
      coalesce((transaction_data->>'amount_usd_oficial')::numeric,0),0,'transfer',false,false,operation_date,
      extract(month from operation_date),extract(year from operation_date),transaction_data->>'notes',actor,actor) RETURNING id INTO result_id;
  END IF;
  IF kind='move' AND (network_fee>0 OR network_terms IS NOT NULL) THEN
    -- The positions already include this fee. Split only the movement record;
    -- do not debit the source a second time.
    UPDATE public.investment_movements SET quantity_delta=-(withdrawn_quantity-network_fee)
      WHERE investment_movements.operation_id=v_operation_id AND type='move' AND asset_id=source_before.id;
    PERFORM set_config('home_intelligence.operation_context',jsonb_build_object('id',v_operation_id,'component','fee_expense')::text,true);
    INSERT INTO public.investment_movements(account_id,type,asset_id,amount_ars,amount_usd,quantity_delta,
      cost_basis_removed_ars,cost_basis_removed_usd,movement_date,notes,created_by,fee_terms)
    VALUES(v_account_id,'fee',CASE WHEN network_fee>0 THEN source_before.id ELSE NULL END,0,0,CASE WHEN network_fee>0 THEN -network_fee ELSE NULL END,
      round((source_before.cost_basis_ars-(p_operation#>>'{from,cost_basis_ars}')::numeric)*network_fee/withdrawn_quantity,2),
      round((source_before.cost_basis_usd-(p_operation#>>'{from,cost_basis_usd}')::numeric)*network_fee/withdrawn_quantity,2),
      operation_date,CASE WHEN network_terms->>'coverage'='free' THEN 'Comisión de red sin cargo' WHEN network_terms->>'coverage'='subsidized' THEN 'Comisión de red bonificada o subsidiada' ELSE 'Comisión de red incluida en el retiro' END,actor,network_terms);
  END IF;
  FOR fee IN SELECT value FROM jsonb_array_elements(p_fees) LOOP
    component := CASE WHEN fee->>'mode'='received' THEN 'fee_received'
      WHEN purpose IN ('buy','swap') THEN 'fee_acquisition' WHEN purpose='sell' THEN 'fee_disposal' ELSE 'fee_expense' END;
    amount := coalesce((fee->>'amount')::numeric,0);
    quantity := coalesce((fee->>'quantity')::numeric,0);
    IF fee->>'mode' IS NULL OR fee->>'mode' NOT IN ('cash','asset','received') OR amount<0 OR amount<>round(amount,2)
      OR amount>999999999999.99 OR quantity<0 OR quantity<>round(quantity,8) THEN
      RAISE EXCEPTION 'Comisión inválida' USING ERRCODE='23514';
    END IF;
    IF fee->>'mode'<>'received' AND (fee->>'currency' IS NULL OR fee->>'currency' NOT IN ('ARS','USD') OR amount<0) THEN
      RAISE EXCEPTION 'Indicá el importe real y la moneda de la comisión' USING ERRCODE='23514';
    END IF;
    ars := CASE WHEN fee->>'currency'='ARS' THEN amount ELSE 0 END;
    usd := CASE WHEN fee->>'currency'='USD' THEN amount ELSE 0 END;
    fee_unit := CASE WHEN fee->>'mode'='cash' THEN fee->>'currency' ELSE coalesce(fee#>>'{terms,denomination}','unidades') END;
    IF fee->>'mode'='received' THEN SELECT coalesce(ticker,'unidades') INTO fee_unit FROM public.assets WHERE id=target_id; END IF;
    terms := home_intelligence_private.investment_fee_terms(fee->'terms',CASE WHEN fee->>'mode'='cash' THEN amount ELSE quantity END,fee->>'mode',fee_unit);
    IF (fee->>'mode'='cash' AND quantity<>0) OR (fee->>'mode'<>'cash' AND quantity=0 AND amount<>0) OR (fee->>'mode'='received' AND amount<>0) THEN RAISE EXCEPTION 'Una comisión sin cargo no puede modificar saldo ni costo base'; END IF;
    PERFORM set_config('home_intelligence.operation_context',jsonb_build_object('id',v_operation_id,'component',component)::text,true);
    IF (fee->>'mode'='cash' AND amount=0) OR (fee->>'mode'<>'cash' AND quantity=0) THEN
      INSERT INTO public.investment_movements(account_id,type,counter_asset_id,amount_ars,amount_usd,movement_date,notes,created_by,fee_terms)
      VALUES(v_account_id,'fee',CASE WHEN component IN ('fee_acquisition','fee_received') THEN target_id ELSE NULL END,0,0,operation_date,coalesce(nullif(fee->>'label',''),'Comisión sin cargo efectivo'),actor,terms);
      CONTINUE;
    END IF;
    IF fee->>'mode'='cash' THEN
      INSERT INTO public.investment_movements(account_id,type,counter_asset_id,amount_ars,amount_usd,movement_date,notes,created_by,fee_terms)
      VALUES(v_account_id,'fee',CASE WHEN component='fee_acquisition' THEN target_id ELSE NULL END,-ars,-usd,operation_date,
        coalesce(nullif(fee->>'label',''),'Comisión de la operación'),actor,terms);
    ELSE
      IF quantity<=0 THEN RAISE EXCEPTION 'Indicá la cantidad cobrada como comisión'; END IF;
      IF fee->>'mode'='received' THEN
        IF purpose NOT IN ('buy','swap') OR target_id IS NULL THEN RAISE EXCEPTION 'La comisión en unidades recibidas solo corresponde a compras o swaps'; END IF;
        seen := target_id;
      ELSE seen := (fee->>'asset_id')::uuid;
        IF component='fee_acquisition' AND seen=target_id THEN RAISE EXCEPTION 'Para descontar la comisión de las unidades compradas, elegí Retenida de lo recibido'; END IF;
      END IF;
      IF fee->>'mode'<>'received' THEN PERFORM public._assert_can_mutate_asset(seen,is_admin); END IF;
      SELECT * INTO fee_asset FROM public.assets a WHERE a.id=seen FOR UPDATE;
      IF fee_asset.account_id<>v_account_id OR fee_asset.quantity IS NULL OR (fee->>'mode'<>'received' AND fee_asset.quantity<quantity) OR fee_asset.status<>'open' THEN RAISE EXCEPTION 'No hay unidades suficientes para pagar la comisión. Actualizá los saldos y revisá los datos.' USING ERRCODE='40001'; END IF;
      terms := home_intelligence_private.investment_fee_terms(fee->'terms',quantity,fee->>'mode',coalesce(fee_asset.ticker,'unidades'));
      removed_ars := CASE WHEN fee->>'mode'='received' THEN 0 ELSE round(fee_asset.cost_basis_ars*quantity/fee_asset.quantity,2) END;
      removed_usd := CASE WHEN fee->>'mode'='received' THEN 0 ELSE round(fee_asset.cost_basis_usd*quantity/fee_asset.quantity,2) END;
      IF fee->>'mode'='received' THEN ars:=0; usd:=0; END IF;
      IF fee->>'mode'<>'received' THEN
      PERFORM public.apply_asset_change(jsonb_build_object('id',seen,'expected_position_version',fee_asset.position_version,
        'quantity',fee_asset.quantity-quantity,'cost_basis_ars',fee_asset.cost_basis_ars-removed_ars,
        'cost_basis_usd',fee_asset.cost_basis_usd-removed_usd,'status',CASE WHEN fee_asset.quantity=quantity THEN 'closed' ELSE 'open' END,
        'closed_at',operation_date,'updated_by',actor),NULL);
      END IF;
      INSERT INTO public.investment_movements(account_id,type,asset_id,counter_asset_id,amount_ars,amount_usd,quantity_delta,
        cost_basis_removed_ars,cost_basis_removed_usd,movement_date,notes,created_by,fee_terms)
      VALUES(v_account_id,'fee',seen,CASE WHEN component='fee_acquisition' THEN target_id ELSE NULL END,-ars,-usd,-quantity,
        removed_ars,removed_usd,operation_date,coalesce(nullif(fee->>'label',''),'Comisión en unidades'),actor,terms);
    END IF;

  END LOOP;
  IF p_cashback IS NOT NULL AND p_cashback<>'null'::jsonb THEN
    IF p_cashback->>'date' IS NOT NULL THEN
      operation_date := (p_cashback->>'date')::date;
      IF operation_date::text IS DISTINCT FROM p_cashback->>'date' THEN RAISE EXCEPTION 'Fecha de cashback inválida'; END IF;
    END IF;
    IF operation_date>(current_timestamp AT TIME ZONE coalesce((SELECT name FROM pg_catalog.pg_timezone_names WHERE lower(name)=(SELECT lower(value) FROM public.settings WHERE key='user_timezone') LIMIT 1),'America/Argentina/Buenos_Aires'))::date THEN RAISE EXCEPTION 'El cashback ya acreditado no puede tener una fecha futura'; END IF;
    quantity := (p_cashback->>'quantity')::numeric; amount := coalesce((p_cashback->>'amount')::numeric,0);
    IF quantity IS NULL OR quantity<=0 OR quantity<>round(quantity,8) OR amount<0 OR amount<>round(amount,2)
      OR p_cashback->>'currency' IS NULL OR p_cashback->>'currency' NOT IN ('ARS','USD') OR purpose NOT IN ('expense') THEN RAISE EXCEPTION 'Cashback acreditado inválido'; END IF;
    v_account_id := (p_cashback->>'account_id')::uuid;
    PERFORM public._assert_can_mutate_investment_account(v_account_id,is_admin);
    PERFORM set_config('home_intelligence.operation_context',jsonb_build_object('id',v_operation_id,'component','cashback')::text,true);
    IF p_cashback->>'asset_id' IS NOT NULL THEN
      seen := (p_cashback->>'asset_id')::uuid;
      PERFORM public._assert_can_mutate_asset(seen,is_admin);
      SELECT * INTO target FROM public.assets a WHERE a.id=seen FOR UPDATE;
      IF target.account_id<>v_account_id OR target.type<>'crypto' OR target.coin_id IS DISTINCT FROM p_cashback->>'coin_id' THEN RAISE EXCEPTION 'El activo de cashback no corresponde a la cartera o cripto elegida'; END IF;
    ELSE
      IF coalesce(length(p_cashback->>'coin_id'),0) NOT BETWEEN 1 AND 80 OR coalesce(length(p_cashback->>'symbol'),0) NOT BETWEEN 1 AND 30 THEN RAISE EXCEPTION 'Elegí la cripto del cashback'; END IF;
      PERFORM pg_advisory_xact_lock(hashtextextended('home-intelligence:cashback:'||v_account_id::text||':'||actor::text||':'||(p_cashback->>'coin_id'),0));
      SELECT * INTO target FROM public.assets a WHERE a.account_id=v_account_id AND a.coin_id=p_cashback->>'coin_id'
        AND a.type='crypto' AND a.status='open' AND a.created_by=actor AND (is_admin OR public.can_modify_own('asset')) ORDER BY a.created_at,a.id LIMIT 1 FOR UPDATE;
      seen := target.id;
    END IF;
    IF seen IS NULL THEN
      seen := public.apply_asset_change(jsonb_build_object('account_id',v_account_id,'type','crypto','name',p_cashback->>'name',
        'ticker',p_cashback->>'symbol','coin_id',p_cashback->>'coin_id','quantity',quantity,'cost_basis_ars',0,'cost_basis_usd',0,
        'opened_at',operation_date,'created_by',actor),NULL);
    ELSE
      PERFORM public.apply_asset_change(jsonb_build_object('id',seen,'expected_position_version',target.position_version,
        'quantity',coalesce(target.quantity,0)+quantity,'status','open','updated_by',actor),NULL);
    END IF;
    IF p_cashback->>'category_id' IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.categories c WHERE c.id=(p_cashback->>'category_id')::uuid AND c.type='income') THEN RAISE EXCEPTION 'La categoría de cashback debe ser de ingreso'; END IF;
    INSERT INTO public.investment_movements(account_id,type,asset_id,amount_ars,amount_usd,quantity_delta,category_id,movement_date,notes,created_by)
    VALUES(v_account_id,'income',seen,CASE WHEN p_cashback->>'currency'='ARS' THEN amount ELSE 0 END,
      CASE WHEN p_cashback->>'currency'='USD' THEN amount ELSE 0 END,quantity,(p_cashback->>'category_id')::uuid,operation_date,'Cashback acreditado',actor);
  END IF;
  PERFORM set_config('home_intelligence.operation_context',coalesce(before_context,''),true);
  RETURN result_id;
END;
$$;
ALTER FUNCTION public.apply_investment_operation(jsonb,jsonb,jsonb,jsonb) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.apply_investment_operation(jsonb,jsonb,jsonb,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.apply_investment_operation(jsonb,jsonb,jsonb,jsonb) TO authenticated,service_role;


CREATE OR REPLACE FUNCTION "public"."investment_movement_dependency_ids"("p_movement_id" "uuid") RETURNS "uuid"[]
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_target public.investment_movements%ROWTYPE;
  v_pair_id uuid;
  v_pair_asset_id uuid;
  v_contract_source_id uuid;
  v_contract_settled_id uuid;
  v_assets uuid[] := ARRAY[]::uuid[];
  v_groups uuid[] := ARRAY[]::uuid[];
  v_operations uuid[] := ARRAY[]::uuid[];
  v_contracts uuid[] := ARRAY[]::uuid[];
  v_linked uuid[] := ARRAY[]::uuid[];
  v_sorted uuid[];
  v_changed boolean;
  v_row record;
BEGIN
  SELECT * INTO v_target FROM public.investment_movements WHERE id = p_movement_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Movimiento no encontrado'; END IF;
  IF v_target.operation_id IS NOT NULL THEN v_operations := array_append(v_operations,v_target.operation_id); END IF;
  IF v_target.type = 'valuation' THEN RETURN ARRAY[]::uuid[]; END IF;
  IF v_target.asset_id IS NOT NULL THEN v_assets := array_append(v_assets, v_target.asset_id); END IF;
  IF v_target.counter_asset_id IS NOT NULL THEN v_assets := array_append(v_assets, v_target.counter_asset_id); END IF;
  IF v_target.type = 'move' THEN
    SELECT id, asset_id INTO v_pair_id, v_pair_asset_id
    FROM public.investment_movements
    WHERE group_id = v_target.group_id AND type = 'move' AND id <> p_movement_id;
    IF v_pair_asset_id IS NOT NULL AND NOT v_pair_asset_id = ANY(v_assets) THEN
      v_assets := array_append(v_assets, v_pair_asset_id);
    END IF;
  END IF;
  IF v_target.dual_investment_id IS NOT NULL THEN
    SELECT source_asset_id, settled_asset_id INTO v_contract_source_id, v_contract_settled_id
    FROM public.dual_investments WHERE id = v_target.dual_investment_id;
    IF v_contract_source_id IS NOT NULL AND NOT v_contract_source_id = ANY(v_assets) THEN
      v_assets := array_append(v_assets, v_contract_source_id);
    END IF;
    IF v_contract_settled_id IS NOT NULL AND NOT v_contract_settled_id = ANY(v_assets) THEN
      v_assets := array_append(v_assets, v_contract_settled_id);
    END IF;
  END IF;
  IF cardinality(v_assets) = 0 AND cardinality(v_operations)=0 THEN RETURN ARRAY[]::uuid[]; END IF;

  LOOP
    v_changed := false;
    FOR v_row IN
      SELECT m.id, m.asset_id, m.counter_asset_id, m.group_id, m.operation_id,
        m.dual_investment_id, d.source_asset_id AS contract_source_id,
        d.settled_asset_id AS contract_settled_id
      FROM public.investment_movements m
      LEFT JOIN public.dual_investments d ON d.id = m.dual_investment_id
      WHERE (m.created_at >= v_target.created_at OR m.operation_id=ANY(v_operations))
        AND m.type <> 'valuation'
        AND m.id <> p_movement_id
        AND (v_pair_id IS NULL OR m.id <> v_pair_id)
        AND NOT (v_target.type = 'dual_settle' AND m.type = 'dual_lock'
          AND m.dual_investment_id = v_target.dual_investment_id)
      ORDER BY m.created_at, m.id
    LOOP
      IF NOT COALESCE((
        v_row.asset_id = ANY(v_assets)
        OR v_row.counter_asset_id = ANY(v_assets)
        OR v_row.contract_source_id = ANY(v_assets)
        OR v_row.contract_settled_id = ANY(v_assets)
        OR v_row.operation_id = ANY(v_operations)
        OR v_row.group_id = ANY(v_groups)
        OR v_row.dual_investment_id = ANY(v_contracts)
      ), false) THEN CONTINUE; END IF;
      IF v_row.id = ANY(v_linked) THEN CONTINUE; END IF;
      v_linked := array_append(v_linked, v_row.id);
      IF v_row.operation_id IS NOT NULL AND NOT v_row.operation_id=ANY(v_operations) THEN v_operations:=array_append(v_operations,v_row.operation_id); END IF;
      v_changed := true;
      IF v_row.asset_id IS NOT NULL AND NOT v_row.asset_id = ANY(v_assets) THEN
        v_assets := array_append(v_assets, v_row.asset_id);
      END IF;
      IF v_row.counter_asset_id IS NOT NULL AND NOT v_row.counter_asset_id = ANY(v_assets) THEN
        v_assets := array_append(v_assets, v_row.counter_asset_id);
      END IF;
      IF v_row.contract_source_id IS NOT NULL AND NOT v_row.contract_source_id = ANY(v_assets) THEN
        v_assets := array_append(v_assets, v_row.contract_source_id);
      END IF;
      IF v_row.contract_settled_id IS NOT NULL AND NOT v_row.contract_settled_id = ANY(v_assets) THEN
        v_assets := array_append(v_assets, v_row.contract_settled_id);
      END IF;
      IF v_row.group_id IS NOT NULL AND NOT v_row.group_id = ANY(v_groups) THEN
        v_groups := array_append(v_groups, v_row.group_id);
      END IF;
      IF v_row.dual_investment_id IS NOT NULL AND NOT v_row.dual_investment_id = ANY(v_contracts) THEN
        v_contracts := array_append(v_contracts, v_row.dual_investment_id);
      END IF;
    END LOOP;
    EXIT WHEN NOT v_changed;
  END LOOP;
  SELECT array_agg(DISTINCT linked_id ORDER BY linked_id) INTO v_sorted
  FROM unnest(v_linked) AS linked_id;
  RETURN COALESCE(v_sorted, ARRAY[]::uuid[]);
END;
$$;

CREATE OR REPLACE FUNCTION "public"."correct_investment_movement"("p_movement_id" "uuid", "p_correction" "jsonb", "p_request_id" "uuid" DEFAULT NULL::"uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_is_admin boolean;
  v_m public.investment_movements%ROWTYPE;
  v_pair public.investment_movements%ROWTYPE;
  v_contract public.dual_investments%ROWTYPE;
  v_asset public.assets%ROWTYPE;
  v_request public.pending_edits%ROWTYPE;
  v_action text := p_correction->>'action';
  v_values jsonb := p_correction->'movement';
  v_positions jsonb := p_correction->'positions';
  v_linked jsonb := COALESCE(p_correction->'linkedMovements', '[]'::jsonb);
  v_contract_values jsonb := p_correction->'contract';
  v_position jsonb;
  v_linked_entry jsonb;
  v_linked_m public.investment_movements%ROWTYPE;
  v_linked_contract public.dual_investments%ROWTYPE;
  v_required_ids uuid[] := ARRAY[]::uuid[];
  v_supplied_ids uuid[] := ARRAY[]::uuid[];
  v_required_linked_ids uuid[] := ARRAY[]::uuid[];
  v_supplied_linked_ids uuid[] := ARRAY[]::uuid[];
  v_sorted_required uuid[];
  v_sorted_supplied uuid[];
  v_sorted_linked_supplied uuid[];
  v_before_positions jsonb := '[]'::jsonb;
  v_before_linked jsonb := '[]'::jsonb;
  v_before_linked_contracts jsonb := '[]'::jsonb;
  v_before jsonb;
  v_owner uuid;
  v_date date;
  v_ars numeric;
  v_usd numeric;
  v_qty numeric;
  v_counter_qty numeric;
  v_category_type text;
  v_pair_count integer;
  v_requested_by uuid;
  v_transfer public.transactions%ROWTYPE;
  v_transfer_values jsonb := p_correction->'transfer';
  v_transfer_amount numeric;
  v_transfer_currency text;
  v_allowed_operations jsonb;
  v_fee_terms jsonb;
  v_previous_operation_edits text := current_setting('home_intelligence.operation_edits',true);
BEGIN
  v_is_admin := public._assert_investment_rpc_actor(v_actor);
  -- JSON numbers are finite, but a direct RPC caller can send special numeric
  -- values as strings that PostgreSQL accepts when cast to numeric.
  IF p_correction::text ~* '"[[:space:]]*[+-]?(nan|inf(inity)?)[[:space:]]*"' THEN
    RAISE EXCEPTION 'Los importes y cantidades deben ser finitos';
  END IF;
  IF v_action NOT IN ('edit', 'delete')
    OR jsonb_typeof(v_positions) IS DISTINCT FROM 'array'
    OR jsonb_typeof(v_linked) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Corrección inválida';
  END IF;

  SELECT * INTO v_m FROM public.investment_movements
  WHERE id = p_movement_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Movimiento no encontrado'; END IF;

  IF p_request_id IS NOT NULL THEN
    IF NOT v_is_admin THEN RAISE EXCEPTION 'Solo un administrador puede aprobar la corrección'; END IF;
    SELECT * INTO v_request FROM public.pending_edits
    WHERE id = p_request_id AND status = 'pending' FOR UPDATE;
    IF NOT FOUND OR v_request.resource_type IS DISTINCT FROM 'investment_movement'
      OR v_request.resource_id IS DISTINCT FROM p_movement_id
      OR v_request.proposed_data IS DISTINCT FROM p_correction THEN
      RAISE EXCEPTION 'La solicitud no corresponde a esta corrección';
    END IF;
    v_requested_by := v_request.requested_by;
  ELSE
    v_requested_by := v_actor;
    IF NOT v_is_admin THEN
      SELECT created_by INTO v_owner FROM public.accounts WHERE id = v_m.account_id;
      IF NOT public.can_write()
        OR v_m.created_by IS DISTINCT FROM v_actor
        OR NOT public.can_modify_own('transaction')
        OR (v_owner IS DISTINCT FROM v_actor
          AND v_m.account_id IS DISTINCT FROM '00000000-0000-0000-0000-000000000099'::uuid) THEN
        RAISE EXCEPTION 'No tenés permiso para corregir este movimiento';
      END IF;
    END IF;
  END IF;

  IF v_m.updated_at IS DISTINCT FROM (p_correction->>'expectedUpdatedAt')::timestamptz THEN
    RAISE EXCEPTION 'El movimiento cambió; volvé a abrirlo antes de corregirlo';
  END IF;

  IF v_m.type = 'move' THEN
    IF v_m.group_id IS NULL THEN RAISE EXCEPTION 'El movimiento entre carteras no tiene pareja'; END IF;
    SELECT count(*) INTO v_pair_count FROM public.investment_movements
    WHERE group_id = v_m.group_id AND type = 'move';
    IF v_pair_count <> 2 THEN RAISE EXCEPTION 'El movimiento entre carteras no tiene exactamente dos partes'; END IF;
    SELECT * INTO v_pair FROM public.investment_movements
    WHERE group_id = v_m.group_id AND type = 'move' AND id <> v_m.id FOR UPDATE;
    IF v_pair.updated_at IS DISTINCT FROM (p_correction#>>'{move,expectedPairedUpdatedAt}')::timestamptz THEN
      RAISE EXCEPTION 'La otra parte del movimiento cambió; volvé a abrir la corrección';
    END IF;
    IF NOT v_is_admin THEN
      SELECT created_by INTO v_owner FROM public.accounts WHERE id = v_pair.account_id;
      IF v_pair.created_by IS DISTINCT FROM v_actor
        OR (v_owner IS DISTINCT FROM v_actor
          AND v_pair.account_id IS DISTINCT FROM '00000000-0000-0000-0000-000000000099'::uuid) THEN
        RAISE EXCEPTION 'No tenés permiso para corregir la otra parte del movimiento';
      END IF;
    END IF;
  END IF;

  -- A historical correction with later activity is one reviewed batch. The
  -- dependency function follows positions across swaps, paired moves and
  -- dual contracts; callers cannot omit a downstream cost-basis consumer.
  v_required_linked_ids := public.investment_movement_dependency_ids(p_movement_id);
  FOR v_linked_entry IN SELECT value FROM jsonb_array_elements(v_linked) LOOP
    IF jsonb_typeof(v_linked_entry) IS DISTINCT FROM 'object'
      OR (v_linked_entry->>'confirmed')::boolean IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'Revisá cada operación posterior vinculada';
    END IF;
    v_supplied_linked_ids := array_append(v_supplied_linked_ids, (v_linked_entry->>'id')::uuid);
  END LOOP;
  SELECT array_agg(DISTINCT linked_id ORDER BY linked_id) INTO v_sorted_linked_supplied
  FROM unnest(v_supplied_linked_ids) AS linked_id;
  v_sorted_linked_supplied := COALESCE(v_sorted_linked_supplied, ARRAY[]::uuid[]);
  IF cardinality(v_supplied_linked_ids) <> cardinality(v_required_linked_ids)
    OR v_sorted_linked_supplied IS DISTINCT FROM v_required_linked_ids THEN
    RAISE EXCEPTION 'Hay operaciones posteriores vinculadas; revisalas todas antes de corregir';
  END IF;

  FOR v_linked_entry IN SELECT value FROM jsonb_array_elements(v_linked) LOOP
    SELECT * INTO v_linked_m FROM public.investment_movements
    WHERE id = (v_linked_entry->>'id')::uuid FOR UPDATE;
    IF NOT FOUND OR v_linked_m.updated_at IS DISTINCT FROM
      (v_linked_entry->>'expectedUpdatedAt')::timestamptz THEN
      RAISE EXCEPTION 'Una operación posterior cambió; volvé a abrir la corrección';
    END IF;
    IF NOT v_is_admin THEN
      SELECT created_by INTO v_owner FROM public.accounts WHERE id = v_linked_m.account_id;
      IF v_linked_m.created_by IS DISTINCT FROM v_actor
        OR (v_owner IS DISTINCT FROM v_actor
          AND v_linked_m.account_id IS DISTINCT FROM '00000000-0000-0000-0000-000000000099'::uuid) THEN
        RAISE EXCEPTION 'No tenés permiso para corregir una operación posterior';
      END IF;
    END IF;
    IF (v_linked_entry->>'amountArs') IS NULL OR (v_linked_entry->>'amountUsd') IS NULL
      OR (v_linked_entry->>'costBasisRemovedArs')::numeric < 0
      OR (v_linked_entry->>'costBasisRemovedUsd')::numeric < 0 THEN
      RAISE EXCEPTION 'Importes inválidos en una operación posterior';
    END IF;
    v_ars := (v_linked_entry->>'amountArs')::numeric;
    v_usd := (v_linked_entry->>'amountUsd')::numeric;
    v_qty := (v_linked_entry->>'quantityDelta')::numeric;
    v_counter_qty := (v_linked_entry->>'counterQuantityDelta')::numeric;
    IF (v_linked_m.type IN ('expense', 'buy', 'fee') AND (v_ars > 0 OR v_usd > 0))
      OR (v_linked_m.type IN ('income', 'sell') AND (v_ars < 0 OR v_usd < 0))
      OR (v_linked_m.type IN ('swap', 'move', 'dual_lock', 'dual_settle')
        AND (v_ars <> 0 OR v_usd <> 0))
      OR (v_linked_m.type IN ('buy', 'income', 'dual_settle')
        AND v_linked_m.asset_id IS NOT NULL AND (v_qty IS NULL OR v_qty <= 0))
      OR (v_linked_m.type IN ('sell', 'expense', 'dual_lock', 'swap')
        AND v_linked_m.asset_id IS NOT NULL AND (v_qty IS NULL OR v_qty >= 0))
      OR (v_linked_m.type='fee' AND v_linked_m.asset_id IS NOT NULL AND (v_qty IS NULL OR v_qty>0))
      OR (v_linked_m.type = 'move'
        AND (v_qty IS NULL OR v_qty = 0
          OR sign(v_qty) IS DISTINCT FROM sign(v_linked_m.quantity_delta)))
      OR (v_linked_m.type = 'swap' AND (v_counter_qty IS NULL OR v_counter_qty <= 0)) THEN
      RAISE EXCEPTION 'El signo o la cantidad de una operación posterior no es válido';
    END IF;
    IF v_linked_m.type='fee' THEN PERFORM home_intelligence_private.corrected_investment_fee_terms(to_jsonb(v_linked_m),v_linked_entry); END IF;
    IF v_linked_m.asset_id IS NOT NULL THEN
      v_required_ids := array_append(v_required_ids, v_linked_m.asset_id);
    END IF;
    IF v_linked_m.counter_asset_id IS NOT NULL THEN
      v_required_ids := array_append(v_required_ids, v_linked_m.counter_asset_id);
    END IF;
    IF v_linked_m.dual_investment_id IS NOT NULL THEN
      SELECT * INTO v_linked_contract FROM public.dual_investments
      WHERE id = v_linked_m.dual_investment_id FOR UPDATE;
      IF NOT FOUND OR v_linked_contract.updated_at IS DISTINCT FROM
        (v_linked_entry->>'contractExpectedUpdatedAt')::timestamptz THEN
        RAISE EXCEPTION 'Un contrato posterior cambió; volvé a abrir la corrección';
      END IF;
      IF v_linked_contract.source_asset_id IS NOT NULL THEN
        v_required_ids := array_append(v_required_ids, v_linked_contract.source_asset_id);
      END IF;
      IF v_linked_contract.settled_asset_id IS NOT NULL THEN
        v_required_ids := array_append(v_required_ids, v_linked_contract.settled_asset_id);
      END IF;
      IF v_linked_m.type = 'dual_lock' AND (
        (v_linked_entry->>'principalCostBasisArs') IS NULL
        OR (v_linked_entry->>'principalCostBasisUsd') IS NULL
        OR (v_linked_entry->>'principalCostBasisArs')::numeric < 0
        OR (v_linked_entry->>'principalCostBasisUsd')::numeric < 0
      ) THEN
        RAISE EXCEPTION 'El costo del principal posterior no es válido';
      END IF;
      v_before_linked_contracts := v_before_linked_contracts || to_jsonb(v_linked_contract);
    END IF;
    v_before_linked := v_before_linked || to_jsonb(v_linked_m);
  END LOOP;

  IF v_m.type IN ('dual_lock', 'dual_settle') AND v_m.dual_investment_id IS NOT NULL THEN
    SELECT * INTO v_contract FROM public.dual_investments
    WHERE id = v_m.dual_investment_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Contrato dual no encontrado'; END IF;
    IF v_contract.updated_at IS DISTINCT FROM (v_contract_values->>'expectedUpdatedAt')::timestamptz THEN
      RAISE EXCEPTION 'El contrato dual cambió; volvé a abrir la corrección';
    END IF;
    IF v_contract.account_id IS DISTINCT FROM v_m.account_id
      OR (v_m.type = 'dual_lock' AND v_contract.source_asset_id IS DISTINCT FROM v_m.asset_id)
      OR (v_m.type = 'dual_settle' AND v_contract.settled_asset_id IS DISTINCT FROM v_m.asset_id) THEN
      RAISE EXCEPTION 'El movimiento no corresponde a este contrato dual';
    END IF;
    IF EXISTS (SELECT 1 FROM public.dual_investments WHERE rolled_from_id = v_contract.id)
      AND v_action = 'delete' THEN
      RAISE EXCEPTION 'Este contrato tiene un ciclo posterior; corregí ese ciclo primero';
    END IF;
  END IF;

  IF v_m.asset_id IS NOT NULL THEN v_required_ids := array_append(v_required_ids, v_m.asset_id); END IF;
  IF v_m.type = 'swap' OR (v_m.type='fee' AND v_m.counter_asset_id IS NOT NULL) THEN
    IF v_m.counter_asset_id IS NULL THEN RAISE EXCEPTION 'El swap no tiene activo de destino'; END IF;
    v_required_ids := array_append(v_required_ids, v_m.counter_asset_id);
  END IF;
  IF v_m.type = 'move' THEN
    IF v_pair.asset_id IS NULL THEN RAISE EXCEPTION 'La otra parte no tiene activo'; END IF;
    v_required_ids := array_append(v_required_ids, v_pair.asset_id);
  END IF;
  IF v_contract.id IS NOT NULL THEN
    v_required_ids := array_append(v_required_ids, v_contract.source_asset_id);
    IF v_contract.settled_asset_id IS NOT NULL THEN
      v_required_ids := array_append(v_required_ids, v_contract.settled_asset_id);
    END IF;
  END IF;
  SELECT array_agg(DISTINCT required_id ORDER BY required_id)
    INTO v_sorted_required FROM unnest(v_required_ids) AS required_id;
  v_sorted_required := COALESCE(v_sorted_required, ARRAY[]::uuid[]);

  FOR v_position IN SELECT value FROM jsonb_array_elements(v_positions) LOOP
    IF jsonb_typeof(v_position) IS DISTINCT FROM 'object' OR (v_position->>'id') IS NULL THEN
      RAISE EXCEPTION 'Posición corregida inválida';
    END IF;
    v_supplied_ids := array_append(v_supplied_ids, (v_position->>'id')::uuid);
  END LOOP;
  SELECT array_agg(DISTINCT supplied_id ORDER BY supplied_id)
    INTO v_sorted_supplied FROM unnest(v_supplied_ids) AS supplied_id;
  v_sorted_supplied := COALESCE(v_sorted_supplied, ARRAY[]::uuid[]);
  IF cardinality(v_supplied_ids) <> cardinality(v_sorted_required)
    OR v_sorted_supplied IS DISTINCT FROM v_sorted_required THEN
    RAISE EXCEPTION 'Indicá el estado corregido de cada posición vinculada';
  END IF;
  IF cardinality(v_sorted_required) > 0
    AND (p_correction->>'confirmedPositions')::boolean IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Confirmá los valores finales de las posiciones vinculadas';
  END IF;

  FOR v_position IN SELECT value FROM jsonb_array_elements(v_positions) LOOP
    SELECT * INTO v_asset FROM public.assets
    WHERE id = (v_position->>'id')::uuid FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Posición vinculada no encontrada'; END IF;
    IF NOT v_is_admin AND (
      v_asset.created_by IS DISTINCT FROM v_actor
      OR NOT public.can_modify_own('asset')
    ) THEN
      RAISE EXCEPTION 'No tenés permiso para corregir la posición vinculada';
    END IF;
    IF v_asset.updated_at IS DISTINCT FROM (v_position->>'expectedUpdatedAt')::timestamptz THEN
      RAISE EXCEPTION 'Una posición cambió; volvé a abrir la corrección';
    END IF;
    IF (v_position->>'costBasisArs') IS NULL
      OR (v_position->>'costBasisUsd') IS NULL
      OR (v_position->>'status') IS NULL
      OR (v_position->>'quantity')::numeric < 0
      OR (v_position->>'costBasisArs')::numeric < 0
      OR (v_position->>'costBasisUsd')::numeric < 0
      OR (v_position->>'currentUnitPriceArs')::numeric < 0
      OR (v_position->>'currentUnitPriceUsd')::numeric < 0
      OR (v_position->>'statedValueArs')::numeric < 0
      OR (v_position->>'statedValueUsd')::numeric < 0
      OR v_position->>'status' NOT IN ('open', 'closed') THEN
      RAISE EXCEPTION 'Los valores corregidos de la posición no son válidos';
    END IF;
    v_before_positions := v_before_positions || to_jsonb(v_asset);
  END LOOP;
  IF public.investment_movement_dependency_ids(p_movement_id)
    IS DISTINCT FROM v_required_linked_ids THEN
    RAISE EXCEPTION 'Apareció otra operación vinculada; volvé a abrir la corrección';
  END IF;

  IF v_m.operation_id IS NOT NULL THEN
    SELECT * INTO v_transfer FROM public.transactions WHERE operation_id=v_m.operation_id FOR UPDATE;
    IF FOUND THEN
      IF v_transfer_values IS NULL OR (v_transfer_values->>'id')::uuid IS DISTINCT FROM v_transfer.id
        OR (v_transfer_values->>'expectedUpdatedAt')::timestamptz IS DISTINCT FROM v_transfer.updated_at THEN
        RAISE EXCEPTION 'La transferencia vinculada cambió o falta revisarla' USING ERRCODE='40001';
      END IF;
      IF NOT v_is_admin AND (v_transfer.created_by IS DISTINCT FROM v_actor OR NOT public.can_modify_own('transaction')) THEN
        RAISE EXCEPTION 'No tenés permiso para corregir la transferencia vinculada' USING ERRCODE='42501';
      END IF;
      v_transfer_amount := (v_transfer_values->>'amount')::numeric;
      v_transfer_currency := v_transfer_values->>'currency';
      IF v_transfer_amount IS NULL OR v_transfer_amount<=0 OR v_transfer_amount<>round(v_transfer_amount,2)
        OR v_transfer_currency IS NULL OR v_transfer_currency NOT IN ('ARS','USD')
        OR EXISTS(SELECT 1 FROM public.accounts a WHERE a.id IN (v_transfer.account_id,v_transfer.destination_account_id)
          AND a.type<>'investment' AND a.currency<>v_transfer_currency) THEN RAISE EXCEPTION 'El importe o la moneda de la transferencia no son válidos'; END IF;
    END IF;
  END IF;
  SELECT coalesce(jsonb_agg(DISTINCT operation_id::text),'[]'::jsonb) INTO v_allowed_operations
    FROM public.investment_movements WHERE operation_id IS NOT NULL
      AND (id=v_m.id OR id=v_pair.id OR id=ANY(v_required_linked_ids));
  PERFORM set_config('home_intelligence.operation_edits',v_allowed_operations::text,true);
  v_before := jsonb_build_object(
    'movement', to_jsonb(v_m),
    'transfer', CASE WHEN v_transfer.id IS NOT NULL THEN to_jsonb(v_transfer) ELSE NULL END,
    'paired_movement', CASE WHEN v_m.type = 'move' THEN to_jsonb(v_pair) ELSE NULL END,
    'positions', v_before_positions,
    'linked_movements', v_before_linked,
    'linked_contracts', v_before_linked_contracts,
    'contract', CASE WHEN v_contract.id IS NOT NULL THEN to_jsonb(v_contract) ELSE NULL END
  );

  IF v_action = 'edit' THEN
    IF jsonb_typeof(v_values) IS DISTINCT FROM 'object' THEN
      RAISE EXCEPTION 'Faltan los datos editados del movimiento';
    END IF;
    v_date := (v_values->>'date')::date;
    v_ars := (v_values->>'amountArs')::numeric;
    v_usd := (v_values->>'amountUsd')::numeric;
    v_qty := (v_values->>'quantityDelta')::numeric;
    v_counter_qty := (v_values->>'counterQuantityDelta')::numeric;
    IF v_date IS NULL OR v_ars IS NULL OR v_usd IS NULL
      OR length(COALESCE(v_values->>'notes', '')) > 2000 THEN
      RAISE EXCEPTION 'Fecha, montos o notas inválidos';
    END IF;
    IF (v_values->>'costBasisRemovedArs')::numeric < 0
      OR (v_values->>'costBasisRemovedUsd')::numeric < 0 THEN
      RAISE EXCEPTION 'El costo base retirado no puede ser negativo';
    END IF;

    IF v_m.type = 'opening' AND (v_ars < 0 OR v_usd < 0) THEN
      RAISE EXCEPTION 'El efectivo inicial no puede ser negativo';
    ELSIF v_m.type = 'conversion' AND v_ars * v_usd >= 0 THEN
      RAISE EXCEPTION 'La conversión debe entregar una moneda y recibir la otra';
    ELSIF v_m.type IN ('expense', 'buy', 'fee') AND (v_ars > 0 OR v_usd > 0) THEN
      RAISE EXCEPTION 'Este movimiento no puede acreditar efectivo';
    ELSIF v_m.type IN ('income', 'sell') AND (v_ars < 0 OR v_usd < 0) THEN
      RAISE EXCEPTION 'Este movimiento no puede descontar efectivo';
    ELSIF v_m.type IN ('swap', 'move', 'valuation', 'dual_lock', 'dual_settle')
      AND (v_ars <> 0 OR v_usd <> 0) THEN
      RAISE EXCEPTION 'Este movimiento no altera el efectivo';
    END IF;
    IF v_m.type IN ('buy', 'income', 'dual_settle') AND v_m.asset_id IS NOT NULL
      AND (v_qty IS NULL OR v_qty <= 0) THEN
      RAISE EXCEPTION 'La cantidad acreditada debe ser positiva';
    ELSIF v_m.type IN ('sell', 'expense', 'dual_lock', 'swap') AND v_m.asset_id IS NOT NULL
      AND (v_qty IS NULL OR v_qty >= 0) THEN
      RAISE EXCEPTION 'La cantidad descontada debe ser negativa';
    END IF;
    IF v_m.type='fee' THEN
      v_fee_terms := home_intelligence_private.corrected_investment_fee_terms(to_jsonb(v_m),v_values);
      v_values := v_values || jsonb_build_object('feeTerms',v_fee_terms);
      p_correction := jsonb_set(p_correction,ARRAY['movement'],v_values);
    END IF;
    IF v_m.type = 'swap' AND (v_counter_qty IS NULL OR v_counter_qty <= 0) THEN
      RAISE EXCEPTION 'La cantidad recibida en el swap debe ser positiva';
    END IF;

    IF v_m.operation_component='fee_received' AND (v_ars<>0 OR v_usd<>0 OR coalesce((v_values->>'costBasisRemovedArs')::numeric,0)<>0 OR coalesce((v_values->>'costBasisRemovedUsd')::numeric,0)<>0) THEN
      RAISE EXCEPTION 'La comisión retenida en unidades conserva el costo de adquisición';
    END IF;
    IF v_m.operation_component='cashback' AND v_values->>'categoryId' IS NULL THEN
      NULL;
    ELSIF v_m.type IN ('expense', 'income') THEN
      SELECT type INTO v_category_type FROM public.categories
      WHERE id = (v_values->>'categoryId')::uuid;
      IF v_category_type IS DISTINCT FROM v_m.type THEN
        RAISE EXCEPTION 'La categoría no corresponde al movimiento';
      END IF;
    ELSIF (v_values->>'categoryId')::uuid IS DISTINCT FROM v_m.category_id THEN
      RAISE EXCEPTION 'Este movimiento no permite cambiar categoría';
    END IF;

    IF v_m.type = 'move' THEN
      IF (p_correction#>>'{move,quantityFrom}') IS NULL
        OR (p_correction#>>'{move,quantityTo}') IS NULL
        OR (p_correction#>>'{move,quantityFrom}')::numeric <= 0
        OR (p_correction#>>'{move,quantityTo}')::numeric <= 0 THEN
        RAISE EXCEPTION 'Las cantidades del movimiento entre carteras deben ser positivas';
      END IF;
      UPDATE public.investment_movements SET
        quantity_delta = CASE WHEN quantity_delta < 0
          THEN -(p_correction#>>'{move,quantityFrom}')::numeric
          ELSE (p_correction#>>'{move,quantityTo}')::numeric END,
        movement_date = v_date,
        notes = NULLIF(v_values->>'notes', ''),
        updated_at = now()
      WHERE id IN (v_m.id, v_pair.id);
    ELSE
      UPDATE public.investment_movements SET
        amount_ars = v_ars,
        fee_terms = CASE WHEN v_m.type='fee' THEN v_fee_terms ELSE fee_terms END,
        amount_usd = v_usd,
        quantity_delta = v_qty,
        counter_quantity_delta = v_counter_qty,
        cost_basis_removed_ars = (v_values->>'costBasisRemovedArs')::numeric,
        cost_basis_removed_usd = (v_values->>'costBasisRemovedUsd')::numeric,
        category_id = (v_values->>'categoryId')::uuid,
        movement_date = v_date,
        notes = NULLIF(v_values->>'notes', ''),
        updated_at = now()
      WHERE id = v_m.id;
    END IF;

    IF v_m.type = 'dual_lock' THEN
      IF v_contract.id IS NOT NULL AND (
        v_contract.status NOT IN ('pending', 'cancelled', 'settled')
        OR v_contract_values IS NULL
        OR v_contract.updated_at IS DISTINCT FROM (v_contract_values->>'expectedUpdatedAt')::timestamptz
        OR (v_contract.status = 'settled' AND NOT EXISTS (
          SELECT 1 FROM jsonb_array_elements(v_linked) AS linked_entry
          JOIN public.investment_movements linked_m
            ON linked_m.id = (linked_entry->>'id')::uuid
          WHERE linked_m.type = 'dual_settle'
            AND linked_m.dual_investment_id = v_contract.id
        ))
      ) THEN
        RAISE EXCEPTION 'Revisá la liquidación vinculada y volvé a abrir el bloqueo dual';
      END IF;
      IF v_contract.id IS NOT NULL THEN
        IF (v_contract_values->>'principalCostBasisArs')::numeric < 0
          OR (v_contract_values->>'principalCostBasisUsd')::numeric < 0
          OR (v_contract_values->>'strikePrice')::numeric <= 0
          OR (v_contract_values->>'apy')::numeric < 0 THEN
          RAISE EXCEPTION 'Los valores del contrato dual no son válidos';
        END IF;
        UPDATE public.dual_investments SET
          principal_quantity = abs(v_qty),
          principal_cost_basis_ars = (v_contract_values->>'principalCostBasisArs')::numeric,
          principal_cost_basis_usd = (v_contract_values->>'principalCostBasisUsd')::numeric,
          strike_price = (v_contract_values->>'strikePrice')::numeric,
          apy = (v_contract_values->>'apy')::numeric,
          subscribed_at = v_date,
          notes = NULLIF(v_contract_values->>'notes', ''),
          updated_by = v_actor,
          updated_at = now()
        WHERE id = v_contract.id;
      END IF;
    ELSIF v_m.type = 'dual_settle' THEN
      IF v_contract.id IS NOT NULL AND (
        v_contract.status NOT IN ('settled', 'cancelled')
        OR v_contract_values IS NULL
        OR v_contract.updated_at IS DISTINCT FROM (v_contract_values->>'expectedUpdatedAt')::timestamptz
      ) THEN
        RAISE EXCEPTION 'Solo se puede corregir la liquidación de un contrato liquidado y sin cambios recientes';
      END IF;
      IF v_contract.id IS NOT NULL THEN
        UPDATE public.dual_investments SET
          settled_quantity = CASE WHEN v_contract.status = 'settled' THEN v_qty ELSE settled_quantity END,
          settled_at = CASE WHEN v_contract.status = 'settled' THEN v_date ELSE settled_at END,
          exercised = CASE WHEN v_contract.status = 'settled' THEN (v_contract_values->>'exercised')::boolean ELSE exercised END,
          notes = NULLIF(v_contract_values->>'notes', ''),
          updated_by = v_actor,
          updated_at = now()
        WHERE id = v_contract.id;
      END IF;
    END IF;
  ELSE
    IF v_m.type = 'dual_lock' THEN
      IF v_contract.id IS NOT NULL AND v_contract.status NOT IN ('pending', 'cancelled') THEN
        RAISE EXCEPTION 'Primero revertí la liquidación del contrato';
      END IF;
      DELETE FROM public.investment_movements WHERE id = v_m.id;
      IF v_contract.id IS NOT NULL THEN
        DELETE FROM public.dual_investments WHERE id = v_contract.id;
      END IF;
    ELSIF v_m.type = 'dual_settle' THEN
      IF v_contract.id IS NOT NULL AND v_contract.status NOT IN ('settled', 'cancelled') THEN
        RAISE EXCEPTION 'Esta liquidación ya no corresponde a un contrato cerrado';
      END IF;
      DELETE FROM public.investment_movements WHERE id = v_m.id;
      IF v_contract.id IS NOT NULL THEN
        UPDATE public.dual_investments SET
          status = 'pending', exercised = NULL, settled_asset_id = NULL,
          settled_quantity = NULL, settled_at = NULL,
          updated_by = v_actor, updated_at = now()
        WHERE id = v_contract.id;
      END IF;
    ELSIF v_m.type = 'move' THEN
      DELETE FROM public.investment_movements WHERE id IN (v_m.id, v_pair.id);
    ELSE
      DELETE FROM public.investment_movements WHERE id = v_m.id;
    END IF;
  END IF;

  IF v_m.operation_id IS NOT NULL AND v_action='delete' THEN
    DELETE FROM public.investment_movements WHERE operation_id=v_m.operation_id;
    DELETE FROM public.transactions WHERE operation_id=v_m.operation_id;
  ELSIF v_transfer.id IS NOT NULL THEN
    UPDATE public.transactions SET amount_ars=CASE WHEN v_transfer_currency='ARS' THEN v_transfer_amount ELSE 0 END,
      amount_usd_oficial=CASE WHEN v_transfer_currency='USD' THEN v_transfer_amount ELSE 0 END,amount_usd_crypto=0,
      transaction_date=v_date,month=extract(month from v_date),year=extract(year from v_date),
      transaction_occurred_at=CASE WHEN v_transfer_values ? 'occurredAt' THEN (v_transfer_values->>'occurredAt')::timestamptz ELSE transaction_occurred_at END,
      notes=nullif(v_transfer_values->>'notes',''),updated_by=v_actor,updated_at=clock_timestamp()
      WHERE id=v_transfer.id;
  END IF;

  FOR v_linked_entry IN SELECT value FROM jsonb_array_elements(v_linked) LOOP
    SELECT * INTO v_linked_m FROM public.investment_movements
    WHERE id = (v_linked_entry->>'id')::uuid FOR UPDATE;
    v_qty := (v_linked_entry->>'quantityDelta')::numeric;
    UPDATE public.investment_movements SET
      fee_terms = CASE WHEN v_linked_m.type='fee' THEN home_intelligence_private.corrected_investment_fee_terms(to_jsonb(v_linked_m),v_linked_entry) ELSE fee_terms END,
      amount_ars = (v_linked_entry->>'amountArs')::numeric,
      amount_usd = (v_linked_entry->>'amountUsd')::numeric,
      quantity_delta = v_qty,
      counter_quantity_delta = (v_linked_entry->>'counterQuantityDelta')::numeric,
      cost_basis_removed_ars = (v_linked_entry->>'costBasisRemovedArs')::numeric,
      cost_basis_removed_usd = (v_linked_entry->>'costBasisRemovedUsd')::numeric,
      updated_at = now()
    WHERE id = v_linked_m.id;
    IF v_linked_m.type = 'dual_lock' AND v_linked_m.dual_investment_id IS NOT NULL THEN
      UPDATE public.dual_investments SET
        principal_quantity = abs(v_qty),
        principal_cost_basis_ars = (v_linked_entry->>'principalCostBasisArs')::numeric,
        principal_cost_basis_usd = (v_linked_entry->>'principalCostBasisUsd')::numeric,
        updated_by = v_actor, updated_at = now()
      WHERE id = v_linked_m.dual_investment_id;
    ELSIF v_linked_m.type = 'dual_settle' AND v_linked_m.dual_investment_id IS NOT NULL THEN
      UPDATE public.dual_investments SET
        settled_quantity = v_qty,
        updated_by = v_actor, updated_at = now()
      WHERE id = v_linked_m.dual_investment_id AND status = 'settled';
    END IF;
  END LOOP;

  FOR v_position IN SELECT value FROM jsonb_array_elements(v_positions) LOOP
    UPDATE public.assets SET
      quantity = (v_position->>'quantity')::numeric,
      cost_basis_ars = (v_position->>'costBasisArs')::numeric,
      cost_basis_usd = (v_position->>'costBasisUsd')::numeric,
      current_unit_price_ars = (v_position->>'currentUnitPriceArs')::numeric,
      current_unit_price_usd = (v_position->>'currentUnitPriceUsd')::numeric,
      stated_value_ars = (v_position->>'statedValueArs')::numeric,
      stated_value_usd = (v_position->>'statedValueUsd')::numeric,
      status = v_position->>'status',
      closed_at = CASE WHEN v_position->>'status' = 'closed'
        THEN COALESCE(closed_at, CURRENT_DATE) ELSE NULL END,
      updated_by = v_actor,
      updated_at = now()
    WHERE id = (v_position->>'id')::uuid;
  END LOOP;

  INSERT INTO public.investment_history_corrections (
    account_id, movement_id, action, before_data, after_data,
    requested_by, applied_by, pending_edit_id
  ) VALUES (
    v_m.account_id, v_m.id, v_action, v_before, p_correction,
    v_requested_by, v_actor, p_request_id
  );

  IF p_request_id IS NOT NULL THEN
    UPDATE public.pending_edits SET
      status = 'approved', resolved_by = v_actor, resolved_at = now()
    WHERE id = p_request_id;
  END IF;
  PERFORM set_config('home_intelligence.operation_edits',coalesce(v_previous_operation_edits,''),true);
END;
$$;

COMMIT;
