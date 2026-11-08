"""Period diagnostic parity on an isolated PostgreSQL replay."""
import json
import unittest
from scripts import test_investment_reconciliation as base

class PeriodDiagnosticsTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        base.InvestmentReconciliationTests.setUpClass.__func__(cls)
    cleanup = classmethod(base.InvestmentReconciliationTests.cleanup.__func__)
    command = classmethod(base.InvestmentReconciliationTests.command.__func__)
    sql = classmethod(base.InvestmentReconciliationTests.sql.__func__)

    def test_parity_and_redaction(self):
        self.sql(f"""
          DELETE FROM public.exchange_rates;
          INSERT INTO public.accounts(id,name,type,currency,initial_balance_date,impacts_balance,created_by)
          VALUES ('{base.ACCOUNT}','Owned','investment','ARS','2019-01-01',true,'{base.ACTOR}'),
                 ('{base.DESTINATION}','Other','investment','ARS','2019-01-01',false,'{base.MEMBER}');
          ALTER TABLE public.transactions DISABLE TRIGGER USER;
          INSERT INTO public.transactions(id,description,account_id,destination_account_id,category_id,transaction_type,amount_ars,amount_usd_oficial,amount_usd_crypto,transaction_date,month,year,created_by,is_projected)
          VALUES ('ba000000-0000-4000-8000-000000000001','Private','{base.ACCOUNT}','{base.DESTINATION}','00000000-0000-0000-0000-000000000012','transfer',100,0,0,'2020-01-02',1,2020,'{base.MEMBER}',false);
          ALTER TABLE public.transactions ENABLE TRIGGER USER;
          INSERT INTO public.investment_transfer_provenance(transaction_id) VALUES ('ba000000-0000-4000-8000-000000000001');
        """)
        for mine in ('true','false'):
            snapshot=json.loads(self.sql(f'SELECT public.balance_page_snapshot(2020,1,{mine},false);',actor=base.ACTOR).stdout)
            result=self.sql(f"SELECT coalesce(jsonb_agg(to_jsonb(d)),'[]') FROM public.partial_period_diagnostics(2020,1,{mine}) d;",actor=base.ACTOR,check=False)
            self.assertEqual(result.returncode,0,result.stderr)
            causes=json.loads(result.stdout)
            for row in snapshot['periods']:
                self.assertEqual(row['partial'],any(c['label']==row['name'] and c['currency']==row['currency'] for c in causes),(row,causes))
            matching=[c for c in causes if c['label']=='current' and c['currency']=='usd_oficial']
            self.assertEqual(len(matching),1)
            self.assertEqual(matching[0]['transaction_id'],None if mine=='true' else 'ba000000-0000-4000-8000-000000000001')
            self.assertEqual(matching[0]['description'],None if mine=='true' else 'Private')
        for mine in ('true','false'):
            snapshot=json.loads(self.sql(f'SELECT public.balance_page_snapshot(NULL,NULL,{mine},false);',actor=base.ACTOR).stdout)
            causes=json.loads(self.sql(f"SELECT coalesce(jsonb_agg(to_jsonb(d)),'[]') FROM public.partial_period_diagnostics(NULL,NULL,{mine}) d;",actor=base.ACTOR).stdout)
            for row in snapshot['periods']:
                self.assertEqual(row['partial'],any(c['label']==row['name'] and c['currency']==row['currency'] for c in causes))

    def test_period_boundaries_projection_openings_and_rls(self):
        self.sql(f"""
          DELETE FROM public.transactions; DELETE FROM public.accounts;
          DELETE FROM public.exchange_rates;
          INSERT INTO public.accounts(id,name,type,currency,initial_balance_date,impacts_balance,created_by)
          VALUES ('{base.ACCOUNT}','Owned','bank','ARS','2019-01-01',true,'{base.ACTOR}'),
                 ('{base.DESTINATION}','Other','bank','ARS','2019-01-01',false,'{base.MEMBER}');
          ALTER TABLE public.transactions DISABLE TRIGGER USER;
          INSERT INTO public.transactions(id,account_id,destination_account_id,category_id,transaction_type,amount_ars,amount_usd_oficial,amount_usd_crypto,transaction_date,month,year,created_by,is_projected,is_account_opening_balance)
          SELECT ('bb000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'{base.ACCOUNT}','{base.DESTINATION}','00000000-0000-0000-0000-000000000012','transfer',100,0,0,day,extract(month from day)::int,extract(year from day)::int,'{base.ACTOR}',projected,opening
          FROM (VALUES (1,'2019-12-31'::date,false,false),(2,'2020-01-01',false,false),(3,'2020-01-31',true,false),(4,'2020-02-01',false,false),(5,'2020-01-15',false,true),(6,'2020-12-31',false,false),(7,'2021-01-01',false,false)) x(n,day,projected,opening);
          ALTER TABLE public.transactions ENABLE TRIGGER USER;
          INSERT INTO public.investment_transfer_provenance(transaction_id) SELECT id FROM public.transactions WHERE id::text LIKE 'bb000000-%';
        """)
        def check(actor, mine):
            snap=json.loads(self.sql(f'SELECT public.balance_page_snapshot(2020,1,{mine},false);',actor=actor).stdout)
            causes=json.loads(self.sql(f"SELECT coalesce(jsonb_agg(to_jsonb(d)),'[]') FROM public.partial_period_diagnostics(2020,1,{mine}) d;",actor=actor).stdout)
            for row in snap['periods']:
                self.assertEqual(row['partial'],any(c['label']==row['name'] and c['currency']==row['currency'] for c in causes),(actor,mine,row,causes))
            return causes
        for actor in (base.ACTOR,base.MEMBER,base.VIEWER):
            for mine in ('true','false'):
                check(actor,mine)
        causes=check(base.ACTOR,'true')
        rows={(c['label'],int(c['transaction_id'][-1])) for c in causes if c['currency']=='usd_oficial'}
        self.assertEqual(rows,{('previous',1),('current',2),('scheduled',3),('year',2),('year',4),('year',6)})
        self.assertTrue(all(c['cause_code']=='generated_transfer_missing_fx' for c in causes))
        self.assertTrue(all(c['start_date']<=c['issue_date']<c['end_date'] for c in causes))
        self.sql('CREATE POLICY period_diagnostics_deny ON public.transactions AS RESTRICTIVE FOR SELECT TO authenticated USING (false);')
        try:
            self.assertEqual(check(base.ACTOR,'false'),[])
        finally:
            self.sql('DROP POLICY period_diagnostics_deny ON public.transactions;')

    def test_permissions_and_validation(self):
        sig='public.partial_period_diagnostics(integer,integer,boolean)'
        self.assertEqual(self.sql(f"SELECT has_function_privilege('anon','{sig}','EXECUTE'),prosecdef FROM pg_proc WHERE oid='{sig}'::regprocedure;").stdout.strip(),'f|f')
        for args in ('2020,NULL,true','2020,13,true'):
            self.assertNotEqual(self.sql(f'SELECT * FROM public.partial_period_diagnostics({args});',actor=base.ACTOR,check=False).returncode,0)
        self.sql(f"UPDATE public.profiles SET deleted_at=now() WHERE id='{base.ACTOR}';")
        try:
            self.assertEqual(self.sql('SELECT count(*) FROM public.partial_period_diagnostics(2020,1,false);',actor=base.ACTOR).stdout.strip(),'0')
        finally:
            self.sql(f"UPDATE public.profiles SET deleted_at=NULL WHERE id='{base.ACTOR}';")

if __name__=='__main__': unittest.main()
