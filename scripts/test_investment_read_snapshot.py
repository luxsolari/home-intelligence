"""Investment read RPC against an isolated, networkless PostgreSQL fixture."""
import json
import subprocess
import time
import unittest

import test_investment_reconciliation as fixture


class InvestmentReadSnapshotTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.db = fixture.InvestmentReconciliationTests
        cls.db.setUpClass()
        cls.addClassCleanup(cls.db.doClassCleanups)
        cls.account = '21000000-0000-4000-8000-000000000001'
        cls.other = '21000000-0000-4000-8000-000000000002'
        cls.asset = '31000000-0000-4000-8000-000000000001'
        cls.db.sql(f"""
          INSERT INTO public.accounts(id,name,type,currency,created_by) VALUES
            ('{cls.account}','Actor','investment','ARS','{fixture.ACTOR}'),
            ('{cls.other}','Member','investment','ARS','{fixture.MEMBER}');
          INSERT INTO public.assets(id,account_id,type,name,ticker,coin_id,quantity,cost_basis_usd,opened_at,created_by)
          VALUES ('{cls.asset}','{cls.account}','crypto','Coin','SYM','read-coin',2,9,public.investment_event_today(),'{fixture.ACTOR}');
          INSERT INTO public.dual_investments(account_id,source_asset_id,direction,principal_quantity,strike_price,apy,subscribed_at,settlement_date,principal_cost_basis_usd,status,created_by)
          SELECT '{cls.account}','{cls.asset}','sell_high',1,8,5,public.investment_event_today(),'2028-01-01',4,'settled','{fixture.ACTOR}' FROM generate_series(1,1001);
          INSERT INTO public.dual_investments(account_id,source_asset_id,direction,principal_quantity,strike_price,apy,subscribed_at,settlement_date,principal_cost_basis_usd,created_by)
          VALUES ('{cls.account}','{cls.asset}','sell_high',1,8,5,public.investment_event_today(),'2028-01-01',4,'{fixture.ACTOR}');
          INSERT INTO public.assets(account_id,type,name,status,cost_basis_ars,cost_basis_usd,opened_at,created_by)
          SELECT '{cls.account}','hard_asset','closed-'||n,'closed',0,0,public.investment_event_today(),'{fixture.ACTOR}' FROM generate_series(1,1001) n;
          INSERT INTO public.investment_movements(account_id,type,amount_ars,created_by)
          VALUES ('{cls.other}','opening',2000,'{fixture.MEMBER}');
          INSERT INTO public.transactions(category_id,transaction_type,transaction_date,month,year,account_id,destination_account_id,amount_ars,created_by)
          SELECT '00000000-0000-0000-0000-000000000010','transfer','2026-01-01',1,2026,'{cls.other}','{cls.account}',1,'{fixture.MEMBER}' FROM generate_series(1,1101);
          INSERT INTO public.transactions(category_id,transaction_type,transaction_date,month,year,account_id,destination_account_id,amount_ars,is_projected,created_by)
          VALUES ('00000000-0000-0000-0000-000000000010','transfer','2026-01-01',1,2026,'{cls.other}','{cls.account}',999,true,'{fixture.MEMBER}');
          INSERT INTO public.investment_movements(account_id,type,amount_ars,amount_usd,created_by)
          SELECT '{cls.account}','income',1,0,'{fixture.MEMBER}' FROM generate_series(1,1101);
          INSERT INTO public.investment_movements(account_id,type,asset_id,amount_ars,amount_usd,cost_basis_removed_usd,cost_basis_known,created_by)
          VALUES ('{cls.account}','sell','{cls.asset}',0,12,4,false,'{fixture.ACTOR}'),
                 ('{cls.account}','expense','{cls.asset}',-25,0,0,true,'{fixture.ACTOR}');
          INSERT INTO public.crypto_prices(coin_id,symbol,name,price_usd,price_ars,created_at)
          VALUES ('read-coin','SYM','Coin',10,10000,'2026-01-01');
          INSERT INTO public.crypto_prices(coin_id,symbol,name,price_usd,price_ars,created_at)
          SELECT 'read-noise-'||n,'NOISE-'||n,'Noise',1,1000,'2026-01-02' FROM generate_series(1,1101) n;
          INSERT INTO public.exchange_rates(rate_type,buy_rate,sell_rate,recorded_at)
          VALUES ('usd_oficial',1000,1000,'2099-01-01'),('usd_crypto',1200,1200,'2099-01-01');
        """)

    def snapshot(self, mine, actor=fixture.ACTOR):
        return json.loads(self.db.sql(f"SELECT public.investment_read_snapshot({str(mine).lower()},NULL,false);", actor=actor).stdout)

    def test_complete_aggregates_and_actor_scope(self):
        result = self.snapshot(True)
        self.assertEqual([a['id'] for a in result['accounts']], [self.account])
        total = result['totals'][0]
        self.assertEqual((total['cash_ars'], total['cash_usd']), (2202, 12))
        self.assertEqual((total['realized_proceeds_ars'], total['realized_proceeds_usd'], total['realized_cost_usd'], total['unknown_realized_count']), (25, 12, 4, 1))
        self.assertEqual(result['crypto_coins'][0]['price_usd'], 10)
        self.assertEqual(len(result['crypto_coins']), 1)
        self.assertEqual(len(result['assets']), 1002)
        self.assertEqual(len(result['duals']), 1002)
        pending = next(d for d in result['duals'] if d['status'] == 'pending')
        self.assertEqual(pending['source_asset']['coin_id'], 'read-coin')
        quote = json.loads(self.db.sql("SELECT public.investment_quote_snapshot('crypto','Coin',' sym ',NULL);", actor=fixture.ACTOR).stdout)
        self.assertEqual(quote['crypto']['price_usd'], 10)
        self.assertEqual({a['id'] for a in self.snapshot(False)['accounts']}, {self.account, self.other})
        self.assertEqual([a['id'] for a in self.snapshot(True, fixture.MEMBER)['accounts']], [self.other])
        self.assertEqual(self.snapshot(True, fixture.VIEWER)['accounts'], [])
        cash = json.loads(self.db.sql(f"SELECT public.investment_read_snapshot(false,'{self.account}',true);", actor=fixture.MEMBER).stdout)
        self.assertEqual(cash['totals'][0]['cash_ars'], 2202)
        self.assertEqual(cash['assets'], [])
        self.assertNotIn('movements', result)
        self.assertNotIn('transactions', result)
        denied = self.db.sql(fixture.identity(fixture.ACTOR, role='anon') + "SELECT public.investment_read_snapshot(false,NULL,false);", check=False)
        self.assertNotEqual(denied.returncode, 0)
        self.assertIn('permission denied', denied.stderr)
        admin = json.loads(self.db.sql(fixture.identity(fixture.ACTOR, role='service_role') + "SELECT public.investment_read_snapshot(false,NULL,false);").stdout)
        self.assertEqual({a['id'] for a in admin['accounts']}, {self.account, self.other})

    def test_future_actual_transfer_is_not_current_cash(self):
        wallet = '21000000-0000-4000-8000-000000000009'
        result = self.db.sql(f"""
          BEGIN;
          INSERT INTO public.accounts(id,name,type,currency,created_by)
          VALUES ('{wallet}','Future wallet','investment','ARS','{fixture.ACTOR}');
          INSERT INTO public.transactions(category_id,transaction_type,transaction_date,month,year,account_id,destination_account_id,amount_ars,created_by)
          SELECT '00000000-0000-0000-0000-000000000010','transfer',d,extract(month from d),extract(year from d),'{self.other}','{wallet}',50,'{fixture.ACTOR}'
          FROM (SELECT (current_timestamp AT TIME ZONE 'America/Argentina/Buenos_Aires')::date + 1 AS d) clock;
          {fixture.identity(fixture.ACTOR)}
          SELECT public.investment_read_snapshot(false,'{wallet}',true);
          ROLLBACK;
        """)
        self.assertEqual(json.loads(result.stdout)['totals'][0]['cash_ars'], 0)

    def test_household_timezone_controls_transfer_cutoff(self):
        wallet = '21000000-0000-4000-8000-000000000009'
        result = self.db.sql(f"""
          BEGIN;
          UPDATE public.settings SET value='Pacific/Kiritimati' WHERE key='user_timezone';
          INSERT INTO public.accounts(id,name,type,currency,created_by) VALUES ('{wallet}','Wallet','investment','ARS','{fixture.ACTOR}');
          INSERT INTO public.transactions(category_id,transaction_type,transaction_date,month,year,account_id,destination_account_id,amount_ars,created_by)
          SELECT '00000000-0000-0000-0000-000000000010','transfer',d,extract(month from d),extract(year from d),'{self.other}','{wallet}',50,'{fixture.ACTOR}'
          FROM (SELECT (current_timestamp AT TIME ZONE 'Pacific/Kiritimati')::date AS d) clock;
          {fixture.identity(fixture.ACTOR)}
          SELECT public.investment_read_snapshot(false,'{wallet}',true);
          RESET ROLE;
          UPDATE public.settings SET value='Pacific/Pago_Pago' WHERE key='user_timezone';
          {fixture.identity(fixture.ACTOR)}
          SELECT public.investment_read_snapshot(false,'{wallet}',true);
          ROLLBACK;
        """)
        first, second = map(json.loads, result.stdout.strip().splitlines())
        self.assertEqual(first['totals'][0]['cash_ars'], 50)
        self.assertEqual(second['totals'][0]['cash_ars'], 0)

    def test_undated_actual_transfer_marks_affected_currency_unknown(self):
        wallet = '21000000-0000-4000-8000-000000000009'
        result = self.db.sql(f"""
          BEGIN;
          INSERT INTO public.accounts(id,name,type,currency,created_by)
          VALUES ('{wallet}','Undated wallet','investment','ARS','{fixture.ACTOR}');
          INSERT INTO public.transactions(category_id,transaction_type,transaction_date,month,year,account_id,destination_account_id,amount_ars,amount_usd_oficial,created_by)
          VALUES ('00000000-0000-0000-0000-000000000010','transfer',NULL,1,2026,'{self.other}','{wallet}',50,0,'{fixture.ACTOR}');
          {fixture.identity(fixture.ACTOR)}
          SELECT public.investment_read_snapshot(false,'{wallet}',true);
          ROLLBACK;
        """)
        total = json.loads(result.stdout)['totals'][0]
        self.assertEqual(total['cash_ars'], 0)
        self.assertTrue(total['cash_ars_partial'])
        self.assertFalse(total['cash_usd_partial'])

    def test_database_guard_does_not_spend_future_funding(self):
        wallet = '21000000-0000-4000-8000-000000000009'
        result = self.db.sql(f"""
          BEGIN;
          INSERT INTO public.accounts(id,name,type,currency,created_by) VALUES ('{wallet}','Wallet','investment','ARS','{fixture.ACTOR}');
          INSERT INTO public.transactions(category_id,transaction_type,transaction_date,month,year,account_id,destination_account_id,amount_ars,created_by)
          SELECT '00000000-0000-0000-0000-000000000010','transfer',d,extract(month from d),extract(year from d),'{self.other}','{wallet}',50,'{fixture.ACTOR}'
          FROM (SELECT (current_timestamp AT TIME ZONE 'America/Argentina/Buenos_Aires')::date + 1 AS d) clock;
          INSERT INTO public.investment_movements(account_id,type,amount_ars,created_by) VALUES ('{wallet}','expense',-10,'{fixture.ACTOR}');
          SET CONSTRAINTS ALL IMMEDIATE;
          ROLLBACK;
        """, check=False)
        self.assertNotEqual(result.returncode, 0, 'future funds must not authorize a current debit')
        self.assertIn('efectivo', result.stderr.lower())

    def test_database_guard_rejects_spending_uncertain_cash(self):
        wallet = '21000000-0000-4000-8000-000000000009'
        result = self.db.sql(f"""
          BEGIN;
          INSERT INTO public.accounts(id,name,type,currency,created_by) VALUES ('{wallet}','Wallet','investment','ARS','{fixture.ACTOR}');
          INSERT INTO public.investment_movements(account_id,type,amount_ars,created_by) VALUES ('{wallet}','opening',100,'{fixture.ACTOR}');
          INSERT INTO public.transactions(category_id,transaction_type,transaction_date,month,year,account_id,destination_account_id,amount_ars,created_by)
          VALUES ('00000000-0000-0000-0000-000000000010','transfer',NULL,1,2026,'{self.other}','{wallet}',50,'{fixture.ACTOR}');
          SET CONSTRAINTS ALL IMMEDIATE;
          INSERT INTO public.investment_movements(account_id,type,amount_ars,created_by) VALUES ('{wallet}','expense',-10,'{fixture.ACTOR}');
          ROLLBACK;
        """, check=False)
        self.assertNotEqual(result.returncode, 0, 'undated transfer must make cash-dependent spending fail closed')
        self.assertIn('efectivo', result.stderr.lower())

    def test_database_guard_rejects_uncertain_debit_even_with_same_transaction_credit(self):
        wallet = '21000000-0000-4000-8000-000000000009'
        result = self.db.sql(f"""
          BEGIN;
          INSERT INTO public.accounts(id,name,type,currency,created_by) VALUES ('{wallet}','Wallet','investment','ARS','{fixture.ACTOR}');
          INSERT INTO public.transactions(category_id,transaction_type,transaction_date,month,year,account_id,destination_account_id,amount_ars,created_by)
          VALUES ('00000000-0000-0000-0000-000000000010','transfer',NULL,1,2026,'{self.other}','{wallet}',50,'{fixture.ACTOR}');
          INSERT INTO public.investment_movements(account_id,type,amount_ars,created_by)
          VALUES ('{wallet}','opening',100,'{fixture.ACTOR}'), ('{wallet}','expense',-10,'{fixture.ACTOR}');
          SET CONSTRAINTS ALL IMMEDIATE;
          ROLLBACK;
        """, check=False)
        self.assertNotEqual(result.returncode, 0, 'netting credits must not hide a debit from an uncertain balance')
        self.assertIn('efectivo', result.stderr.lower())

    def test_future_dated_buy_rejected_atomically(self):
        position = json.loads(self.db.sql(f"SELECT row_to_json(a) FROM public.assets a WHERE id='{self.asset}';").stdout)
        cash = self.snapshot(True)['totals'][0]['cash_usd']
        movement_count = self.db.sql('SELECT count(*) FROM public.investment_movements;').stdout.strip()
        args = {
          'p_asset': {'id': self.asset, 'expected_position_version': position['position_version'], 'quantity': 3, 'cost_basis_usd': 19, 'updated_by': fixture.ACTOR},
          'p_movement': {'account_id': self.account, 'type': 'buy', 'amount_usd': -10, 'quantity_delta': 1, 'movement_date': '2099-01-01', 'created_by': fixture.ACTOR},
        }
        key, _, command = fixture.InvestmentReconciliationTests().request('apply_asset_change', args)
        result = self.db.sql(fixture.identity(fixture.ACTOR) + command, check=False)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('23514', result.stderr)
        self.assertIn('futura', result.stderr)
        self.assertEqual(json.loads(self.db.sql(f"SELECT row_to_json(a) FROM public.assets a WHERE id='{self.asset}';").stdout), position)
        self.assertEqual(self.snapshot(True)['totals'][0]['cash_usd'], cash)
        self.assertEqual(self.db.sql('SELECT count(*) FROM public.investment_movements;').stdout.strip(), movement_count)
        self.assertEqual(self.db.sql(f"SELECT count(*) FROM home_intelligence_private.investment_request_receipts WHERE request_id='{key}';").stdout.strip(), '0')

    def test_one_statement_never_tears_cash_and_position(self):
        before = self.snapshot(True)
        process = subprocess.Popen(self.db.command(), stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding='utf-8')
        assert process.stdin is not None and process.stdout is not None and process.stderr is not None
        try:
            process.stdin.write(fixture.identity(fixture.ACTOR, application='hi_read_snapshot_race') + 'SELECT pg_sleep(3), public.investment_read_snapshot(true,NULL,false);\n')
            process.stdin.close()
            for _ in range(50):
                if self.db.sql("SELECT count(*) FROM pg_stat_activity WHERE application_name='hi_read_snapshot_race' AND wait_event='PgSleep';").stdout.strip() == '1':
                    break
                time.sleep(.05)
            else:
                self.fail('Snapshot query did not reach its synchronized wait')
            self.db.sql(f"""
              BEGIN;
              UPDATE public.assets SET quantity=4 WHERE id='{self.asset}';
              INSERT INTO public.investment_movements(account_id,type,amount_ars,created_by)
              VALUES ('{self.account}','opening',100,'{fixture.ACTOR}');
              COMMIT;
            """)
            stdout, stderr = process.stdout.read(), process.stderr.read()
            self.assertEqual(process.wait(timeout=10), 0, stderr)
            during = json.loads(stdout.strip().split('|', 1)[1])
            after = self.snapshot(True)
            def pair(s):
                return (s['totals'][0]['cash_ars'], next(a['quantity'] for a in s['assets'] if a['id'] == self.asset))
            self.assertEqual(pair(before), (2202, 2))
            self.assertEqual(pair(during), (2202, 2))
            self.assertEqual(pair(after), (2302, 4))
        finally:
            if process.poll() is None:
                process.kill()
                process.wait()
            process.stdout.close()
            process.stderr.close()

    def test_realized_fee_components_match_cash_and_cost_rules(self):
        self.db.sql(f"""
          BEGIN;
          SELECT set_config('home_intelligence.operation_context', '{{"id":"41000000-0000-4000-8000-000000000001","component":"fee_acquisition"}}', true);
          INSERT INTO public.investment_movements(account_id,type,asset_id,amount_usd,cost_basis_removed_usd,cost_basis_known,created_by)
          VALUES ('{self.account}','fee','{self.asset}',-2,1,false,'{fixture.ACTOR}');
          SELECT set_config('home_intelligence.operation_context', '{{"id":"41000000-0000-4000-8000-000000000002","component":"fee_disposal"}}', true);
          INSERT INTO public.investment_movements(account_id,type,amount_usd,created_by)
          VALUES ('{self.account}','fee',-1,'{fixture.ACTOR}');
          COMMIT;
        """)
        total = self.snapshot(True)['totals'][0]
        self.assertEqual((total['cash_usd'], total['realized_proceeds_usd'], total['realized_cost_usd'], total['unknown_realized_count']), (11, 13, 5, 2))


if __name__ == '__main__':
    unittest.main()
