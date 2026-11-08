"""Real isolated PostgreSQL regression for correction of captured transfer FX."""
import json
import unittest
from scripts import test_investment_reconciliation as base

class CorrectionFXTests(unittest.TestCase):
    setUpClass = classmethod(base.InvestmentReconciliationTests.setUpClass.__func__)
    cleanup = classmethod(base.InvestmentReconciliationTests.cleanup.__func__)
    command = classmethod(base.InvestmentReconciliationTests.command.__func__)
    sql = classmethod(base.InvestmentReconciliationTests.sql.__func__)
    setUp = base.InvestmentReconciliationTests.setUp
    grouped_correction = base.InvestmentReconciliationTests.grouped_correction

    def fixture(self):
        self.sql("DELETE FROM public.exchange_rates; INSERT INTO public.exchange_rates(rate_type,buy_rate,sell_rate,recorded_at) VALUES ('usd_oficial',100,110,'2025-01-01'),('usd_crypto',200,250,'2025-01-01'),('usd_oficial',300,330,'2025-02-01'),('usd_crypto',400,500,'2025-02-01');")
        tx={'account_id':base.ACCOUNT,'destination_account_id':base.DESTINATION,'category_id':'00000000-0000-0000-0000-000000000012','transaction_type':'transfer','amount_usd_oficial':100,'created_by':base.ACTOR}
        op={'kind':'transfer','account_id':base.ACCOUNT,'date':'2025-01-02','transaction':tx}
        self.sql(base.rpc('apply_investment_operation',op,[{'mode':'cash','currency':'USD','amount':2}],None,[]),actor=base.ACTOR)
        main=json.loads(self.sql("SELECT row_to_json(m) FROM public.investment_movements m WHERE type='fee';").stdout)
        tx=json.loads(self.sql("SELECT row_to_json(t) FROM public.transactions t WHERE operation_id IS NOT NULL;").stdout)
        return main,tx

    def evidence(self, tx):
        return json.loads(self.sql(f"SELECT row_to_json(f) FROM public.generated_transfer_fx f WHERE transaction_id='{tx['id']}';").stdout)

    def correction(self, main, tx, action='edit', amount=110, date='2025-01-02'):
        transfer={'id':tx['id'],'expectedUpdatedAt':tx['updated_at'],'amount':amount,'currency':'USD','notes':'reviewed'}
        c=self.grouped_correction(main,[],action=action,transfer=transfer)
        c['movement']['date']=date
        return f"SELECT public.correct_investment_movement('{main['id']}',{base.json_sql(c)});"

    def test_authorized_correction_preserves_quote_then_recaptures_and_audits(self):
        main,tx=self.fixture(); old=self.evidence(tx)
        self.sql("UPDATE public.exchange_rates SET buy_rate=777 WHERE recorded_at='2025-01-01';")
        self.sql(self.correction(main,tx),actor=base.ACTOR)
        evidence=self.evidence(tx)
        self.assertEqual(evidence['oficial'],old['oficial'])
        self.assertEqual(evidence['amount_usd_oficial'],110)
        self.assertEqual(json.loads(self.sql(f"SELECT json_build_array(amount_ars,amount_usd_oficial,amount_usd_crypto) FROM public.transactions WHERE id='{tx['id']}';").stdout),[0,110,0])
        self.assertEqual(float(self.sql(f"SELECT usd FROM home_intelligence_private.investment_cash_balance('{base.ACCOUNT}');").stdout),888)
        audit=json.loads(self.sql("SELECT before_data FROM public.investment_history_corrections ORDER BY created_at DESC LIMIT 1;").stdout)
        self.assertEqual(audit['transfer_fx'],old)
        main=json.loads(self.sql(f"SELECT row_to_json(m) FROM public.investment_movements m WHERE id='{main['id']}';").stdout)
        tx=json.loads(self.sql(f"SELECT row_to_json(t) FROM public.transactions t WHERE id='{tx['id']}';").stdout)
        self.sql(self.correction(main,tx,date='2025-02-02'),actor=base.ACTOR)
        self.assertEqual(self.evidence(tx)['oficial']['buy_rate'],300)
        audit=json.loads(self.sql("SELECT before_data FROM public.investment_history_corrections ORDER BY created_at DESC LIMIT 1;").stdout)
        self.assertEqual(audit['transfer_fx'],evidence)

    def test_direct_edit_and_spoofed_context_denied(self):
        main,tx=self.fixture(); before=self.evidence(tx)
        result=self.sql(f"SET home_intelligence.operation_edits='[\"{tx['operation_id']}\"]'; UPDATE public.transactions SET amount_usd_oficial=3 WHERE id='{tx['id']}';",actor=base.ACTOR,check=False)
        self.assertNotEqual(result.returncode,0)
        self.assertEqual(self.evidence(tx),before)
        for field in ('amount_ars','amount_usd_oficial','amount_usd_crypto','transaction_date'):
            value="'2025-02-02'" if field=='transaction_date' else '3'
            r=self.sql(f"SET home_intelligence.operation_edits='[\"{tx['operation_id']}\"]'; UPDATE public.transactions SET {field}={value} WHERE id='{tx['id']}';",actor=base.ACTOR,check=False)
            self.assertNotEqual(r.returncode,0,field)
        self.assertNotEqual(self.sql(f"SET home_intelligence.operation_edits='[\"{tx['operation_id']}\"]'; DELETE FROM public.transactions WHERE id='{tx['id']}';",actor=base.ACTOR,check=False).returncode,0)
        self.assertNotEqual(self.sql(f"UPDATE public.generated_transfer_fx SET amount_usd_oficial=3 WHERE transaction_id='{tx['id']}';",actor=base.ACTOR,check=False).returncode,0)

    def test_delete_preserves_audit_evidence(self):
        main,tx=self.fixture(); old=self.evidence(tx)
        self.sql(self.correction(main,tx,action='delete'),actor=base.ACTOR)
        self.assertEqual(self.sql(f"SELECT count(*) FROM public.generated_transfer_fx WHERE transaction_id='{tx['id']}';").stdout.strip(),'0')
        audit=json.loads(self.sql("SELECT before_data FROM public.investment_history_corrections ORDER BY created_at DESC LIMIT 1;").stdout)
        self.assertEqual(audit['transfer_fx'],old)

    def test_failed_correction_rolls_back_all_state(self):
        main,tx=self.fixture()
        before=self.sql("SELECT jsonb_build_object('m',(SELECT jsonb_agg(to_jsonb(m) ORDER BY id) FROM public.investment_movements m),'t',(SELECT jsonb_agg(to_jsonb(t) ORDER BY id) FROM public.transactions t),'f',(SELECT jsonb_agg(to_jsonb(f) ORDER BY transaction_id) FROM public.generated_transfer_fx f),'a',(SELECT jsonb_agg(to_jsonb(a) ORDER BY id) FROM public.investment_history_corrections a));").stdout
        cmd=self.correction(main,tx,date='2025-02-02')
        result=self.sql('BEGIN; '+cmd+" SELECT 1/0; COMMIT;",actor=base.ACTOR,check=False)
        self.assertIn('division by zero',result.stderr)
        after=self.sql("SELECT jsonb_build_object('m',(SELECT jsonb_agg(to_jsonb(m) ORDER BY id) FROM public.investment_movements m),'t',(SELECT jsonb_agg(to_jsonb(t) ORDER BY id) FROM public.transactions t),'f',(SELECT jsonb_agg(to_jsonb(f) ORDER BY transaction_id) FROM public.generated_transfer_fx f),'a',(SELECT jsonb_agg(to_jsonb(a) ORDER BY id) FROM public.investment_history_corrections a));").stdout
        self.assertEqual(before,after)

if __name__=='__main__': unittest.main()
