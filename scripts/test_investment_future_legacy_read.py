"""Legacy future-dated events are flagged, not rewritten, by investment reads."""
import json
import unittest
import test_investment_reconciliation as base


class LegacyFutureRead(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.db = base.InvestmentReconciliationTests
        cls.addClassCleanup(cls.db.doClassCleanups)
        cls.db.setUpClass()

    def setUp(self):
        base.InvestmentReconciliationTests().setUp()

    def sql(self, *args, **kwargs):
        return self.db.sql(*args, **kwargs)
    def test_future_opening_subscription_settlement_but_not_maturity_or_transfer(self):
        cases = [
          ("opening", "assets", "guard_investment_future_asset", f"INSERT INTO public.assets(account_id,type,name,opened_at,created_by) VALUES ('{base.ACCOUNT}','hard_asset','Future','2099-01-01','{base.ACTOR}')", True),
          ("subscription", "dual_investments", "guard_investment_future_dual", f"INSERT INTO public.dual_investments(account_id,source_asset_id,direction,principal_quantity,strike_price,apy,subscribed_at,settlement_date,created_by) VALUES ('{base.ACCOUNT}','{base.SOURCE}','sell_high',1,10,1,'2099-01-01','2099-02-01','{base.ACTOR}')", True),
          ("settlement", "dual_investments", "guard_investment_future_dual", f"INSERT INTO public.dual_investments(account_id,source_asset_id,direction,principal_quantity,strike_price,apy,subscribed_at,settlement_date,status,settled_at,created_by) VALUES ('{base.ACCOUNT}','{base.SOURCE}','sell_high',1,10,1,public.investment_event_today(),'2099-01-01','settled','2099-01-01','{base.ACTOR}')", True),
          ("maturity", "dual_investments", "guard_investment_future_dual", f"INSERT INTO public.dual_investments(account_id,source_asset_id,direction,principal_quantity,strike_price,apy,subscribed_at,settlement_date,created_by) VALUES ('{base.ACCOUNT}','{base.SOURCE}','sell_high',1,10,1,public.investment_event_today(),'2099-01-01','{base.ACTOR}')", False),
          ("transfer", "transactions", None, f"INSERT INTO public.transactions(category_id,transaction_type,transaction_date,month,year,account_id,destination_account_id,amount_usd_oficial,created_by) VALUES ('00000000-0000-0000-0000-000000000010','transfer','2099-01-01',1,2099,'{base.ACCOUNT}','{base.DESTINATION}',1,'{base.ACTOR}')", False),
        ]
        for name, table, trigger, statement, expected in cases:
            with self.subTest(name=name):
                disable = f"ALTER TABLE public.{table} DISABLE TRIGGER {trigger};" if trigger else ""
                enable = f"ALTER TABLE public.{table} ENABLE TRIGGER {trigger};" if trigger else ""
                result = self.sql(f"BEGIN; {disable} {statement}; SET CONSTRAINTS ALL IMMEDIATE; {enable} {base.identity()} SELECT public.investment_read_snapshot(false,'{base.ACCOUNT}',true); ROLLBACK;")
                self.assertIs(json.loads(result.stdout)['totals'][0]['future_event_review'], expected)

    def test_future_valuation_movement_requires_review(self):
        result = self.sql(f"""
          BEGIN;
          ALTER TABLE public.investment_movements DISABLE TRIGGER guard_investment_future_movement;
          INSERT INTO public.investment_movements(account_id,type,asset_id,movement_date,created_by)
          VALUES ('{base.ACCOUNT}','valuation','{base.SOURCE}','2099-01-01','{base.ACTOR}');
          SET CONSTRAINTS ALL IMMEDIATE;
          ALTER TABLE public.investment_movements ENABLE TRIGGER guard_investment_future_movement;
          {base.identity()}
          SELECT public.investment_read_snapshot(false,'{base.ACCOUNT}',true);
          ROLLBACK;
        """)
        self.assertIs(json.loads(result.stdout)['totals'][0]['future_event_review'], True)

    def test_future_dual_settlement_flags_destination_account(self):
        result = self.sql(f"""
          BEGIN;
          ALTER TABLE public.dual_investments DISABLE TRIGGER guard_investment_future_dual;
          INSERT INTO public.dual_investments(account_id,source_asset_id,direction,principal_quantity,strike_price,apy,subscribed_at,settlement_date,status,settled_at,settled_asset_id,created_by)
          VALUES ('{base.ACCOUNT}','{base.SOURCE}','sell_high',1,10,1,public.investment_event_today(),'2099-01-01','settled','2099-01-01','{base.TARGET}','{base.ACTOR}');
          SET CONSTRAINTS ALL IMMEDIATE;
          ALTER TABLE public.dual_investments ENABLE TRIGGER guard_investment_future_dual;
          {base.identity()}
          SELECT public.investment_read_snapshot(false,'{base.DESTINATION}',true);
          ROLLBACK;
        """)
        self.assertIs(json.loads(result.stdout)['totals'][0]['future_event_review'], True)

    def test_committed_legacy_rows_and_snapshot_remain_unchanged_after_rejected_overwrite(self):
        self.sql(f"""
          INSERT INTO public.investment_valuation_snapshots(account_id,recorded_at,value_ars,value_usd,cost_ars,cost_usd)
          VALUES ('{base.ACCOUNT}',CURRENT_DATE,1,2,3,4);
          ALTER TABLE public.investment_movements DISABLE TRIGGER guard_investment_future_movement;
          INSERT INTO public.investment_movements(account_id,type,amount_usd,movement_date,created_by)
          VALUES ('{base.ACCOUNT}','income',71,'2099-01-01','{base.ACTOR}');
          ALTER TABLE public.investment_movements ENABLE TRIGGER guard_investment_future_movement;
        """)
        before = self.sql(f"SELECT row_to_json(s) FROM public.investment_valuation_snapshots s WHERE account_id='{base.ACCOUNT}';").stdout
        failed = self.sql(f"UPDATE public.investment_valuation_snapshots SET value_usd=999 WHERE account_id='{base.ACCOUNT}';", check=False)
        self.assertNotEqual(failed.returncode, 0)
        self.assertIn('revisi', failed.stderr.lower())
        self.assertEqual(self.sql(f"SELECT row_to_json(s) FROM public.investment_valuation_snapshots s WHERE account_id='{base.ACCOUNT}';").stdout, before)
        self.assertEqual(self.sql(f"SELECT count(*) FROM public.investment_movements WHERE account_id='{base.ACCOUNT}' AND movement_date='2099-01-01';").stdout.strip(), '1')

    def test_database_rejects_snapshot_overwrite_for_legacy_future_event(self):
        result = self.sql(f"""
          BEGIN;
          INSERT INTO public.investment_valuation_snapshots(account_id,recorded_at,value_ars,value_usd,cost_ars,cost_usd)
          VALUES ('{base.ACCOUNT}',CURRENT_DATE,1,2,3,4);
          ALTER TABLE public.investment_movements DISABLE TRIGGER guard_investment_future_movement;
          INSERT INTO public.investment_movements(account_id,type,amount_usd,movement_date,created_by)
          VALUES ('{base.ACCOUNT}','income',71,'2099-01-01','{base.ACTOR}');
          SET CONSTRAINTS ALL IMMEDIATE;
          ALTER TABLE public.investment_movements ENABLE TRIGGER guard_investment_future_movement;
          UPDATE public.investment_valuation_snapshots SET value_usd=999 WHERE account_id='{base.ACCOUNT}';
          ROLLBACK;
        """, check=False)
        self.assertNotEqual(result.returncode, 0, 'snapshot overwrite accepted for unreviewed account')
        self.assertIn('revisi', result.stderr.lower())

    def test_database_rejects_debit_from_legacy_future_cash(self):
        result = self.sql(f"""
          BEGIN;
          ALTER TABLE public.investment_movements DISABLE TRIGGER guard_investment_future_movement;
          INSERT INTO public.investment_movements(account_id,type,amount_usd,movement_date,created_by)
          VALUES ('{base.ACCOUNT}','income',71,'2099-01-01','{base.ACTOR}');
          SET CONSTRAINTS ALL IMMEDIATE;
          ALTER TABLE public.investment_movements ENABLE TRIGGER guard_investment_future_movement;
          INSERT INTO public.investment_movements(account_id,type,amount_usd,created_by)
          VALUES ('{base.ACCOUNT}','expense',-10,'{base.ACTOR}');
          ROLLBACK;
        """, check=False)
        self.assertNotEqual(result.returncode, 0, 'debit used an unreviewed cash balance')
        self.assertIn('revisi', result.stderr.lower())

    def test_dashboard_flags_legacy_future_movement(self):
        result = self.sql(f"""
          BEGIN;
          ALTER TABLE public.investment_movements DISABLE TRIGGER guard_investment_future_movement;
          INSERT INTO public.investment_movements(account_id,type,amount_usd,movement_date,created_by)
          VALUES ('{base.ACCOUNT}','income',71,'2099-01-01','{base.ACTOR}');
          SET CONSTRAINTS ALL IMMEDIATE;
          ALTER TABLE public.investment_movements ENABLE TRIGGER guard_investment_future_movement;
          {base.identity()}
          SELECT public.balance_page_snapshot(2026,11,false,true);
          ROLLBACK;
        """)
        self.assertIs(json.loads(result.stdout)['investment']['future_event_review'], True)

    def test_legacy_future_movement_flags_cash_snapshot(self):
        result = self.sql(f"""
          BEGIN;
          ALTER TABLE public.investment_movements DISABLE TRIGGER guard_investment_future_movement;
          INSERT INTO public.investment_movements(account_id,type,amount_usd,movement_date,created_by)
          VALUES ('{base.ACCOUNT}','income',71,'2099-01-01','{base.ACTOR}');
          SET CONSTRAINTS ALL IMMEDIATE;
          ALTER TABLE public.investment_movements ENABLE TRIGGER guard_investment_future_movement;
          {base.identity()}
          SELECT public.investment_read_snapshot(false,'{base.ACCOUNT}',true);
          ROLLBACK;
        """)
        self.assertIs(json.loads(result.stdout)['totals'][0]['future_event_review'], True)


if __name__ == '__main__':
    unittest.main()
