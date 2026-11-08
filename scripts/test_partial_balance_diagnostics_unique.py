"""Disposable PostgreSQL checks for cumulative partial-balance causes."""
import json
import unittest
import test_investment_reconciliation as fixture


class PartialBalanceDiagnosticsTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.db = fixture.InvestmentReconciliationTests
        cls.addClassCleanup(cls.db.doClassCleanups)
        cls.db.setUpClass()

    def test_previous_closing_matches_snapshot_across_year_boundary(self):
        self.db.sql(f"""
          DELETE FROM public.transactions WHERE NOT is_account_opening_balance; DELETE FROM public.accounts;
          INSERT INTO public.accounts(id,name,type,currency,initial_balance,initial_balance_date,created_by)
          VALUES ('cc000000-0000-4000-8000-000000000001','Reference','bank','ARS',0,'2020-11-01','{fixture.ACTOR}');
        """)
        for year, month, day in [(2020, 11, '2020-10-31'), (2021, 1, '2020-12-31')]:
            if month == 1:
                self.db.sql("UPDATE public.accounts SET initial_balance_date='2021-01-01' WHERE id='cc000000-0000-4000-8000-000000000001';")
            causes = json.loads(self.db.sql(f"SELECT coalesce(jsonb_agg(to_jsonb(d)),'[]') FROM public.partial_balance_diagnostics({year},{month},true) d;", actor=fixture.ACTOR).stdout)
            snap = json.loads(self.db.sql(f'SELECT public.balance_page_snapshot({year},{month},true);', actor=fixture.ACTOR).stdout)
            for currency in ('ars','usd_oficial','usd_crypto'):
                if month == 1:
                    partial = next(r['carry_in_partial'] for r in snap['cumulative'] if r['currency'] == currency)
                else:
                    partial = next(r['partial'] for r in snap['monthly_closings'] if r['currency'] == currency and r['label'] == '2020-10')
                self.assertTrue(partial, (year, month, currency))
                self.assertEqual(partial, any(c['label']=='previous' and c['balance_date']==day and c['currency']==currency for c in causes), (year, month, currency, causes))
            self.assertTrue(any(c['label']=='previous' and c['balance_date']==day for c in causes))
            self.assertFalse(any(c['label']=='current' for c in causes))

    def test_reference_cause_and_snapshot_equivalence(self):
        self.db.sql(f"""
          INSERT INTO public.accounts(id,name,type,currency,initial_balance,initial_balance_date,created_by)
          VALUES ('20000000-0000-4000-8000-000000000099','Diagnostic reference','bank','ARS',42,'2020-01-01','{fixture.ACTOR}');
        """)
        result = self.db.sql("SELECT coalesce(jsonb_agg(to_jsonb(d)),'[]') FROM public.partial_balance_diagnostics(2026,1,true) d;", actor=fixture.ACTOR)
        causes = json.loads(result.stdout)
        self.assertTrue(any(c['cause_code'] == 'reference_missing_fx' and c['currency'] == 'usd_oficial' and c['account_id'] == '20000000-0000-4000-8000-000000000099' for c in causes))
        snapshot = json.loads(self.db.sql('SELECT public.balance_page_snapshot(2026,1,true);', actor=fixture.ACTOR).stdout)
        for row in snapshot['cumulative']:
            for label, field in [('current', 'partial'), ('carry', 'carry_in_partial')]:
                self.assertEqual(row[field], any(c['label'] == label and c['currency'] == row['currency'] for c in causes))

    def test_scopes_dates_generated_and_native_causes(self):
        a = 'b8000000-0000-4000-8000-000000000001'
        b = 'b8000000-0000-4000-8000-000000000002'
        tx = 'b9000000-0000-4000-8000-000000000001'
        self.db.sql(f"""
          DELETE FROM public.transactions WHERE NOT is_account_opening_balance; DELETE FROM public.accounts; DELETE FROM public.exchange_rates;
          INSERT INTO public.accounts(id,name,type,currency,initial_balance,initial_balance_date,impacts_balance,created_by) VALUES
          ('{a}','Owned zero','bank','ARS',0,'2020-01-01',true,'{fixture.ACTOR}'),
          ('{b}','Other future','bank','USD',0,'2099-01-01',true,'{fixture.MEMBER}');
          ALTER TABLE public.transactions DISABLE TRIGGER USER;
          INSERT INTO public.transactions(id,account_id,destination_account_id,category_id,transaction_type,amount_ars,amount_usd_oficial,amount_usd_crypto,transaction_date,month,year,created_by) VALUES
          ('{tx}','{a}','{b}','00000000-0000-0000-0000-000000000012','transfer',10,0,0,'2020-01-02',1,2020,'{fixture.MEMBER}');
          ALTER TABLE public.transactions ENABLE TRIGGER USER;
          INSERT INTO public.investment_transfer_provenance(transaction_id) VALUES ('{tx}');
        """)
        for actor in (fixture.ACTOR, fixture.MEMBER, fixture.VIEWER):
            for mine in ('true', 'false'):
                causes = json.loads(self.db.sql(f"SELECT coalesce(jsonb_agg(to_jsonb(d)),'[]') FROM public.partial_balance_diagnostics(2026,1,{mine}) d;", actor=actor).stdout)
                snap = json.loads(self.db.sql(f'SELECT public.balance_page_snapshot(2026,1,{mine});', actor=actor).stdout)
                for row in snap['cumulative']:
                    for label, field in [('current','partial'),('carry','carry_in_partial')]:
                        self.assertEqual(row[field], any(c['label']==label and c['currency']==row['currency'] for c in causes), (actor,mine,row,causes))
                if actor == fixture.ACTOR and mine == 'true':
                    self.assertTrue(any(c['transaction_id'] is None and c['description'] is None and c['kind']=='transaction' and c['currency']=='usd_oficial' and c['cause_code']=='generated_transfer_missing_fx' and c['account_id']==a for c in causes))
                    self.assertFalse(any(c['transaction_id']==tx for c in causes))
                    self.assertFalse(any(c['account_id']==b for c in causes))
                    self.assertFalse(any(c['kind']=='account_reference' for c in causes))
                if actor == fixture.MEMBER and mine == 'true':
                    self.assertTrue(any(c['account_id']==b and c['cause_code']=='reference_after_balance_date' for c in causes))
                    self.assertFalse(any(c['transaction_id']==tx for c in causes))

    def test_undated_native_mismatch_and_irrelevant_rows(self):
        a='bd000000-0000-4000-8000-000000000001'
        self.db.sql(f"""
          DELETE FROM public.transactions WHERE NOT is_account_opening_balance; DELETE FROM public.accounts;
          INSERT INTO public.accounts(id,name,type,currency,initial_balance,initial_balance_date,created_by)
          VALUES ('{a}','Native','bank','ARS',0,'2020-01-01','{fixture.ACTOR}');
          ALTER TABLE public.transactions DISABLE TRIGGER USER;
          INSERT INTO public.transactions(id,transaction_type,transaction_date,month,year,account_id,amount_ars,amount_usd_oficial,created_by,is_projected) VALUES
          ('be000000-0000-4000-8000-000000000001','income',NULL,1,2020,'{a}',0,5,'{fixture.ACTOR}',false),
          ('be000000-0000-4000-8000-000000000002','income','2020-01-02',1,2020,'{a}',0,5,'{fixture.ACTOR}',false),
          ('be000000-0000-4000-8000-000000000003','income','2019-01-02',1,2019,'{a}',0,5,'{fixture.ACTOR}',false),
          ('be000000-0000-4000-8000-000000000004','income','2020-01-02',1,2020,'{a}',0,5,'{fixture.ACTOR}',true),
          ('be000000-0000-4000-8000-000000000005','income',NULL,1,2020,'{a}',0,0,'{fixture.ACTOR}',false),
          ('be000000-0000-4000-8000-000000000006','income','2099-01-02',1,2099,'{a}',0,-5,'{fixture.ACTOR}',false);
          ALTER TABLE public.transactions ENABLE TRIGGER USER;
        """)
        causes=json.loads(self.db.sql("SELECT coalesce(jsonb_agg(to_jsonb(d)),'[]') FROM public.partial_balance_diagnostics(2026,1,true) d;",actor=fixture.ACTOR).stdout)
        self.assertTrue(any(c['cause_code']=='undated_native_movement' and c['currency']=='ars' for c in causes))
        self.assertTrue(any(c['cause_code']=='undated_reporting_movement' and c['currency']=='usd_oficial' for c in causes))
        self.assertTrue(any(c['cause_code']=='native_amount_mismatch' and c['currency']=='ars' for c in causes))
        self.assertFalse(any(c['transaction_id'] and c['transaction_id'][-1] in ('3','4','5','6') for c in causes))
        snapshot=json.loads(self.db.sql('SELECT public.balance_page_snapshot(2026,1,true);',actor=fixture.ACTOR).stdout)
        for row in snapshot['cumulative']:
            for label,field in [('current','partial'),('carry','carry_in_partial')]:
                self.assertEqual(row[field],any(c['label']==label and c['currency']==row['currency'] for c in causes))

    def test_mine_redacts_cross_creator_native_and_household_does_not(self):
        a='c1000000-0000-4000-8000-000000000001'
        t='c2000000-0000-4000-8000-000000000001'
        self.db.sql(f"""
          DELETE FROM public.transactions WHERE NOT is_account_opening_balance; DELETE FROM public.accounts;
          INSERT INTO public.accounts(id,name,type,currency,initial_balance,initial_balance_date,created_by)
          VALUES ('{a}','Owned','bank','ARS',0,'2020-01-01','{fixture.ACTOR}');
          ALTER TABLE public.transactions DISABLE TRIGGER USER;
          INSERT INTO public.transactions(id,description,transaction_type,transaction_date,month,year,account_id,amount_ars,amount_usd_oficial,created_by)
          VALUES ('{t}','private detail','income','2020-01-02',1,2020,'{a}',0,-5,'{fixture.MEMBER}');
          ALTER TABLE public.transactions ENABLE TRIGGER USER;
        """)
        for mine in ('true','false'):
            causes=json.loads(self.db.sql(f"SELECT coalesce(jsonb_agg(to_jsonb(d)),'[]') FROM public.partial_balance_diagnostics(2026,1,{mine}) d;",actor=fixture.ACTOR).stdout)
            rows=[c for c in causes if c['account_id']==a and c['cause_code']=='native_amount_mismatch']
            self.assertTrue(rows)
            for row in rows:
                self.assertEqual((row['transaction_id'],row['description']), (None,None) if mine=='true' else (t,'private detail'))
            snapshot=json.loads(self.db.sql(f'SELECT public.balance_page_snapshot(2026,1,{mine});',actor=fixture.ACTOR).stdout)
            for row in snapshot['cumulative']:
                for label,field in [('current','partial'),('carry','carry_in_partial')]:
                    self.assertEqual(row[field],any(c['label']==label and c['currency']==row['currency'] for c in causes))

    def test_restrictive_rls_matches_snapshot(self):
        self.db.sql("CREATE POLICY diagnostic_test_deny_transactions ON public.transactions AS RESTRICTIVE FOR SELECT TO authenticated USING (false);")
        try:
            for mine in ('true','false'):
                causes=json.loads(self.db.sql(f"SELECT coalesce(jsonb_agg(to_jsonb(d)),'[]') FROM public.partial_balance_diagnostics(2026,1,{mine}) d;",actor=fixture.ACTOR).stdout)
                self.assertFalse(any(c['kind']=='transaction' for c in causes))
                snapshot=json.loads(self.db.sql(f'SELECT public.balance_page_snapshot(2026,1,{mine});',actor=fixture.ACTOR).stdout)
                for row in snapshot['cumulative']:
                    for label,field in [('current','partial'),('carry','carry_in_partial')]:
                        self.assertEqual(row[field],any(c['label']==label and c['currency']==row['currency'] for c in causes))
        finally:
            self.db.sql('DROP POLICY diagnostic_test_deny_transactions ON public.transactions;')

    def test_missing_reference_evidence_under_rls_matches_snapshot(self):
        a='c3000000-0000-4000-8000-000000000001'
        self.db.sql(f"""
          DELETE FROM public.transactions WHERE NOT is_account_opening_balance; DELETE FROM public.accounts;
          INSERT INTO public.accounts(id,name,type,currency,initial_balance,initial_balance_date,created_by)
          VALUES ('{a}','Restricted reference','bank','ARS',0,'2020-01-01','{fixture.ACTOR}');
          CREATE POLICY diagnostic_test_deny_reference ON public.account_reference_fx AS RESTRICTIVE FOR SELECT TO authenticated USING (false);
        """)
        try:
            causes=json.loads(self.db.sql("SELECT coalesce(jsonb_agg(to_jsonb(d)),'[]') FROM public.partial_balance_diagnostics(2026,1,true) d;",actor=fixture.ACTOR).stdout)
            snapshot=json.loads(self.db.sql('SELECT public.balance_page_snapshot(2026,1,true);',actor=fixture.ACTOR).stdout)
            self.assertEqual(len([c for c in causes if c['account_id']==a and c['cause_code']=='reference_missing_fx']),9)
            for row in snapshot['cumulative']:
                for label,field in [('current','partial'),('carry','carry_in_partial')]:
                    self.assertEqual(row[field],any(c['label']==label and c['currency']==row['currency'] for c in causes))
        finally:
            self.db.sql('DROP POLICY diagnostic_test_deny_reference ON public.account_reference_fx;')

    def test_permission_failure_is_not_reported_as_empty(self):
        self.db.sql('REVOKE SELECT ON public.transactions FROM authenticated;')
        try:
            for function in ('partial_balance_diagnostics(2026,1,true)', 'balance_page_snapshot(2026,1,true)'):
                result=self.db.sql(f'SELECT public.{function};',actor=fixture.ACTOR,check=False)
                self.assertNotEqual(result.returncode,0)
                self.assertIn('permission denied',result.stderr)
        finally:
            self.db.sql('GRANT SELECT ON public.transactions TO authenticated;')

    def test_security_and_invalid_arguments(self):
        sig = 'public.partial_balance_diagnostics(integer,integer,boolean)'
        self.assertEqual(self.db.sql(f"SELECT has_function_privilege('anon','{sig}','EXECUTE'),prosecdef FROM pg_proc WHERE oid='{sig}'::regprocedure;").stdout.strip(), 'f|f')
        for args in ('2026,NULL,true', '2026,13,true'):
            self.assertNotEqual(self.db.sql(f'SELECT * FROM public.partial_balance_diagnostics({args});',actor=fixture.ACTOR,check=False).returncode,0)
        self.db.sql(f"UPDATE public.profiles SET deleted_at=now() WHERE id='{fixture.ACTOR}';")
        try:
            self.assertEqual(self.db.sql('SELECT count(*) FROM public.partial_balance_diagnostics(2026,1,false);',actor=fixture.ACTOR).stdout.strip(),'0')
        finally:
            self.db.sql(f"UPDATE public.profiles SET deleted_at=NULL WHERE id='{fixture.ACTOR}';")

if __name__ == '__main__':
    unittest.main()
