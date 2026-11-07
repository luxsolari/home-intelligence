"""Disposable Postgres regression for stale valuation snapshot writes."""
import subprocess
import time
import unittest
import test_investment_reconciliation as fixture


class StaleSnapshotTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.db = fixture.InvestmentReconciliationTests
        cls.db.setUpClass()
        cls.addClassCleanup(cls.db.doClassCleanups)

    def test_unrelated_settings_and_zero_row_writes_do_not_contend(self):
        self.db(methodName='runTest').setUp()
        holder = subprocess.Popen(self.db.command(), stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding='utf-8', bufsize=1)
        try:
            holder.stdin.write("BEGIN; UPDATE public.settings SET value=value WHERE key='user_timezone'; SELECT 'ready';\n")
            holder.stdin.flush()
            while holder.stdout.readline().strip() != 'ready':
                if holder.poll() is not None: self.fail(holder.stderr.read())
            for statement in ("UPDATE public.settings SET value=value WHERE key <> 'user_timezone'", "UPDATE public.accounts SET name=name WHERE false", "DELETE FROM public.transactions WHERE false"):
                result = self.db.sql(statement + ';', check=False)
                self.assertEqual(result.returncode, 0, result.stderr)
        finally:
            if holder.poll() is None:
                holder.stdin.write('ROLLBACK;\n\\q\n'); holder.stdin.flush(); holder.wait(timeout=10)
            for stream in (holder.stdin, holder.stdout, holder.stderr):
                if stream and not stream.closed: stream.close()

    def test_noninvestment_rows_and_projected_investment_transfer(self):
        self.db(methodName='runTest').setUp()
        cash = '21900000-0000-4000-8000-000000000099'
        self.db.sql(f"INSERT INTO public.accounts(id,name,type,currency,created_by) VALUES ('{cash}','Cash','cash','ARS','{fixture.ACTOR}');")
        holder = subprocess.Popen(self.db.command(), stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding='utf-8', bufsize=1)
        try:
            holder.stdin.write("BEGIN; UPDATE public.settings SET value=value WHERE key='user_timezone'; SELECT 'ready';\n"); holder.stdin.flush()
            while holder.stdout.readline().strip() != 'ready':
                if holder.poll() is not None: self.fail(holder.stderr.read())
            for statement in (
                f"UPDATE public.accounts SET name='Other' WHERE id='{cash}'",
                f"INSERT INTO public.transactions(transaction_type,month,year,account_id,amount_ars,created_by) VALUES ('income',1,2026,'{cash}',5,'{fixture.ACTOR}')",
            ):
                result = self.db.sql(statement + ';', check=False)
                self.assertEqual(result.returncode, 0, result.stderr)
            result = self.db.sql(f"INSERT INTO public.transactions(category_id,transaction_type,month,year,account_id,destination_account_id,amount_ars,is_projected,created_by) VALUES ('00000000-0000-0000-0000-000000000003','transfer',1,2026,'{cash}','{fixture.ACCOUNT}',5,true,'{fixture.ACTOR}');", check=False)
            self.assertIn('40001', result.stderr)
        finally:
            if holder.poll() is None:
                holder.stdin.write('ROLLBACK;\n\\q\n'); holder.stdin.flush(); holder.wait(timeout=10)
            for stream in (holder.stdin, holder.stdout, holder.stderr):
                if stream and not stream.closed: stream.close()
        token = self.db.sql('SELECT public.investment_valuation_token();').stdout.strip()
        self.db.sql(f"INSERT INTO public.transactions(category_id,transaction_type,month,year,account_id,destination_account_id,amount_ars,is_projected,created_by) VALUES ('00000000-0000-0000-0000-000000000003','transfer',1,2026,'{cash}','{fixture.ACCOUNT}',5,true,'{fixture.ACTOR}');")
        stale = self.db.sql(f"SELECT public.write_investment_valuation_snapshots('{token}'::jsonb,'[]'::jsonb);", check=False)
        self.assertIn('40001', stale.stderr)

    def test_position_lock_before_competing_update_has_no_deadlock(self):
        example = self.db(methodName='runTest')
        example.setUp()
        a = subprocess.Popen(self.db.command(), stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding='utf-8', bufsize=1)
        b = None
        try:
            a.stdin.write(f"SET application_name='valuation_position_a'; BEGIN; SELECT id FROM public.assets WHERE id='{fixture.SOURCE}' FOR UPDATE; SELECT 'locked';\n")
            a.stdin.flush()
            while a.stdout.readline().strip() != 'locked':
                if a.poll() is not None:
                    self.fail(a.stderr.read())
            b = subprocess.Popen(self.db.command(), stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding='utf-8')
            b.stdin.write(f"SET application_name='valuation_position_b'; UPDATE public.assets SET name=name WHERE id='{fixture.SOURCE}';\n")
            b.stdin.close()
            for _ in range(100):
                blocked = self.db.sql("SELECT EXISTS (SELECT FROM pg_stat_activity w JOIN pg_stat_activity a ON a.pid=ANY(pg_blocking_pids(w.pid)) WHERE w.application_name='valuation_position_b' AND a.application_name='valuation_position_a');").stdout.strip()
                if blocked == 't' or b.poll() is not None:
                    break
                time.sleep(.05)
            else:
                self.fail('competing update neither blocked nor completed')
            a.stdin.write(f"UPDATE public.assets SET name=name WHERE id='{fixture.SOURCE}'; COMMIT;\n\\q\n")
            a.stdin.flush()
            a.wait(timeout=15)
            b.wait(timeout=15)
            ae, be = a.stderr.read(), b.stderr.read()
            self.assertNotIn('40P01', ae + be, ae + be)
            self.assertTrue(a.returncode == 0 or '40001' in ae, ae)
            self.assertTrue(b.returncode == 0 or '40001' in be, be)
            self.assertTrue(a.returncode == 0 or b.returncode == 0, ae + be)
        finally:
            for process in (a, b):
                if process:
                    if process.poll() is None:
                        process.kill(); process.wait()
                    for stream in (process.stdin, process.stdout, process.stderr):
                        if stream and not stream.closed: stream.close()

    def test_revision_cycles_with_account_fk_and_cash_advisory_fail_fast(self):
        for kind in ('account_fk', 'cash_advisory'):
            with self.subTest(kind=kind):
                self.db(methodName='runTest').setUp()
                token = self.db.sql('SELECT public.investment_valuation_token();').stdout.strip()
                rows = fixture.json_sql([{'account_id': fixture.ACCOUNT, 'value_ars': 1, 'value_usd': 0, 'cost_ars': 0, 'cost_usd': 0, 'cost_basis_known': True, 'valuation_complete': True}])
                lock = (f"SELECT id FROM public.accounts WHERE id='{fixture.ACCOUNT}' FOR UPDATE;" if kind == 'account_fk' else
                        f"SELECT pg_advisory_xact_lock(hashtextextended('home-intelligence:investment-cash:' || '{fixture.ACCOUNT}'::uuid::text,0));")
                action = (f"SELECT public.write_investment_valuation_snapshots('{token}'::jsonb,{rows});" if kind == 'account_fk' else
                          f"INSERT INTO public.investment_movements(account_id,type,amount_usd,created_by) VALUES ('{fixture.ACCOUNT}','expense',-1,'{fixture.ACTOR}');")
                a = subprocess.Popen(self.db.command(), stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding='utf-8', bufsize=1)
                b = None
                try:
                    a.stdin.write(f"SET application_name='valuation_cycle_a'; BEGIN; {lock} SELECT 'ready';\n")
                    a.stdin.flush()
                    while a.stdout.readline().strip() != 'ready':
                        if a.poll() is not None: self.fail(a.stderr.read())
                    b = subprocess.Popen(self.db.command(), stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding='utf-8')
                    b.stdin.write(f"SET application_name='valuation_cycle_b'; SET statement_timeout='8s'; {action}\n")
                    b.stdin.close()
                    for _ in range(100):
                        blocked = self.db.sql("SELECT EXISTS (SELECT FROM pg_stat_activity w JOIN pg_stat_activity a ON a.pid=ANY(pg_blocking_pids(w.pid)) WHERE w.application_name='valuation_cycle_b' AND a.application_name='valuation_cycle_a');").stdout.strip()
                        if blocked == 't': break
                        if b.poll() is not None: self.fail(b.stderr.read())
                        time.sleep(.05)
                    else: self.fail('expected competing lock wait not observed')
                    a.stdin.write("UPDATE public.settings SET value=value WHERE key='user_timezone'; COMMIT;\n")
                    a.stdin.close()
                    a.wait(timeout=3); b.wait(timeout=8)
                    ae, be = a.stderr.read(), b.stderr.read()
                    self.assertIn('40001', ae)
                    self.assertNotIn('40P01', ae + be)
                    self.assertEqual(b.returncode, 0, be)
                finally:
                    for process in (a, b):
                        if process:
                            if process.poll() is None: process.kill(); process.wait()
                            for stream in (process.stdin, process.stdout, process.stderr):
                                if stream and not stream.closed: stream.close()

    def test_contention_aborts_transaction_and_rolled_back_holder_preserves_token(self):
        self.db(methodName='runTest').setUp()
        token = self.db.sql('SELECT public.investment_valuation_token();').stdout.strip()
        holder = subprocess.Popen(self.db.command(), stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding='utf-8', bufsize=1)
        try:
            holder.stdin.write("BEGIN; UPDATE public.settings SET value=value WHERE key='user_timezone'; SELECT 'ready';\n")
            holder.stdin.flush()
            while holder.stdout.readline().strip() != 'ready':
                if holder.poll() is not None: self.fail(holder.stderr.read())
            result = self.db.sql(f"""BEGIN;
              INSERT INTO public.investment_valuation_snapshots(account_id,recorded_at,value_ars,value_usd,cost_ars,cost_usd)
              VALUES ('{fixture.ACCOUNT}','2000-01-01',55,0,0,0);
              UPDATE public.assets SET name=name WHERE id='{fixture.SOURCE}'; COMMIT;""", check=False)
            self.assertIn('40001', result.stderr)
            self.assertNotIn('40P01', result.stderr)
            self.assertEqual(self.db.sql(f"SELECT count(*) FROM public.investment_valuation_snapshots WHERE account_id='{fixture.ACCOUNT}' AND recorded_at='2000-01-01';").stdout.strip(), '0')
            holder.stdin.write('ROLLBACK;\n'); holder.stdin.close()
            holder.wait(timeout=5)
            self.assertEqual(holder.returncode, 0, holder.stderr.read())
            self.db.sql(f"SELECT public.write_investment_valuation_snapshots('{token}'::jsonb,'[]'::jsonb);")
        finally:
            if holder.poll() is None: holder.kill(); holder.wait()
            for stream in (holder.stdin, holder.stdout, holder.stderr):
                if stream and not stream.closed: stream.close()

    def test_old_direct_upsert_cannot_replace_newer_valuation(self):
        account = '21900000-0000-4000-8000-000000000001'
        self.db.sql(f"""
          INSERT INTO public.accounts(id,name,type,currency,created_by)
          VALUES ('{account}','Snapshot race','investment','ARS','{fixture.ACTOR}');
          INSERT INTO public.investment_movements(account_id,type,amount_ars,created_by)
          VALUES ('{account}','opening',1000,'{fixture.ACTOR}');
          INSERT INTO public.investment_movements(account_id,type,amount_ars,created_by)
          VALUES ('{account}','expense',-100,'{fixture.ACTOR}');
          INSERT INTO public.investment_valuation_snapshots(account_id,recorded_at,value_ars,value_usd,cost_ars,cost_usd)
          VALUES ('{account}',home_intelligence_private.investment_today(),900,0,0,0);
        """)
        today = self.db.sql('SELECT home_intelligence_private.investment_today();').stdout.strip()
        stale = self.db.sql(f"""
          {fixture.identity(fixture.ACTOR, role='service_role')}
          INSERT INTO public.investment_valuation_snapshots(account_id,recorded_at,value_ars,value_usd,cost_ars,cost_usd)
          VALUES ('{account}','{today}',1000,0,0,0)
          ON CONFLICT(account_id,recorded_at) DO UPDATE SET value_ars=EXCLUDED.value_ars;
        """, check=False)
        self.assertNotEqual(stale.returncode, 0, 'stale direct upsert must be rejected')
        self.assertEqual(float(self.db.sql(f"SELECT value_ars FROM public.investment_valuation_snapshots WHERE account_id='{account}';").stdout.strip()), 900)

    def test_historical_rows_and_bad_dates_are_rejected(self):
        account = '21900000-0000-4000-8000-000000000003'
        self.db.sql(f"""INSERT INTO public.accounts(id,name,type,currency,created_by)
          VALUES ('{account}','History','investment','ARS','{fixture.ACTOR}');
          INSERT INTO public.investment_valuation_snapshots(account_id,recorded_at,value_ars,value_usd,cost_ars,cost_usd)
          VALUES ('{account}','2000-01-01',123,0,0,0);""")
        token = self.db.sql('SELECT public.investment_valuation_token();').stdout.strip()
        rows = fixture.json_sql([{'account_id': account, 'recorded_at': '2000-01-01', 'value_ars': 999, 'value_usd': 0, 'cost_ars': 0, 'cost_usd': 0, 'cost_basis_known': True, 'valuation_complete': True}])
        result = self.db.sql(f"SELECT public.write_investment_valuation_snapshots('{token}'::jsonb,{rows});", check=False)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('historical', result.stderr)
        self.assertEqual(float(self.db.sql(f"SELECT value_ars FROM public.investment_valuation_snapshots WHERE account_id='{account}' AND recorded_at='2000-01-01';").stdout), 123)
        invalid = self.db.sql(f"SELECT public.write_investment_valuation_snapshots(jsonb_set('{token}'::jsonb,'{{date}}','\"2000-01-01\"'), '[]'::jsonb);", check=False)
        self.assertNotEqual(invalid.returncode, 0)
        self.assertIn('stale', invalid.stderr)

    def test_settings_change_invalidates_token(self):
        token = self.db.sql('SELECT public.investment_valuation_token();').stdout.strip()
        self.db.sql("UPDATE public.settings SET value='Pacific/Kiritimati' WHERE key='user_timezone';")
        result = self.db.sql(f"SELECT public.write_investment_valuation_snapshots('{token}'::jsonb,'[]'::jsonb);", check=False)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('stale', result.stderr)

    def test_read_committed_fails_fast_then_rejects_stale(self):
        token = self.db.sql('SELECT public.investment_valuation_token();').stdout.strip()
        writer = subprocess.Popen(self.db.command(), stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding='utf-8')
        writer.stdin.write("SET application_name='valuation_writer'; BEGIN; UPDATE public.settings SET value=value WHERE key='user_timezone'; SELECT pg_sleep(3); COMMIT;\n")
        writer.stdin.close()
        waiter = None
        try:
            for _ in range(40):
                active = self.db.sql("SELECT count(*) FROM pg_stat_activity WHERE application_name='valuation_writer' AND wait_event='PgSleep';").stdout.strip()
                if active == '1': break
                time.sleep(.1)
            else: self.fail('writer never acquired revision lock')
            waiter = subprocess.Popen(self.db.command(), stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding='utf-8')
            waiter.stdin.write(f"SET application_name='valuation_waiter'; SELECT public.write_investment_valuation_snapshots('{token}'::jsonb,'[]'::jsonb);\n")
            waiter.stdin.close()
            waiter.wait(timeout=2)
            error = waiter.stderr.read()
            self.assertNotEqual(waiter.returncode, 0)
            self.assertIn('40001', error)
            self.assertNotIn('40P01', error)
            writer.wait(timeout=10)
            stale = self.db.sql(f"SELECT public.write_investment_valuation_snapshots('{token}'::jsonb,'[]'::jsonb);", check=False)
            self.assertIn('40001', stale.stderr)
            self.assertIn('stale', stale.stderr)
            fresh = self.db.sql('SELECT public.investment_valuation_token();').stdout.strip()
            self.db.sql(f"SELECT public.write_investment_valuation_snapshots('{fresh}'::jsonb,'[]'::jsonb);")
        finally:
            writer.wait(timeout=10)
            writer.stdout.close(); writer.stderr.close()
            if waiter:
                if waiter.poll() is None: waiter.kill(); waiter.wait()
                waiter.stdout.close(); waiter.stderr.close()

    def test_repeatable_read_snapshot_fails_after_input_commit(self):
        token = self.db.sql('SELECT public.investment_valuation_token();').stdout.strip()
        worker = subprocess.Popen(self.db.command(), stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding='utf-8', bufsize=1)
        try:
            worker.stdin.write("SET application_name='valuation_repeatable'; BEGIN ISOLATION LEVEL REPEATABLE READ; SELECT count(*) FROM public.settings; SELECT pg_sleep(3);\n")
            worker.stdin.flush()
            for _ in range(40):
                active = self.db.sql("SELECT count(*) FROM pg_stat_activity WHERE application_name='valuation_repeatable' AND wait_event='PgSleep';").stdout.strip()
                if active == '1': break
                time.sleep(.1)
            else: self.fail('repeatable read snapshot was not established')
            self.db.sql("UPDATE public.settings SET value=value WHERE key='user_timezone';")
            worker.stdin.write(f"SELECT public.write_investment_valuation_snapshots('{token}'::jsonb,'[]'::jsonb); COMMIT;\n")
            worker.stdin.close()
            worker.wait(timeout=10)
            self.assertNotEqual(worker.returncode, 0)
            self.assertIn('40001', worker.stderr.read())
        finally:
            if worker.poll() is None: worker.kill(); worker.wait()
            worker.stdout.close(); worker.stderr.close()
            if not worker.stdin.closed: worker.stdin.close()

    def test_changed_cash_rejects_candidate_and_preserves_latest(self):
        account = '21900000-0000-4000-8000-000000000002'
        self.db.sql(f"""INSERT INTO public.accounts(id,name,type,currency,created_by)
          VALUES ('{account}','Token race','investment','ARS','{fixture.ACTOR}');
          INSERT INTO public.investment_movements(account_id,type,amount_ars,created_by)
          VALUES ('{account}','opening',1000,'{fixture.ACTOR}');""")
        service = fixture.identity(fixture.ACTOR, role='service_role')
        token = self.db.sql(service + 'SELECT public.investment_valuation_token();').stdout.strip()
        self.db.sql(f"""INSERT INTO public.investment_movements(account_id,type,amount_ars,created_by)
          VALUES ('{account}','expense',-100,'{fixture.ACTOR}');""")
        newer = self.db.sql(service + 'SELECT public.investment_valuation_token();').stdout.strip()
        rows = lambda n: fixture.json_sql([{'account_id': account, 'value_ars': n, 'value_usd': 0, 'cost_ars': 0, 'cost_usd': 0, 'cost_basis_known': True, 'valuation_complete': True}])
        self.db.sql(service + f"SELECT public.write_investment_valuation_snapshots('{newer}'::jsonb,{rows(900)});")
        stale = self.db.sql(service + f"SELECT public.write_investment_valuation_snapshots('{token}'::jsonb,{rows(1000)});", check=False)
        self.assertNotEqual(stale.returncode, 0)
        self.assertIn('stale', stale.stderr.lower())
        self.assertEqual(float(self.db.sql(f"SELECT value_ars FROM public.investment_valuation_snapshots WHERE account_id='{account}';").stdout.strip()), 900)


if __name__ == '__main__':
    unittest.main()
