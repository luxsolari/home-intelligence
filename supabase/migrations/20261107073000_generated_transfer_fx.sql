BEGIN;
-- Display evidence is separate from the ledger and is captured only after a
-- trusted provenance row exists. Null quotes are deliberate immutable evidence.
CREATE TABLE public.generated_transfer_fx (
  transaction_id uuid PRIMARY KEY REFERENCES public.investment_transfer_provenance(transaction_id) ON DELETE CASCADE,
  transaction_date date,
  amount_ars numeric NOT NULL,
  amount_usd_oficial numeric NOT NULL,
  oficial jsonb,
  crypto jsonb
);
ALTER TABLE public.generated_transfer_fx ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.generated_transfer_fx FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.generated_transfer_fx TO authenticated;
CREATE POLICY generated_transfer_fx_select ON public.generated_transfer_fx FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.investment_transfer_provenance p WHERE p.transaction_id=generated_transfer_fx.transaction_id));

CREATE FUNCTION home_intelligence_private.capture_generated_transfer_fx() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  INSERT INTO public.generated_transfer_fx(transaction_id,transaction_date,amount_ars,amount_usd_oficial,oficial,crypto)
  SELECT t.id,t.transaction_date,coalesce(t.amount_ars,0),coalesce(t.amount_usd_oficial,0),
    (SELECT to_jsonb(r) FROM public.exchange_rates r WHERE r.rate_type='usd_oficial' AND r.recorded_at<=t.transaction_date AND CASE WHEN coalesce(t.amount_ars,0)<>0 AND coalesce(t.amount_usd_oficial,0)=0 THEN r.sell_rate>0 ELSE r.buy_rate>0 END
      ORDER BY r.recorded_at DESC,r.created_at DESC NULLS LAST,r.id DESC LIMIT 1),
    (SELECT to_jsonb(r) FROM public.exchange_rates r WHERE r.rate_type='usd_crypto' AND r.recorded_at<=t.transaction_date AND r.sell_rate>0
      ORDER BY r.recorded_at DESC,r.created_at DESC NULLS LAST,r.id DESC LIMIT 1)
  FROM public.transactions t WHERE t.id=NEW.transaction_id;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION home_intelligence_private.capture_generated_transfer_fx() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER capture_generated_transfer_fx AFTER INSERT ON public.investment_transfer_provenance
FOR EACH ROW EXECUTE FUNCTION home_intelligence_private.capture_generated_transfer_fx();
-- Existing trusted receipt-backed transfers receive snapshots once, at migration.
INSERT INTO public.generated_transfer_fx(transaction_id,transaction_date,amount_ars,amount_usd_oficial,oficial,crypto)
SELECT t.id,t.transaction_date,coalesce(t.amount_ars,0),coalesce(t.amount_usd_oficial,0),
 (SELECT to_jsonb(r) FROM public.exchange_rates r WHERE r.rate_type='usd_oficial' AND r.recorded_at<=t.transaction_date AND CASE WHEN coalesce(t.amount_ars,0)<>0 AND coalesce(t.amount_usd_oficial,0)=0 THEN r.sell_rate>0 ELSE r.buy_rate>0 END ORDER BY r.recorded_at DESC,r.created_at DESC NULLS LAST,r.id DESC LIMIT 1),
 (SELECT to_jsonb(r) FROM public.exchange_rates r WHERE r.rate_type='usd_crypto' AND r.recorded_at<=t.transaction_date AND r.sell_rate>0 ORDER BY r.recorded_at DESC,r.created_at DESC NULLS LAST,r.id DESC LIMIT 1)
FROM public.investment_transfer_provenance p JOIN public.transactions t ON t.id=p.transaction_id;

CREATE FUNCTION public.generated_transfer_amounts(p_transaction_id uuid)
RETURNS TABLE(ars numeric,usd_oficial numeric,usd_crypto numeric)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT CASE WHEN f.amount_ars<>0 THEN f.amount_ars WHEN f.amount_usd_oficial=0 THEN 0
             WHEN (f.oficial->>'buy_rate')::numeric>0 THEN f.amount_usd_oficial*(f.oficial->>'buy_rate')::numeric END,
        CASE WHEN f.amount_usd_oficial<>0 THEN f.amount_usd_oficial WHEN f.amount_ars=0 THEN 0
             WHEN (f.oficial->>'sell_rate')::numeric>0 THEN f.amount_ars/(f.oficial->>'sell_rate')::numeric END,
        CASE WHEN f.amount_ars<>0 AND f.amount_usd_oficial<>0 THEN NULL
             WHEN f.amount_ars=0 AND f.amount_usd_oficial=0 THEN 0
             WHEN (f.crypto->>'sell_rate')::numeric>0 THEN
               CASE WHEN f.amount_ars<>0 THEN f.amount_ars/(f.crypto->>'sell_rate')::numeric
                    WHEN (f.oficial->>'buy_rate')::numeric>0 THEN f.amount_usd_oficial*(f.oficial->>'buy_rate')::numeric/(f.crypto->>'sell_rate')::numeric END END
 FROM public.generated_transfer_fx f WHERE f.transaction_id=p_transaction_id
