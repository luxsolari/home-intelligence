"""Live mixed-account legacy events: real PostgreSQL, never a hosted database."""
import json
from pathlib import Path
import unittest
from unittest.mock import patch
import test_investment_reconciliation as base


class MixedLiveReview(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.db = base.InvestmentReconciliationTests
        cls.addClassCleanup(cls.db.doClassCleanups)
        cls.db.setUpClass()

    def setUp(self):
        base.InvestmentReconciliationTests().setUp()

    def sql(self, *args, **kwargs):
        return self.db.sql(*args, **kwargs)

    def legacy(self, kind):
        if kind == 'movement':
            table, trigger = 'investment_movements', 'guard_investment_future_movement'
            insert = f"INSERT INTO public.investment_movements(account_id,type,asset_id,movement_date,created_by) VALUES ('{base.ACCOUNT}','valuation','{base.TARGET}','2099-01-01','{base.ACTOR}')"
        else:
            table, trigger = 'dual_investments', 'guard_investment_future_dual'
            insert = f"INSERT INTO public.dual_investments(account_id,source_asset_id,direction,principal_quantity,strike_price,apy,subscribed_at,settlement_date,created_by) VALUES ('{base.ACCOUNT}','{base.TARGET}','sell_high',1,10,1,'2099-01-01','2099-02-01','{base.ACTOR}')"
        return f'ALTER TABLE public.{table} DISABLE TRIGGER {trigger}; {insert}; SET CONSTRAINTS ALL IMMEDIATE; ALTER TABLE public.{table} ENABLE TRIGGER {trigger};'

    def test_both_accounts_flagged_in_live_reads_and_dashboard(self):
        for kind in ('movement', 'dual'):
            for cash_only in ('true', 'false'):
                with self.subTest(kind=kind, cash_only=cash_only):
                    result = self.sql(f"BEGIN; {self.legacy(kind)} {base.identity()} SELECT public.investment_read_snapshot(false,NULL,{cash_only}); SELECT public.balance_page_snapshot(2026,11,false,true); ROLLBACK;")
                    snapshot, dashboard = map(json.loads, result.stdout.splitlines())
                    flags = {t['account_id']: t['future_event_review'] for t in snapshot['totals']}
                    self.assertTrue(flags[base.ACCOUNT])
                    self.assertTrue(flags[base.DESTINATION], f'{kind} did not flag referenced asset account')
                    self.assertTrue(dashboard['investment']['future_event_review'])

    def test_both_accounts_reject_snapshot_and_cash_debit(self):
        for kind in ('movement', 'dual'):
            for account in (base.ACCOUNT, base.DESTINATION):
                for action in ('snapshot', 'debit'):
                    with self.subTest(kind=kind, account=account, action=action):
                        if action == 'snapshot':
                            write = f"INSERT INTO public.investment_valuation_snapshots(account_id,recorded_at,value_ars,value_usd,cost_ars,cost_usd) VALUES ('{account}',current_date,1,1,1,1)"
                        else:
                            write = f"INSERT INTO public.investment_movements(account_id,type,amount_usd,created_by) VALUES ('{account}','expense',-1,'{base.ACTOR}')"
                        result = self.sql(f'BEGIN; {self.legacy(kind)} {write}; SET CONSTRAINTS ALL IMMEDIATE; ROLLBACK;', check=False)
                        self.assertNotEqual(result.returncode, 0)
                        self.assertIn('revisi', result.stderr.lower())

    def test_dashboard_mine_filters_to_referenced_account(self):
        for kind in ('movement', 'dual'):
            with self.subTest(kind=kind):
                result = self.sql(f"BEGIN; UPDATE public.accounts SET created_by='{base.MEMBER}' WHERE id='{base.ACCOUNT}'; {self.legacy(kind)} {base.identity()} SELECT public.balance_page_snapshot(2026,11,true,true); ROLLBACK;")
                self.assertTrue(json.loads(result.stdout)['investment']['future_event_review'])

    def test_invoker_respects_rls_and_definer_guard_cannot_be_bypassed(self):
        for kind, table in (('movement', 'investment_movements'), ('dual', 'dual_investments')):
            with self.subTest(kind=kind):
                prefix = f"BEGIN; {self.legacy(kind)} CREATE POLICY test_hide_future ON public.{table} AS RESTRICTIVE FOR SELECT TO authenticated USING (false);"
                result = self.sql(prefix + base.identity() + f"SELECT public.investment_read_snapshot(false,'{base.DESTINATION}',true); ROLLBACK;")
                self.assertFalse(json.loads(result.stdout)['totals'][0]['future_event_review'])
                failed = self.sql(prefix + base.identity() + f"INSERT INTO public.investment_movements(account_id,type,amount_usd,created_by) VALUES ('{base.DESTINATION}','expense',-1,'{base.ACTOR}'); SET CONSTRAINTS ALL IMMEDIATE; ROLLBACK;", check=False)
                self.assertNotEqual(failed.returncode, 0)
                self.assertIn('revisi', failed.stderr.lower())


class MixedRollover(unittest.TestCase):
    setUp = MixedLiveReview.setUp
    sql = MixedLiveReview.sql
    legacy = MixedLiveReview.legacy
    @classmethod
    def setUpClass(cls):
        cls.db = base.InvestmentReconciliationTests
        cls.addClassCleanup(cls.db.doClassCleanups)
        original = Path.glob
        with patch.object(Path, 'glob', lambda path, pattern: (p for p in original(path, pattern) if p.name < '20261107050000_investment_legacy_review.sql')):
            cls.db.setUpClass()

    # Only the migration/rollover scenario is meaningful before 0500.
    def test_mixed_reference_durable_after_rollover(self):
        self.sql(self.legacy('movement') + self.legacy('dual'))
        migration = base.ROOT / 'supabase/migrations/20261107050000_investment_legacy_review.sql'
        self.sql(migration.read_text(encoding='utf-8'))
        self.sql("""DO $test$ DECLARE d text; BEGIN
          SELECT pg_get_functiondef('home_intelligence_private.investment_today()'::regprocedure) INTO d;
          EXECUTE replace(d, 'current_timestamp AT TIME ZONE', '(current_timestamp + interval ''100 years'') AT TIME ZONE');
          SELECT pg_get_functiondef('public.investment_read_snapshot(boolean,uuid,boolean)'::regprocedure) INTO d;
          EXECUTE replace(d, 'current_timestamp AT TIME ZONE', '(current_timestamp + interval ''100 years'') AT TIME ZONE');
        END $test$;""")
        for account in (base.ACCOUNT, base.DESTINATION):
            snapshot = json.loads(self.sql(base.identity() + f"SELECT public.investment_read_snapshot(false,'{account}',true);").stdout)
            self.assertTrue(snapshot['totals'][0]['future_event_review'])
            evidence = self.sql(f"SELECT source_kind FROM home_intelligence_private.investment_legacy_review_items WHERE account_id='{account}' ORDER BY source_kind;").stdout.splitlines()
            self.assertIn('movement', evidence)
            self.assertIn('dual_subscription', evidence)

if __name__ == '__main__':
    unittest.main()
