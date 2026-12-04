BEGIN;

CREATE FUNCTION public.account_statement_snapshot(p_account uuid, p_from date, p_to date)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  actor_role text;
  account_data jsonb;
  movements jsonb;
  movement_count integer;
  balance_data jsonb;
BEGIN
  IF auth.role() IS DISTINCT FROM 'authenticated' THEN
    RAISE EXCEPTION 'No tenés permiso para descargar estados' USING ERRCODE = '42501';
  END IF;
  SELECT p.role INTO actor_role FROM public.profiles p
  WHERE p.id = auth.uid() AND NOT p.is_system AND p.deleted_at IS NULL;
  IF actor_role NOT IN ('admin', 'member') OR actor_role IS NULL THEN
    RAISE EXCEPTION 'No tenés permiso para descargar estados' USING ERRCODE = '42501';
  END IF;
  IF p_from IS NULL OR p_to IS NULL OR p_from > p_to OR p_account IS NULL THEN
    RAISE EXCEPTION 'La cuenta o el período no son válidos' USING ERRCODE = '22023';
  END IF;
  SELECT jsonb_build_object(
    'id', a.id, 'name', a.name, 'currency', a.currency,
    'initial_balance', a.initial_balance, 'initial_balance_date', a.initial_balance_date
  ) INTO account_data FROM public.accounts a
  WHERE a.id = p_account AND (actor_role = 'admin' OR a.created_by = auth.uid());
  IF account_data IS NULL THEN
    RAISE EXCEPTION 'Cuenta no encontrada' USING ERRCODE = 'P0002';
  END IF;

  WITH selected AS (
    SELECT t.id, t.transaction_date, t.transaction_occurred_at, t.description,
      t.transaction_type, t.account_id, t.destination_account_id,
      t.amount_ars, t.amount_usd_oficial, t.amount_usd_crypto,
      CASE WHEN c.id IS NULL THEN NULL ELSE jsonb_build_object('name', c.name) END AS category,
      CASE WHEN origin.id IS NULL THEN NULL ELSE jsonb_build_object('name', origin.name) END AS account,
      CASE WHEN destination.id IS NULL THEN NULL ELSE jsonb_build_object('name', destination.name) END AS destination_account
    FROM public.transactions t
    LEFT JOIN public.categories c ON c.id = t.category_id
    LEFT JOIN public.accounts origin ON origin.id = t.account_id
    LEFT JOIN public.accounts destination ON destination.id = t.destination_account_id
    WHERE NOT t.is_projected AND NOT t.is_account_opening_balance
      AND t.transaction_date BETWEEN p_from AND p_to
      AND (
        t.account_id = p_account
        OR (t.destination_account_id = p_account AND t.transaction_type IN ('transfer', 'expense'))
      )
    ORDER BY t.transaction_date, t.transaction_occurred_at NULLS LAST, t.id
    LIMIT 10001
  )
  SELECT coalesce(jsonb_agg(to_jsonb(s) ORDER BY s.transaction_date, s.transaction_occurred_at NULLS LAST, s.id), '[]'::jsonb),
    count(*)::integer
  INTO movements, movement_count FROM selected s;
  IF movement_count > 10000 THEN
    RAISE EXCEPTION 'El período tiene demasiados movimientos. Elegí uno más corto.' USING ERRCODE = '54000';
  END IF;

  -- STABLE functions use the calling statement's snapshot for both reads.
  balance_data := public.account_balance_snapshot(false, ARRAY[p_from - 1, p_to], ARRAY[p_account], false);
  IF NOT (balance_data->'account_ids' @> jsonb_build_array(p_account)) THEN
    RAISE EXCEPTION 'No se pudieron calcular los saldos' USING ERRCODE = 'P0001';
  END IF;
  RETURN jsonb_build_object('account', account_data, 'rows', movements, 'days', balance_data->'days');
END;
$$;

REVOKE ALL ON FUNCTION public.account_statement_snapshot(uuid, date, date) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.account_statement_snapshot(uuid, date, date) TO authenticated;

COMMIT;