$$;
REVOKE ALL ON FUNCTION public.generated_transfer_amounts(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.generated_transfer_amounts(uuid) TO authenticated;

-- A private, transaction-scoped capability is installed only around the
-- validated correction's one transfer UPDATE. Unlike a custom GUC it cannot
-- be forged by authenticated callers, including within the same transaction.
CREATE TABLE home_intelligence_private.generated_transfer_fx_corrections (
  backend_pid integer NOT NULL,
  transaction_id xid8 NOT NULL,
  transfer_id uuid NOT NULL,
  PRIMARY KEY (backend_pid, transaction_id, transfer_id)
);
REVOKE ALL ON home_intelligence_private.generated_transfer_fx_corrections FROM PUBLIC, anon, authenticated, service_role;
-- The existing SECURITY DEFINER correction is owned by postgres.
GRANT SELECT, INSERT, DELETE ON home_intelligence_private.generated_transfer_fx_corrections TO postgres;

-- Prevent ledger edits from silently disconnecting immutable FX evidence.
CREATE FUNCTION home_intelligence_private.guard_generated_transfer_fx() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF (NEW.transaction_date,NEW.amount_ars,NEW.amount_usd_oficial,NEW.amount_usd_crypto) IS DISTINCT FROM
    (OLD.transaction_date,OLD.amount_ars,OLD.amount_usd_oficial,OLD.amount_usd_crypto)
    AND EXISTS (SELECT 1 FROM public.generated_transfer_fx f WHERE f.transaction_id=OLD.id)
   AND NOT EXISTS (SELECT 1 FROM home_intelligence_private.generated_transfer_fx_corrections c
     WHERE c.backend_pid=pg_backend_pid() AND c.transaction_id=pg_current_xact_id() AND c.transfer_id=OLD.id) THEN
   RAISE EXCEPTION 'generated transfer cash and date cannot be changed after FX capture';
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION home_intelligence_private.guard_generated_transfer_fx() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER guard_generated_transfer_fx BEFORE UPDATE OF transaction_date,amount_ars,amount_usd_oficial,amount_usd_crypto ON public.transactions
FOR EACH ROW EXECUTE FUNCTION home_intelligence_private.guard_generated_transfer_fx();

CREATE FUNCTION home_intelligence_private.guard_generated_transfer_fx_delete() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF current_setting('role') IN ('authenticated','anon','service_role') AND OLD.operation_id IS NOT NULL
    AND EXISTS (SELECT 1 FROM public.generated_transfer_fx f WHERE f.transaction_id=OLD.id)
    AND NOT EXISTS (SELECT 1 FROM home_intelligence_private.generated_transfer_fx_corrections c
      WHERE c.backend_pid=pg_backend_pid() AND c.transaction_id=pg_current_xact_id() AND c.transfer_id=OLD.id) THEN
   RAISE EXCEPTION 'generated transfer must be deleted through investment correction' USING ERRCODE='23514';
 END IF;
 RETURN OLD;
END $$;
REVOKE ALL ON FUNCTION home_intelligence_private.guard_generated_transfer_fx_delete() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER guard_generated_transfer_fx_delete BEFORE DELETE ON public.transactions
FOR EACH ROW EXECUTE FUNCTION home_intelligence_private.guard_generated_transfer_fx_delete();

CREATE FUNCTION home_intelligence_private.reconcile_generated_transfer_fx() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF (NEW.transaction_date,NEW.amount_ars,NEW.amount_usd_oficial) IS DISTINCT FROM
    (OLD.transaction_date,OLD.amount_ars,OLD.amount_usd_oficial) THEN
   UPDATE public.generated_transfer_fx f SET
     transaction_date=NEW.transaction_date,
     amount_ars=coalesce(NEW.amount_ars,0),
     amount_usd_oficial=coalesce(NEW.amount_usd_oficial,0),
     oficial=CASE WHEN NEW.transaction_date IS NOT DISTINCT FROM OLD.transaction_date
       AND (coalesce(NEW.amount_ars,0)<>0,coalesce(NEW.amount_usd_oficial,0)<>0)
          IS NOT DISTINCT FROM (coalesce(OLD.amount_ars,0)<>0,coalesce(OLD.amount_usd_oficial,0)<>0)
       THEN f.oficial ELSE (SELECT to_jsonb(r) FROM public.exchange_rates r
         WHERE r.rate_type='usd_oficial' AND r.recorded_at<=NEW.transaction_date
           AND CASE WHEN coalesce(NEW.amount_ars,0)<>0 AND coalesce(NEW.amount_usd_oficial,0)=0 THEN r.sell_rate>0 ELSE r.buy_rate>0 END
         ORDER BY r.recorded_at DESC,r.created_at DESC NULLS LAST,r.id DESC LIMIT 1) END,
     crypto=CASE WHEN NEW.transaction_date IS NOT DISTINCT FROM OLD.transaction_date THEN f.crypto
       ELSE (SELECT to_jsonb(r) FROM public.exchange_rates r WHERE r.rate_type='usd_crypto'
         AND r.recorded_at<=NEW.transaction_date AND r.sell_rate>0
         ORDER BY r.recorded_at DESC,r.created_at DESC NULLS LAST,r.id DESC LIMIT 1) END
   WHERE f.transaction_id=NEW.id;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION home_intelligence_private.reconcile_generated_transfer_fx() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER reconcile_generated_transfer_fx AFTER UPDATE OF transaction_date,amount_ars,amount_usd_oficial ON public.transactions
FOR EACH ROW EXECUTE FUNCTION home_intelligence_private.reconcile_generated_transfer_fx();

-- Extend the existing validated, audited correction boundary without granting
-- snapshot write privileges or relying on caller-controlled session settings.
DO $correction$
DECLARE d text; old text; replacement text;
BEGIN
 SELECT pg_get_functiondef('public.correct_investment_movement(uuid,jsonb,uuid)'::regprocedure) INTO d;
 old := $old$    'transfer', CASE WHEN v_transfer.id IS NOT NULL THEN to_jsonb(v_transfer) ELSE NULL END,$old$;
 replacement := old || E'\n' || $new$    'transfer_fx', (SELECT to_jsonb(f) FROM public.generated_transfer_fx f WHERE f.transaction_id=v_transfer.id),$new$;
 IF position(old in d)=0 OR position(old in replace(d,old,''))<>0 THEN RAISE EXCEPTION 'unsupported correction audit definition'; END IF;
 d:=replace(d,old,replacement);
 old := $old$    UPDATE public.transactions SET amount_ars=CASE WHEN v_transfer_currency='ARS' THEN v_transfer_amount ELSE 0 END,$old$;
 replacement := $new$    INSERT INTO home_intelligence_private.generated_transfer_fx_corrections(backend_pid,transaction_id,transfer_id)
      VALUES (pg_backend_pid(),pg_current_xact_id(),v_transfer.id);
$new$ || old;
 IF position(old in d)=0 OR position(old in replace(d,old,''))<>0 THEN RAISE EXCEPTION 'unsupported correction update definition'; END IF;
 d:=replace(d,old,replacement);
 old := $old$    DELETE FROM public.transactions WHERE operation_id=v_m.operation_id;$old$;
 replacement := $new$    IF v_transfer.id IS NOT NULL THEN
      INSERT INTO home_intelligence_private.generated_transfer_fx_corrections(backend_pid,transaction_id,transfer_id)
        VALUES (pg_backend_pid(),pg_current_xact_id(),v_transfer.id);
    END IF;
    DELETE FROM public.transactions WHERE operation_id=v_m.operation_id;
    DELETE FROM home_intelligence_private.generated_transfer_fx_corrections
      WHERE backend_pid=pg_backend_pid() AND transaction_id=pg_current_xact_id() AND transfer_id=v_transfer.id;$new$;
 IF position(old in d)=0 OR position(old in replace(d,old,''))<>0 THEN RAISE EXCEPTION 'unsupported correction delete definition'; END IF;
 d:=replace(d,old,replacement);
 old := $old$      WHERE id=v_transfer.id;
  END IF;$old$;
 replacement := $new$      WHERE id=v_transfer.id;
    DELETE FROM home_intelligence_private.generated_transfer_fx_corrections
      WHERE backend_pid=pg_backend_pid() AND transaction_id=pg_current_xact_id() AND transfer_id=v_transfer.id;
  END IF;$new$;
 IF position(old in d)=0 OR position(old in replace(d,old,''))<>0 THEN RAISE EXCEPTION 'unsupported correction update end'; END IF;
 EXECUTE replace(d,old,replacement);
END $correction$;

-- Patch only the reporting amount source and partial flag. Native account and
-- investment cash calculations still read the original transaction columns.
DO $patch$
DECLARE d text; old text; new text;
BEGIN
 SELECT pg_get_functiondef('public.balance_page_snapshot(integer,integer,boolean,boolean)'::regprocedure) INTO d;
 old := $old$  FROM base b CROSS JOIN LATERAL (VALUES
    ('ars', coalesce(b.amount_ars, 0)),
    ('usd_oficial', coalesce(b.amount_usd_oficial, 0)),
    ('usd_crypto', coalesce(b.amount_usd_crypto, 0))
  ) AS v(currency, amount)$old$;
 new := $new$  FROM base b LEFT JOIN LATERAL (SELECT true AS captured, a.* FROM public.generated_transfer_amounts(b.id) a) fx ON true
  CROSS JOIN LATERAL (VALUES
    ('ars', CASE WHEN fx.captured THEN fx.ars ELSE coalesce(b.amount_ars, 0) END),
    ('usd_oficial', CASE WHEN fx.captured THEN fx.usd_oficial ELSE coalesce(b.amount_usd_oficial, 0) END),
    ('usd_crypto', CASE WHEN fx.captured THEN fx.usd_crypto ELSE coalesce(b.amount_usd_crypto, 0) END)
  ) AS v(currency, amount)$new$;
 IF position(old in d)=0 OR position(old in replace(d,old,''))<>0 THEN RAISE EXCEPTION 'unsupported dashboard amounts definition'; END IF;
 d:=replace(d,old,new);
 old := 'sum(m.amount * l.sign) AS amount, bool_or(m.amount <> 0 AND l.sign <> 0) AS has_activity';
 new := 'sum(m.amount * l.sign) AS amount, bool_or((m.amount IS NULL OR m.amount <> 0) AND l.sign <> 0) AS has_activity, bool_or(m.amount IS NULL AND l.sign <> 0) AS missing_amount';
 IF position(old in d)=0 OR position(old in replace(d,old,''))<>0 THEN RAISE EXCEPTION 'unsupported dashboard movements definition'; END IF;
 d:=replace(d,old,new);
 old := $old$    OR EXISTS (SELECT 1 FROM reporting_movements m WHERE m.currency = c.currency
      AND m.transaction_date IS NULL AND m.has_activity)$old$;
 new := $new$    OR EXISTS (SELECT 1 FROM reporting_movements m WHERE m.currency = c.currency
      AND ((m.transaction_date IS NULL AND m.has_activity) OR (m.missing_amount AND m.transaction_date >= m.initial_balance_date AND m.transaction_date <= x.day)))$new$;
 IF position(old in d)=0 OR position(old in replace(d,old,''))<>0 THEN RAISE EXCEPTION 'unsupported dashboard timeline definition'; END IF;
 d:=replace(d,old,new);
 -- Preserve numeric subtotals for existing API clients, while exposing missing
 -- generated equivalents per period/currency and per category/currency.
 old := '  FROM report_amounts GROUP BY report_month, currency';
 new := '    , bool_or(amount IS NULL AND (operational OR adjustment <> 0)) AS partial' || E'\n' || old;
 IF position(old in d)=0 THEN RAISE EXCEPTION 'unsupported monthly report definition'; END IF;
 d:=replace(d,old,new);
 old := '  FROM report_amounts GROUP BY extract(year FROM transaction_date), currency';
 new := '    , bool_or(amount IS NULL AND (operational OR adjustment <> 0)) AS partial' || E'\n' || old;
 IF position(old in d)=0 THEN RAISE EXCEPTION 'unsupported annual report definition'; END IF;
 d:=replace(d,old,new);
 old := 'category_id, currency, sum(amount) AS amount';
 new := 'category_id, currency, sum(amount) AS amount, bool_or(amount IS NULL) AS partial';
 IF position(old in d)=0 THEN RAISE EXCEPTION 'unsupported category report definition'; END IF;
 EXECUTE replace(d,old,new);
END $patch$;

DO $demo$
DECLARE d text; tables text[];
BEGIN
 IF to_regprocedure('demo.reset_demo_data()') IS NOT NULL THEN
   IF to_regprocedure('demo.managed_tables()') IS NULL THEN RAISE EXCEPTION 'unsupported demo reset'; END IF;
   EXECUTE 'SELECT demo.managed_tables()' INTO tables;
   IF array_position(tables,'investment_transfer_provenance') IS NULL OR array_position(tables,'generated_transfer_fx') IS NOT NULL THEN RAISE EXCEPTION 'unsupported demo managed tables'; END IF;
   SELECT pg_get_functiondef('demo.managed_tables()'::regprocedure) INTO d;
   IF position('''investment_transfer_provenance'',' in d)=0 THEN RAISE EXCEPTION 'unsupported demo managed table definition'; END IF;
   EXECUTE replace(d,'''investment_transfer_provenance'',','''investment_transfer_provenance'', ''generated_transfer_fx'',');
 END IF;
END $demo$;
COMMIT;
