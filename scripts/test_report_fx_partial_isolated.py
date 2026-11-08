"""Reporting completeness for generated FX on an isolated PostgreSQL replay."""
import json
import unittest
from scripts import test_investment_reconciliation as base


class ReportFXPartialTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        base.InvestmentReconciliationTests.setUpClass.__func__(cls)
    cleanup = classmethod(base.InvestmentReconciliationTests.cleanup.__func__)
    command = classmethod(base.InvestmentReconciliationTests.command.__func__)
    sql = classmethod(base.InvestmentReconciliationTests.sql.__func__)

    def test_latest_invalid_quote_falls_back_to_prior_valid_quote(self):
        self.sql(f"""
          DELETE FROM public.exchange_rates;
          INSERT INTO public.exchange_rates(rate_type,buy_rate,sell_rate,recorded_at) VALUES
            ('usd_oficial',100,100,'2021-01-01'),('usd_oficial',0,0,'2021-01-02');
          INSERT INTO public.accounts(id,name,type,currency,created_by) VALUES
            ('bc000000-0000-4000-8000-000000000001','Source','investment','ARS','{base.ACTOR}'),
            ('bc000000-0000-4000-8000-000000000002','Other','investment','ARS','{base.ACTOR}');
          ALTER TABLE public.transactions DISABLE TRIGGER USER;
          INSERT INTO public.transactions(id,account_id,destination_account_id,category_id,transaction_type,amount_ars,transaction_date,month,year,created_by)
          VALUES ('bd000000-0000-4000-8000-000000000001','bc000000-0000-4000-8000-000000000001','bc000000-0000-4000-8000-000000000002','00000000-0000-0000-0000-000000000012','transfer',1000,'2021-01-02',1,2021,'{base.ACTOR}');
          ALTER TABLE public.transactions ENABLE TRIGGER USER;
          INSERT INTO public.investment_transfer_provenance(transaction_id) VALUES ('bd000000-0000-4000-8000-000000000001');
        """)
        amounts=json.loads(self.sql("SELECT row_to_json(a) FROM public.generated_transfer_amounts('bd000000-0000-4000-8000-000000000001') a;",actor=base.ACTOR).stdout)
        self.assertEqual(amounts['usd_oficial'],10)

    def test_missing_generated_rate_marks_only_affected_report_currency(self):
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
        data=json.loads(self.sql('SELECT public.balance_page_snapshot(2020,1,false,false);', actor=base.ACTOR).stdout)
        for key in ('report_months','report_categories','report_years','report_year_categories'):
            rows=data[key]
            ars=next(row for row in rows if row['currency']=='ars')
            usd=next(row for row in rows if row['currency']=='usd_oficial')
            self.assertFalse(ars['partial'], key)
            self.assertTrue(usd['partial'], key)

if __name__ == '__main__': unittest.main()
