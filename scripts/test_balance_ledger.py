"""Exercise balance snapshots against the isolated application database."""

import json
from pathlib import Path
import subprocess
import time
import unittest

import test_investment_reconciliation as fixture


class BalanceLedgerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.db = fixture.InvestmentReconciliationTests
        cls.addClassCleanup(cls.db.doClassCleanups)
        cls.db.setUpClass()

    def setUp(self):
        # Every test gets its own data, even though the disposable server is shared.
        self.db.sql("""
          DELETE FROM public.dual_investments;
          DELETE FROM public.investment_movements;
          DELETE FROM public.transactions WHERE NOT is_account_opening_balance;
          DELETE FROM public.assets;
          DELETE FROM public.accounts;
          DELETE FROM public.categories WHERE id IN ('40000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000080');
          DELETE FROM public.crypto_prices WHERE coin_id = 'coin-test' OR coin_id = 'other-coin' OR coin_id LIKE 'noise-%';
          DELETE FROM public.exchange_rates WHERE recorded_at = '2099-01-01';
          DROP TABLE IF EXISTS public.blog_balance_release_probe;
        """)
        self.db.sql(f"""
          INSERT INTO public.accounts(id,name,type,currency,initial_balance,initial_balance_date,created_by)
          VALUES ('20000000-0000-4000-8000-000000000010','Balance test','bank','ARS',623404.01,'2026-01-01','{fixture.ACTOR}');
          INSERT INTO public.transactions(transaction_type,transaction_date,month,year,account_id,amount_ars,created_by)
          SELECT 'expense','2026-09-03',9,2026,'20000000-0000-4000-8000-000000000010',1.80,'{fixture.ACTOR}'
          FROM generate_series(1,1000);
          INSERT INTO public.transactions(transaction_type,transaction_date,month,year,account_id,amount_ars,created_by)
          VALUES ('expense','2026-09-03',9,2026,'20000000-0000-4000-8000-000000000010',10,'{fixture.MEMBER}');
        """)

    def household_dates(self):
        return json.loads(self.db.sql("""
          WITH clock AS (
            SELECT (current_timestamp AT TIME ZONE coalesce(
              (SELECT name FROM pg_catalog.pg_timezone_names WHERE lower(name) = lower((SELECT value FROM public.settings WHERE key = 'user_timezone')) LIMIT 1),
              'America/Argentina/Buenos_Aires'))::date AS today
          )
          SELECT jsonb_build_object('date', today, 'yesterday', today - 1, 'tomorrow', today + 1,
            'year', extract(year FROM today)::int, 'month', extract(month FROM today)::int,
            'month_key', to_char(today, 'YYYY-MM')) FROM clock;
        """).stdout)

    def page(self, mine=False, actor=fixture.ACTOR, year=2026, month=9):
        return json.loads(self.db.sql(f"SELECT public.balance_page_snapshot({year},{month},{str(mine).lower()});", actor=actor).stdout)

    def test_aggregates_more_than_one_thousand_rows_and_respects_mine(self):
        def expense(result):
            return next(r['expense'] for r in result['periods'] if r['name'] == 'current' and r['currency'] == 'ars')
        self.assertEqual(expense(self.page(True)), 1810)
        self.assertEqual(expense(self.page(False)), 1810)
        self.assertEqual(expense(self.page(True, fixture.MEMBER)), 0)
        accounts = json.loads(self.db.sql("SELECT public.account_balance_snapshot(true,NULL,NULL,true);", actor=fixture.ACTOR).stdout)
        account = next(a for a in accounts['accounts'] if a['id'] == '20000000-0000-4000-8000-000000000010')
        self.assertIsNotNone(account['creator'])
        self.assertEqual(accounts['balances'][account['id']], 621594.01)

    def test_invoker_and_anonymous_grants(self):
        for signature in ['public.balance_page_snapshot(integer,integer,boolean,boolean)', 'public.account_balance_snapshot(boolean,date[],uuid[],boolean)']:
            result = self.db.sql(f"SELECT has_function_privilege('anon', '{signature}', 'EXECUTE'), prosecdef FROM pg_proc WHERE oid='{signature}'::regprocedure;")
            self.assertEqual(result.stdout.strip(), 'f|f')

    def test_shared_project_sql_preserves_blog_table_and_migration_ledger(self):
        self.db.sql("""
          CREATE SCHEMA IF NOT EXISTS supabase_migrations;
          CREATE TABLE IF NOT EXISTS supabase_migrations.schema_migrations(version text PRIMARY KEY, name text);
          INSERT INTO supabase_migrations.schema_migrations(version,name) VALUES ('20260101000000','blog_probe') ON CONFLICT DO NOTHING;
          CREATE TABLE public.blog_balance_release_probe(id integer PRIMARY KEY, value text);
          INSERT INTO public.blog_balance_release_probe VALUES (1,'preserved');
        """)
        before = self.db.sql("SELECT (SELECT jsonb_agg(to_jsonb(m) ORDER BY version) FROM supabase_migrations.schema_migrations m), (SELECT jsonb_agg(to_jsonb(b) ORDER BY id) FROM public.blog_balance_release_probe b);").stdout
        migration = Path(__file__).resolve().parents[1] / 'supabase' / 'migrations' / '20261106015452_balance_ledger_snapshot.sql'
        reference_dates = migration.parent / '20261107020000_balance_reference_dates.sql'
        try:
            self.db.sql("DROP FUNCTION public.balance_page_snapshot(integer,integer,boolean,boolean); DROP FUNCTION public.account_balance_snapshot(boolean,date[],uuid[],boolean);")
            self.db.sql(migration.read_text(encoding='utf-8'))
        finally:
            # Always restore the candidate, even if replaying the old SQL fails.
            self.db.sql(reference_dates.read_text(encoding='utf-8'))
        after = self.db.sql("SELECT (SELECT jsonb_agg(to_jsonb(m) ORDER BY version) FROM supabase_migrations.schema_migrations m), (SELECT jsonb_agg(to_jsonb(b) ORDER BY id) FROM public.blog_balance_release_probe b);").stdout
        self.assertEqual(after, before)

    def test_excluded_account_external_transfers_do_not_change_global_balance(self):
        account = '20000000-0000-4000-8000-000000000070'
        today = self.household_dates()
        self.db.sql(f"""
          INSERT INTO public.accounts(id,name,type,currency,initial_balance,initial_balance_date,impacts_balance,created_by)
          VALUES ('{account}','Excluded bank','bank','ARS',100,'2020-01-01',false,'{fixture.ACTOR}');
        """)
        def read(mine):
            snapshot = self.page(mine, year=today['year'], month=today['month'])
            period = next(r['balance'] for r in snapshot['periods'] if r['name'] == 'current' and r['currency'] == 'ars')
            cumulative = next(r['balance'] for r in snapshot['cumulative'] if r['currency'] == 'ars')
            return period, cumulative, snapshot['account_balances'][account]
        personal_before, household_before = read(True), read(False)
        self.db.sql(f"""
          INSERT INTO public.transactions(transaction_type,transaction_date,month,year,account_id,amount_ars,is_balance_deducting,transfer_direction,created_by)
          VALUES ('transfer','{today['date']}',{today['month']},{today['year']},'{account}',10,true,'salida','{fixture.ACTOR}'),
                 ('transfer','{today['date']}',{today['month']},{today['year']},'{account}',-4,true,'entrada','{fixture.ACTOR}');
        """)
        for before, after in [(personal_before, read(True)), (household_before, read(False))]:
            self.assertEqual(after[:2], before[:2])
            self.assertEqual(after[2], 94)

    def test_snapshot_returns_compact_totals_over_many_distinct_dates(self):
        self.db.sql(f"""
          INSERT INTO public.transactions(transaction_type,transaction_date,month,year,account_id,amount_ars,created_by,is_projected)
          SELECT 'income', date '2020-01-01' + n,
            extract(month from date '2020-01-01' + n), extract(year from date '2020-01-01' + n),
            '20000000-0000-4000-8000-000000000010',1,'{fixture.ACTOR}',true
          FROM generate_series(0,1000) n;
        """)
        snapshot = self.page(True, year=2020, month=1)
        scheduled = next(r for r in snapshot['periods'] if r['name'] == 'scheduled' and r['currency'] == 'ars')
        self.assertEqual(scheduled['income'], 31)
        self.assertLess(len(json.dumps(snapshot)), 100000)
        self.assertNotIn('transactions', snapshot)

    def test_later_reserve_transfer_cannot_change_prior_day(self):
        sql = "SELECT public.account_balance_snapshot(true,ARRAY['2025-12-31','2026-01-01','2026-09-08','2026-09-09']::date[],ARRAY['20000000-0000-4000-8000-000000000010']::uuid[]);"
        before = json.loads(self.db.sql(sql, actor=fixture.ACTOR).stdout)
        self.db.sql(f"""
          INSERT INTO public.accounts(id,name,type,currency,created_by)
          VALUES ('20000000-0000-4000-8000-000000000011','Reserve test','savings','ARS','{fixture.ACTOR}');
          INSERT INTO public.transactions(category_id,transaction_type,transaction_date,month,year,account_id,destination_account_id,amount_ars,created_by)
          VALUES ('00000000-0000-0000-0000-000000000008','transfer','2026-09-09',9,2026,'20000000-0000-4000-8000-000000000010','20000000-0000-4000-8000-000000000011',200000,'{fixture.ACTOR}');
        """)
        after = json.loads(self.db.sql(sql, actor=fixture.ACTOR).stdout)
        self.assertEqual(before['days']['2025-12-31']['ars'], 0)
        self.assertTrue(before['days']['2025-12-31']['partial_ars'])
        self.assertEqual(before['days']['2026-01-01']['ars'], 623404.01)
        self.assertFalse(before['days']['2026-01-01']['partial_ars'])
        self.assertEqual(before['days']['2026-09-08']['ars'], 621594.01)
        self.assertEqual(after['days']['2026-09-08']['ars'], before['days']['2026-09-08']['ars'])
        self.assertEqual(after['days']['2026-09-09']['ars'], 421594.01)
        self.assertEqual(after['balances']['20000000-0000-4000-8000-000000000010'], 421594.01)
        self.assertTrue(after['has_ars'])
        too_many = self.db.sql("SELECT public.account_balance_snapshot(true,ARRAY(SELECT current_date + n FROM generate_series(1,101) n),NULL);", actor=fixture.ACTOR, check=False)
        self.assertIn('Too many requested balance dates', too_many.stderr)

    def test_y_account_uses_native_currency_and_opening_date(self):
        self.db.sql(f"""
          INSERT INTO public.accounts(id,name,type,currency,initial_balance,initial_balance_date,created_by)
          VALUES ('20000000-0000-4000-8000-000000000014','USD account','bank','USD',8,'2026-09-08','{fixture.ACTOR}');
          INSERT INTO public.transactions(transaction_type,transaction_date,month,year,account_id,amount_ars,amount_usd_oficial,created_by)
          VALUES ('income','2026-09-08',9,2026,'20000000-0000-4000-8000-000000000014',1000,4,'{fixture.ACTOR}');
        """)
        sql = "SELECT public.account_balance_snapshot(true,ARRAY['2026-09-07','2026-09-08']::date[],ARRAY['20000000-0000-4000-8000-000000000014']::uuid[]);"
        result = json.loads(self.db.sql(sql, actor=fixture.ACTOR).stdout)
        self.assertEqual(result['days']['2026-09-07']['usd'], 0)
        self.assertTrue(result['days']['2026-09-07']['partial_usd'])
        self.assertEqual(result['days']['2026-09-08']['usd'], 12)
        self.assertFalse(result['days']['2026-09-08']['partial_usd'])
        self.assertFalse(result['has_ars'])
        self.assertTrue(result['has_usd'])

    def seed_page_report(self):
        year = self.household_dates()['year'] + 1
        self.db.sql(f"""
          INSERT INTO public.accounts(id,name,type,currency,created_by)
          VALUES ('20000000-0000-4000-8000-000000000011','Reserve test','savings','ARS','{fixture.ACTOR}');
          INSERT INTO public.transactions(category_id,transaction_type,transaction_date,month,year,account_id,destination_account_id,amount_ars,created_by)
          VALUES ('00000000-0000-0000-0000-000000000008','transfer','2026-09-09',9,2026,'20000000-0000-4000-8000-000000000010','20000000-0000-4000-8000-000000000011',200000,'{fixture.ACTOR}');
          INSERT INTO public.transactions(transaction_type,transaction_date,month,year,account_id,amount_ars,amount_usd_oficial,amount_usd_crypto,created_by,is_projected)
          VALUES
            ('income','{year}-06-01',6,{year},'20000000-0000-4000-8000-000000000010',100,5,3,'{fixture.ACTOR}',false),
            ('expense','{year}-06-02',6,{year},'20000000-0000-4000-8000-000000000010',40,2,1,'{fixture.ACTOR}',false),
            ('expense','{year}-06-02',6,{year},'20000000-0000-4000-8000-000000000010',7,0,0,'{fixture.MEMBER}',false),
            ('income','{year}-06-03',6,{year},'20000000-0000-4000-8000-000000000010',25,0,0,'{fixture.ACTOR}',true);
          UPDATE public.transactions SET category_id=(SELECT id FROM public.categories WHERE name='Vivienda' LIMIT 1)
          WHERE transaction_date='{year}-06-02' AND amount_ars=40 AND created_by='{fixture.ACTOR}';
          INSERT INTO public.transactions(category_id,transaction_type,transaction_date,month,year,account_id,destination_account_id,amount_ars,created_by)
          VALUES ('00000000-0000-0000-0000-000000000008','transfer','{year}-06-04',6,{year},
            '20000000-0000-4000-8000-000000000010','20000000-0000-4000-8000-000000000011',20,'{fixture.ACTOR}');
        """)

    def test_z_page_snapshot_preserves_report_rules_and_scopes(self):
        self.seed_page_report()
        year = self.household_dates()['year'] + 1
        result = json.loads(self.db.sql(f"SELECT public.balance_page_snapshot({year},6,true);", actor=fixture.ACTOR).stdout)
        period = {(r['name'], r['currency']): r for r in result['periods']}
        self.assertEqual((period['current', 'ars']['income'], period['current', 'ars']['expense'], period['current', 'ars']['transfer'], period['current', 'ars']['balance']), (100, 47, 20, 53))
        self.assertEqual((period['current', 'usd_oficial']['income'], period['current', 'usd_oficial']['expense'], period['current', 'usd_oficial']['balance']), (5, 2, 3))
        self.assertEqual((period['current', 'usd_crypto']['income'], period['current', 'usd_crypto']['expense'], period['current', 'usd_crypto']['balance']), (3, 1, 2))
        self.assertEqual(period['scheduled', 'ars']['income'], 25)
        month = next(r for r in result['report_months'] if r['month'] == f'{year}-06' and r['currency'] == 'ars')
        self.assertEqual((month['income'], month['expenses'], month['transfers'], month['adjustment']), (100, 47, 0, 0))
        category_id = next(c['id'] for c in result['categories'] if c['name'] == 'Vivienda')
        category = next(r for r in result['report_categories'] if r['month'] == f'{year}-06' and r['currency'] == 'ars' and r['category_id'] == category_id)
        self.assertEqual(category['amount'], 40)
        annual = next(r for r in result['report_years'] if r['year'] == year and r['currency'] == 'ars')
        self.assertEqual((annual['income'], annual['expenses'], annual['adjustment']), (100, 47, 0))
        self.assertAlmostEqual(float(result['account_balances']['20000000-0000-4000-8000-000000000010']), 421594.01)
        self.assertTrue(result['account_balance_known']['20000000-0000-4000-8000-000000000010'])
        nets = {(r['id'], r['month']): r['amount'] for r in result['account_months']}
        self.assertEqual(nets['20000000-0000-4000-8000-000000000010', f'{year}-06'], 33)
        self.assertEqual(nets['20000000-0000-4000-8000-000000000011', f'{year}-06'], 20)
        all_result = json.loads(self.db.sql(f"SELECT public.balance_page_snapshot({year},6,false);", actor=fixture.ACTOR).stdout)
        all_current = next(r for r in all_result['periods'] if r['name'] == 'current' and r['currency'] == 'ars')
        self.assertEqual(all_current['expense'], 47)
        viewer = json.loads(self.db.sql(f"SELECT public.balance_page_snapshot({year},6,true);", actor=fixture.VIEWER).stdout)
        viewer_current = next(r for r in viewer['periods'] if r['name'] == 'current' and r['currency'] == 'ars')
        self.assertEqual(viewer_current['expense'], 0)
        self.assertEqual(viewer['accounts'], [])
        viewer_account = json.loads(self.db.sql("SELECT public.account_balance_snapshot(true,NULL,ARRAY['20000000-0000-4000-8000-000000000010']::uuid[]);", actor=fixture.VIEWER).stdout)
        self.assertEqual(viewer_account['account_ids'], [])
        permissions = self.db.sql("SELECT has_function_privilege('anon', 'public.balance_page_snapshot(integer,integer,boolean,boolean)', 'EXECUTE'), prosecdef FROM pg_proc WHERE oid='public.balance_page_snapshot(integer,integer,boolean,boolean)'::regprocedure;").stdout.strip()
        self.assertEqual(permissions, 'f|f')

    def seed_dashboard_report(self):
        self.seed_page_report()
        year = self.household_dates()['year'] + 1
        self.db.sql(f"""
          INSERT INTO public.accounts(id,name,type,currency,impacts_balance,created_by) VALUES
            ('20000000-0000-4000-8000-000000000012','Outside perimeter','bank','ARS',false,'{fixture.ACTOR}'),
            ('20000000-0000-4000-8000-000000000013','Credit card','credit_card','ARS',true,'{fixture.ACTOR}');
          INSERT INTO public.categories(id,name,type,color,icon,is_internal_transfer,is_active)
          VALUES ('40000000-0000-4000-8000-000000000001','Card payment test','expense','#000000','card',true,true);
          INSERT INTO public.transactions(category_id,transaction_type,transaction_date,month,year,account_id,destination_account_id,amount_ars,created_by)
          VALUES
            ('00000000-0000-0000-0000-000000000003','transfer','{year}-06-06',6,{year},'20000000-0000-4000-8000-000000000010','20000000-0000-4000-8000-000000000012',15,'{fixture.ACTOR}'),
            ('40000000-0000-4000-8000-000000000001','expense','{year}-06-07',6,{year},'20000000-0000-4000-8000-000000000010','20000000-0000-4000-8000-000000000013',10,'{fixture.ACTOR}');
          INSERT INTO public.transactions(transaction_type,transaction_date,month,year,account_id,amount_ars,created_by)
          VALUES ('income','{year}-06-08',6,{year},'20000000-0000-4000-8000-000000000012',20,'{fixture.ACTOR}');
        """)

    def test_zz_dashboard_totals_match_existing_calculation_rules(self):
        self.seed_dashboard_report()
        year = self.household_dates()['year'] + 1
        actor = fixture.ACTOR
        actual = json.loads(self.db.sql(f"SELECT public.balance_page_snapshot({year},6,true);", actor=actor).stdout)
        inputs = {}
        for key, start, end, projected in [
            ('current', f'{year}-06-01', f'{year}-07-01', False),
            ('previous', f'{year}-05-01', f'{year}-06-01', False),
            ('scheduled', f'{year}-06-01', f'{year}-07-01', True),
            ('year', f'{year}-01-01', f'{year + 1}-01-01', False),
        ]:
            sql = f"""SELECT jsonb_build_object(
              'transactions', coalesce((SELECT jsonb_agg(to_jsonb(t) || jsonb_build_object('category',jsonb_build_object('is_savings_transfer',coalesce(c.is_savings_transfer,false))))
                FROM public.transactions t LEFT JOIN public.categories c ON c.id=t.category_id
                WHERE t.transaction_date >= '{start}' AND t.transaction_date < '{end}' AND t.is_projected={str(projected).lower()}),'[]'::jsonb),
              'accounts', coalesce((SELECT jsonb_agg(to_jsonb(a)) FROM public.accounts a),'[]'::jsonb));"""
            inputs[key] = json.loads(self.db.sql(sql, actor=actor).stdout)
        code = r"""const ts=require('typescript'),vm=require('vm'),fs=require('fs');
const source=fs.readFileSync('lib/money-utils.ts','utf8');
const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
const ctx={exports:{},require};vm.runInNewContext(js,ctx);const data=JSON.parse(process.argv[1]);
const result=Object.fromEntries(Object.entries(data).map(([key,v])=>[key,ctx.exports.aggregateGlobalTotals(v.transactions,ctx.exports.buildImpactsBalanceMap(v.accounts))]));
process.stdout.write(JSON.stringify(result));"""
        expected = json.loads(subprocess.check_output(['node', '-e', code, json.dumps(inputs)], text=True))
        for row in actual['periods']:
            baseline = expected[row['name']]
            currency = row['currency']
            for field in ['income', 'expense', 'transfer', 'balance']:
                self.assertAlmostEqual(float(row[field]), baseline[field][currency], places=2)
            non_savings = row['non_savings_income'] - row['non_savings_expense'] - row['non_savings_balance']
            self.assertAlmostEqual(float(non_savings), baseline['transfer_deducting_non_savings'][currency], places=2)
        month = next(r for r in actual['report_months'] if r['month'] == f'{year}-06' and r['currency'] == 'ars')
        self.assertEqual((month['income'], month['expenses'], month['transfers'], month['adjustment']), (100, 47, 15, 15))

    def test_zzz_page_read_is_one_snapshot_during_a_concurrent_write(self):
        def expense(snapshot):
            return next(r['expense'] for r in snapshot['periods'] if r['name'] == 'current' and r['currency'] == 'ars')

        before = json.loads(self.db.sql("SELECT public.balance_page_snapshot(2027,6,true);", actor=fixture.ACTOR).stdout)
        process = subprocess.Popen(self.db.command(), stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding='utf-8')
        try:
            process.stdin.write(fixture.identity(fixture.ACTOR, application='hi_balance_snapshot_race') + "SELECT pg_sleep(3), public.balance_page_snapshot(2027,6,true);\n")
            process.stdin.close()
            for _ in range(40):
                active = self.db.sql("SELECT count(*) FROM pg_stat_activity WHERE application_name='hi_balance_snapshot_race' AND wait_event='PgSleep';").stdout.strip()
                if active == '1':
                    break
                time.sleep(0.05)
            else:
                self.fail('Snapshot query did not reach its synchronized wait')
            self.db.sql(f"""
              INSERT INTO public.transactions(transaction_type,transaction_date,month,year,account_id,amount_ars,created_by)
              VALUES ('expense','2027-06-05',6,2027,'20000000-0000-4000-8000-000000000010',13,'{fixture.ACTOR}');
            """)
            stdout = process.stdout.read()
            stderr = process.stderr.read()
            self.assertEqual(process.wait(timeout=10), 0, stderr)
            during = json.loads(stdout.strip().split('|', 1)[1])
            after = json.loads(self.db.sql("SELECT public.balance_page_snapshot(2027,6,true);", actor=fixture.ACTOR).stdout)
            self.assertEqual(expense(during), expense(before))
            self.assertEqual(expense(after), expense(before) + 13)
        finally:
            if process.poll() is None:
                process.kill()
                process.wait()
            process.stdout.close()
            process.stderr.close()

    def test_zzzz_dashboard_investment_and_bank_are_one_snapshot(self):
        today = self.household_dates()
        investment = '20000000-0000-4000-8000-000000000020'
        asset = '30000000-0000-4000-8000-000000000020'
        self.db.sql(f"""
          INSERT INTO public.accounts(id,name,type,currency,initial_balance_date,created_by)
          VALUES ('{investment}','Investment test','investment','ARS','2026-01-01','{fixture.ACTOR}');
          INSERT INTO public.assets(id,account_id,type,name,ticker,coin_id,quantity,cost_basis_usd,opened_at,created_by)
          VALUES ('{asset}','{investment}','crypto','Coin','SYM','coin-test',2,9,public.investment_event_today(),'{fixture.ACTOR}');
          INSERT INTO public.investment_movements(account_id,type,amount_ars,amount_usd,created_by)
          VALUES ('{investment}','opening',50,0,'{fixture.ACTOR}');
          INSERT INTO public.investment_movements(account_id,type,asset_id,amount_ars,amount_usd,created_by)
          VALUES ('{investment}','expense','{asset}',-90,0,'{fixture.ACTOR}');
          INSERT INTO public.dual_investments(account_id,source_asset_id,direction,principal_quantity,strike_price,apy,subscribed_at,settlement_date,principal_cost_basis_usd,created_by)
          VALUES ('{investment}','{asset}','sell_high',2,8,5,public.investment_event_today(),'2028-01-01',9,'{fixture.ACTOR}');
          INSERT INTO public.crypto_prices(coin_id,symbol,name,price_usd,price_ars,created_at)
          VALUES ('coin-test','SYM','Coin',10,10000,'2026-01-01'),('other-coin','SYM','Other',999,999000,'2026-01-02');
          INSERT INTO public.crypto_prices(coin_id,symbol,name,price_usd,price_ars,created_at)
          SELECT 'noise-' || n, 'NOISE-' || n, 'Noise', 1, 1000, '2026-01-03'::timestamptz FROM generate_series(1,1100) n;
          INSERT INTO public.exchange_rates(rate_type,buy_rate,sell_rate,recorded_at)
          VALUES ('usd_oficial',1000,1000,'2099-01-01'),('usd_crypto',1200,1200,'2099-01-01');
          INSERT INTO public.transactions(category_id,transaction_type,transaction_date,month,year,account_id,destination_account_id,amount_ars,created_by)
          VALUES ('00000000-0000-0000-0000-000000000010','transfer','{today['date']}',{today['month']},{today['year']},
            '20000000-0000-4000-8000-000000000010','{investment}',5,'{fixture.MEMBER}');
        """)
        query = "SELECT public.balance_page_snapshot(2027,6,true,true);"
        before = json.loads(self.db.sql(query, actor=fixture.ACTOR).stdout)
        # Both account balances and investment cash include movements recorded by others.
        self.assertEqual(before['investment']['cash_ars'], 55)
        all_scope = json.loads(self.db.sql("SELECT public.balance_page_snapshot(2027,6,false,true);", actor=fixture.ACTOR).stdout)
        bank = '20000000-0000-4000-8000-000000000010'
        self.assertAlmostEqual(before['account_balances'][bank] - all_scope['account_balances'][bank], 0)
        self.assertEqual(len(before['investment']['crypto_coins']), 1)
        self.assertEqual(before['investment']['crypto_coins'][0]['coin_id'], 'coin-test')
        self.assertEqual(before['investment']['crypto_symbols'], [])
        self.assertEqual(len(before['investment']['duals']), 1)
        self.assertEqual(before['investment']['duals'][0]['source_asset_id'], asset)
        self.assertEqual(len(before['investment']['exchange_rates']), 2)
        viewer = json.loads(self.db.sql(query, actor=fixture.VIEWER).stdout)
        self.assertEqual(viewer['investment']['cash_ars'], 0)
        self.assertEqual(viewer['investment']['assets'], [])

        process = subprocess.Popen(self.db.command(), stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding='utf-8')
        try:
            process.stdin.write(fixture.identity(fixture.ACTOR, application='hi_investment_snapshot_race') + "SELECT pg_sleep(3), public.balance_page_snapshot(2027,6,true,true);\n")
            process.stdin.close()
            for _ in range(40):
                active = self.db.sql("SELECT count(*) FROM pg_stat_activity WHERE application_name='hi_investment_snapshot_race' AND wait_event='PgSleep';").stdout.strip()
                if active == '1':
                    break
                time.sleep(0.05)
            else:
                self.fail('Snapshot query did not reach its synchronized wait')
            self.db.sql(f"""
              INSERT INTO public.transactions(category_id,transaction_type,transaction_date,month,year,account_id,destination_account_id,amount_ars,created_by)
              VALUES ('00000000-0000-0000-0000-000000000010','transfer','{today['date']}',{today['month']},{today['year']},
                '20000000-0000-4000-8000-000000000010','{investment}',100,'{fixture.ACTOR}');
            """)
            stdout = process.stdout.read()
            stderr = process.stderr.read()
            self.assertEqual(process.wait(timeout=10), 0, stderr)
            during = json.loads(stdout.strip().split('|', 1)[1])
            after = json.loads(self.db.sql(query, actor=fixture.ACTOR).stdout)
            bank = '20000000-0000-4000-8000-000000000010'
            self.assertEqual(during['account_balances'][bank], before['account_balances'][bank])
            self.assertEqual(during['investment']['cash_ars'], before['investment']['cash_ars'])
            self.assertEqual(after['account_balances'][bank], before['account_balances'][bank] - 100)
            self.assertEqual(after['investment']['cash_ars'], before['investment']['cash_ars'] + 100)
        finally:
            if process.poll() is None:
                process.kill()
                process.wait()
            process.stdout.close()
            process.stderr.close()

        before = json.loads(self.db.sql(query, actor=fixture.ACTOR).stdout)
        process = subprocess.Popen(self.db.command(), stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding='utf-8')
        try:
            process.stdin.write(fixture.identity(fixture.ACTOR, application='hi_investment_quote_race') + "SELECT pg_sleep(3), public.balance_page_snapshot(2027,6,true,true);\n")
            process.stdin.close()
            for _ in range(40):
                active = self.db.sql("SELECT count(*) FROM pg_stat_activity WHERE application_name='hi_investment_quote_race' AND wait_event='PgSleep';").stdout.strip()
                if active == '1':
                    break
                time.sleep(0.05)
            else:
                self.fail('Quote snapshot query did not reach its synchronized wait')
            self.db.sql(f"""
              BEGIN;
              UPDATE public.assets SET quantity=4 WHERE id='{asset}';
              INSERT INTO public.crypto_prices(coin_id,symbol,name,price_usd,price_ars,created_at)
              VALUES ('coin-test','SYM','Coin',20,20000,'2026-01-04');
              COMMIT;
            """)
            stdout, stderr = process.stdout.read(), process.stderr.read()
            self.assertEqual(process.wait(timeout=10), 0, stderr)
            during = json.loads(stdout.strip().split('|', 1)[1])
            after = json.loads(self.db.sql(query, actor=fixture.ACTOR).stdout)
            def values(snapshot):
                position = next(a for a in snapshot['investment']['assets'] if a['id'] == asset)
                quote = snapshot['investment']['crypto_coins'][0]
                return (position['quantity'], quote['price_usd'])
            self.assertEqual(values(before), (2, 10))
            self.assertEqual(values(during), (2, 10))
            self.assertEqual(values(after), (4, 20))
        finally:
            if process.poll() is None:
                process.kill()
                process.wait()
            process.stdout.close()
            process.stderr.close()

    def test_future_reference_is_unknown_until_household_reference_date(self):
        today = self.household_dates()
        account = '20000000-0000-4000-8000-000000000091'
        future_year, future_month = (int(part) for part in today['tomorrow'].split('-')[:2])
        self.db.sql(f"""
          INSERT INTO public.accounts(id,name,type,currency,initial_balance,initial_balance_date,created_by)
          VALUES ('{account}','Future reference','bank','ARS',20,'{today['tomorrow']}','{fixture.ACTOR}');
          INSERT INTO public.transactions(transaction_type,transaction_date,month,year,account_id,amount_ars,created_by)
          VALUES ('income','{today['tomorrow']}',{future_month},{future_year},'{account}',10,'{fixture.ACTOR}');
        """)
        page = json.loads(self.db.sql(f"SELECT public.balance_page_snapshot({future_year},{future_month},true);", actor=fixture.ACTOR).stdout)
        accounts = json.loads(self.db.sql(f"SELECT public.account_balance_snapshot(true,ARRAY['{today['date']}','{today['tomorrow']}']::date[],ARRAY['{account}']::uuid[]);", actor=fixture.ACTOR).stdout)
        self.assertFalse(page['account_balance_known'][account])
        self.assertEqual(page['account_balances'][account], 0)
        self.assertFalse(accounts['balance_known'][account])
        self.assertEqual(accounts['balances'][account], 0)
        self.assertTrue(accounts['days'][today['date']]['partial_ars'])
        self.assertEqual(accounts['days'][today['date']]['ars'], 0)
        self.assertFalse(accounts['days'][today['tomorrow']]['partial_ars'])
        self.assertEqual(accounts['days'][today['tomorrow']]['ars'], 30)
        viewer = json.loads(self.db.sql(f"SELECT public.account_balance_snapshot(true,NULL,ARRAY['{account}']::uuid[]);", actor=fixture.VIEWER).stdout)
        self.assertEqual(viewer['account_ids'], [])

    def test_future_bank_investment_transfers_do_not_change_current_cash(self):
        today = self.household_dates()
        investment = '20000000-0000-4000-8000-000000000090'
        bank = '20000000-0000-4000-8000-000000000010'
        future_year, future_month = (int(part) for part in today['tomorrow'].split('-')[:2])
        self.db.sql(f"""
          INSERT INTO public.accounts(id,name,type,currency,initial_balance_date,created_by)
          VALUES ('{investment}','Future-transfer investment','investment','ARS','{today['yesterday']}','{fixture.ACTOR}');
          INSERT INTO public.investment_movements(account_id,type,amount_ars,amount_usd,created_by)
          VALUES ('{investment}','opening',50,0,'{fixture.ACTOR}');
        """)
        query = f"SELECT public.balance_page_snapshot({future_year},{future_month},true,true);"
        for origin, destination, category in [(bank, investment, '00000000-0000-0000-0000-000000000010'),
                                               (investment, bank, '00000000-0000-0000-0000-000000000003')]:
            with self.subTest(origin=origin, destination=destination):
                before = json.loads(self.db.sql(query, actor=fixture.ACTOR).stdout)
                self.db.sql(f"""
                  INSERT INTO public.transactions(category_id,transaction_type,transaction_date,month,year,account_id,destination_account_id,amount_ars,created_by)
                  VALUES ('{category}','transfer','{today['tomorrow']}',{future_month},{future_year},'{origin}','{destination}',35,'{fixture.ACTOR}');
                """)
                try:
                    after = json.loads(self.db.sql(query, actor=fixture.ACTOR).stdout)
                    self.assertEqual(after['account_balances'][bank], before['account_balances'][bank])
                    self.assertEqual(after['account_balances'][investment], before['account_balances'][investment])
                    self.assertTrue(after['account_balance_known'][bank])
                    self.assertTrue(after['account_balance_known'][investment])
                    period = next(r for r in after['periods'] if r['name'] == 'current' and r['currency'] == 'ars')
                    self.assertEqual(period['transfer'], 35)
                    self.assertEqual(before['investment']['cash_ars'], 50)
                    self.assertEqual(after['investment']['cash_ars'], 50)
                finally:
                    self.db.sql(f"DELETE FROM public.transactions WHERE account_id='{origin}' AND destination_account_id='{destination}' AND transaction_date='{today['tomorrow']}';")

    def test_zzzzz_cross_owner_transfers_follow_account_ownership(self):
        today = self.household_dates()
        a = '20000000-0000-4000-8000-000000000021'
        b = '20000000-0000-4000-8000-000000000022'
        reserve = '20000000-0000-4000-8000-000000000023'
        investment = '20000000-0000-4000-8000-000000000024'
        unassigned = '20000000-0000-4000-8000-000000000025'
        usd = '20000000-0000-4000-8000-000000000026'
        card = '20000000-0000-4000-8000-000000000027'
        self.db.sql(f"""
          INSERT INTO public.accounts(id,name,type,currency,initial_balance,initial_balance_date,created_by) VALUES
            ('{a}','Actor bank','bank','ARS',1000,'{today['yesterday']}','{fixture.ACTOR}'),
            ('{b}','Member bank','bank','ARS',500,'{today['yesterday']}','{fixture.MEMBER}'),
            ('{reserve}','Actor reserve','savings','ARS',0,'{today['yesterday']}','{fixture.ACTOR}'),
            ('{investment}','Member investment','investment','ARS',0,'{today['yesterday']}','{fixture.MEMBER}'),
            ('{unassigned}','Unassigned bank','bank','ARS',0,'{today['yesterday']}',NULL),
            ('{usd}','Member USD','bank','USD',10,'{today['yesterday']}','{fixture.MEMBER}'),
            ('{card}','Actor credit card','credit_card','ARS',-100,'{today['yesterday']}','{fixture.ACTOR}');
          INSERT INTO public.categories(id,name,type,color,icon,is_internal_transfer,is_active)
          VALUES ('40000000-0000-4000-8000-000000000001','Card payment test','expense','#000000','card',true,true);
        """)
        def page(actor, mine):
            return json.loads(self.db.sql(f"SELECT public.balance_page_snapshot({today['year']},{today['month']},{str(mine).lower()},true);", actor=actor).stdout)
        def period(snapshot):
            return next(r['balance'] for r in snapshot['periods'] if r['name'] == 'current' and r['currency'] == 'ars')
        actor_before, member_before, all_before = page(fixture.ACTOR, True), page(fixture.MEMBER, True), page(fixture.ACTOR, False)
        self.db.sql(f"""
          INSERT INTO public.transactions(category_id,transaction_type,transaction_date,month,year,account_id,destination_account_id,amount_ars,amount_usd_oficial,created_by) VALUES
            ('00000000-0000-0000-0000-000000000003','transfer','{today['date']}',{today['month']},{today['year']},'{a}','{b}',200,0,'{fixture.MEMBER}'),
            ('00000000-0000-0000-0000-000000000003','transfer','{today['date']}',{today['month']},{today['year']},'{b}','{a}',60,0,'{fixture.ACTOR}'),
            ('00000000-0000-0000-0000-000000000008','transfer','{today['date']}',{today['month']},{today['year']},'{a}','{reserve}',100,0,'{fixture.MEMBER}'),
            ('00000000-0000-0000-0000-000000000010','transfer','{today['date']}',{today['month']},{today['year']},'{a}','{investment}',30,0,'{fixture.MEMBER}'),
            ('00000000-0000-0000-0000-000000000003','transfer','{today['date']}',{today['month']},{today['year']},'{a}','{unassigned}',25,0,'{fixture.ACTOR}'),
            ('00000000-0000-0000-0000-000000000003','transfer','{today['date']}',{today['month']},{today['year']},'{a}','{usd}',120,0.10,'{fixture.MEMBER}'),
            ('40000000-0000-4000-8000-000000000001','expense','{today['date']}',{today['month']},{today['year']},'{b}','{card}',40,0,'{fixture.MEMBER}');
          INSERT INTO public.transactions(transaction_type,transaction_date,month,year,account_id,amount_ars,created_by)
          VALUES ('income','{today['date']}',{today['month']},{today['year']},'{a}',50,'{fixture.MEMBER}'),
                 ('expense','{today['date']}',{today['month']},{today['year']},NULL,10,'{fixture.ACTOR}');
        """)
        actor_after, member_after, all_after = page(fixture.ACTOR, True), page(fixture.MEMBER, True), page(fixture.ACTOR, False)
        self.assertEqual(period(actor_after) - period(actor_before), -225)
        self.assertEqual(period(member_after) - period(member_before), 250)
        self.assertEqual(period(all_after) - period(all_before), 40)
        self.assertEqual(actor_after['account_balances'][a], 635)
        self.assertEqual(actor_after['account_balances'][reserve], 100)
        self.assertNotIn(b, actor_after['account_balances'])
        self.assertNotIn(unassigned, actor_after['account_balances'])
        self.assertEqual(member_after['account_balances'][b], 600)
        self.assertEqual(actor_after['account_balances'][card], -60)
        card_month = next(r['amount'] for r in actor_after['account_months'] if r['id'] == card and r['month'] == today['month_key'])
        # Monthly activity excludes the opening reference; current balance includes it.
        self.assertEqual(card_month, 40)
        self.assertEqual(member_after['account_balances'][usd], 10.10)
        self.assertEqual(member_after['investment']['cash_ars'] - member_before['investment']['cash_ars'], 30)
        ids = f"ARRAY['{a}','{b}','{reserve}','{investment}','{unassigned}','{usd}','{card}']::uuid[]"
        dates = f"ARRAY['{today['yesterday']}','{today['date']}']::date[]"
        actor_accounts = json.loads(self.db.sql(f"SELECT public.account_balance_snapshot(true,{dates},{ids});", actor=fixture.ACTOR).stdout)
        member_accounts = json.loads(self.db.sql(f"SELECT public.account_balance_snapshot(true,{dates},{ids});", actor=fixture.MEMBER).stdout)
        self.assertEqual(set(actor_accounts['account_ids']), {a, reserve, card})
        self.assertEqual(set(member_accounts['account_ids']), {b, investment, usd})
        self.assertEqual(actor_accounts['days'][today['yesterday']]['ars'], 900)
        self.assertEqual(actor_accounts['days'][today['date']]['ars'], 675)
        self.assertEqual(member_accounts['days'][today['date']]['ars'], 630)
        self.assertEqual(member_accounts['days'][today['date']]['usd'], 10.10)

    def test_zzzzzz_card_payment_report_classifies_payer_and_recipient(self):
        today = self.household_dates()
        bank = '20000000-0000-4000-8000-000000000080'
        card = '20000000-0000-4000-8000-000000000081'
        category = '40000000-0000-4000-8000-000000000080'
        self.db.sql(f"""
          INSERT INTO public.accounts(id,name,type,currency,initial_balance,initial_balance_date,created_by) VALUES
            ('{bank}','Payer bank','bank','ARS',500,'{today['yesterday']}','{fixture.MEMBER}'),
            ('{card}','Recipient card','credit_card','ARS',-100,'{today['yesterday']}','{fixture.ACTOR}');
          INSERT INTO public.categories(id,name,type,color,icon,is_internal_transfer,is_active)
          VALUES ('{category}','Cross-owner card payment','expense','#000000','card',true,true);
        """)
        def page(actor, mine):
            return json.loads(self.db.sql(f"SELECT public.balance_page_snapshot({today['year']},{today['month']},{str(mine).lower()});", actor=actor).stdout)
        def row(snapshot, key, field, value):
            return next((r for r in snapshot[key] if r[field] == value and r['currency'] == 'ars'), {})
        recipient_before = page(fixture.ACTOR, True)
        payer_before = page(fixture.MEMBER, True)
        household_before = page(fixture.ACTOR, False)
        self.db.sql(f"""
          INSERT INTO public.transactions(category_id,transaction_type,transaction_date,month,year,account_id,destination_account_id,amount_ars,created_by)
          VALUES ('{category}','expense','{today['date']}',{today['month']},{today['year']},'{bank}','{card}',40,'{fixture.MEMBER}');
        """)
        recipient, payer, household = page(fixture.ACTOR, True), page(fixture.MEMBER, True), page(fixture.ACTOR, False)
        for key, field, value in [('report_months', 'month', today['month_key']), ('report_years', 'year', today['year'])]:
            recipient_old, recipient_new = row(recipient_before, key, field, value), row(recipient, key, field, value)
            payer_old, payer_new = row(payer_before, key, field, value), row(payer, key, field, value)
            self.assertEqual(recipient_new.get('expenses', 0) - recipient_old.get('expenses', 0), 0)
            self.assertEqual(recipient_new.get('adjustment', 0) - recipient_old.get('adjustment', 0), -40)
            self.assertEqual(payer_new.get('expenses', 0) - payer_old.get('expenses', 0), 40)
            self.assertEqual(payer_new.get('adjustment', 0) - payer_old.get('adjustment', 0), 0)
            self.assertEqual(row(household, key, field, value).get('expenses', 0) - row(household_before, key, field, value).get('expenses', 0), 0)
        for key in ['report_categories', 'report_year_categories']:
            self.assertFalse(any(r['category_id'] == category for r in recipient[key]))
            self.assertFalse(any(r['category_id'] == category for r in household[key]))
            self.assertEqual(next(r['amount'] for r in payer[key] if r['category_id'] == category and r['currency'] == 'ars'), 40)
        for old, new, expected in [(recipient_before, recipient, 40), (payer_before, payer, -40), (household_before, household, 0)]:
            self.assertEqual(row(new, 'periods', 'name', 'current')['balance'] - row(old, 'periods', 'name', 'current')['balance'], expected)
        self.assertEqual(recipient['account_balances'][card], -60)
        self.assertEqual(payer['account_balances'][bank], 460)
        self.db.sql(f"UPDATE public.accounts SET impacts_balance=false WHERE id='{bank}';")
        excluded_origin = page(fixture.ACTOR, False)
        for key, field, value in [('report_months', 'month', today['month_key']), ('report_years', 'year', today['year'])]:
            self.assertEqual(row(excluded_origin, key, field, value).get('expenses', 0),
                             row(household_before, key, field, value).get('expenses', 0))
        self.assertFalse(any(r['category_id'] == category for r in excluded_origin['report_categories']))
        self.assertFalse(any(r['category_id'] == category for r in excluded_origin['report_year_categories']))


if __name__ == '__main__':
    unittest.main()
