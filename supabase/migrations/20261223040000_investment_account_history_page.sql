-- Bounded, filtered page of one investment account's combined movement and
-- transfer history. SECURITY INVOKER keeps table RLS authoritative.
CREATE FUNCTION public.investment_account_history_page(
  p_account_id uuid,
  p_page integer DEFAULT 1,
  p_page_size integer DEFAULT 25,
  p_query text DEFAULT NULL,
  p_type text DEFAULT NULL,
  p_asset_id uuid DEFAULT NULL,
  p_from date DEFAULT NULL,
  p_to date DEFAULT NULL
)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$
  WITH params AS (
    SELECT
      greatest(1, coalesce(p_page, 1)) AS requested_page,
      least(greatest(coalesce(p_page_size, 25), 1), 100) AS page_size,
      lower(translate(
        trim(coalesce(p_query, '')),
        'áàäâãéèëêíìïîóòöôõúùüûñçÁÀÄÂÃÉÈËÊÍÌÏÎÓÒÖÔÕÚÙÜÛÑÇ',
        'aaaaaeeeeiiiiooooouuuuncAAAAAEEEEIIIIOOOOOUUUUNC'
      )) AS normalized_query,
      nullif(lower(trim(coalesce(p_type, ''))), '') AS type_filter,
      p_asset_id AS asset_filter,
      p_from AS from_filter,
      p_to AS to_filter
  ),
  movement_entries AS (
    SELECT
      'mov-' || m.id::text AS id,
      'movement'::text AS kind,
      m.type::text AS type,
      m.movement_date::text AS date,
      m.occurred_at,
      m.created_at,
      m.amount_ars::numeric AS amount_ars,
      m.amount_usd::numeric AS amount_usd,
      m.notes AS description,
      m.asset_id,
      a.name AS asset_name,
      m.counter_asset_id,
      ca.name AS counter_asset_name,
      c.name AS category_name,
      m.quantity_delta::numeric AS quantity_delta,
      m.counter_quantity_delta::numeric AS counter_quantity_delta,
      m.cost_basis_removed_ars::numeric AS cost_basis_removed_ars,
      m.cost_basis_removed_usd::numeric AS cost_basis_removed_usd,
      m.operation_id,
      m.operation_component::text AS operation_component,
      m.fee_terms,
      m.cost_basis_known,
      p_account_id AS account_id,
      acc.name AS account_name,
      CASE
        WHEN m.fee_terms->>'coverage' = 'free' THEN 'sin cargo gratis bonificada'
        WHEN m.fee_terms->>'coverage' = 'subsidized' THEN 'bonificada subsidiada'
        ELSE ''
      END AS fee_search_text
    FROM public.investment_movements m
    JOIN public.accounts acc ON acc.id = m.account_id
    LEFT JOIN public.assets a ON a.id = m.asset_id
    LEFT JOIN public.assets ca ON ca.id = m.counter_asset_id
    LEFT JOIN public.categories c ON c.id = m.category_id
    WHERE m.account_id = p_account_id
  ),
  transfer_entries AS (
    SELECT
      'tx-' || t.id::text AS id,
      'transfer'::text AS kind,
      CASE WHEN t.destination_account_id = p_account_id THEN 'deposit' ELSE 'withdraw' END AS type,
      t.transaction_date::text AS date,
      t.transaction_occurred_at AS occurred_at,
      t.created_at,
      (CASE WHEN t.destination_account_id = p_account_id THEN 1 ELSE -1 END) * coalesce(t.amount_ars, 0)::numeric AS amount_ars,
      (CASE WHEN t.destination_account_id = p_account_id THEN 1 ELSE -1 END) * coalesce(t.amount_usd_oficial, 0)::numeric AS amount_usd,
      t.description,
      null::uuid AS asset_id,
      null::text AS asset_name,
      null::uuid AS counter_asset_id,
      null::text AS counter_asset_name,
      null::text AS category_name,
      null::numeric AS quantity_delta,
      null::numeric AS counter_quantity_delta,
      null::numeric AS cost_basis_removed_ars,
      null::numeric AS cost_basis_removed_usd,
      t.operation_id,
      t.operation_component::text AS operation_component,
      null::jsonb AS fee_terms,
      null::boolean AS cost_basis_known,
      p_account_id AS account_id,
      acc.name AS account_name,
      ''::text AS fee_search_text
    FROM public.transactions t
    JOIN public.accounts acc ON acc.id = p_account_id
    WHERE t.transaction_type = 'transfer'
      AND t.is_projected = false
      AND (t.account_id = p_account_id OR t.destination_account_id = p_account_id)
  ),
  combined AS (
    SELECT e.*,
      lower(translate(
        concat_ws(' ',
          CASE e.type
            WHEN 'fee' THEN 'Comisión'
            WHEN 'deposit' THEN 'Depósito'
            WHEN 'withdraw' THEN 'Retiro'
            WHEN 'opening' THEN 'Efectivo inicial'
            WHEN 'buy' THEN 'Compra'
            WHEN 'sell' THEN 'Venta'
            WHEN 'conversion' THEN 'Conversión'
            WHEN 'swap' THEN 'Swap'
            WHEN 'move' THEN 'Movimiento entre carteras'
            WHEN 'valuation' THEN 'Revaluación'
            WHEN 'expense' THEN 'Gasto'
            WHEN 'income' THEN 'Ingreso'
            WHEN 'dual_lock' THEN 'Bloqueo inversión dual'
            WHEN 'dual_settle' THEN 'Liquidación inversión dual'
            ELSE e.type
          END,
          e.asset_name,
          e.counter_asset_name,
          e.category_name,
          e.description,
          e.fee_search_text
        ),
        'áàäâãéèëêíìïîóòöôõúùüûñçÁÀÄÂÃÉÈËÊÍÌÏÎÓÒÖÔÕÚÙÜÛÑÇ',
        'aaaaaeeeeiiiiooooouuuuncAAAAAEEEEIIIIOOOOOUUUUNC'
      )) AS search_text
    FROM (
      SELECT * FROM movement_entries
      UNION ALL
      SELECT * FROM transfer_entries
    ) e
  ),
  filtered AS (
    SELECT c.*
    FROM combined c
    CROSS JOIN params p
    WHERE (p.type_filter IS NULL OR c.type = p.type_filter)
      AND (p.asset_filter IS NULL OR c.asset_id = p.asset_filter OR c.counter_asset_id = p.asset_filter)
      AND (p.from_filter IS NULL OR (c.date IS NOT NULL AND c.date >= p.from_filter::text))
      AND (p.to_filter IS NULL OR (c.date IS NOT NULL AND c.date <= p.to_filter::text))
      AND NOT EXISTS (
        SELECT 1
        FROM regexp_split_to_table(p.normalized_query, '\s+') AS term
        WHERE term <> '' AND position(term IN c.search_text) = 0
      )
  ),
  counts AS (
    SELECT
      (SELECT count(*) FROM combined) AS all_count,
      (SELECT count(*) FROM filtered) AS total_count
  ),
  bounds AS (
    SELECT
      p.page_size,
      greatest(
        1,
        least(
          p.requested_page,
          greatest(ceil(c.total_count::numeric / p.page_size)::integer, 1)
        )
      ) AS current_page,
      c.all_count,
      c.total_count
    FROM params p
    CROSS JOIN counts c
  ),
  numbered AS (
    SELECT f.*,
      row_number() OVER (
        ORDER BY f.date DESC NULLS LAST,
          f.occurred_at DESC NULLS LAST,
          f.created_at DESC NULLS LAST,
          f.id DESC
      ) AS rn
    FROM filtered f
  )
  SELECT jsonb_build_object(
    'items', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', n.id,
        'kind', n.kind,
        'type', n.type,
        'date', n.date,
        'occurred_at', n.occurred_at,
        'created_at', n.created_at,
        'amount_ars', n.amount_ars,
        'amount_usd', n.amount_usd,
        'description', n.description,
        'asset_name', n.asset_name,
        'category_name', n.category_name,
        'asset_id', n.asset_id,
        'counter_asset_id', n.counter_asset_id,
        'counter_asset_name', n.counter_asset_name,
        'quantity_delta', n.quantity_delta,
        'counter_quantity_delta', n.counter_quantity_delta,
        'cost_basis_removed_ars', n.cost_basis_removed_ars,
        'cost_basis_removed_usd', n.cost_basis_removed_usd,
        'operation_id', n.operation_id,
        'operation_component', n.operation_component,
        'account_id', n.account_id,
        'account_name', n.account_name,
        'fee_terms', n.fee_terms,
        'cost_basis_known', n.cost_basis_known
      ) ORDER BY n.rn)
      FROM numbered n
      CROSS JOIN bounds b
      WHERE n.rn > (b.current_page - 1) * b.page_size
        AND n.rn <= b.current_page * b.page_size
    ), '[]'::jsonb),
    'totalCount', (SELECT total_count FROM bounds),
    'allCount', (SELECT all_count FROM bounds),
    'page', (SELECT current_page FROM bounds),
    'pageSize', (SELECT page_size FROM bounds),
    'assets', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', x.asset_id, 'name', x.asset_name) ORDER BY x.asset_name, x.asset_id)
      FROM (
        SELECT DISTINCT asset_id, asset_name
        FROM (
          SELECT asset_id, asset_name FROM movement_entries WHERE asset_id IS NOT NULL
          UNION ALL
          SELECT counter_asset_id, counter_asset_name FROM movement_entries WHERE counter_asset_id IS NOT NULL
        ) y
        WHERE asset_name IS NOT NULL
      ) x
    ), '[]'::jsonb)
  )
$$;

REVOKE ALL ON FUNCTION public.investment_account_history_page(uuid, integer, integer, text, text, uuid, date, date) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.investment_account_history_page(uuid, integer, integer, text, text, uuid, date, date) TO authenticated;
