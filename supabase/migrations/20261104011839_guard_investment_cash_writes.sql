BEGIN;

-- Rows exist only inside the writing transaction and are consumed at validation.
CREATE TABLE home_intelligence_private.investment_cash_checks (
  transaction_id xid8 NOT NULL,
  account_id uuid NOT NULL,
  delta_ars numeric NOT NULL,
  delta_usd numeric NOT NULL,
  PRIMARY KEY (transaction_id, account_id)
);
ALTER TABLE home_intelligence_private.investment_cash_checks OWNER TO postgres;
ALTER TABLE home_intelligence_private.investment_cash_checks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON home_intelligence_private.investment_cash_checks FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION home_intelligence_private.investment_cash_contribution(row_data jsonb, source_table text, account uuid)
RETURNS TABLE(ars numeric, usd numeric) LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT
    CASE WHEN source_table='investment_movements' THEN
      CASE WHEN row_data->>'account_id'=account::text
        AND NOT (row_data->>'type' IN ('expense','income') AND row_data->>'asset_id' IS NOT NULL)
        THEN coalesce((row_data->>'amount_ars')::numeric,0) ELSE 0 END
    WHEN row_data->>'transaction_type'='transfer' AND (row_data->>'is_projected')::boolean IS FALSE THEN
      coalesce((row_data->>'amount_ars')::numeric,0) *
        (CASE WHEN row_data->>'destination_account_id'=account::text THEN 1 ELSE 0 END
         - CASE WHEN row_data->>'account_id'=account::text THEN 1 ELSE 0 END)
    ELSE 0 END,
    CASE WHEN source_table='investment_movements' THEN
      CASE WHEN row_data->>'account_id'=account::text
        AND NOT (row_data->>'type' IN ('expense','income') AND row_data->>'asset_id' IS NOT NULL)
        THEN coalesce((row_data->>'amount_usd')::numeric,0) ELSE 0 END
    WHEN row_data->>'transaction_type'='transfer' AND (row_data->>'is_projected')::boolean IS FALSE THEN
      coalesce((row_data->>'amount_usd_oficial')::numeric,0) *
        (CASE WHEN row_data->>'destination_account_id'=account::text THEN 1 ELSE 0 END
         - CASE WHEN row_data->>'account_id'=account::text THEN 1 ELSE 0 END)
    ELSE 0 END;
