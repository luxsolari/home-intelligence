"""Disposable PostgreSQL regression: demo exists before provenance migration."""
import unittest
import test_investment_reconciliation as base


class DemoProvenanceResetTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        base.InvestmentReconciliationTests.setUpClass.__func__(cls)

    cleanup = classmethod(base.InvestmentReconciliationTests.cleanup.__func__)
    command = classmethod(base.InvestmentReconciliationTests.command.__func__)

    @classmethod
    def sql(cls, statement, actor=None, check=True):
        if statement.startswith('BEGIN;\n\n-- A missing row means unknown'):
            demo = (base.ROOT / 'supabase/demo/04-baseline-reset.sql').read_text(encoding='utf-8').split('-- Hourly, replacing')[0]
            base.InvestmentReconciliationTests.sql.__func__(cls, demo)
        return base.InvestmentReconciliationTests.sql.__func__(cls, statement, actor, check)

    def test_reset_restores_only_captured_provenance_without_altering_ledger(self):
        self.sql(f"INSERT INTO public.accounts(id,name,type,currency,created_by) VALUES ('{base.ACCOUNT}','Source','investment','USD','{base.ACTOR}'),('{base.DESTINATION}','Destination','investment','USD','{base.ACTOR}');")
        tx = {"account_id": base.ACCOUNT, "destination_account_id": base.DESTINATION, "category_id": "00000000-0000-0000-0000-000000000012", "transaction_type": "transfer", "amount_usd_oficial": 100, "created_by": base.ACTOR}
        op = {"kind": "transfer", "account_id": base.ACCOUNT, "date": "2025-01-01", "transaction": tx}
        self.sql(f"INSERT INTO public.investment_movements(account_id,type,amount_usd,movement_date,created_by) VALUES ('{base.ACCOUNT}','opening',1000,current_date-1,'{base.ACTOR}');")
        txid = self.sql(base.rpc('apply_investment_operation', op, [{'mode': 'cash', 'currency': 'USD', 'amount': 2}], None, []), actor=base.ACTOR).stdout.strip()
        self.assertEqual(self.sql(f"SELECT count(*) FROM public.investment_transfer_provenance WHERE transaction_id='{txid}';").stdout.strip(), '1')
        self.sql('SELECT demo.capture_baseline();')
        before = self.sql("SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY id),'[]') FROM public.transactions t;").stdout
        # A pre-migration baseline has no provenance metadata: fail before deletion.
        self.sql("DELETE FROM demo.baseline_meta WHERE table_name='investment_transfer_provenance';")
        rejected = self.sql('SELECT demo.reset_demo_data();', check=False)
        self.assertNotEqual(rejected.returncode, 0)
        self.assertIn('baseline_meta has no entry', rejected.stderr)
        self.assertEqual(self.sql("SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY id),'[]') FROM public.transactions t;").stdout, before)
        self.assertEqual(self.sql(f"SELECT count(*) FROM public.investment_transfer_provenance WHERE transaction_id='{txid}';").stdout.strip(), '1')
        self.sql('SELECT demo.capture_baseline();')
        # Post-capture generated entries are removed and must not leak into baseline.
        extra = self.sql(base.rpc('apply_investment_operation', op, [{'mode': 'cash', 'currency': 'USD', 'amount': 2}], None, []), actor=base.ACTOR).stdout.strip()
        self.assertEqual(self.sql(f"SELECT count(*) FROM public.investment_transfer_provenance WHERE transaction_id='{extra}';").stdout.strip(), '1')
        self.sql('SELECT demo.reset_demo_data();')
        self.assertEqual(self.sql(f"SELECT count(*) FROM public.investment_transfer_provenance WHERE transaction_id='{extra}';").stdout.strip(), '0')
        self.assertEqual(self.sql(f"SELECT count(*) FROM public.investment_transfer_provenance WHERE transaction_id='{txid}';").stdout.strip(), '1')
        self.assertEqual(self.sql("SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY id),'[]') FROM public.transactions t;").stdout, before)
        self.assertEqual(self.sql("SELECT count(*) FROM demo.baseline_drift() WHERE NOT matches;").stdout.strip(), '0')


if __name__ == '__main__':
    unittest.main()
