BEGIN;

-- A relation-shaped return type for PostgREST's to-one computed relationship.
-- It has no independently queryable rows; the function below re-reads the
-- transaction under caller RLS instead of trusting any supplied composite.
CREATE VIEW public.transaction_fx_values WITH (security_invoker = true) AS
  SELECT NULL::numeric AS ars, NULL::numeric AS usd_oficial, NULL::numeric AS usd_crypto WHERE false;
GRANT SELECT ON public.transaction_fx_values TO authenticated;

CREATE FUNCTION public.transaction_fx_projection(p_transaction public.transactions)
RETURNS SETOF public.transaction_fx_values ROWS 1
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT CASE WHEN t.is_account_opening_balance THEN f.ars WHEN p.transaction_id IS NOT NULL THEN g.ars ELSE t.amount_ars END,
         CASE WHEN t.is_account_opening_balance THEN f.usd_oficial WHEN p.transaction_id IS NOT NULL THEN g.usd_oficial ELSE t.amount_usd_oficial END,
         CASE WHEN t.is_account_opening_balance THEN f.usd_crypto WHEN p.transaction_id IS NOT NULL THEN g.usd_crypto ELSE t.amount_usd_crypto END
  FROM public.transactions t
  LEFT JOIN public.accounts a ON a.id = t.account_id
  LEFT JOIN public.investment_transfer_provenance p ON p.transaction_id = t.id
  LEFT JOIN LATERAL public.account_reference_amounts(a.id) f ON t.is_account_opening_balance
  LEFT JOIN LATERAL public.generated_transfer_amounts(t.id) g ON p.transaction_id IS NOT NULL
  WHERE t.id = (p_transaction).id
$$;
REVOKE ALL ON FUNCTION public.transaction_fx_projection(public.transactions) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.transaction_fx_projection(public.transactions) TO authenticated;

COMMIT;
