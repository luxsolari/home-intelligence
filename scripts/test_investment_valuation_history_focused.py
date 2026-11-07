"""Valuation history regression against disposable networkless PostgreSQL.

Never targets a URL, a linked project, or an existing database. Run with
python scripts/test_investment_valuation_history_focused.py.
"""
import json
import subprocess
import time
import unittest

import test_investment_reconciliation as fixture


class ValuationHistoryTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.db = fixture.InvestmentReconciliationTests
        cls.addClassCleanup(cls.db.doClassCleanups)
        cls.db.setUpClass()
        cls.first = '21000000-0000-4000-8000-000000000001'
        cls.second = '21000000-0000-4000-8000-000000000002'
        cls.bank = '21000000-0000-4000-8000-000000000003'
        cls.db.sql(f"""
          INSERT INTO public.accounts(id,name,type,currency,created_by) VALUES
            ('{cls.first}','Actor','investment','ARS','{fixture.ACTOR}'),
            ('{cls.second}','Member','investment','ARS','{fixture.MEMBER}'),
            ('{cls.bank}','Bank','bank','ARS','{fixture.ACTOR}');
          INSERT INTO public.accounts(id,name,type,currency,created_by)
          SELECT ('22000000-0000-4000-8000-' || lpad(n::text,12,'0'))::uuid,
                 'Extra','investment','ARS','{fixture.ACTOR}' FROM generate_series(1,1001) n;
          INSERT INTO public.investment_valuation_snapshots(account_id,recorded_at,value_ars,value_usd,cost_ars,cost_usd,cost_basis_known,valuation_complete)
          SELECT '{cls.first}',date '2023-01-01'+n,1,2,3,4,n<>1001,n<>1000 FROM generate_series(0,1001) n;
          INSERT INTO public.investment_valuation_snapshots(account_id,recorded_at,value_ars,value_usd,cost_ars,cost_usd,cost_basis_known,valuation_complete)
          VALUES ('{cls.second}','2025-09-28',5,6,7,8,false,true),
                 ('{cls.bank}','2025-09-28',10000,10000,10000,10000,true,true);
          INSERT INTO public.investment_valuation_snapshots(account_id,recorded_at,value_ars,value_usd,cost_ars,cost_usd)
          SELECT id,'2025-09-28',1,1,1,1 FROM public.accounts WHERE name='Extra';
        """)

    def call(self, account='NULL', scope='NULL', since='2023-01-01', actor=fixture.ACTOR):
        result = self.db.sql(f"SELECT public.investment_valuation_history('{since}',{account},{scope});", actor=actor)
        return json.loads(result.stdout)

    def test_uncapped_history_and_aggregates_preserve_flags_and_rows(self):
        before = self.db.sql("SELECT md5(string_agg(row_to_json(s)::text,',' ORDER BY s.id)) FROM public.investment_valuation_snapshots s;").stdout
        account = self.call(account=f"'{self.first}'")
        self.assertEqual(len(account), 1002)
        self.assertEqual(account[0]['recorded_at'], '2023-01-01')
        self.assertEqual(account[-1]['recorded_at'], '2025-09-28')
        self.assertFalse(account[-1]['cost_basis_known'])
        self.assertFalse(account[-2]['valuation_complete'])
        portfolio = self.call()
        self.assertEqual(len(portfolio), 1002)
        self.assertEqual(portfolio[-1], {'recorded_at':'2025-09-28','value_ars':1007,'value_usd':1009,'cost_ars':1011,'cost_usd':1013,'cost_basis_known':False,'valuation_complete':True})
        self.assertEqual(len(self.call(since='2025-09-28')), 1)
        self.assertEqual(self.call(since='2025-09-29'), [])
        mine = self.call(scope=f"'{fixture.ACTOR}'")
        self.assertEqual(mine[-1]['value_ars'], 1002)
        self.assertEqual(self.call(account=f"'{self.bank}'")[-1]['value_ars'], 10000)
        after = self.db.sql("SELECT md5(string_agg(row_to_json(s)::text,',' ORDER BY s.id)) FROM public.investment_valuation_snapshots s;").stdout
        self.assertEqual(before, after)

    def test_missing_account_day_keeps_subtotals_but_marks_both_flags_unknown(self):
        first = '21000000-0000-4000-8000-000000000011'
        second = '21000000-0000-4000-8000-000000000012'
        self.db.sql(f"""
          INSERT INTO public.accounts(id,name,type,currency,created_by,created_at) VALUES
            ('{first}','A','investment','ARS','{fixture.VIEWER}','2029-01-01T12:00:00Z'),
            ('{second}','B','investment','ARS','{fixture.VIEWER}','2029-01-01T12:00:00Z');
          INSERT INTO public.investment_valuation_snapshots(account_id,recorded_at,value_ars,value_usd,cost_ars,cost_usd) VALUES
            ('{first}','2030-01-01',100,10,50,5),
            ('{second}','2030-01-01',900,90,450,45),
            ('{first}','2030-01-02',100,10,50,5);
        """)
        try:
            points = self.call(scope=f"'{fixture.VIEWER}'", since='2030-01-01')
            self.assertEqual([(p['recorded_at'], p['value_ars']) for p in points], [('2030-01-01', 1000), ('2030-01-02', 100)])
            self.assertTrue(points[0]['valuation_complete'])
            self.assertTrue(points[0]['cost_basis_known'])
            self.assertFalse(points[1]['valuation_complete'])
            self.assertFalse(points[1]['cost_basis_known'])
            self.assertEqual((points[1]['value_usd'], points[1]['cost_ars'], points[1]['cost_usd']), (10, 50, 5))
        finally:
            self.db.sql(f"DELETE FROM public.accounts WHERE id IN ('{first}','{second}');")

    def test_creation_date_uses_household_timezone_and_inactive_accounts_remain_expected(self):
        first = '21000000-0000-4000-8000-000000000013'
        second = '21000000-0000-4000-8000-000000000014'
        self.db.sql(f"""
          INSERT INTO public.accounts(id,name,type,currency,created_by,created_at,is_active) VALUES
            ('{first}','A','investment','ARS','{fixture.VIEWER}','2029-01-01T12:00:00Z',true),
            ('{second}','B','investment','ARS','{fixture.VIEWER}','2030-01-03T01:00:00Z',false);
          INSERT INTO public.investment_valuation_snapshots(account_id,recorded_at,value_ars,value_usd,cost_ars,cost_usd) VALUES
            ('{first}','2030-01-01',100,10,50,5), ('{first}','2030-01-02',100,10,50,5),
            ('{first}','2030-01-03',100,10,50,5), ('{first}','2030-01-04',100,10,50,5),
            ('{second}','2030-01-03',900,90,450,45);
        """)
        try:
            points = self.call(scope=f"'{fixture.VIEWER}'", since='2030-01-01')
            self.assertEqual([(p['value_ars'], p['valuation_complete'], p['cost_basis_known']) for p in points],
                             [(100, True, True), (100, False, False), (1000, True, True), (100, False, False)])
            self.assertEqual(self.call(account=f"'{first}'", since='2030-01-02')[0]['valuation_complete'], True)
        finally:
            self.db.sql(f"DELETE FROM public.accounts WHERE id IN ('{first}','{second}');")

    def test_backdated_visible_snapshot_establishes_earlier_lifetime(self):
        first = '21000000-0000-4000-8000-000000000015'
        second = '21000000-0000-4000-8000-000000000016'
        self.db.sql(f"""
          INSERT INTO public.accounts(id,name,type,currency,created_by,created_at) VALUES
            ('{first}','A','investment','ARS','{fixture.VIEWER}','2029-01-01T12:00:00Z'),
            ('{second}','B','investment','ARS','{fixture.VIEWER}','2031-01-01T12:00:00Z');
          INSERT INTO public.investment_valuation_snapshots(account_id,recorded_at,value_ars,value_usd,cost_ars,cost_usd) VALUES
            ('{first}','2030-01-01',100,10,50,5), ('{first}','2030-01-02',100,10,50,5),
            ('{second}','2030-01-01',900,90,450,45);
        """)
        try:
            # The earlier evidence must still count when outside the requested range.
            points = self.call(scope=f"'{fixture.VIEWER}'", since='2030-01-02')
            self.assertEqual([(p['value_ars'], p['valuation_complete'], p['cost_basis_known']) for p in points], [(100, False, False)])
        finally:
            self.db.sql(f"DELETE FROM public.accounts WHERE id IN ('{first}','{second}');")

    def test_account_without_visible_snapshots_is_still_expected_after_creation(self):
        first = '21000000-0000-4000-8000-000000000017'
        second = '21000000-0000-4000-8000-000000000018'
        self.db.sql(f"""
          INSERT INTO public.accounts(id,name,type,currency,created_by,created_at) VALUES
            ('{first}','A','investment','ARS','{fixture.VIEWER}','2029-01-01T12:00:00Z'),
            ('{second}','B','investment','ARS','{fixture.VIEWER}','2029-01-01T12:00:00Z');
          INSERT INTO public.investment_valuation_snapshots(account_id,recorded_at,value_ars,value_usd,cost_ars,cost_usd) VALUES
            ('{first}','2030-01-01',100,10,50,5);
        """)
        try:
            point = self.call(scope=f"'{fixture.VIEWER}'", since='2030-01-01')[0]
            self.assertEqual((point['value_ars'], point['valuation_complete'], point['cost_basis_known']), (100, False, False))
            result = self.db.sql(f"""
              BEGIN;
              CREATE POLICY test_hide_missing ON public.accounts AS RESTRICTIVE FOR SELECT TO authenticated USING (id <> '{second}');
              {fixture.identity()}
              SELECT public.investment_valuation_history('2030-01-01',NULL,'{fixture.VIEWER}');
              ROLLBACK;
            """)
            visible = json.loads(result.stdout)[0]
            self.assertEqual((visible['value_ars'], visible['valuation_complete'], visible['cost_basis_known']), (100, True, True))
        finally:
            self.db.sql(f"DELETE FROM public.accounts WHERE id IN ('{first}','{second}');")

    def test_invoker_grants_and_distinct_account_permissions(self):
        signature = 'public.investment_valuation_history(date,uuid,uuid)'
        self.assertEqual(self.db.sql(f"SELECT prosecdef FROM pg_proc WHERE oid='{signature}'::regprocedure;").stdout.strip(), 'f')
        self.assertEqual(self.db.sql(f"SELECT has_function_privilege('anon','{signature}','execute');").stdout.strip(), 'f')
        self.assertEqual(self.db.sql(f"SELECT has_function_privilege('authenticated','{signature}','execute');").stdout.strip(), 't')
        denied = self.db.sql(fixture.identity(role='anon') + "SELECT public.investment_valuation_history('2023-01-01',NULL,NULL);", check=False)
        self.assertNotEqual(denied.returncode, 0)
        self.assertIn('permission denied', denied.stderr)
        # The old account read queried snapshots directly, without account SELECT.
        result = self.db.sql(f"""
          BEGIN;
          INSERT INTO home_intelligence_private.investment_legacy_review(account_id) VALUES ('{self.first}');
          REVOKE SELECT ON public.accounts FROM authenticated;
          {fixture.identity()}
          SELECT public.investment_valuation_history('2025-09-28','{self.first}',NULL);
          ROLLBACK;
        """, check=False)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(len(json.loads(result.stdout)), 1)
        self.assertFalse(json.loads(result.stdout)[0]['valuation_complete'])
        self.assertFalse(json.loads(result.stdout)[0]['cost_basis_known'])

    def test_account_history_masks_review_when_account_hidden_but_snapshot_visible(self):
        result = self.db.sql(f"""
          BEGIN;
          INSERT INTO home_intelligence_private.investment_legacy_review(account_id) VALUES ('{self.first}');
          CREATE POLICY test_hide_account ON public.accounts AS RESTRICTIVE FOR SELECT TO authenticated USING (id <> '{self.first}');
          {fixture.identity()}
          SELECT public.investment_valuation_history('2025-09-28','{self.first}',NULL);
          ROLLBACK;
        """)
        point = json.loads(result.stdout)[0]
        self.assertFalse(point['valuation_complete'])
        self.assertFalse(point['cost_basis_known'])

    def test_one_statement_does_not_tear_accounts_and_snapshots(self):
        new_id = '21000000-0000-4000-8000-000000000004'
        proc = subprocess.Popen(self.db.command(), stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding='utf-8')
        assert proc.stdin and proc.stdout and proc.stderr
        try:
            proc.stdin.write(fixture.identity(application='hi_history_race') + "SELECT pg_sleep(3), public.investment_valuation_history('2030-01-01',NULL,NULL);\n")
            proc.stdin.close()
            for _ in range(50):
                if self.db.sql("SELECT count(*) FROM pg_stat_activity WHERE application_name='hi_history_race' AND wait_event='PgSleep';").stdout.strip() == '1':
                    break
                time.sleep(.05)
            else:
                self.fail('query did not reach synchronized sleep')
            self.db.sql(f"""
              BEGIN;
              INSERT INTO public.accounts(id,name,type,currency,created_by) VALUES ('{new_id}','Race','investment','ARS','{fixture.ACTOR}');
              INSERT INTO public.investment_valuation_snapshots(account_id,recorded_at,value_ars,value_usd,cost_ars,cost_usd) VALUES ('{new_id}','2030-01-01',17,0,0,0);
              COMMIT;
            """)
            stdout, stderr = proc.stdout.read(), proc.stderr.read()
            self.assertEqual(proc.wait(timeout=10), 0, stderr)
            self.assertEqual(json.loads(stdout.strip().split('|', 1)[1]), [])
            self.assertEqual(self.call(since='2030-01-01')[0]['value_ars'], 17)
        finally:
            if proc.poll() is None:
                proc.kill()
                proc.wait()
            proc.stdout.close()
            proc.stderr.close()
            self.db.sql(f"DELETE FROM public.accounts WHERE id='{new_id}';")

    def test_invoker_rls_restricts_both_tables(self):
        # Restrictive policies simulate narrower future RLS without altering real data.
        result = self.db.sql(f"""
          BEGIN;
          CREATE POLICY test_account_scope ON public.accounts AS RESTRICTIVE FOR SELECT TO authenticated USING (id <> '{self.second}');
          CREATE POLICY test_snapshot_scope ON public.investment_valuation_snapshots AS RESTRICTIVE FOR SELECT TO authenticated USING (account_id <> '{self.first}');
          {fixture.identity()}
          SELECT public.investment_valuation_history('2025-09-28',NULL,NULL);
          SELECT public.investment_valuation_history('2025-09-28','{self.first}',NULL);
          ROLLBACK;
        """)
        portfolio, account = [json.loads(line) for line in result.stdout.strip().splitlines()]
        self.assertEqual(portfolio[0]['value_ars'], 1001)
        self.assertEqual(account, [])


if __name__ == '__main__':
    unittest.main()
