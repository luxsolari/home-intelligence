SET client_encoding = 'UTF8';

-- A correction changes an event and every linked current-state row in one
-- transaction. The previous values remain in this audit table even when the
-- history event is deleted. Only the guarded RPC below can write audit rows.
CREATE TABLE public.investment_history_corrections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL,
  movement_id uuid NOT NULL,
  action text NOT NULL CHECK (action IN ('edit', 'delete')),
  before_data jsonb NOT NULL,
  after_data jsonb NOT NULL,
  requested_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  applied_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  pending_edit_id uuid REFERENCES public.pending_edits(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX investment_history_corrections_account_idx
  ON public.investment_history_corrections(account_id, created_at DESC);
CREATE INDEX investment_history_corrections_movement_idx
  ON public.investment_history_corrections(movement_id);

ALTER TABLE public.investment_history_corrections ENABLE ROW LEVEL SECURITY;
CREATE POLICY investment_history_corrections_select ON public.investment_history_corrections
  FOR SELECT TO authenticated
  USING ((SELECT public.is_admin())
    OR requested_by = (SELECT auth.uid())
    OR applied_by = (SELECT auth.uid()));
REVOKE ALL ON public.investment_history_corrections FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.investment_history_corrections TO authenticated;
GRANT ALL ON public.investment_history_corrections TO service_role;

-- Member requests for either an edit or a deletion carry the full correction
-- proposal in pending_edits. Approval calls the same RPC as a direct change.
ALTER TABLE public.pending_edits
  DROP CONSTRAINT IF EXISTS pending_edits_resource_type_check;
ALTER TABLE public.pending_edits
  ADD CONSTRAINT pending_edits_resource_type_check
  CHECK (resource_type IN ('transaction', 'subscription', 'account', 'asset', 'investment_movement'));

CREATE INDEX investment_movements_created_at_id_idx
  ON public.investment_movements(created_at, id);

-- Follow later position effects through swaps, paired moves, and dual contracts.
-- A correction must explicitly review every movement in this closure.
CREATE OR REPLACE FUNCTION public.investment_movement_dependency_ids(p_movement_id uuid)
RETURNS uuid[]
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $$
DECLARE
  v_target public.investment_movements%ROWTYPE;
  v_pair_id uuid;
  v_pair_asset_id uuid;
  v_contract_source_id uuid;
  v_contract_settled_id uuid;
  v_assets uuid[] := ARRAY[]::uuid[];
  v_groups uuid[] := ARRAY[]::uuid[];
  v_contracts uuid[] := ARRAY[]::uuid[];
  v_linked uuid[] := ARRAY[]::uuid[];
  v_sorted uuid[];
  v_changed boolean;
  v_row record;
BEGIN
  SELECT * INTO v_target FROM public.investment_movements WHERE id = p_movement_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Movimiento no encontrado'; END IF;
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
  IF cardinality(v_assets) = 0 THEN RETURN ARRAY[]::uuid[]; END IF;

  LOOP
    v_changed := false;
    FOR v_row IN
      SELECT m.id, m.asset_id, m.counter_asset_id, m.group_id,
        m.dual_investment_id, d.source_asset_id AS contract_source_id,
        d.settled_asset_id AS contract_settled_id
      FROM public.investment_movements m
      LEFT JOIN public.dual_investments d ON d.id = m.dual_investment_id
      WHERE m.created_at >= v_target.created_at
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
        OR v_row.group_id = ANY(v_groups)
        OR v_row.dual_investment_id = ANY(v_contracts)
      ), false) THEN CONTINUE; END IF;
      IF v_row.id = ANY(v_linked) THEN CONTINUE; END IF;
      v_linked := array_append(v_linked, v_row.id);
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

REVOKE ALL ON FUNCTION public.investment_movement_dependency_ids(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.investment_movement_dependency_ids(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.correct_investment_movement(
  p_movement_id uuid,
  p_correction jsonb,
  p_request_id uuid DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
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
    IF (v_linked_m.type IN ('expense', 'buy') AND (v_ars > 0 OR v_usd > 0))
      OR (v_linked_m.type IN ('income', 'sell') AND (v_ars < 0 OR v_usd < 0))
      OR (v_linked_m.type IN ('swap', 'move', 'dual_lock', 'dual_settle')
        AND (v_ars <> 0 OR v_usd <> 0))
      OR (v_linked_m.type IN ('buy', 'income', 'dual_settle')
        AND v_linked_m.asset_id IS NOT NULL AND (v_qty IS NULL OR v_qty <= 0))
      OR (v_linked_m.type IN ('sell', 'expense', 'dual_lock', 'swap')
        AND v_linked_m.asset_id IS NOT NULL AND (v_qty IS NULL OR v_qty >= 0))
      OR (v_linked_m.type = 'move'
        AND (v_qty IS NULL OR v_qty = 0
          OR sign(v_qty) IS DISTINCT FROM sign(v_linked_m.quantity_delta)))
      OR (v_linked_m.type = 'swap' AND (v_counter_qty IS NULL OR v_counter_qty <= 0)) THEN
      RAISE EXCEPTION 'El signo o la cantidad de una operación posterior no es válido';
    END IF;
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
  IF v_m.type = 'swap' THEN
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

  v_before := jsonb_build_object(
    'movement', to_jsonb(v_m),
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
    ELSIF v_m.type IN ('expense', 'buy') AND (v_ars > 0 OR v_usd > 0) THEN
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
    IF v_m.type = 'swap' AND (v_counter_qty IS NULL OR v_counter_qty <= 0) THEN
      RAISE EXCEPTION 'La cantidad recibida en el swap debe ser positiva';
    END IF;

    IF v_m.type IN ('expense', 'income') THEN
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

  FOR v_linked_entry IN SELECT value FROM jsonb_array_elements(v_linked) LOOP
    SELECT * INTO v_linked_m FROM public.investment_movements
    WHERE id = (v_linked_entry->>'id')::uuid FOR UPDATE;
    v_qty := (v_linked_entry->>'quantityDelta')::numeric;
    UPDATE public.investment_movements SET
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
END;
$$;

REVOKE ALL ON FUNCTION public.correct_investment_movement(uuid, jsonb, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.correct_investment_movement(uuid, jsonb, uuid)
  TO authenticated, service_role;
