"""Opening reference is not operational activity, in isolated PostgreSQL."""
import json
import unittest
import test_investment_reconciliation as fixture


class ReferenceOpening(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.db = fixture.InvestmentReconciliationTests
        cls.addClassCleanup(cls.db.doClassCleanups)
        cls.db.setUpClass()
        cls.db.sql("ALTER DATABASE postgres SET timezone TO 'UTC'; UPDATE public.settings SET value='UTC' WHERE key='user_timezone';")

    def test_opening_is_not_a_monthly_or_annual_report_adjustment(self):
        result = self.db.sql(f"""
          BEGIN;
          INSERT INTO public.accounts(id,name,type,currency,initial_balance,initial_balance_date,impacts_balance,created_by)
          VALUES ('21000000-0000-4000-8000-000000000082','Reference','bank','USD',100,current_date,true,'{fixture.ACTOR}');
          {fixture.identity(fixture.ACTOR)}
          SELECT public.balance_page_snapshot(extract(year from current_date)::int,extract(month from current_date)::int,true,false);
          ROLLBACK;
        """)
        page = json.loads(result.stdout)
        for currency in ('usd_oficial', 'usd_crypto'):
            month = next(r for r in page['report_months'] if r['currency'] == currency)
            year = next(r for r in page['report_years'] if r['currency'] == currency)
            self.assertEqual(month['adjustment'], 0, currency)
            self.assertEqual(year['adjustment'], 0, currency)

    def test_usd_opening_affects_reference_not_period_or_operational_reports(self):
        account = '21000000-0000-4000-8000-000000000081'
        self.db.sql(f"""
          INSERT INTO public.accounts(id,name,type,currency,initial_balance,initial_balance_date,impacts_balance,created_by)
          VALUES ('{account}','Reference','bank','USD',100,current_date,true,'{fixture.ACTOR}');
        """)
        page = json.loads(self.db.sql("SELECT public.balance_page_snapshot(extract(year from current_date)::int,extract(month from current_date)::int,true,false);", actor=fixture.ACTOR).stdout)
        for currency in ('ars', 'usd_oficial', 'usd_crypto'):
            row = next(r for r in page['periods'] if r['name'] == 'current' and r['currency'] == currency)
            self.assertEqual((row['income'], row['expense'], row['transfer'], row['balance']), (0, 0, 0, 0), currency)
            for report in page['report_months'] + page['report_years']:
                if report['currency'] == currency:
                    self.assertEqual(report['adjustment'], 0, currency)
        current = {r['currency']: r for r in page['cumulative']}
        self.assertEqual(current['usd_oficial']['balance'], 100)
        self.assertFalse(current['usd_oficial']['partial'])
        self.assertEqual(current['usd_crypto']['balance'], 0)
        self.assertTrue(current['usd_crypto']['partial'])


if __name__ == '__main__':
    unittest.main()
