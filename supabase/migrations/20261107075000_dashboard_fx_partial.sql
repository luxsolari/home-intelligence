BEGIN;
-- Add metadata only: period amounts remain the known numeric subtotals.
DO $patch$
DECLARE d text; old text; replacement text;
BEGIN
  SELECT pg_get_functiondef('public.balance_page_snapshot(integer,integer,boolean,boolean)'::regprocedure) INTO d;
  old := '    coalesce(sum(a.amount * a.factor) FILTER (WHERE NOT a.savings AND NOT a.is_account_opening_balance), 0) AS non_savings_balance';
  replacement := old || E',\n    coalesce(bool_or(a.id IS NOT NULL AND NOT a.is_account_opening_balance AND a.amount IS NULL), false) AS partial';
  IF position(old in d)=0 OR position(old in replace(d,old,''))<>0 THEN
    RAISE EXCEPTION 'unsupported dashboard period totals definition';
  END IF;
  EXECUTE replace(d,old,replacement);
END $patch$;
COMMIT;
