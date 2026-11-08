"""Dashboard period completeness against a disposable PostgreSQL replay."""
import json
import unittest
from scripts import test_investment_reconciliation as base

class DashboardFXPartialTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        base.InvestmentReconciliationTests.setUpClass.__func__(cls)
    cleanup = classmethod(base.InvestmentReconciliationTests.cleanup.__func__)
    command = classmethod(base.InvestmentReconciliationTests.command.__func__)
    sql = classmethod(base.InvestmentReconciliationTests.sql.__func__)

    def test_missing_fx_marks_only_matching_period_and_currency(self):
        self.sql(f"""
          DELETE FROM public.exchange_rates;
          INSERT INTO public.accounts(id,name,type,currency,initial_balance_date,impacts_balance,created_by)
          VALUES ('{base.ACCOUNT}','Source','investment','ARS','2019-01-01',true,'{base.ACTOR}'),
                 ('{base.DESTINATION}','Other','investment','ARS','2019-01-01',false,'{base.ACTOR}');
          ALTER TABLE public.transactions DISABLE TRIGGER USER;
          INSERT INTO public.transactions(id,account_id,destination_account_id,category_id,transaction_type,amount_ars,amount_usd_oficial,amount_usd_crypto,transaction_date,month,year,created_by)
          VALUES ('ba000000-0000-4000-8000-000000000001','{base.ACCOUNT}','{base.DESTINATION}','00000000-0000-0000-0000-000000000012','transfer',100,0,0,'2020-01-02',1,2020,'{base.ACTOR}');
          ALTER TABLE public.transactions ENABLE TRIGGER USER;
          INSERT INTO public.investment_transfer_provenance(transaction_id) VALUES ('ba000000-0000-4000-8000-000000000001');
        """)
        data = json.loads(self.sql('SELECT public.balance_page_snapshot(2020,1,false,false);', actor=base.ACTOR).stdout)
        rows = {(r['name'],r['currency']):r for r in data['periods']}
        self.assertTrue(rows['current','usd_oficial']['partial'])
        self.assertTrue(rows['year','usd_crypto']['partial'])
        self.assertFalse(rows['current','ars']['partial'])
        self.assertFalse(rows['previous','usd_oficial']['partial'])
        self.assertFalse(rows['scheduled','usd_oficial']['partial'])
        self.assertEqual(rows['current','ars']['transfer'],100)
        self.assertEqual(rows['current','usd_oficial']['transfer'],0)

if __name__ == '__main__': unittest.main()
