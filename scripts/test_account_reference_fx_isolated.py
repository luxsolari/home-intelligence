"""Account reference FX regression against an isolated, migration-replayed PostgreSQL.

Run: python -m unittest scripts.test_account_reference_fx_isolated
The disposable container is created and owned by the existing test harness.
"""
import json
import unittest

from scripts import test_investment_reconciliation as fixture

ACTOR = '10000000-0000-4000-8000-000000000001'
ACCOUNT = 'b7000000-0000-4000-8000-000000000001'


class AccountReferenceFXTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        fixture.InvestmentReconciliationTests.setUpClass()
        cls.addClassCleanup(fixture.InvestmentReconciliationTests.doClassCleanups)

    def setUp(self):
        fixture.InvestmentReconciliationTests.sql("DELETE FROM public.accounts; DELETE FROM public.transactions; DELETE FROM public.exchange_rates;")

    def test_directional_latest_valid_official_for_capture_and_backfill(self):
        sql = fixture.InvestmentReconciliationTests.sql
        ars_account = 'b7000000-0000-4000-8000-000000000002'
        usd_buy_only = 'b7000000-0000-4000-8000-000000000003'
        sql(f"""
          INSERT INTO public.exchange_rates(id,rate_type,buy_rate,sell_rate,recorded_at,source) VALUES
            ('00000000-0000-4000-8000-000000000021','usd_oficial',100,110,'2020-01-01','older'),
            ('00000000-0000-4000-8000-000000000022','usd_oficial',0,120,'2020-01-02','sell-only'),
            ('00000000-0000-4000-8000-000000000023','usd_oficial',130,0,'2020-01-03','buy-only'),
            ('00000000-0000-4000-8000-000000000024','usd_oficial',140,150,'2020-01-05','future'),
            ('00000000-0000-4000-8000-000000000025','usd_crypto',200,220,'2020-01-01','crypto');
          INSERT INTO public.accounts(id,name,type,currency,initial_balance,initial_balance_date,impacts_balance,created_by) VALUES
            ('{ACCOUNT}','USD','cash','USD',10,'2020-01-02',true,'{ACTOR}'),
            ('{ars_account}','ARS','cash','ARS',1200,'2020-01-03',true,'{ACTOR}'),
            ('{usd_buy_only}','USD buy','cash','USD',10,'2020-01-03',true,'{ACTOR}');
        """)
        def read(account):
            return json.loads(sql(f"SELECT json_build_object('snapshot',row_to_json(f),'amounts',row_to_json(a)) FROM public.account_reference_fx f CROSS JOIN LATERAL public.account_reference_amounts(f.account_id) a WHERE f.account_id='{account}';", actor=ACTOR).stdout)
        captured = {account: read(account) for account in (ACCOUNT, ars_account, usd_buy_only)}
        # Execute the actual migration backfill on the same pre-existing accounts.
        migration = (fixture.ROOT / 'supabase/migrations/20261107071000_account_reference_fx.sql').read_text(encoding='utf-8')
        backfill = migration.split('-- Backfill current references only; historical valuation snapshots are untouched.', 1)[1].split('-- Safe display-only projections:', 1)[0]
        sql('DELETE FROM public.account_reference_fx; ' + backfill)
        backfilled = {account: read(account) for account in (ACCOUNT, ars_account, usd_buy_only)}
        for phase, result in [('capture', captured), ('backfill', backfilled)]:
            with self.subTest(phase=phase, currency='USD'):
                self.assertEqual(result[ACCOUNT]['snapshot']['oficial']['source'], 'older')
                self.assertEqual(result[ACCOUNT]['amounts'], {'ars':1000,'usd_oficial':10,'usd_crypto':1000/220})
            with self.subTest(phase=phase, currency='ARS'):
                self.assertEqual(result[ars_account]['snapshot']['oficial']['source'], 'sell-only')
                self.assertEqual(result[ars_account]['amounts']['usd_oficial'], 10)
            with self.subTest(phase=phase, currency='USD buy-only'):
                self.assertEqual(result[usd_buy_only]['snapshot']['oficial']['source'], 'buy-only')
                self.assertEqual(result[usd_buy_only]['amounts']['ars'], 1300)
        self.assertEqual(captured, backfilled)
        sql(f"UPDATE public.accounts SET currency='ARS' WHERE id='{usd_buy_only}';")
        self.assertEqual(read(usd_buy_only)['snapshot']['oficial']['source'], 'sell-only')

    def test_snapshot_survives_quote_and_metadata_edits_and_recaptures_on_date_change(self):
        sql = fixture.InvestmentReconciliationTests.sql
        sql(f"""
          INSERT INTO public.exchange_rates(id,rate_type,buy_rate,sell_rate,recorded_at,created_at,source) VALUES
          ('00000000-0000-4000-8000-000000000011','usd_oficial',90,110,'2020-01-01','2020-01-01','first'),
          ('00000000-0000-4000-8000-000000000012','usd_oficial',90,220,'2020-01-01','2020-01-01','tie'),
          ('00000000-0000-4000-8000-000000000013','usd_oficial',90,550,'2020-01-03','2020-01-03','future');
          INSERT INTO public.accounts(id,name,type,currency,initial_balance,initial_balance_date,impacts_balance,created_by)
          VALUES ('{ACCOUNT}','FX','cash','ARS',1100,'2020-01-02',true,'{ACTOR}');
        """)
        select = f"SELECT row_to_json(f) FROM public.account_reference_fx f WHERE account_id='{ACCOUNT}';"
        before = json.loads(sql(select,actor=ACTOR).stdout)
        self.assertEqual(before['oficial']['id'], '00000000-0000-4000-8000-000000000012')
        self.assertEqual(before['oficial']['sell_rate'], 220)
        sql(f"UPDATE public.exchange_rates SET sell_rate=999,source='edited'; UPDATE public.accounts SET name='renamed' WHERE id='{ACCOUNT}';")
        self.assertEqual(json.loads(sql(select,actor=ACTOR).stdout), before)
        values = json.loads(sql(f"SELECT row_to_json(x) FROM public.account_reference_amounts('{ACCOUNT}') x;", actor=ACTOR).stdout)
        self.assertEqual(values['usd_oficial'], 5)
        self.assertIsNone(values['usd_crypto'])
        sql(f"UPDATE public.accounts SET initial_balance_date='2020-01-03' WHERE id='{ACCOUNT}';")
        after = json.loads(sql(select,actor=ACTOR).stdout)
        self.assertEqual(after['oficial']['id'], '00000000-0000-4000-8000-000000000013')
        self.assertEqual(after['oficial']['sell_rate'], 999)

    def test_usd_projection_requires_positive_official_buy(self):
        sql = fixture.InvestmentReconciliationTests.sql
        sql(f"""
          INSERT INTO public.exchange_rates(rate_type,buy_rate,sell_rate,recorded_at) VALUES
            ('usd_oficial',0,110,'2020-01-01'),('usd_crypto',200,220,'2020-01-01');
          INSERT INTO public.accounts(id,name,type,currency,initial_balance,initial_balance_date,impacts_balance,created_by)
          VALUES ('{ACCOUNT}','USD','cash','USD',10,'2020-01-02',true,'{ACTOR}');
        """)
        values = json.loads(sql(f"SELECT row_to_json(x) FROM public.account_reference_amounts('{ACCOUNT}') x;", actor=ACTOR).stdout)
        self.assertEqual(values, {'ars':None, 'usd_oficial':10, 'usd_crypto':None})

    def test_amount_edit_preserves_captured_quote(self):
        sql = fixture.InvestmentReconciliationTests.sql
        sql(f"""
          INSERT INTO public.exchange_rates(rate_type,buy_rate,sell_rate,recorded_at) VALUES ('usd_oficial',90,110,'2020-01-01');
          INSERT INTO public.accounts(id,name,type,currency,initial_balance,initial_balance_date,impacts_balance,created_by)
          VALUES ('{ACCOUNT}','FX','cash','ARS',1100,'2020-01-02',true,'{ACTOR}');
          UPDATE public.exchange_rates SET sell_rate=220;
          UPDATE public.accounts SET initial_balance=2200 WHERE id='{ACCOUNT}';
        """)
        values = json.loads(sql(f"SELECT row_to_json(x) FROM public.account_reference_amounts('{ACCOUNT}') x;", actor=ACTOR).stdout)
        self.assertEqual(values['usd_oficial'], 20)

    def test_zero_and_missing_quotes_and_security(self):
        sql = fixture.InvestmentReconciliationTests.sql
        sql(f"""
          INSERT INTO public.exchange_rates(rate_type,buy_rate,sell_rate,recorded_at) VALUES ('usd_oficial',10,20,'2020-01-03');
          INSERT INTO public.accounts(id,name,type,currency,initial_balance,initial_balance_date,impacts_balance,created_by)
          VALUES ('{ACCOUNT}','FX','cash','ARS',1100,'2020-01-02',true,'{ACTOR}');
        """)
        values = json.loads(sql(f"SELECT row_to_json(x) FROM public.account_reference_amounts('{ACCOUNT}') x;",actor=ACTOR).stdout)
        self.assertEqual(values, {'ars':1100,'usd_oficial':None,'usd_crypto':None})
        result = json.loads(sql('SELECT public.balance_page_snapshot(2020,1,false,false);',actor=ACTOR).stdout)
        self.assertTrue(next(r for r in result['cumulative'] if r['currency']=='usd_oficial')['partial'])
        self.assertNotEqual(sql(f"UPDATE public.account_reference_fx SET native_amount=1 WHERE account_id='{ACCOUNT}';",actor=ACTOR,check=False).returncode,0)
        self.assertNotEqual(sql(f"SET ROLE anon; SELECT * FROM public.account_reference_fx;",check=False).returncode,0)
        self.assertEqual(sql('SELECT count(*) FROM public.account_reference_fx;',actor=fixture.MEMBER).stdout.strip(),'1')
        sql(f"UPDATE public.profiles SET deleted_at=now() WHERE id='{fixture.MEMBER}';")
        try:
            self.assertEqual(sql('SELECT count(*) FROM public.account_reference_fx;',actor=fixture.MEMBER).stdout.strip(),'0')
        finally:
            sql(f"UPDATE public.profiles SET deleted_at=NULL WHERE id='{fixture.MEMBER}';")
        sql(f"UPDATE public.accounts SET initial_balance=0 WHERE id='{ACCOUNT}';")
        values = json.loads(sql(f"SELECT row_to_json(x) FROM public.account_reference_amounts('{ACCOUNT}') x;",actor=ACTOR).stdout)
        self.assertEqual(values, {'ars':0,'usd_oficial':0,'usd_crypto':0})
        result = json.loads(sql('SELECT public.balance_page_snapshot(2020,1,false,false);',actor=ACTOR).stdout)
        self.assertFalse(next(r for r in result['cumulative'] if r['currency']=='usd_oficial')['partial'])

    def test_native_usd_projection_and_cash_legs_are_unchanged(self):
        sql = fixture.InvestmentReconciliationTests.sql
        sql(f"""
          INSERT INTO public.exchange_rates(rate_type,buy_rate,sell_rate,recorded_at) VALUES
            ('usd_oficial',100,110,'2020-01-02'),('usd_crypto',200,220,'2020-01-02');
          INSERT INTO public.accounts(id,name,type,currency,initial_balance,initial_balance_date,impacts_balance,created_by)
          VALUES ('{ACCOUNT}','USD','cash','USD',10,'2020-01-02',true,'{ACTOR}');
        """)
        values=json.loads(sql(f"SELECT row_to_json(x) FROM public.account_reference_amounts('{ACCOUNT}') x;",actor=ACTOR).stdout)
        self.assertEqual(values, {'ars':1000,'usd_oficial':10,'usd_crypto':1000/220})
        legs=json.loads(sql(f"SELECT json_build_object('ars',amount_ars,'official',amount_usd_oficial,'crypto',amount_usd_crypto) FROM public.transactions WHERE account_id='{ACCOUNT}' AND is_account_opening_balance;").stdout)
        self.assertEqual(legs, {'ars':0,'official':10,'crypto':10})
        result=json.loads(sql('SELECT public.balance_page_snapshot(2020,1,false,false);',actor=ACTOR).stdout)
        self.assertEqual({r['currency']:r['balance'] for r in result['cumulative']}, {'ars':1000,'usd_oficial':10,'usd_crypto':1000/220})

    def test_reference_quote_contributes_to_current_and_historical_subtotals(self):
        fixture.InvestmentReconciliationTests.sql(f"""
          INSERT INTO public.exchange_rates(rate_type,buy_rate,sell_rate,recorded_at)
          VALUES ('usd_oficial',100,110,'2020-01-01'), ('usd_crypto',200,220,'2020-01-01');
          INSERT INTO public.accounts(id,name,type,currency,initial_balance,initial_balance_date,impacts_balance,created_by)
          VALUES ('{ACCOUNT}','FX test','cash','ARS',1100,'2020-01-02',true,'{ACTOR}');
        """)
        result = json.loads(fixture.InvestmentReconciliationTests.sql('SELECT public.balance_page_snapshot(2020, 1, false, false);', actor=ACTOR).stdout)
        current = {row['currency']: row for row in result['cumulative']}
        self.assertEqual(current['usd_oficial']['balance'], 10)
        self.assertFalse(current['usd_oficial']['partial'])
        self.assertEqual(current['usd_crypto']['balance'], 5)
        self.assertFalse(current['usd_crypto']['partial'])
        jan = {row['currency']: row for row in result['monthly_closings'] if row['label'] == '2020-01'}
        self.assertEqual(jan['usd_oficial']['balance'], 10)
        self.assertFalse(jan['usd_oficial']['partial'])


if __name__ == '__main__':
    unittest.main()
