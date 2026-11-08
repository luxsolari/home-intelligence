"""Generated transfer FX against a uniquely isolated migration replay."""
import json
import unittest
from scripts import test_investment_reconciliation as base

class GeneratedTransferFXTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        base.InvestmentReconciliationTests.setUpClass.__func__(cls)
    cleanup = classmethod(base.InvestmentReconciliationTests.cleanup.__func__)
    command = classmethod(base.InvestmentReconciliationTests.command.__func__)
    sql = classmethod(base.InvestmentReconciliationTests.sql.__func__)

    def test_cases_and_dashboard(self):
        actor=base.ACTOR
        account='b8000000-0000-4000-8000-000000000001'
        ids=[f'b9000000-0000-4000-8000-{i:012d}' for i in range(1,6)]
        self.sql(f"""
          DELETE FROM public.exchange_rates;
          INSERT INTO public.exchange_rates(id,rate_type,buy_rate,sell_rate,recorded_at) VALUES
           ('c0000000-0000-4000-8000-000000000001','usd_oficial',90,100,'2020-01-01'),
           ('c0000000-0000-4000-8000-000000000002','usd_oficial',100,110,'2020-01-02'),
           ('c0000000-0000-4000-8000-000000000003','usd_crypto',200,220,'2020-01-01'),
           ('c0000000-0000-4000-8000-000000000004','usd_oficial',900,1000,'2020-01-03');
          INSERT INTO public.accounts(id,name,type,currency,initial_balance_date,impacts_balance,created_by)
           VALUES ('{account}','FX cases','investment','ARS','2019-01-01',true,'{actor}'),
                  ('b8000000-0000-4000-8000-000000000002','Other','investment','ARS','2019-01-01',false,'{actor}');
          ALTER TABLE public.transactions DISABLE TRIGGER USER;
          INSERT INTO public.transactions(id,account_id,destination_account_id,category_id,transaction_type,amount_ars,amount_usd_oficial,amount_usd_crypto,transaction_date,month,year,created_by) VALUES
           ('{ids[0]}','{account}','b8000000-0000-4000-8000-000000000002','00000000-0000-0000-0000-000000000012','transfer',1100,0,0,'2020-01-02',1,2020,'{actor}'),
           ('{ids[1]}','{account}','b8000000-0000-4000-8000-000000000002','00000000-0000-0000-0000-000000000012','transfer',0,10,0,'2020-01-02',1,2020,'{actor}'),
           ('{ids[2]}','{account}','b8000000-0000-4000-8000-000000000002','00000000-0000-0000-0000-000000000012','transfer',50,2,0,'2020-01-02',1,2020,'{actor}'),
           ('{ids[3]}','{account}','b8000000-0000-4000-8000-000000000002','00000000-0000-0000-0000-000000000012','transfer',100,0,0,'2019-01-02',1,2019,'{actor}'),
           ('{ids[4]}','{account}','b8000000-0000-4000-8000-000000000002','00000000-0000-0000-0000-000000000012','transfer',1100,0,0,'2020-01-02',1,2020,'{actor}');
          ALTER TABLE public.transactions ENABLE TRIGGER USER;
          INSERT INTO public.investment_transfer_provenance(transaction_id) VALUES ('{ids[0]}'),('{ids[1]}'),('{ids[2]}'),('{ids[3]}');
        """)
        def amounts(i):
            return json.loads(self.sql(f"SELECT row_to_json(a) FROM public.generated_transfer_amounts('{ids[i]}') a;",actor=actor).stdout)
        self.assertEqual(amounts(0),{'ars':1100,'usd_oficial':10,'usd_crypto':5})
        self.assertEqual(amounts(1),{'ars':1000,'usd_oficial':10,'usd_crypto':1000/220})
        self.assertEqual(amounts(2),{'ars':50,'usd_oficial':2,'usd_crypto':None})
        self.assertEqual(amounts(3),{'ars':100,'usd_oficial':None,'usd_crypto':None})
        self.assertEqual(self.sql(f"SELECT count(*) FROM public.generated_transfer_amounts('{ids[4]}');",actor=actor).stdout.strip(),'0')
        evidence=self.sql(f"SELECT row_to_json(f) FROM public.generated_transfer_fx f WHERE transaction_id='{ids[0]}';",actor=actor).stdout
        self.assertEqual(json.loads(evidence)['oficial']['id'],'c0000000-0000-4000-8000-000000000002')
        self.sql("UPDATE public.exchange_rates SET buy_rate=999,sell_rate=999;")
        self.assertEqual(self.sql(f"SELECT row_to_json(f) FROM public.generated_transfer_fx f WHERE transaction_id='{ids[0]}';",actor=actor).stdout,evidence)
        self.assertEqual(amounts(0)['usd_oficial'],10)
        self.assertNotEqual(self.sql(f"UPDATE public.transactions SET amount_ars=3 WHERE id='{ids[0]}';",check=False).returncode,0)
        result=json.loads(self.sql('SELECT public.balance_page_snapshot(2020,1,false,false);',actor=actor).stdout)
        self.assertTrue(next(x for x in result['cumulative'] if x['currency']=='usd_crypto')['partial'])

    def test_native_usd_snapshot_does_not_change_cash(self):
        self.sql('DELETE FROM public.exchange_rates;')
        self.sql(f"""
          INSERT INTO public.exchange_rates(rate_type,buy_rate,sell_rate,recorded_at) VALUES
            ('usd_oficial',100,110,'2025-01-01'),('usd_crypto',200,250,'2025-01-01');
          INSERT INTO public.accounts(id,name,type,currency,created_by) VALUES
            ('{base.ACCOUNT}','Source','investment','USD','{base.ACTOR}'),
            ('{base.DESTINATION}','Destination','investment','USD','{base.ACTOR}');
          INSERT INTO public.investment_movements(account_id,type,amount_usd,movement_date,created_by)
            VALUES ('{base.ACCOUNT}','opening',1000,current_date-1,'{base.ACTOR}');
        """)
        tx={'account_id':base.ACCOUNT,'destination_account_id':base.DESTINATION,'category_id':'00000000-0000-0000-0000-000000000012','transaction_type':'transfer','amount_usd_oficial':10,'created_by':base.ACTOR}
        op={'kind':'transfer','account_id':base.ACCOUNT,'date':'2025-01-01','transaction':tx}
        txid=self.sql(base.rpc('apply_investment_operation',op,[{'mode':'cash','currency':'USD','amount':2}],None,[]),actor=base.ACTOR).stdout.strip()
        amounts=json.loads(self.sql(f"SELECT row_to_json(a) FROM public.generated_transfer_amounts('{txid}') a;",actor=base.ACTOR).stdout)
        self.assertEqual(amounts,{'ars':1000,'usd_oficial':10,'usd_crypto':4})
        cash=json.loads(self.sql(f"SELECT json_build_array(amount_ars,amount_usd_oficial) FROM public.transactions WHERE id='{txid}';").stdout)
        self.assertEqual(cash,[0,10])
        balances=self.sql(f"SELECT usd FROM home_intelligence_private.investment_cash_balance('{base.ACCOUNT}'); SELECT usd FROM home_intelligence_private.investment_cash_balance('{base.DESTINATION}');").stdout.splitlines()
        self.assertEqual([float(v) for v in balances],[988,10])
        request_tx=dict(tx,transaction_date='2025-01-01')
        import uuid
        key=str(uuid.uuid4())
        args={'transaction':request_tx}
        intent={'actorId':base.ACTOR,'action':'transfer','input':args}
        command=f"SELECT public.apply_investment_request('{key}',{base.json_sql(intent)},'transfer',{base.json_sql(args)});"
        reply=self.sql(command,actor=base.ACTOR).stdout
        retry_id=json.loads(reply)['result']
        evidence=self.sql(f"SELECT row_to_json(f) FROM public.generated_transfer_fx f WHERE transaction_id='{retry_id}';").stdout
        self.sql('UPDATE public.exchange_rates SET buy_rate=777;')
        self.assertEqual(self.sql(command,actor=base.ACTOR).stdout,reply)
        self.assertEqual(self.sql(f"SELECT row_to_json(f) FROM public.generated_transfer_fx f WHERE transaction_id='{retry_id}';").stdout,evidence)

class GeneratedTransferFXHistoricalTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls): base.InvestmentReconciliationTests.setUpClass.__func__(cls)
    cleanup = classmethod(base.InvestmentReconciliationTests.cleanup.__func__)
    command = classmethod(base.InvestmentReconciliationTests.command.__func__)
    @classmethod
    def sql(cls, statement, actor=None, check=True):
        if statement.startswith('BEGIN;\n\n-- A missing row means unknown'):
            seed=f"""
              INSERT INTO auth.users(id,email,raw_app_meta_data,raw_user_meta_data) VALUES ('{base.ACTOR}','hist@test.invalid','{{"hi_provisioned":true,"initial_role":"member"}}','{{}}');
              INSERT INTO public.accounts(id,name,type,currency,created_by) VALUES ('{base.ACCOUNT}','Historical','investment','USD','{base.ACTOR}'),('{base.DESTINATION}','Other','investment','USD','{base.ACTOR}');
              INSERT INTO public.investment_movements(account_id,type,amount_usd,movement_date,created_by) VALUES ('{base.ACCOUNT}','opening',1000,'2020-01-01','{base.ACTOR}');
              INSERT INTO public.exchange_rates(rate_type,buy_rate,sell_rate,recorded_at) VALUES ('usd_oficial',90,100,'2020-01-01');
              INSERT INTO public.transactions(id,account_id,destination_account_id,category_id,transaction_type,amount_usd_oficial,transaction_date,month,year,created_by) VALUES ('ba000000-0000-4000-8000-000000000001','{base.ACCOUNT}','{base.DESTINATION}','00000000-0000-0000-0000-000000000012','transfer',10,'2020-01-02',1,2020,'{base.ACTOR}');
              INSERT INTO home_intelligence_private.investment_request_receipts(actor_id,request_id,fingerprint,command,result,reply) VALUES ('{base.ACTOR}','bb000000-0000-4000-8000-000000000001','historic','transfer',to_jsonb('ba000000-0000-4000-8000-000000000001'::uuid),'{{}}');
            """
            base.InvestmentReconciliationTests.sql.__func__(cls,seed)
        if statement.startswith('INSERT INTO auth.users') and base.ACTOR in statement:
            return base.InvestmentReconciliationTests.sql.__func__(cls,'SELECT 1;',actor,check)
        return base.InvestmentReconciliationTests.sql.__func__(cls,statement,actor,check)
    def test_receipt_backfill_snapshots_original_cash_and_quote(self):
        data=json.loads(self.sql("SELECT row_to_json(a) FROM public.generated_transfer_amounts('ba000000-0000-4000-8000-000000000001') a;",actor=base.ACTOR).stdout)
        self.assertEqual(data,{'ars':900,'usd_oficial':10,'usd_crypto':None})
        cash=json.loads(self.sql("SELECT json_build_array(amount_ars,amount_usd_oficial) FROM public.transactions WHERE id='ba000000-0000-4000-8000-000000000001';").stdout)
        self.assertEqual(cash,[0,10])

class GeneratedTransferFXDemoTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        base.InvestmentReconciliationTests.setUpClass.__func__(cls)
    cleanup = classmethod(base.InvestmentReconciliationTests.cleanup.__func__)
    command = classmethod(base.InvestmentReconciliationTests.command.__func__)
    @classmethod
    def sql(cls, statement, actor=None, check=True):
        if statement.startswith('BEGIN;\n\n-- A missing row means unknown'):
            demo=(base.ROOT/'supabase/demo/04-baseline-reset.sql').read_text(encoding='utf-8').split('-- Hourly, replacing')[0]
            base.InvestmentReconciliationTests.sql.__func__(cls,demo)
        return base.InvestmentReconciliationTests.sql.__func__(cls,statement,actor,check)
    def test_reset_restores_fx_snapshot(self):
        self.sql(f"INSERT INTO public.accounts(id,name,type,currency,created_by) VALUES ('{base.ACCOUNT}','Source','investment','USD','{base.ACTOR}'),('{base.DESTINATION}','Destination','investment','USD','{base.ACTOR}'); INSERT INTO public.investment_movements(account_id,type,amount_usd,movement_date,created_by) VALUES ('{base.ACCOUNT}','opening',1000,current_date-1,'{base.ACTOR}'); INSERT INTO public.exchange_rates(rate_type,buy_rate,sell_rate,recorded_at) VALUES ('usd_oficial',100,110,'2025-01-01');")
        tx={'account_id':base.ACCOUNT,'destination_account_id':base.DESTINATION,'category_id':'00000000-0000-0000-0000-000000000012','transaction_type':'transfer','amount_usd_oficial':10,'created_by':base.ACTOR}
        op={'kind':'transfer','account_id':base.ACCOUNT,'date':'2025-01-01','transaction':tx}
        txid=self.sql(base.rpc('apply_investment_operation',op,[{'mode':'cash','currency':'USD','amount':2}],None,[]),actor=base.ACTOR).stdout.strip()
        self.sql('SELECT demo.capture_baseline();')
        before=self.sql(f"SELECT row_to_json(f) FROM public.generated_transfer_fx f WHERE transaction_id='{txid}';").stdout
        self.sql("UPDATE public.exchange_rates SET buy_rate=500; SELECT demo.reset_demo_data();")
        self.assertEqual(self.sql(f"SELECT row_to_json(f) FROM public.generated_transfer_fx f WHERE transaction_id='{txid}';").stdout,before)
        self.assertEqual(self.sql('SELECT count(*) FROM demo.baseline_drift() WHERE NOT matches;').stdout.strip(),'0')

if __name__=='__main__': unittest.main()
