"""Reference-date regression tests against the disposable Docker fixture only."""
import json
from pathlib import Path
import unittest
import test_investment_reconciliation as fixture

A = '21000000-0000-4000-8000-000000000001'
B = '21000000-0000-4000-8000-000000000002'


class ReferenceDates(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.db = fixture.InvestmentReconciliationTests
        cls.addClassCleanup(cls.db.doClassCleanups)
        cls.db.setUpClass()
        cls.db.sql("ALTER DATABASE postgres SET timezone TO 'UTC'; UPDATE public.settings SET value='UTC' WHERE key='user_timezone';")
        cls.today = cls.db.sql("SELECT current_date;").stdout.strip()
        cls.db.sql(f"""
          INSERT INTO public.accounts(id,name,type,currency,initial_balance,initial_balance_date,impacts_balance,created_by) VALUES
          ('{A}','Early','bank','ARS',100,current_date - 10,true,'{fixture.ACTOR}'),
          ('{B}','Late','bank','ARS',200,current_date - 5,true,'{fixture.MEMBER}');
          INSERT INTO public.transactions(category_id,transaction_type,transaction_date,month,year,account_id,destination_account_id,amount_ars,created_by,is_projected)
          SELECT '00000000-0000-0000-0000-000000000003','transfer',d,extract(month from d),extract(year from d),'{A}','{B}',30,'{fixture.MEMBER}',false FROM (SELECT current_date - 7 AS d) x;
          INSERT INTO public.transactions(transaction_type,transaction_date,month,year,account_id,amount_ars,created_by,is_projected)
          SELECT 'income',d,extract(month from d),extract(year from d),'{B}',40,'{fixture.ACTOR}',false FROM (SELECT current_date - 5 AS d) x;
        """)

    def sql_json(self, query, actor=fixture.ACTOR):
        return json.loads(self.db.sql(query, actor=actor).stdout)

    def test_day_before_reference_is_partial_and_same_day_counts(self):
        snap = self.sql_json(f"SELECT public.account_balance_snapshot(false,ARRAY[current_date-7,current_date-5],ARRAY['{A}','{B}']::uuid[]);")
        dates = self.sql_json("SELECT jsonb_build_array(current_date-7,current_date-5);")
        self.assertEqual(snap['days'][dates[0]], {'ars': 70, 'usd': 0, 'partial_ars': True, 'partial_usd': False, 'future': False})
        self.assertEqual(snap['days'][dates[1]], {'ars': 310, 'usd': 0, 'partial_ars': False, 'partial_usd': False, 'future': False})
        self.assertEqual(snap['balances'][A], 70)
        self.assertEqual(snap['balances'][B], 240)

    def test_daily_snapshot_uses_household_clock_for_future_flag(self):
        dates = self.sql_json("SELECT jsonb_build_array(current_date-1,current_date,current_date+1);")
        snap = self.sql_json(f"SELECT public.account_balance_snapshot(true,ARRAY[current_date-1,current_date,current_date+1],ARRAY['{A}']::uuid[]);")
        self.assertEqual([snap['days'][d]['future'] for d in dates], [False, False, True])
        empty = self.sql_json("SELECT public.account_balance_snapshot(true,ARRAY[current_date,current_date+1],ARRAY[]::uuid[]);")
        self.assertEqual([empty['days'][d]['future'] for d in dates[1:]], [False, True])

    def test_undated_inconsistent_equivalent_makes_native_account_unknown(self):
        usd = '21000000-0000-4000-8000-000000000010'
        self.db.sql(f"""
          INSERT INTO public.accounts(id,name,type,currency,initial_balance,initial_balance_date,impacts_balance,created_by)
          VALUES ('{usd}','USD ambiguous','bank','USD',0,current_date-5,true,'{fixture.ACTOR}');
          INSERT INTO public.transactions(transaction_type,transaction_date,month,year,account_id,amount_ars,amount_usd_oficial,amount_usd_crypto,created_by) VALUES
          ('income',NULL,1,2026,'{A}',0,2,3,'{fixture.ACTOR}'),
          ('income',NULL,1,2026,'{usd}',5,0,0,'{fixture.ACTOR}');
        """)
        try:
            snap = self.sql_json(f"SELECT public.account_balance_snapshot(true,ARRAY[current_date],ARRAY['{A}','{usd}']::uuid[]);")
            self.assertFalse(snap['balance_known'][A])
            self.assertFalse(snap['balance_known'][usd])
            self.assertTrue(snap['days'][self.today]['partial_ars'])
            self.assertTrue(snap['days'][self.today]['partial_usd'])
            page = self.sql_json("SELECT public.balance_page_snapshot(2026,1,true,false);")
            self.assertFalse(page['account_balance_known'][A])
            self.assertFalse(page['account_balance_known'][usd])
        finally:
            self.db.sql(f"DELETE FROM public.transactions WHERE account_id IN ('{A}','{usd}') AND transaction_date IS NULL; DELETE FROM public.accounts WHERE id='{usd}';")

    def test_dated_inconsistent_equivalent_only_poisons_after_reference_and_as_of_date(self):
        usd = '21000000-0000-4000-8000-000000000011'
        self.db.sql(f"""
          INSERT INTO public.accounts(id,name,type,currency,initial_balance,initial_balance_date,impacts_balance,created_by)
          VALUES ('{usd}','USD dated ambiguous','bank','USD',0,current_date-5,true,'{fixture.ACTOR}');
          INSERT INTO public.transactions(transaction_type,transaction_date,month,year,account_id,amount_ars,amount_usd_oficial,amount_usd_crypto,created_by)
          SELECT 'income',d,extract(month from d),extract(year from d),acct,ars,usd,crypto,'{fixture.ACTOR}' FROM (VALUES
            (current_date-11, '{A}'::uuid,0,4,0), (current_date-6, '{usd}'::uuid,3,0,0),
            (current_date-1, '{A}'::uuid,0,2,0), (current_date-1, '{usd}'::uuid,5,0,0)) v(d,acct,ars,usd,crypto);
        """)
        try:
            snap = self.sql_json(f"SELECT public.account_balance_snapshot(true,ARRAY[current_date-2,current_date],ARRAY['{A}','{usd}']::uuid[]);")
            past = self.sql_json("SELECT to_jsonb(current_date-2);")
            self.assertFalse(snap['days'][past]['partial_ars'])
            self.assertFalse(snap['days'][past]['partial_usd'])
            self.assertTrue(snap['days'][self.today]['partial_ars'])
            self.assertTrue(snap['days'][self.today]['partial_usd'])
            self.assertFalse(snap['balance_known'][A])
            self.assertFalse(snap['balance_known'][usd])
            page = self.sql_json("SELECT public.balance_page_snapshot(2026,1,true,false);")
            self.assertFalse(page['account_balance_known'][A])
            self.assertFalse(page['account_balance_known'][usd])
        finally:
            self.db.sql(f"DELETE FROM public.transactions WHERE account_id IN ('{A}','{usd}') AND NOT is_account_opening_balance AND ((amount_ars=0 AND amount_usd_oficial IN (2,4)) OR (amount_ars IN (3,5) AND amount_usd_oficial=0)); DELETE FROM public.accounts WHERE id='{usd}';")

    def test_dashboard_period_comes_from_same_database_household_date(self):
        snap = self.sql_json("SELECT public.balance_page_snapshot(NULL,NULL,false,false);")
        today = self.sql_json("SELECT to_jsonb((current_timestamp AT TIME ZONE 'UTC')::date);")
        self.assertEqual(snap['reference_date'], today)
        self.assertEqual(snap['monthly_closings'][0]['label'][:4], today[:4])
        historical = self.sql_json("SELECT public.balance_page_snapshot(2020,1,false,false);")
        self.assertTrue(all(row['label'].startswith('2020-') for row in historical['monthly_closings']))
        self.assertEqual(historical['reference_date'], today)

    def test_synthetic_new_year_uses_household_date_and_period_together(self):
        # Freeze only the function's clock in this rolled-back disposable transaction.
        migration = (Path(__file__).resolve().parents[1] / 'supabase/migrations/20261107020000_balance_reference_dates.sql').read_text(encoding='utf-8')
        definition = migration.split('$$;', 1)[0] + '$$;'
        definition = definition.replace('current_timestamp AT TIME ZONE', "timestamptz '2027-01-01 01:00:00+00' AT TIME ZONE", 1)
        result = self.db.sql("BEGIN; " + definition + """
          UPDATE public.settings SET value='America/Argentina/Buenos_Aires' WHERE key='user_timezone';
          SELECT jsonb_build_object('date', s->'reference_date', 'months', s->'monthly_closings')
          FROM (SELECT public.balance_page_snapshot(NULL,NULL,false,false) s) x;
          ROLLBACK;
        """)
        snap = json.loads(result.stdout)
        self.assertEqual(snap['date'], '2026-12-31')
        self.assertTrue(all(row['label'].startswith('2026-') for row in snap['months']))
        self.assertFalse(next(row['future'] for row in snap['months'] if row['label'] == '2026-12'))

    def test_page_cumulative_matches_account_native_balances(self):
        today = self.sql_json("SELECT jsonb_build_object('year',extract(year from current_date),'month',extract(month from current_date));")
        snap = self.sql_json(f"SELECT public.balance_page_snapshot({today['year']},{today['month']},false,false);")
        row = next(x for x in snap['cumulative'] if x['currency'] == 'ars')
        self.assertEqual(row['balance'], 310)
        self.assertFalse(row['partial'])

    def test_scope_and_historical_closings_keep_known_sides(self):
        parts = self.sql_json("SELECT jsonb_build_object('year',extract(year from current_date-7),'month',to_char(current_date-7,'YYYY-MM'));")
        page = self.sql_json(f"SELECT public.balance_page_snapshot({parts['year']},1,false,false);")
        month = parts['month']
        closing = next(x for x in page['monthly_closings'] if x['label'] == month and x['currency'] == 'ars')
        # The fixture dates may cross a month boundary; compare the last day to each reference.
        last = self.sql_json(f"SELECT jsonb_build_object('day',(date '{month}-01' + interval '1 month - 1 day')::date, 'late', current_date-5);")
        self.assertEqual(closing['partial'], last['day'] < last['late'])
        activity = {(x['id'], x['month']): x['amount'] for x in page['account_months']}
        self.assertEqual(activity[A, month], -30)
        self.assertEqual(activity[B, month], 30 + (40 if self.sql_json("SELECT to_jsonb(to_char(current_date-5,'YYYY-MM'));") == month else 0))
        mine = self.sql_json(f"SELECT public.account_balance_snapshot(true,ARRAY[current_date-7],NULL,false);")
        self.assertEqual(mine['account_ids'], [A])
        self.assertEqual(mine['days'][self.sql_json("SELECT to_jsonb(current_date-7);")]['ars'], 70)

    def test_future_actual_and_projected_do_not_change_current(self):
        self.db.sql(f"""
          INSERT INTO public.transactions(transaction_type,transaction_date,month,year,account_id,amount_ars,created_by,is_projected)
          SELECT 'income',d,extract(month from d),extract(year from d),'{A}',77,'{fixture.ACTOR}',false FROM (SELECT current_date+1 AS d) x;
          INSERT INTO public.transactions(transaction_type,transaction_date,month,year,account_id,amount_ars,created_by,is_projected)
          SELECT 'income',d,extract(month from d),extract(year from d),'{A}',80,'{fixture.ACTOR}',true FROM (SELECT current_date AS d) x;
        """)
        try:
            account = self.sql_json(f"SELECT public.account_balance_snapshot(true,NULL,ARRAY['{A}']::uuid[]);")
            self.assertEqual(account['balances'][A], 70)
            parts = self.sql_json("SELECT jsonb_build_object('y',extract(year from current_date),'m',extract(month from current_date));")
            page = self.sql_json(f"SELECT public.balance_page_snapshot({parts['y']},{parts['m']},true,false);")
            self.assertEqual(next(x['balance'] for x in page['cumulative'] if x['currency'] == 'ars'), 70)
            self.assertEqual(next(x['income'] for x in page['periods'] if x['currency'] == 'ars' and x['name'] == 'scheduled'), 80)
        finally:
            self.db.sql(f"DELETE FROM public.transactions WHERE account_id='{A}' AND amount_ars IN (77,80);")

    def test_future_reference_and_usd_are_currency_partial(self):
        usd = '21000000-0000-4000-8000-000000000003'
        self.db.sql(f"INSERT INTO public.accounts(id,name,type,currency,initial_balance,initial_balance_date,impacts_balance,created_by) VALUES ('{usd}','Future USD','bank','USD',55,current_date+1,true,'{fixture.ACTOR}');")
        try:
            snap = self.sql_json(f"SELECT public.account_balance_snapshot(true,ARRAY[current_date],ARRAY['{A}','{usd}']::uuid[]);")
            self.assertFalse(snap['balance_known'][usd])
            self.assertEqual(snap['balances'][usd], 0)
            self.assertTrue(snap['days'][self.today]['partial_usd'])
            self.assertFalse(snap['days'][self.today]['partial_ars'])
            parts = self.sql_json("SELECT jsonb_build_object('y',extract(year from current_date),'m',extract(month from current_date));")
            page = self.sql_json(f"SELECT public.balance_page_snapshot({parts['y']},{parts['m']},true,true);")
            usd_row = next(x for x in page['cumulative'] if x['currency'] == 'usd_oficial')
            self.assertEqual(usd_row['balance'], 0)
            self.assertTrue(usd_row['partial'])
            self.assertTrue(next(x['partial'] for x in page['cumulative'] if x['currency'] == 'usd_crypto'))
            current_closing = next(x for x in page['monthly_closings'] if x['currency'] == 'ars' and x['label'] == self.today[:7])
            self.assertEqual(current_closing['future'], current_closing['day'] > self.today)
            self.assertIsNotNone(page['investment'])
            self.assertFalse(page['account_balance_known'][usd])
        finally:
            self.db.sql(f"DELETE FROM public.accounts WHERE id='{usd}';")

    def test_recorded_equivalents_survive_missing_reference_equivalents(self):
        account = '21000000-0000-4000-8000-000000000009'
        self.db.sql(f"""
          INSERT INTO public.accounts(id,name,type,currency,initial_balance,initial_balance_date,impacts_balance,created_by)
          VALUES ('{account}','Zero anchor','bank','ARS',0,current_date-10,true,'{fixture.ACTOR}');
          INSERT INTO public.transactions(transaction_type,transaction_date,month,year,account_id,amount_ars,amount_usd_oficial,amount_usd_crypto,created_by)
          SELECT 'income',d,extract(month from d),extract(year from d),'{account}',1000,1,2,'{fixture.ACTOR}' FROM (SELECT current_date-1 AS d) x;
        """)
        try:
            parts = self.sql_json("SELECT jsonb_build_object('y',extract(year from current_date),'m',extract(month from current_date));")
            page = self.sql_json(f"SELECT public.balance_page_snapshot({parts['y']},{parts['m']},true,false);")
            values = {r['currency']: r for r in page['cumulative']}
            self.assertEqual([values[c]['balance'] for c in ('ars', 'usd_oficial', 'usd_crypto')], [1070, 1, 2])
            self.assertEqual([values[c]['partial'] for c in ('ars', 'usd_oficial', 'usd_crypto')], [False, True, True])
        finally:
            self.db.sql(f"DELETE FROM public.transactions WHERE account_id='{account}' AND NOT is_account_opening_balance; DELETE FROM public.accounts WHERE id='{account}';")

    def test_cross_currency_transfer_cancels_reporting_equivalents_not_native_balances(self):
        usd = '21000000-0000-4000-8000-000000000008'
        self.db.sql(f"""
          INSERT INTO public.accounts(id,name,type,currency,initial_balance,initial_balance_date,impacts_balance,created_by)
          VALUES ('{usd}','USD','bank','USD',10,current_date-10,true,'{fixture.ACTOR}');
          INSERT INTO public.transactions(category_id,transaction_type,transaction_date,month,year,account_id,destination_account_id,amount_ars,amount_usd_oficial,amount_usd_crypto,created_by)
          SELECT '00000000-0000-0000-0000-000000000003','transfer',d,extract(month from d),extract(year from d),'{A}','{usd}',20,2,3,'{fixture.ACTOR}' FROM (SELECT current_date-1 AS d) x;
        """)
        try:
            parts = self.sql_json("SELECT jsonb_build_object('y',extract(year from current_date),'m',extract(month from current_date));")
            page = self.sql_json(f"SELECT public.balance_page_snapshot({parts['y']},{parts['m']},true,false);")
            accounts = self.sql_json(f"SELECT public.account_balance_snapshot(true,ARRAY[current_date],ARRAY['{A}','{usd}']::uuid[]);")
            values = {r['currency']: r for r in page['cumulative']}
            self.assertEqual([values[c]['balance'] for c in ('ars','usd_oficial','usd_crypto')], [70, 10, 0])
            self.assertTrue(all(values[c]['partial'] for c in values))
            self.assertEqual(accounts['days'][self.today]['ars'], 50)
            self.assertEqual(accounts['days'][self.today]['usd'], 12)
        finally:
            self.db.sql(f"DELETE FROM public.transactions WHERE destination_account_id='{usd}'; DELETE FROM public.accounts WHERE id='{usd}';")

    def test_month_closings_do_not_replay_pre_reference_activity(self):
        early = '21000000-0000-4000-8000-000000000005'
        late = '21000000-0000-4000-8000-000000000006'
        self.db.sql(f"""
          INSERT INTO public.accounts(id,name,type,currency,initial_balance,initial_balance_date,impacts_balance,created_by) VALUES
          ('{early}','Historical early','bank','ARS',100,'2024-01-01',true,'{fixture.ACTOR}'),
          ('{late}','Historical late','bank','ARS',200,'2024-02-01',true,'{fixture.MEMBER}');
          INSERT INTO public.transactions(category_id,transaction_type,transaction_date,month,year,account_id,destination_account_id,amount_ars,amount_usd_oficial,amount_usd_crypto,created_by)
          VALUES ('00000000-0000-0000-0000-000000000003','transfer','2024-01-15',1,2024,'{early}','{late}',30,3,6,'{fixture.MEMBER}');
        """)
        try:
            page = self.sql_json("SELECT public.balance_page_snapshot(2024,1,false,false);")
            closings = {r['label']: r for r in page['monthly_closings'] if r['currency'] == 'ars'}
            self.assertEqual(closings['2024-01']['balance'], 70)
            self.assertTrue(closings['2024-01']['partial'])
            self.assertEqual(closings['2024-02']['balance'], 270)
            for currency, expected in [('usd_oficial', -3), ('usd_crypto', -6)]:
                foreign = {r['label']: r for r in page['monthly_closings'] if r['currency'] == currency}
                self.assertEqual(foreign['2024-01']['balance'], expected)
                self.assertEqual(foreign['2024-02']['balance'], expected)
                self.assertTrue(foreign['2024-02']['partial'])
            mine = self.sql_json("SELECT public.balance_page_snapshot(2024,1,true,false);")
            for currency, expected in [('ars', 70), ('usd_oficial', -3), ('usd_crypto', -6)]:
                row = next(r for r in mine['monthly_closings'] if r['label'] == '2024-02' and r['currency'] == currency)
                self.assertEqual(row['balance'], expected)
            rows = {(r['id'], r['month']): r['amount'] for r in page['account_months']}
            self.assertEqual(rows[early, '2024-01'], -30)
            self.assertEqual(rows[late, '2024-01'], 30)
            self.assertNotIn((late, '2024-02'), rows)
        finally:
            self.db.sql(f"DELETE FROM public.transactions WHERE account_id='{early}' AND destination_account_id='{late}'; DELETE FROM public.accounts WHERE id IN ('{early}','{late}');")

    def test_unlinked_dated_equivalents_count_only_in_all_scope(self):
        parts = self.sql_json("SELECT jsonb_build_object('y',extract(year from current_date),'m',extract(month from current_date));")
        query = f"SELECT public.balance_page_snapshot({parts['y']},{parts['m']},{{scope}},false);"
        def rows(scope):
            page = self.sql_json(query.format(scope=scope))
            return {r['currency']: r for r in page['cumulative']}
        before_all, before_mine = rows('false'), rows('true')
        self.db.sql(f"""
          INSERT INTO public.transactions(transaction_type,transaction_date,month,year,account_id,amount_ars,amount_usd_oficial,amount_usd_crypto,created_by)
          SELECT 'income',d,extract(month from d),extract(year from d),NULL,101,3,4,'{fixture.ACTOR}' FROM (SELECT current_date-1 AS d) x;
        """)
        try:
            after_all, after_mine = rows('false'), rows('true')
            for c, amount in [('ars',101), ('usd_oficial',3), ('usd_crypto',4)]:
                self.assertEqual(after_all[c]['balance'] - before_all[c]['balance'], amount)
                self.assertEqual(after_mine[c]['balance'], before_mine[c]['balance'])
        finally:
            self.db.sql(f"DELETE FROM public.transactions WHERE account_id IS NULL AND amount_ars=101 AND created_by='{fixture.ACTOR}';")

    def test_zero_reference_is_known_in_all_reporting_currencies(self):
        zero = '21000000-0000-4000-8000-000000000014'
        self.db.sql(f"""
          UPDATE public.accounts SET impacts_balance=false WHERE id='{A}';
          INSERT INTO public.accounts(id,name,type,currency,initial_balance,initial_balance_date,impacts_balance,created_by)
          VALUES ('{zero}','Zero reference','bank','USD',0,current_date-5,true,'{fixture.ACTOR}');
        """)
        try:
            page = self.sql_json("SELECT public.balance_page_snapshot(2026,1,true,false);")
            self.assertEqual({r['currency']: (r['balance'], r['partial']) for r in page['cumulative']},
                {'ars': (0, False), 'usd_oficial': (0, False), 'usd_crypto': (0, False)})
        finally:
            self.db.sql(f"DELETE FROM public.accounts WHERE id='{zero}'; UPDATE public.accounts SET impacts_balance=true WHERE id='{A}';")

    def test_zero_and_negative_anchor_equivalents_and_historical_closings(self):
        zero, negative = '21000000-0000-4000-8000-000000000012', '21000000-0000-4000-8000-000000000013'
        self.db.sql(f"""
          UPDATE public.accounts SET impacts_balance=false WHERE id='{A}';
          INSERT INTO public.accounts(id,name,type,currency,initial_balance,initial_balance_date,impacts_balance,created_by) VALUES
          ('{zero}','Zero','bank','ARS',0,'2024-01-01',true,'{fixture.ACTOR}'),
          ('{negative}','Negative','bank','USD',-10,'2024-02-01',true,'{fixture.ACTOR}');
          INSERT INTO public.transactions(transaction_type,transaction_date,month,year,account_id,amount_ars,amount_usd_oficial,amount_usd_crypto,created_by) VALUES
          ('income','2024-01-10',1,2024,'{zero}',1000,1,2,'{fixture.ACTOR}'),
          ('income','2024-03-01',3,2024,'{negative}',500,5,6,'{fixture.ACTOR}');
        """)
        try:
            page = self.sql_json("SELECT public.balance_page_snapshot(2024,1,true,false);")
            closings = {(r['label'],r['currency']):r for r in page['monthly_closings']}
            for c, n in [('ars',1000),('usd_oficial',1),('usd_crypto',2)]:
                self.assertEqual(closings['2024-01',c]['balance'], n)
                self.assertTrue(closings['2024-01',c]['partial'])
            for c, n, partial in [('ars',1500,True),('usd_oficial',-4,False),('usd_crypto',8,True)]:
                self.assertEqual(closings['2024-03',c]['balance'], n)
                self.assertEqual(closings['2024-03',c]['partial'], partial)
        finally:
            self.db.sql(f"DELETE FROM public.transactions WHERE account_id IN ('{zero}','{negative}') AND NOT is_account_opening_balance; DELETE FROM public.accounts WHERE id IN ('{zero}','{negative}'); UPDATE public.accounts SET impacts_balance=true WHERE id='{A}';")

    def test_investment_payload_unchanged_by_reference_migration(self):
        investment = '21000000-0000-4000-8000-000000000004'
        self.db.sql(f"""
          INSERT INTO public.accounts(id,name,type,currency,initial_balance_date,created_by)
          VALUES ('{investment}','Investment','investment','ARS',current_date-5,'{fixture.ACTOR}');
          INSERT INTO public.investment_movements(account_id,type,amount_ars,amount_usd,created_by)
          VALUES ('{investment}','opening',50,3,'{fixture.ACTOR}');
        """)
        root = Path(__file__).resolve().parents[1] / 'supabase/migrations'
        new = (root / '20261107020000_balance_reference_dates.sql').read_text(encoding='utf-8')
        old = (root / '20261106015452_balance_ledger_snapshot.sql').read_text(encoding='utf-8').replace('CREATE FUNCTION public.', 'CREATE OR REPLACE FUNCTION public.')
        query = "SELECT public.balance_page_snapshot(2026,1,false,true);"
        try:
            current = self.sql_json(query)['investment']
            self.db.sql(old)
            baseline = self.sql_json(query)['investment']
            self.assertFalse(current.pop('cash_ars_partial'))
            self.assertFalse(current.pop('cash_usd_partial'))
            self.assertIs(current.pop('future_event_review'), False)
            self.assertEqual(current, baseline)
        finally:
            self.db.sql(new)
            self.db.sql(f"DELETE FROM public.investment_movements WHERE account_id='{investment}'; DELETE FROM public.accounts WHERE id='{investment}';")

    def test_operational_reports_keep_pre_reference_income(self):
        self.db.sql(f"""
          INSERT INTO public.transactions(transaction_type,transaction_date,month,year,account_id,amount_ars,created_by)
          SELECT 'income',d,extract(month from d),extract(year from d),'{B}',8,'{fixture.ACTOR}' FROM (SELECT current_date-7 AS d) x;
        """)
        try:
            parts = self.sql_json("SELECT jsonb_build_object('y',extract(year from current_date-7),'m',extract(month from current_date-7),'label',to_char(current_date-7,'YYYY-MM'));")
            page = self.sql_json(f"SELECT public.balance_page_snapshot({parts['y']},{parts['m']},false,false);")
            self.assertGreaterEqual(next(r['income'] for r in page['periods'] if r['name'] == 'current' and r['currency'] == 'ars'), 8)
            self.assertGreaterEqual(next(r['income'] for r in page['report_months'] if r['month'] == parts['label'] and r['currency'] == 'ars'), 8)
            self.assertEqual(page['account_balances'][B], 240)
        finally:
            self.db.sql(f"DELETE FROM public.transactions WHERE account_id='{B}' AND amount_ars=8;")

    def test_snapshot_grants_are_invoker_only(self):
        for signature in ['public.balance_page_snapshot(integer,integer,boolean,boolean)', 'public.account_balance_snapshot(boolean,date[],uuid[],boolean)']:
            result = self.db.sql(f"SELECT has_function_privilege('anon', '{signature}', 'EXECUTE'), prosecdef FROM pg_proc WHERE oid='{signature}'::regprocedure;")
            self.assertEqual(result.stdout.strip(), 'f|f')

    def test_household_timezone_overrides_personal_display_timezone(self):
        future = '21000000-0000-4000-8000-000000000007'
        old = self.db.sql("SELECT value FROM public.settings WHERE key='user_timezone';").stdout.strip()
        self.db.sql(f"""
          UPDATE public.settings SET value='Pacific/Kiritimati' WHERE key='user_timezone';
          INSERT INTO public.user_settings(user_id,key,value) VALUES ('{fixture.ACTOR}','user_timezone','Etc/GMT+12')
          ON CONFLICT (user_id,key) DO UPDATE SET value=excluded.value;
          INSERT INTO public.accounts(id,name,type,currency,initial_balance,initial_balance_date,impacts_balance,created_by)
          VALUES ('{future}','Zone boundary','bank','ARS',17,(current_timestamp AT TIME ZONE 'Pacific/Kiritimati')::date,true,'{fixture.ACTOR}');
        """)
        try:
            snap = self.sql_json(f"SELECT public.account_balance_snapshot(true,NULL,ARRAY['{future}']::uuid[]);")
            self.assertTrue(snap['balance_known'][future])
            self.assertEqual(snap['balances'][future], 17)
            page = self.sql_json("SELECT public.balance_page_snapshot(2026,1,true,false);")
            self.assertTrue(page['account_balance_known'][future])
        finally:
            self.db.sql(f"DELETE FROM public.accounts WHERE id='{future}'; DELETE FROM public.user_settings WHERE user_id='{fixture.ACTOR}' AND key='user_timezone'; UPDATE public.settings SET value='{old}' WHERE key='user_timezone';")

    def test_undated_transfer_flags_the_affected_currency_for_reports(self):
        self.db.sql(f"""
          INSERT INTO public.transactions(category_id,transaction_type,transaction_date,month,year,account_id,destination_account_id,amount_ars,created_by)
          VALUES ('00000000-0000-0000-0000-000000000003','transfer',NULL,1,2026,'{A}','{B}',9,'{fixture.ACTOR}');
        """)
        try:
            page = self.sql_json("SELECT public.balance_page_snapshot(2026,1,true,false);")
            self.assertEqual(page.get('undated_transfer'), {'ars': True, 'usd_oficial': False, 'usd_crypto': False})
        finally:
            self.db.sql(f"DELETE FROM public.transactions WHERE account_id='{A}' AND destination_account_id='{B}' AND transaction_date IS NULL;")

    def test_undated_projected_income_warns_without_making_current_balance_unknown(self):
        self.db.sql(f"INSERT INTO public.transactions(transaction_type,transaction_date,month,year,account_id,amount_ars,is_projected,created_by) VALUES ('income',NULL,1,2026,'{A}',11,true,'{fixture.ACTOR}');")
        try:
            page = self.sql_json("SELECT public.balance_page_snapshot(2026,1,true,false);")
            self.assertTrue(page['undated_income_expense']['ars'])
            self.assertTrue(page['account_balance_known'][A])
        finally:
            self.db.sql(f"DELETE FROM public.transactions WHERE account_id='{A}' AND transaction_date IS NULL AND is_projected;")

    def test_undated_actual_movement_makes_account_and_aggregate_unknown(self):
        self.db.sql(f"INSERT INTO public.transactions(transaction_type,transaction_date,month,year,account_id,amount_ars,created_by) VALUES ('income',NULL,1,2026,'{A}',9,'{fixture.ACTOR}');")
        try:
            account = self.sql_json(f"SELECT public.account_balance_snapshot(true,ARRAY[current_date],ARRAY['{A}']::uuid[]);")
            self.assertFalse(account['balance_known'][A])
            self.assertTrue(account['days'][self.today]['partial_ars'])
            parts = self.sql_json("SELECT jsonb_build_object('y',extract(year from current_date),'m',extract(month from current_date));")
            page = self.sql_json(f"SELECT public.balance_page_snapshot({parts['y']},{parts['m']},true,false);")
            ars_row = next(x for x in page['cumulative'] if x['currency'] == 'ars')
            self.assertTrue(ars_row['partial'])
            self.assertEqual(ars_row['balance'], 70)  # known reference and dated movements survive
            self.assertEqual(page['undated_income_expense'], {'ars': True, 'usd_oficial': False, 'usd_crypto': False})
        finally:
            self.db.sql(f"DELETE FROM public.transactions WHERE account_id='{A}' AND transaction_date IS NULL;")


if __name__ == '__main__':
    unittest.main()