$$;
ALTER FUNCTION home_intelligence_private.investment_cash_contribution(jsonb,text,uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION home_intelligence_private.investment_cash_contribution(jsonb,text,uuid) FROM PUBLIC, anon, authenticated, service_role;

-- VOLATILE is required: after a lock wait, see the preceding writer's commit.
CREATE FUNCTION home_intelligence_private.investment_cash_balance(account uuid)
RETURNS TABLE(ars numeric, usd numeric) LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(sum(c.ars),0), coalesce(sum(c.usd),0) FROM (
    SELECT m.amount_ars AS ars, m.amount_usd AS usd FROM public.investment_movements m
      WHERE m.account_id=account AND NOT (m.type IN ('expense','income') AND m.asset_id IS NOT NULL)
    UNION ALL
    SELECT t.amount_ars * (CASE WHEN t.destination_account_id=account THEN 1 ELSE 0 END - CASE WHEN t.account_id=account THEN 1 ELSE 0 END),
      t.amount_usd_oficial * (CASE WHEN t.destination_account_id=account THEN 1 ELSE 0 END - CASE WHEN t.account_id=account THEN 1 ELSE 0 END)
      FROM public.transactions t WHERE t.transaction_type='transfer' AND t.is_projected IS FALSE
        AND (t.account_id=account OR t.destination_account_id=account)
  ) c;
$$;
ALTER FUNCTION home_intelligence_private.investment_cash_balance(uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION home_intelligence_private.investment_cash_balance(uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION home_intelligence_private.queue_investment_cash_check() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  before_row jsonb := '{}'::jsonb;
  after_row jsonb := '{}'::jsonb;
  account uuid;
  before_cash record;
  after_cash record;
  difference_ars numeric;
  difference_usd numeric;
BEGIN
  IF TG_OP <> 'INSERT' THEN before_row := to_jsonb(OLD); END IF;
  IF TG_OP <> 'DELETE' THEN after_row := to_jsonb(NEW); END IF;
  FOR account IN SELECT a.id FROM public.accounts a WHERE a.type='investment' AND a.id IN (
    (before_row->>'account_id')::uuid, (before_row->>'destination_account_id')::uuid,
    (after_row->>'account_id')::uuid, (after_row->>'destination_account_id')::uuid
  ) ORDER BY a.id LOOP
    SELECT * INTO before_cash FROM home_intelligence_private.investment_cash_contribution(before_row,TG_TABLE_NAME,account);
    SELECT * INTO after_cash FROM home_intelligence_private.investment_cash_contribution(after_row,TG_TABLE_NAME,account);
    difference_ars := after_cash.ars - before_cash.ars;
    difference_usd := after_cash.usd - before_cash.usd;
    IF difference_ars=0 AND difference_usd=0 THEN CONTINUE; END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended('home-intelligence:investment-cash:' || account::text,0));
    INSERT INTO home_intelligence_private.investment_cash_checks(transaction_id,account_id,delta_ars,delta_usd)
      VALUES (pg_current_xact_id(),account,difference_ars,difference_usd)
      ON CONFLICT (transaction_id,account_id) DO UPDATE SET
        delta_ars=investment_cash_checks.delta_ars + EXCLUDED.delta_ars,
        delta_usd=investment_cash_checks.delta_usd + EXCLUDED.delta_usd;
  END LOOP;
  RETURN NULL;
END;
$$;
ALTER FUNCTION home_intelligence_private.queue_investment_cash_check() OWNER TO postgres;
REVOKE ALL ON FUNCTION home_intelligence_private.queue_investment_cash_check() FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION home_intelligence_private.validate_investment_cash() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  pending record;
  cash record;
BEGIN
  FOR pending IN SELECT * FROM home_intelligence_private.investment_cash_checks
    WHERE transaction_id=pg_current_xact_id() ORDER BY account_id LOOP
    -- Account deletion intentionally removes its complete ledger.
    IF EXISTS (SELECT FROM public.accounts WHERE id=pending.account_id AND type='investment') THEN
      SELECT * INTO cash FROM home_intelligence_private.investment_cash_balance(pending.account_id);
      IF (pending.delta_ars<0 AND cash.ars<0) OR (pending.delta_usd<0 AND cash.usd<0) THEN
        RAISE EXCEPTION 'El efectivo % de la cartera no alcanza para esta operación. Actualizá los saldos y revisá el monto.' ,
          CASE WHEN pending.delta_ars<0 AND cash.ars<0 THEN 'ARS' ELSE 'USD' END USING ERRCODE='40001';
      END IF;
    END IF;
  END LOOP;
  DELETE FROM home_intelligence_private.investment_cash_checks WHERE transaction_id=pg_current_xact_id();
  RETURN NULL;
END;
$$;
ALTER FUNCTION home_intelligence_private.validate_investment_cash() OWNER TO postgres;
REVOKE ALL ON FUNCTION home_intelligence_private.validate_investment_cash() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER queue_investment_cash AFTER INSERT OR UPDATE OR DELETE ON public.investment_movements
FOR EACH ROW EXECUTE FUNCTION home_intelligence_private.queue_investment_cash_check();
CREATE TRIGGER queue_investment_cash AFTER INSERT OR UPDATE OR DELETE ON public.transactions
FOR EACH ROW EXECUTE FUNCTION home_intelligence_private.queue_investment_cash_check();

-- Linked corrections may temporarily go negative; enforce the final transaction.
CREATE CONSTRAINT TRIGGER validate_investment_cash AFTER INSERT OR UPDATE OR DELETE ON public.investment_movements
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION home_intelligence_private.validate_investment_cash();
CREATE CONSTRAINT TRIGGER validate_investment_cash AFTER INSERT OR UPDATE OR DELETE ON public.transactions
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION home_intelligence_private.validate_investment_cash();

COMMIT;
