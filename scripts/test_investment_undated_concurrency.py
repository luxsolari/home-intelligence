"""Undated transfer vs cash debit races in a disposable, networkless PostgreSQL.

Run: python scripts/test_investment_undated_concurrency.py
"""
import concurrent.futures
import json
import subprocess
import time
import unittest

import test_investment_reconciliation as fixture


class UndatedCashConcurrencyTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.db = fixture.InvestmentReconciliationTests
        cls.db.setUpClass()
        cls.addClassCleanup(cls.db.doClassCleanups)

    def setUp(self):
        self.example = self.db(methodName='runTest')
        self.example.setUp()
        self.marker = 'public.undated_race_marker_' + self.db.token
        self.db.sql(f'CREATE TABLE {self.marker} (value integer NOT NULL); GRANT INSERT ON {self.marker} TO authenticated;')
        self.addCleanup(self.db.sql, f'DROP TABLE {self.marker};')

    def undated(self):
        return self.example.cash_transfer(50, source=fixture.DESTINATION, target=fixture.ACCOUNT).replace("'2026-11-03'", "NULL")

    def isolate_cash_guard(self):
        """Remove only the 0600 valuation triggers in this disposable database.

        This exposes the independently necessary cash advisory/revision guard;
        the production migration and the other tests retain the global guard.
        """
        triggers = (('public.transactions', 'valuation_revision_row'),
                    ('public.investment_movements', 'valuation_revision'))
        for table, trigger in triggers:
            self.db.sql(f'ALTER TABLE {table} DISABLE TRIGGER {trigger};')
            self.addCleanup(self.db.sql, f'ALTER TABLE {table} ENABLE TRIGGER {trigger};')

    def ledger_state(self):
        return self.db.sql("""SELECT jsonb_build_object(
          'transactions',(SELECT jsonb_agg(to_jsonb(t) ORDER BY id) FROM public.transactions t),
          'movements',(SELECT jsonb_agg(to_jsonb(m) ORDER BY id) FROM public.investment_movements m),
          'checks',(SELECT jsonb_agg(to_jsonb(c)) FROM home_intelligence_private.investment_cash_checks c),
          'revisions',(SELECT jsonb_agg(to_jsonb(r) ORDER BY account_id) FROM home_intelligence_private.investment_cash_revisions r));""").stdout

    def race(self, first, second, *, isolation=None, early_rejection=False):
        """Require either a proven advisory wait or a specific NOWAIT rejection."""
        blocker_name = 'hi_undated_first_' + self.db.token
        waiter_name = 'hi_undated_second_' + self.db.token
        blocker = subprocess.Popen(self.db.command(), stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                   stderr=subprocess.PIPE, text=True, encoding='utf-8')
        assert blocker.stdin is not None and blocker.stdout is not None and blocker.stderr is not None
        with concurrent.futures.ThreadPoolExecutor(max_workers=1) as pool:
            try:
                blocker.stdin.write(fixture.identity(application=blocker_name) + 'BEGIN;' + first + "SELECT 'ready';\n")
                blocker.stdin.flush()
                while True:
                    line = blocker.stdout.readline()
                    if line.strip() == 'ready':
                        break
                    if not line:
                        self.fail('First transaction failed: ' + blocker.stderr.read())
                before = self.ledger_state() if early_rejection else None
                begin = 'BEGIN' + (f' ISOLATION LEVEL {isolation}' if isolation else '') + ';'
                establish = 'SELECT count(*) FROM public.transactions;' if isolation else ''
                future = pool.submit(subprocess.run, self.db.command(),
                    input=fixture.identity(application=waiter_name) + begin + establish + f'INSERT INTO {self.marker} VALUES (1);' + second + 'COMMIT;',
                    text=True, encoding='utf-8', capture_output=True, timeout=20)
                deadline = time.monotonic() + 8
                blocked = False
                while time.monotonic() < deadline and not future.done():
                    blocked = self.db.sql(f"""
                      SELECT EXISTS (SELECT FROM pg_stat_activity w JOIN pg_stat_activity b
                        ON b.application_name='{blocker_name}' AND b.pid=ANY(pg_blocking_pids(w.pid))
                        JOIN pg_locks l ON l.pid=w.pid AND NOT l.granted AND l.locktype='advisory'
                        WHERE w.application_name='{waiter_name}');
                    """).stdout.strip() == 't'
                    if blocked:
                        break
                    time.sleep(.05)
                if early_rejection:
                    self.assertFalse(blocked, 'NOWAIT rejection unexpectedly waited on the cash lock')
                    result = future.result(timeout=5)
                    self.assertNotEqual(result.returncode, 0, result.stdout)
                    self.assertIn('40001', result.stderr)
                    self.assertIn('investment valuation contention', result.stderr)
                    # The holder has not committed: the rejected transaction must
                    # leave all externally visible ledger and check rows unchanged.
                    self.assertEqual(before, self.ledger_state())
                else:
                    self.assertTrue(blocked, 'Waiter did not block on the first transaction advisory lock' +
                                    (': ' + future.result().stderr if future.done() else ''))
                blocker.stdin.write('COMMIT;\n\\q\n')
                blocker.stdin.flush()
                blocker.wait(timeout=10)
                self.assertEqual(blocker.returncode, 0, blocker.stderr.read())
                result = future.result(timeout=15)
                marker_count = self.db.sql(f'SELECT count(*) FROM {self.marker};').stdout.strip()
                self.assertEqual(marker_count, '1' if result.returncode == 0 else '0',
                                 'waiter transaction did not commit or roll back atomically')
                return result
            finally:
                if blocker.poll() is None:
                    blocker.terminate()
                    blocker.wait(timeout=5)
                for stream in (blocker.stdin, blocker.stdout, blocker.stderr):
                    if stream and not stream.closed:
                        stream.close()

    def assert_state(self, debit_count, expected_cash):
        snapshot = json.loads(self.db.sql(f"SELECT public.investment_read_snapshot(false,'{fixture.ACCOUNT}',true);", actor=fixture.ACTOR).stdout)['totals'][0]
        self.assertTrue(snapshot['cash_usd_partial'])
        self.assertFalse(snapshot['cash_ars_partial'])
        self.assertEqual(snapshot['cash_usd'], expected_cash)
        self.assertEqual(self.db.sql("SELECT count(*) FROM public.transactions WHERE transaction_date IS NULL;").stdout.strip(), '1')
        self.assertEqual(self.db.sql(f"SELECT count(*) FROM public.investment_movements WHERE account_id='{fixture.ACCOUNT}' AND type='expense';").stdout.strip(), str(debit_count))
        self.assertEqual(self.db.sql('SELECT count(*) FROM home_intelligence_private.investment_cash_checks;').stdout.strip(), '0')

    def test_transfer_first_rejects_debit_at_valuation_guard(self):
        result = self.race(self.undated(), self.example.cash_movement(-100), early_rejection=True)
        self.assertNotEqual(result.returncode, 0, result.stdout)
        self.assertIn('40001', result.stderr)
        self.assertIn('investment valuation contention', result.stderr)
        self.assert_state(0, 1000)

    def test_debit_first_commits_before_blocked_undated_transfer(self):
        result = self.race(self.example.cash_movement(-100), self.undated())
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assert_state(1, 900)
        rejected = self.db.sql(self.example.cash_movement(-1), actor=fixture.ACTOR, check=False)
        self.assertIn('40001', rejected.stderr)
        self.assertIn('incierto', rejected.stderr)
        self.assert_state(1, 900)

    def test_repeatable_read_stale_debit_cannot_commit_after_transfer(self):
        self.isolate_cash_guard()
        result = self.race(self.undated(), self.example.cash_movement(-100), isolation='REPEATABLE READ')
        self.assertNotEqual(result.returncode, 0, 'Stale-snapshot debit committed after undated transfer')
        self.assertIn('40001', result.stderr)
        self.assert_state(0, 1000)

    def test_serializable_stale_debit_cannot_commit_after_transfer(self):
        self.isolate_cash_guard()
        result = self.race(self.undated(), self.example.cash_movement(-100), isolation='SERIALIZABLE')
        self.assertNotEqual(result.returncode, 0, 'Stale-snapshot debit committed after undated transfer')
        self.assertIn('40001', result.stderr)
        self.assert_state(0, 1000)

    def test_prior_snapshot_is_rejected_even_without_lock_wait(self):
        reader = subprocess.Popen(self.db.command(), stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                  stderr=subprocess.PIPE, text=True, encoding='utf-8')
        assert reader.stdin is not None and reader.stdout is not None and reader.stderr is not None
        try:
            reader.stdin.write(fixture.identity() + "BEGIN ISOLATION LEVEL REPEATABLE READ; SELECT count(*) FROM public.transactions; SELECT 'ready';\n")
            reader.stdin.flush()
            while True:
                line = reader.stdout.readline()
                if line.strip() == 'ready':
                    break
                if not line:
                    self.fail('Reader failed: ' + reader.stderr.read())
            self.db.sql(self.undated(), actor=fixture.ACTOR)
            reader.stdin.write(self.example.cash_movement(-100) + 'COMMIT;\n\\q\n')
            reader.stdin.flush()
            reader.wait(timeout=15)
            stderr = reader.stderr.read()
            self.assertNotEqual(reader.returncode, 0)
            self.assertIn('40001', stderr)
            self.assert_state(0, 1000)
        finally:
            if reader.poll() is None:
                reader.terminate()
                reader.wait(timeout=5)
            for stream in (reader.stdin, reader.stdout, reader.stderr):
                if stream and not stream.closed:
                    stream.close()

    def test_first_revision_insert_also_rejects_stale_snapshot(self):
        self.isolate_cash_guard()
        self.db.sql(f"DELETE FROM home_intelligence_private.investment_cash_revisions WHERE account_id IN ('{fixture.ACCOUNT}','{fixture.DESTINATION}');")
        result = self.race(self.undated(), self.example.cash_movement(-100), isolation='REPEATABLE READ')
        self.assertNotEqual(result.returncode, 0, result.stdout)
        self.assertIn('40001', result.stderr)
        self.assert_state(0, 1000)

    def test_revision_table_is_not_exposed_to_app_roles(self):
        for role in ('anon', 'authenticated', 'service_role'):
            with self.subTest(role=role):
                result = self.db.sql(f"SELECT has_table_privilege('{role}','home_intelligence_private.investment_cash_revisions','SELECT,INSERT,UPDATE,DELETE');")
                self.assertEqual(result.stdout.strip(), 'f')

    def test_repeatable_read_transfer_retries_if_prior_debit_commits(self):
        self.isolate_cash_guard()
        result = self.race(self.example.cash_movement(-100), self.undated(), isolation='REPEATABLE READ')
        self.assertNotEqual(result.returncode, 0, result.stdout)
        self.assertIn('40001', result.stderr)
        self.assertEqual(self.example.cash()['usd'], 900)
        self.assertEqual(self.db.sql('SELECT count(*) FROM public.transactions;').stdout.strip(), '0')
        self.db.sql(self.undated(), actor=fixture.ACTOR)
        self.assert_state(1, 900)

    def test_repeatable_read_debit_cannot_spend_a_stale_cash_balance(self):
        self.isolate_cash_guard()
        result = self.race(self.example.cash_movement(-700), self.example.cash_movement(-700), isolation='REPEATABLE READ')
        self.assertNotEqual(result.returncode, 0, result.stdout)
        self.assertIn('40001', result.stderr)
        self.assertEqual(self.example.cash()['usd'], 300)
        self.assertEqual(self.db.sql(f"SELECT count(*) FROM public.investment_movements WHERE account_id='{fixture.ACCOUNT}' AND type='expense';").stdout.strip(), '1')
        self.assertEqual(self.db.sql('SELECT count(*) FROM home_intelligence_private.investment_cash_checks;').stdout.strip(), '0')


if __name__ == '__main__':
    unittest.main(verbosity=2)
