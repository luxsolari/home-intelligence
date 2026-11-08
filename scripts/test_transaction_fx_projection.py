"""Regression for the transaction FX relationship on disposable PostgreSQL."""
import json
import unittest
from scripts import test_investment_reconciliation as fixture

ACTOR = fixture.ACTOR
ACCOUNT = 'b7000000-0000-4000-8000-000000000001'

class TransactionFXProjectionTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        fixture.InvestmentReconciliationTests.setUpClass()
        cls.addClassCleanup(fixture.InvestmentReconciliationTests.doClassCleanups)

    def test_generated_transfer_uses_evidence_not_raw_missing_leg(self):
        sql = fixture.InvestmentReconciliationTests.sql
        sql(f"""
          INSERT INTO public.exchange_rates(rate_type,buy_rate,sell_rate,recorded_at) VALUES ('usd_oficial',100,110,'2021-01-01');
          INSERT INTO public.transactions(id,description,transaction_type,transaction_date,month,year,amount_ars,amount_usd_oficial,amount_usd_crypto,created_by)
          VALUES ('b7000000-0000-4000-8000-000000000002','FX transfer','transfer','2021-01-02',1,2021,0,-10,0,'{ACTOR}');
          INSERT INTO public.investment_transfer_provenance(transaction_id) VALUES ('b7000000-0000-4000-8000-000000000002');
        """)
        result = json.loads(sql("""SELECT json_build_object('fx',row_to_json(f),'raw',json_build_array(t.amount_ars,t.amount_usd_oficial,t.amount_usd_crypto)) FROM public.transactions t CROSS JOIN LATERAL public.transaction_fx_projection(t) f WHERE t.id='b7000000-0000-4000-8000-000000000002';""",actor=ACTOR).stdout)
        self.assertEqual(result, {'fx':{'ars':-1000,'usd_oficial':-10,'usd_crypto':None},'raw':[0,-10,0]})

    def test_opening_projection_is_signed_and_forged_composite_is_ignored(self):
        sql = fixture.InvestmentReconciliationTests.sql
        sql(f"""
          INSERT INTO public.exchange_rates(rate_type,buy_rate,sell_rate,recorded_at) VALUES ('usd_oficial',100,110,'2020-01-01');
          INSERT INTO public.accounts(id,name,type,currency,initial_balance,initial_balance_date,created_by)
          VALUES ('{ACCOUNT}','Projection','cash','USD',-10,'2020-01-02','{ACTOR}');
        """)
        value = json.loads(sql(f"""SELECT row_to_json(f) FROM public.transactions t CROSS JOIN LATERAL public.transaction_fx_projection(t) f WHERE t.account_id='{ACCOUNT}' AND t.is_account_opening_balance;""", actor=ACTOR).stdout)
        self.assertEqual(value, {'ars':-1000,'usd_oficial':-10,'usd_crypto':None})
        # The caller supplies a forged account ID/amount, but the function re-reads
        # the visible transaction by ID rather than trusting its composite fields.
        forged = json.loads(sql(f"""SELECT row_to_json(f) FROM public.transactions t CROSS JOIN LATERAL public.transaction_fx_projection(jsonb_populate_record(t, '{{\"account_id\":null,\"amount_ars\":999}}')) f WHERE t.account_id='{ACCOUNT}' AND t.is_account_opening_balance;""", actor=ACTOR).stdout)
        self.assertEqual(forged, value)
        hidden_id = sql(f"SELECT id FROM public.transactions WHERE account_id='{ACCOUNT}' AND is_account_opening_balance;").stdout.strip()
        sql(f"UPDATE public.profiles SET deleted_at=now() WHERE id='{fixture.MEMBER}';")
        try:
            count=sql(f"SELECT count(*) FROM public.transaction_fx_projection(jsonb_populate_record(NULL::public.transactions, jsonb_build_object('id','{hidden_id}')));",actor=fixture.MEMBER).stdout.strip()
            self.assertEqual(count,'0')
        finally:
            sql(f"UPDATE public.profiles SET deleted_at=NULL WHERE id='{fixture.MEMBER}';")
