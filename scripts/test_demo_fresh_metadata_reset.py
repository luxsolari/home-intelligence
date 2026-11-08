"""Fresh demo provisioning after migrations, in an isolated PostgreSQL container."""
import json
import unittest

from scripts import test_investment_reconciliation as base


class FreshDemoMetadataResetTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        base.InvestmentReconciliationTests.setUpClass.__func__(cls)
        demo = (base.ROOT / 'supabase/demo/04-baseline-reset.sql').read_text(encoding='utf-8').split('-- Hourly, replacing')[0]
        cls.sql(demo)

    cleanup = classmethod(base.InvestmentReconciliationTests.cleanup.__func__)
    command = classmethod(base.InvestmentReconciliationTests.command.__func__)
    sql = classmethod(base.InvestmentReconciliationTests.sql.__func__)

    def test_fresh_reset_restores_metadata_and_legacy_ledger(self):
        self.sql(f"""
          INSERT INTO public.exchange_rates(rate_type,buy_rate,sell_rate,recorded_at)
          VALUES ('usd_oficial',90,110,'2020-01-01');
          INSERT INTO public.accounts(id,name,type,currency,initial_balance,initial_balance_date,created_by)
          VALUES ('{base.ACCOUNT}','Source','investment','USD',10,'2020-01-02','{base.ACTOR}'),
                 ('{base.DESTINATION}','Destination','investment','USD',0,'2020-01-02','{base.ACTOR}');
          INSERT INTO public.investment_movements(account_id,type,amount_usd,movement_date,created_by)
          VALUES ('{base.ACCOUNT}','opening',1000,current_date-1,'{base.ACTOR}');
        """)
        tx = {'account_id': base.ACCOUNT, 'destination_account_id': base.DESTINATION, 'category_id': '00000000-0000-0000-0000-000000000012', 'transaction_type': 'transfer', 'amount_usd_oficial': 100, 'created_by': base.ACTOR}
        op = {'kind': 'transfer', 'account_id': base.ACCOUNT, 'date': '2025-01-01', 'transaction': tx}
        generated = self.sql(base.rpc('apply_investment_operation', op, [{'mode': 'cash', 'currency': 'USD', 'amount': 2}], None, []), actor=base.ACTOR).stdout.strip()
        self.sql(f"INSERT INTO public.transactions(id,account_id,destination_account_id,category_id,transaction_type,amount_usd_oficial,created_by,month,year) VALUES ('90000000-0000-4000-8000-000000000001','{base.ACCOUNT}','{base.DESTINATION}','00000000-0000-0000-0000-000000000012','transfer',3,'{base.ACTOR}',1,2025);")
        self.assertEqual(self.sql(f"SELECT count(*) FROM public.investment_transfer_provenance WHERE transaction_id='{generated}';").stdout.strip(), '1')
        self.assertEqual(self.sql("SELECT count(*) FROM public.investment_transfer_provenance WHERE transaction_id='90000000-0000-4000-8000-000000000001';").stdout.strip(), '0')
        self.sql('SELECT demo.capture_baseline();')
        # Re-provisioning preserves the concrete managed list; stale baselines
        # must fail closed before touching either parent or its metadata.
        demo = (base.ROOT / 'supabase/demo/04-baseline-reset.sql').read_text(encoding='utf-8').split('-- Hourly, replacing')[0]
        self.sql(demo)
        order = json.loads(self.sql('SELECT to_json(demo.managed_tables());').stdout)
        self.assertEqual(order.index('account_reference_fx'), order.index('accounts') + 1)
        self.assertEqual(order.index('investment_transfer_provenance'), order.index('transactions') + 1)
        self.assertEqual(order.index('generated_transfer_fx'), order.index('investment_transfer_provenance') + 1)
        for child in ('account_reference_fx', 'investment_transfer_provenance', 'generated_transfer_fx'):
            self.sql(f"DELETE FROM demo.baseline_meta WHERE table_name='{child}';")
            rejected = self.sql('SELECT demo.reset_demo_data();', check=False)
            self.assertNotEqual(rejected.returncode, 0)
            self.assertIn(f'baseline_meta has no entry for public.{child}', rejected.stderr)
            self.assertEqual(self.sql(f"SELECT count(*) FROM public.investment_transfer_provenance WHERE transaction_id='{generated}';").stdout.strip(), '1')
            self.assertEqual(self.sql('SELECT count(*) FROM public.account_reference_fx;').stdout.strip(), '2')
            self.sql('SELECT demo.capture_baseline();')
        def snapshot(table, key):
            return json.loads(self.sql(f"SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY {key}),'[]') FROM public.{table} x;").stdout)
        tables = [('accounts', 'id'), ('transactions', 'id'), ('account_reference_fx', 'account_id'), ('investment_transfer_provenance', 'transaction_id'), ('generated_transfer_fx', 'transaction_id')]
        before = {t: snapshot(t, k) for t, k in tables}
        self.assertEqual(len(before['account_reference_fx']), 2)
        self.assertEqual(before['account_reference_fx'][0]['oficial']['sell_rate'], 110)
        self.assertEqual(len(before['generated_transfer_fx']), 1)
        self.assertEqual(before['generated_transfer_fx'][0]['transaction_id'], generated)
        self.assertEqual(before['generated_transfer_fx'][0]['oficial']['sell_rate'], 110)
        self.assertEqual(self.sql("SELECT row_count FROM demo.baseline_meta WHERE table_name='generated_transfer_fx';").stdout.strip(), '1')
        self.sql("UPDATE public.exchange_rates SET sell_rate=999;")
        self.sql(f"UPDATE public.accounts SET initial_balance=50 WHERE id='{base.ACCOUNT}';")
        extra = self.sql(base.rpc('apply_investment_operation', op, [{'mode': 'cash', 'currency': 'USD', 'amount': 2}], None, []), actor=base.ACTOR).stdout.strip()
        self.assertEqual(self.sql(f"SELECT count(*) FROM public.generated_transfer_fx WHERE transaction_id='{extra}';").stdout.strip(), '1')
        self.sql('SELECT demo.reset_demo_data();')
        for table, key in tables:
            with self.subTest(table=table):
                self.assertEqual(snapshot(table, key), before[table])
        self.assertEqual(self.sql(f"SELECT count(*) FROM public.investment_transfer_provenance WHERE transaction_id='{extra}';").stdout.strip(), '0')
        self.assertEqual(self.sql(f"SELECT count(*) FROM public.generated_transfer_fx WHERE transaction_id='{extra}';").stdout.strip(), '0')
        self.assertEqual(self.sql("SELECT count(*) FROM demo.baseline_drift() WHERE NOT matches;").stdout.strip(), '0')


if __name__ == '__main__':
    unittest.main()
