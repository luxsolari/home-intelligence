"""Disposable PostgreSQL migration/household-day rollover regression."""
import json
from pathlib import Path
import unittest
from unittest.mock import patch
import test_investment_reconciliation as base

MIGRATION = base.ROOT / 'supabase/migrations/20261107050000_investment_legacy_review.sql'


class DurableLegacyReview(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.db = base.InvestmentReconciliationTests
        cls.addClassCleanup(cls.db.doClassCleanups)
        original = Path.glob
        def before_review(path, pattern):
            return (p for p in original(path, pattern) if p.name < MIGRATION.name)
        with patch.object(Path, 'glob', before_review):
            cls.db.setUpClass()

    def setUp(self):
        base.InvestmentReconciliationTests().setUp()

    def sql(self, statement, **kwargs):
        return self.db.sql(statement, **kwargs)

    def test_migration_keeps_unreviewed_movement_flag_after_rollover(self):
        self.sql(f"""
          INSERT INTO public.investment_valuation_snapshots(account_id,recorded_at,value_ars,value_usd,cost_ars,cost_usd,valuation_complete,cost_basis_known)
          VALUES ('{base.ACCOUNT}','2020-01-01',100,100,50,50,true,true);
          ALTER TABLE public.investment_movements DISABLE TRIGGER guard_investment_future_movement;
          INSERT INTO public.investment_movements(account_id,type,amount_usd,movement_date,created_by)
          VALUES ('{base.ACCOUNT}','income',71,home_intelligence_private.investment_today()+1,'{base.ACTOR}');
          ALTER TABLE public.investment_movements ENABLE TRIGGER guard_investment_future_movement;
        """)
        before = self.sql("SELECT row_to_json(m) FROM public.investment_movements m WHERE amount_usd=71;").stdout
        if MIGRATION.exists():
            self.sql(MIGRATION.read_text(encoding='utf-8'))
        # Test-only clock advance: both guards and the original snapshot clock
        # observe two days later, without changing any ledger date or host clock.
        self.sql("""
          DO $test$ DECLARE d text; BEGIN
            SELECT pg_get_functiondef('home_intelligence_private.investment_today()'::regprocedure) INTO d;
            EXECUTE replace(d, 'current_timestamp AT TIME ZONE', '(current_timestamp + interval ''2 days'') AT TIME ZONE');
            SELECT pg_get_functiondef('public.investment_read_snapshot(boolean,uuid,boolean)'::regprocedure) INTO d;
            EXECUTE replace(d, 'current_timestamp AT TIME ZONE', '(current_timestamp + interval ''2 days'') AT TIME ZONE');
          END $test$;
        """)
        snapshot = json.loads(self.sql(base.identity() + f"SELECT public.investment_read_snapshot(false,'{base.ACCOUNT}',true);").stdout)
        self.assertTrue(snapshot['totals'][0]['future_event_review'], 'review flag expired without human review')
        for account_argument in (f"'{base.ACCOUNT}'::uuid", 'NULL'):
            history = json.loads(self.sql(base.identity() + f"SELECT public.investment_valuation_history('2019-01-01',{account_argument},NULL);").stdout)
            self.assertEqual(len(history), 1)
            self.assertFalse(history[0]['valuation_complete'], 'unreviewed history was presented as complete')
            self.assertFalse(history[0]['cost_basis_known'], 'unreviewed history cost was presented as known')
            self.assertEqual(history[0]['value_usd'], 100)
        dashboard = json.loads(self.sql(base.identity() + 'SELECT public.balance_page_snapshot(2026,11,false,true);').stdout)
        self.assertTrue(dashboard['investment']['future_event_review'])
        rejected = self.sql(f"INSERT INTO public.investment_valuation_snapshots(account_id,recorded_at,value_ars,value_usd,cost_ars,cost_usd) VALUES ('{base.ACCOUNT}',current_date,1,1,1,1);", check=False)
        self.assertNotEqual(rejected.returncode, 0)
        self.assertIn('revisi', rejected.stderr.lower())
        self.assertEqual(self.sql("SELECT row_to_json(m) FROM public.investment_movements m WHERE amount_usd=71;").stdout, before)
        debit = self.sql(f"INSERT INTO public.investment_movements(account_id,type,amount_usd,created_by) VALUES ('{base.ACCOUNT}','expense',-10,'{base.ACTOR}');", check=False)
        self.assertNotEqual(debit.returncode, 0)
        self.assertIn('revisi', debit.stderr.lower())
        for role in ('authenticated', 'service_role'):
            denied = self.sql(base.identity(role=role) + f"DELETE FROM home_intelligence_private.investment_legacy_review WHERE account_id='{base.ACCOUNT}';", check=False)
            self.assertNotEqual(denied.returncode, 0, f'{role} cleared review')
            denied = self.sql(base.identity(role=role) + 'SELECT * FROM home_intelligence_private.investment_legacy_review_items;', check=False)
            self.assertNotEqual(denied.returncode, 0, f'{role} read private evidence')
        self.sql("UPDATE public.investment_movements SET movement_date=current_date-1 WHERE amount_usd=71;")
        corrected = json.loads(self.sql(base.identity() + f"SELECT public.investment_read_snapshot(false,'{base.ACCOUNT}',true);").stdout)
        self.assertTrue(corrected['totals'][0]['future_event_review'], 'date edit silently cleared review')


class ElapsedLegacyInference(unittest.TestCase):
    setUpClass = DurableLegacyReview.__dict__['setUpClass']
    setUp = DurableLegacyReview.setUp
    sql = DurableLegacyReview.sql

    def test_previously_elapsed_future_movement_remains_reviewable(self):
        self.sql(f"""
          INSERT INTO public.investment_movements(account_id,type,amount_usd,movement_date,created_at,created_by)
          VALUES ('{base.ACCOUNT}','income',73,'2021-02-01','2020-01-01 12:00+00','{base.ACTOR}');
        """)
        before = self.sql("SELECT row_to_json(m) FROM public.investment_movements m WHERE amount_usd=73;").stdout
        self.sql(MIGRATION.read_text(encoding='utf-8'))
        snapshot = json.loads(self.sql(base.identity() + f"SELECT public.investment_read_snapshot(false,'{base.ACCOUNT}',true);").stdout)
        self.assertTrue(snapshot['totals'][0]['future_event_review'], 'elapsed legacy candidate was missed')
        details = self.sql(f"SELECT source_kind,event_date FROM home_intelligence_private.investment_legacy_review_items WHERE account_id='{base.ACCOUNT}';").stdout
        self.assertIn('movement|2021-02-01', details)
        self.assertEqual(self.sql("SELECT row_to_json(m) FROM public.investment_movements m WHERE amount_usd=73;").stdout, before)


class MixedAccountLegacy(unittest.TestCase):
    setUpClass = DurableLegacyReview.__dict__['setUpClass']
    setUp = DurableLegacyReview.setUp
    sql = DurableLegacyReview.sql

    def test_mixed_account_movement_and_subscription_flag_asset_owner(self):
        self.sql(f"""
          ALTER TABLE public.investment_movements DISABLE TRIGGER guard_investment_future_movement;
          INSERT INTO public.investment_movements(id,account_id,asset_id,type,amount_usd,movement_date,created_by)
          VALUES ('40000000-0000-4000-8000-000000000001','{base.ACCOUNT}','{base.TARGET}','income',17,home_intelligence_private.investment_today()+1,'{base.ACTOR}');
          ALTER TABLE public.investment_movements ENABLE TRIGGER guard_investment_future_movement;
          ALTER TABLE public.dual_investments DISABLE TRIGGER guard_investment_future_dual;
          INSERT INTO public.dual_investments(id,account_id,source_asset_id,direction,principal_quantity,strike_price,apy,subscribed_at,settlement_date,created_by)
          VALUES ('40000000-0000-4000-8000-000000000002','{base.ACCOUNT}','{base.TARGET}','sell_high',1,10,1,home_intelligence_private.investment_today()+1,home_intelligence_private.investment_today()+30,'{base.ACTOR}');
          ALTER TABLE public.dual_investments ENABLE TRIGGER guard_investment_future_dual;
        """)
        before = self.sql("SELECT row_to_json(m) FROM public.investment_movements m WHERE id='40000000-0000-4000-8000-000000000001'; SELECT row_to_json(d) FROM public.dual_investments d WHERE id='40000000-0000-4000-8000-000000000002';").stdout
        self.sql(MIGRATION.read_text(encoding='utf-8'))
        for migration in sorted(MIGRATION.parent.glob('*.sql')):
            if migration.name > MIGRATION.name:
                self.sql(migration.read_text(encoding='utf-8'))
        self.assertEqual(before, self.sql("SELECT row_to_json(m) FROM public.investment_movements m WHERE id='40000000-0000-4000-8000-000000000001'; SELECT row_to_json(d) FROM public.dual_investments d WHERE id='40000000-0000-4000-8000-000000000002';").stdout)
        details = self.sql(f"SELECT account_id,source_kind FROM home_intelligence_private.investment_legacy_review_items WHERE source_id IN ('40000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000002') ORDER BY account_id,source_kind;").stdout.splitlines()
        for account in (base.ACCOUNT, base.DESTINATION):
            for kind in ('movement', 'dual_subscription'):
                with self.subTest(account=account, kind=kind):
                    self.assertIn(f'{account}|{kind}', details)
        for account in (base.ACCOUNT, base.DESTINATION):
            snapshot = json.loads(self.sql(base.identity() + f"SELECT public.investment_read_snapshot(false,'{account}',true);").stdout)
            self.assertTrue(snapshot['totals'][0]['future_event_review'])


class AssetDualLegacy(unittest.TestCase):
    setUpClass = DurableLegacyReview.__dict__['setUpClass']
    setUp = DurableLegacyReview.setUp
    sql = DurableLegacyReview.sql

    def test_elapsed_asset_subscription_settlement_and_future_maturity(self):
        account3 = '20000000-0000-4000-8000-000000000003'
        asset3 = '30000000-0000-4000-8000-000000000003'
        self.sql(f"""
          INSERT INTO public.assets(account_id,type,name,opened_at,created_at,created_by)
          VALUES ('{base.ACCOUNT}','hard_asset','legacy','2021-01-01','2020-01-01 12:00+00','{base.ACTOR}');
          INSERT INTO public.dual_investments(account_id,source_asset_id,direction,principal_quantity,strike_price,apy,subscribed_at,settlement_date,status,settled_at,settled_asset_id,created_at,updated_at,created_by)
          VALUES ('{base.ACCOUNT}','{base.SOURCE}','sell_high',1,10,1,'2021-01-01','2099-01-01','settled','2021-02-01','{base.TARGET}','2020-01-01 12:00+00','2020-12-01 12:00+00','{base.ACTOR}');
          INSERT INTO public.accounts(id,name,type,currency,created_by) VALUES ('{account3}','clean','investment','USD','{base.ACTOR}');
          INSERT INTO public.assets(id,account_id,type,name,opened_at,created_by) VALUES ('{asset3}','{account3}','hard_asset','clean','2020-01-01','{base.ACTOR}');
          INSERT INTO public.dual_investments(account_id,source_asset_id,direction,principal_quantity,strike_price,apy,subscribed_at,settlement_date,created_by)
          VALUES ('{account3}','{asset3}','sell_high',1,10,1,'2020-01-01','2099-01-01','{base.ACTOR}');
        """)
        self.sql(MIGRATION.read_text(encoding='utf-8'))
        for account in (base.ACCOUNT,base.DESTINATION):
            value = json.loads(self.sql(base.identity() + f"SELECT public.investment_read_snapshot(false,'{account}',true);").stdout)
            self.assertTrue(value['totals'][0]['future_event_review'], account)
        clean = json.loads(self.sql(base.identity() + f"SELECT public.investment_read_snapshot(false,'{account3}',true);").stdout)
        self.assertFalse(clean['totals'][0]['future_event_review'], 'contract maturity alone must not be flagged')
        details = self.sql('SELECT source_kind,event_date FROM home_intelligence_private.investment_legacy_review_items ORDER BY source_kind;').stdout
        for expected in ('asset|2021-01-01','dual_subscription|2021-01-01','dual_settlement|2021-02-01'):
            self.assertIn(expected, details)


if __name__ == '__main__':
    unittest.main()
