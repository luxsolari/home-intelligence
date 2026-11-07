"""Direct authenticated RPC period-argument regression on disposable PostgreSQL."""
import json
import unittest
import test_investment_reconciliation as fixture


class BalancePageMixedNullRPC(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.db = fixture.InvestmentReconciliationTests
        cls.addClassCleanup(cls.db.doClassCleanups)
        cls.db.setUpClass()

    def test_mixed_nulls_raise_invalid_parameter(self):
        for args in ('NULL, 1', '2026, NULL'):
            with self.subTest(args=args):
                result = self.db.sql(f'SELECT public.balance_page_snapshot({args}, false, false);', actor=fixture.ACTOR, check=False)
                self.assertNotEqual(result.returncode, 0, 'mixed null arguments unexpectedly succeeded')
                self.assertIn('22023', result.stderr)
                self.assertIn('p_year and p_month must both be null or both be non-null', result.stderr)

    def test_valid_periods_and_permissions(self):
        query = """WITH d AS (SELECT (current_timestamp AT TIME ZONE coalesce((SELECT name FROM pg_catalog.pg_timezone_names WHERE lower(name)=lower((SELECT value FROM public.settings WHERE key='user_timezone')) LIMIT 1), 'America/Argentina/Buenos_Aires'))::date AS today)
          SELECT jsonb_build_object('same', public.balance_page_snapshot(NULL,NULL,false,false) = public.balance_page_snapshot(extract(year from today)::int,extract(month from today)::int,false,false), 'historical',public.balance_page_snapshot(2020,1,false,false)->'monthly_closings') FROM d;"""
        data = json.loads(self.db.sql(query, actor=fixture.ACTOR).stdout)
        self.assertTrue(data['same'])
        self.assertTrue(data['historical'])
        self.assertTrue(all(row['label'].startswith('2020-') for row in data['historical']))
        perms = self.db.sql("SELECT has_function_privilege('authenticated','public.balance_page_snapshot(integer,integer,boolean,boolean)','EXECUTE'), has_function_privilege('anon','public.balance_page_snapshot(integer,integer,boolean,boolean)','EXECUTE'), prosecdef FROM pg_proc WHERE oid='public.balance_page_snapshot(integer,integer,boolean,boolean)'::regprocedure;").stdout.strip()
        self.assertEqual(perms, 't|f|f')


if __name__ == '__main__':
    unittest.main()
