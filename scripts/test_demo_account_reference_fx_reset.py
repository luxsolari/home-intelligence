"""Exercise upgrade of an installed demo in a disposable PostgreSQL container."""
import unittest
import test_investment_reconciliation as base


class DemoAccountReferenceFxResetTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        base.InvestmentReconciliationTests.setUpClass.__func__(cls)

    cleanup = classmethod(base.InvestmentReconciliationTests.cleanup.__func__)
    command = classmethod(base.InvestmentReconciliationTests.command.__func__)

    @classmethod
    def sql(cls, statement, actor=None, check=True):
        if statement.startswith('-- Capture the quote values,'):
            demo = (base.ROOT / 'supabase/demo/04-baseline-reset.sql').read_text(encoding='utf-8').split('-- Hourly, replacing')[0]
            base.InvestmentReconciliationTests.sql.__func__(cls, demo)
            base.InvestmentReconciliationTests.sql.__func__(cls, 'SELECT demo.capture_baseline();')
        return base.InvestmentReconciliationTests.sql.__func__(cls, statement, actor, check)

    def test_existing_baseline_requires_recapture_then_restores_exact_fx(self):
        self.sql("INSERT INTO public.exchange_rates(rate_type,buy_rate,sell_rate,recorded_at) VALUES ('usd_oficial',90,110,'2020-01-01'),('usd_crypto',100,120,'2020-01-01');")
        self.sql(f"INSERT INTO public.accounts(id,name,type,currency,initial_balance,initial_balance_date,created_by) VALUES ('{base.ACCOUNT}','Reference','investment','USD',50,'2025-01-01','{base.ACTOR}');")
        before = self.sql('SELECT to_jsonb(s) FROM public.account_reference_fx s;').stdout
        self.assertEqual(self.sql('SELECT count(*) FROM public.account_reference_fx WHERE oficial IS NOT NULL AND crypto IS NOT NULL;').stdout.strip(), '1')
        rejected = self.sql('SELECT demo.reset_demo_data();', check=False)
        self.assertNotEqual(rejected.returncode, 0)
        self.assertIn('baseline_meta has no entry for public.account_reference_fx', rejected.stderr)
        self.assertEqual(self.sql('SELECT to_jsonb(s) FROM public.account_reference_fx s;').stdout, before)
        self.sql('SELECT demo.capture_baseline();')
        self.sql("UPDATE public.exchange_rates SET sell_rate=999;")
        self.sql(f"UPDATE public.accounts SET initial_balance=80 WHERE id='{base.ACCOUNT}';")
        self.sql('SELECT demo.reset_demo_data();')
        self.assertEqual(self.sql('SELECT to_jsonb(s) FROM public.account_reference_fx s;').stdout, before)
        self.assertEqual(self.sql('SELECT count(*) FROM demo.baseline_drift() WHERE NOT matches;').stdout.strip(), '0')
        tables = self.sql('SELECT demo.managed_tables();').stdout
        self.assertIn('investment_transfer_provenance', tables)


if __name__ == '__main__':
    unittest.main()
