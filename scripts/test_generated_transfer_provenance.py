"""Provenance security against a uniquely isolated PostgreSQL migration replay."""
import unittest
import test_investment_reconciliation as base

class ProvenanceTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        base.InvestmentReconciliationTests.setUpClass.__func__(cls)

    cleanup = classmethod(base.InvestmentReconciliationTests.cleanup.__func__)
    command = classmethod(base.InvestmentReconciliationTests.command.__func__)
    sql = classmethod(base.InvestmentReconciliationTests.sql.__func__)
    request = base.InvestmentReconciliationTests.request

    def test_direct_operation_gets_provenance(self):
        self.sql(f"INSERT INTO public.accounts(id,name,type,currency,created_by) VALUES ('{base.ACCOUNT}','Provenance cartera','investment','USD','{base.ACTOR}'),('{base.DESTINATION}','Provenance destination','investment','USD','{base.ACTOR}');")
        self.sql(f"INSERT INTO public.investment_movements(account_id,type,amount_usd,movement_date,created_by) VALUES ('{base.ACCOUNT}','opening',1000,current_date-1,'{base.ACTOR}');")
        tx = {"account_id": base.ACCOUNT, "destination_account_id": base.DESTINATION, "category_id": "00000000-0000-0000-0000-000000000012", "transaction_type": "transfer", "amount_usd_oficial": 100, "created_by": base.ACTOR}
        operation = {"kind": "transfer", "account_id": base.ACCOUNT, "date": "2025-01-01", "transaction": tx}
        result = self.sql(base.rpc("apply_investment_operation", operation, [{"mode": "cash", "currency": "USD", "amount": 2}], None, []), actor=base.ACTOR)
        txid = result.stdout.strip()
        self.assertEqual(self.sql(f"SELECT count(*) FROM public.investment_transfer_provenance WHERE transaction_id='{txid}';").stdout.strip(), '1')
        self.assertEqual(self.sql(f"SELECT count(*) FROM public.investment_transfer_provenance WHERE transaction_id='{txid}';", actor=base.ACTOR).stdout.strip(), '1')
        self.assertNotEqual(self.sql(base.identity(role='anon') + 'SELECT * FROM public.investment_transfer_provenance;', check=False).returncode, 0)
        self.assertNotEqual(self.sql(f"INSERT INTO public.investment_transfer_provenance VALUES ('{txid}');", actor=base.ACTOR, check=False).returncode, 0)

        # An authenticated client can set a custom GUC, but cannot turn it into provenance.
        forged = '50000000-0000-4000-8000-000000000001'
        manual = '50000000-0000-4000-8000-000000000002'
        self.sql(f"SELECT set_config('home_intelligence.operation_context', '{{\"id\":\"{forged}\",\"component\":\"principal\"}}', false); INSERT INTO public.transactions(id,account_id,destination_account_id,category_id,transaction_type,description,amount_usd_oficial,transaction_date,month,year,created_by) VALUES ('{manual}','{base.ACCOUNT}','{base.DESTINATION}','00000000-0000-0000-0000-000000000012','transfer','Transferencia Activos',1,'2025-01-01',1,2025,'{base.ACTOR}');", actor=base.ACTOR)
        self.assertEqual(self.sql(f"SELECT count(*) FROM public.investment_transfer_provenance WHERE transaction_id='{manual}';", actor=base.ACTOR).stdout.strip(), '0')

        request_tx = dict(tx, transaction_date='2025-01-01')
        _, _, command = self.request('transfer', {'transaction': request_tx})
        import json
        receipt = json.loads(self.sql(command, actor=base.ACTOR).stdout)
        receipt_id = receipt['result']
        self.assertEqual(self.sql(f"SELECT count(*) FROM public.investment_transfer_provenance WHERE transaction_id='{receipt_id}';", actor=base.ACTOR).stdout.strip(), '1')
        self.assertEqual(json.loads(self.sql(command, actor=base.ACTOR).stdout), receipt)
        self.assertEqual(self.sql(f"SELECT count(*) FROM public.investment_transfer_provenance WHERE transaction_id='{receipt_id}';").stdout.strip(), '1')

        key, _, rollback_command = self.request('transfer', {'transaction': request_tx})
        self.sql('BEGIN; ' + rollback_command + ' ROLLBACK;', actor=base.ACTOR)
        self.assertEqual(self.sql(f"SELECT count(*) FROM home_intelligence_private.investment_request_receipts WHERE request_id='{key}';").stdout.strip(), '0')
        self.assertEqual(self.sql('SELECT count(*) FROM public.investment_transfer_provenance;').stdout.strip(), '2')

        # Verify the child policy follows transaction visibility, even if it narrows later.
        self.sql(f"CREATE POLICY test_hide_provenance_parent ON public.transactions AS RESTRICTIVE FOR SELECT TO authenticated USING (id <> '{receipt_id}');")
        self.assertEqual(self.sql(f"SELECT count(*) FROM public.investment_transfer_provenance WHERE transaction_id='{receipt_id}';", actor=base.ACTOR).stdout.strip(), '0')
        self.sql('DROP POLICY test_hide_provenance_parent ON public.transactions;')

    def test_provenance_is_not_client_writable(self):
        result = self.sql("SELECT has_table_privilege('authenticated','public.investment_transfer_provenance','INSERT') OR has_table_privilege('authenticated','public.investment_transfer_provenance','UPDATE') OR has_table_privilege('authenticated','public.investment_transfer_provenance','DELETE');")
        self.assertEqual(result.stdout.strip(), 'f')

if __name__ == '__main__':
    unittest.main()
